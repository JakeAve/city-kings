// Fingers, a trackpad, a mouse and held keys. They move the camera, or go to the hand that has a tool.
// The choices in it were tried on a page of their own first: two fingers up or down tilt, unless a tool is in hand.

import type { At } from "../sim";
import { type Camera, QUARTER } from "./camera.svelte";

/** Whatever uses the map: it chooses a tile, or draws with a tool. Places are on the screen. */
export interface Hand {
  hasTool: () => boolean;
  choose: (at: At) => void;
  /** Where the pointer is while nothing is pressed. */
  point: (at: At) => void;
  begin: (at: At) => void;
  drag: (at: At) => void;
  drop: (isTouch: boolean) => void;
  /** What was begun is no drawing after all. What was there before stays. */
  cancel: () => void;
  /** Something changed or moves, so a frame is wanted, which calls `step`. */
  wake: () => void;
}

/** Pixels from which a press is a drag, and from which it is known what two fingers do. */
const [SLIP, TWO_SLIP] = [6, 8];
/** Fingers report one after the other: the second one has this far to go, while the first went no farther than that. */
const SECOND = { least: 5, wait: 24 };
/** A pinch always twists a little. It turns the map from here on. */
const TWIST = (10 * Math.PI) / 180;
/** Radians and powers of e for each pixel. */
const DRAG_STEER = { turn: 0.008, tilt: 0.006 };
const WHEEL_STEER = { turn: 0.005, tilt: 0.004 };
const [THUMB_ZOOM, PINCH_ZOOM, WHEEL_ZOOM] = [0.008, 0.01, 1 / 400];
/** One turn of a wheel can be a lot of pixels. */
const MOST_WHEEL = { pinch: 60, wheel: 120 };
/** Pixels of a line, for wheels that count in lines. */
const LINE = 16;
/** A second tap this soon and this near zooms. */
const AGAIN = { ms: 300, near: 40 };
/** ms that a turn or a zoom by button takes, and in which a swipe loses most of its speed. */
const [GLIDE, FADE] = [240, 300];
/** A swipe glides on if the finger moved in the last ms, until it is this slow, in pixels a ms. */
const SWIPE = { last: 50, points: 6, slowest: 0.02 };
/** Pixels a ms. */
const [KEY_SPEED, EDGE_SPEED] = [0.9, 0.6];
/** The map moves along with a tool this near the edge or a panel, once it was dragged this far. */
const EDGE = { near: 44, from: 40 };
/** A frame that took longer counts for this many ms. */
const LONGEST = 50;
const FRAME = 16;

/** By place on the keyboard: where the map goes while the key is held. */
const WAYS: Record<string, At> = {
  KeyA: [1, 0],
  KeyD: [-1, 0],
  KeyW: [0, 1],
  KeyS: [0, -1],
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

const far = ([a, b]: At, [c, d]: At) => Math.hypot(a - c, b - d);
type Pair = [At, At];
const middle = ([a, b]: Pair): At => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const slant = ([a, b]: Pair) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const limit = (n: number, most: number) => Math.min(most, Math.max(-most, n));
const isCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Safari's own event for a pinch on a trackpad. */
type GestureEvent = MouseEvent & { scale: number; rotation: number };

export class Controls {
  #camera: Camera;
  #hand: Hand;
  #canvas: HTMLCanvasElement;

  #pointers = new Map<number, At>();
  #act: "pan" | "steer" | "zoom" | "draw" | "two" | null = null;
  #start: At = [0, 0];
  #last: At = [0, 0];
  /** Where a mouse or trackpad points while nothing is pressed. */
  #over: At | null = null;
  #isMoved = false;
  #two: { first: Pair; last: Pair; does: "tilt" | "move" | null; twist: number } | null = null;
  #trail: { time: number; at: At }[] = [];
  #tap: { time: number; at: At } | null = null;
  #gesture: { scale: number; rotation: number; isTurning: boolean } | null = null;

  /** What moves by itself. */
  #glide: { began: number; from: Goal; to: Goal; hold?: { ground: At; at: At } } | null = null;
  #swipe: At | null = null;
  #held = new Set<string>();
  #before: number | null = null;
  #hasSpace = false;

  constructor(canvas: HTMLCanvasElement, camera: Camera, hand: Hand) {
    this.#canvas = canvas;
    this.#camera = camera;
    this.#hand = hand;
  }

  /** Moves on what moves by itself. True if there is more to come. */
  step(now: number): boolean {
    const ms = this.#before === null ? FRAME : Math.min(LONGEST, now - this.#before);
    const camera = this.#camera;
    if (this.#glide) {
      const { began, from, to, hold } = this.#glide;
      const part = isCalm() ? 1 : Math.min(1, Math.max(0, (now - began) / GLIDE));
      const share = 1 - (1 - part) ** 3;
      camera.turn = from.turn + (to.turn - from.turn) * share;
      camera.tilt = from.tilt + (to.tilt - from.tilt) * share;
      camera.zoom = from.zoom * (to.zoom / from.zoom) ** share;
      if (hold) camera.hold(hold.ground, ...hold.at);
      if (part === 1) this.#glide = null;
    }
    if (this.#swipe) {
      const less = Math.exp(-ms / FADE);
      const [x, y] = this.#swipe;
      camera.pan(x * ms, y * ms);
      this.#swipe = Math.hypot(x, y) * less < SWIPE.slowest ? null : [x * less, y * less];
    }
    for (const code of this.#held) {
      const [x, y] = WAYS[code]!;
      camera.pan(x * ms * KEY_SPEED, y * ms * KEY_SPEED);
    }
    const edge = this.#act === "draw" && this.#edgeUnder();
    if (edge) camera.pan(-edge[0] * ms * EDGE_SPEED, -edge[1] * ms * EDGE_SPEED);
    const isBusy = !!(this.#glide || this.#swipe || this.#held.size || edge);
    // Also after the last step. Without one the same tile is no news.
    this.#follow();
    this.#before = isBusy ? now : null;
    return isBusy;
  }
  /** The map moved under a pointer that is still. */
  #follow() {
    if (this.#act === "draw") this.#hand.drag(this.#last);
    else if (!this.#act && this.#over) this.#hand.point(this.#over);
  }
  #stop() {
    this.#glide = this.#swipe = null;
  }
  /** Which way to go while drawing at the edge of what is free of panels. */
  #edgeUnder(): At | null {
    if (far(this.#start, this.#last) < EDGE.from) return null;
    const [x, y] = this.#last;
    const { left, top } = this.#canvas.getBoundingClientRect();
    const isOver = (a: number, b: number) =>
      document.elementFromPoint(left + x + a * EDGE.near, top + y + b * EDGE.near) !== this.#canvas;
    const way = (a: number, b: number) => Number(isOver(a, b)) - Number(isOver(-a, -b));
    const to: At = [way(1, 0), way(0, 1)];
    return to[0] || to[1] ? to : null;
  }

  // ---- Buttons and keys

  #glideTo(change: Partial<Goal>, hold?: { ground: At; at: At }) {
    const { turn, tilt, zoom } = this.#camera;
    const from = { turn, tilt, zoom };
    const to = { ...from, ...this.#glide?.to, ...change };
    this.#swipe = null;
    this.#glide = { began: performance.now(), from, to, hold };
    this.#hand.wake();
  }
  zoomBy(factor: number, at: At = [this.#camera.width / 2, this.#camera.height / 2]) {
    const zoom = this.#camera.zoomWithin((this.#glide?.to.zoom ?? this.#camera.zoom) * factor);
    this.#glideTo({ zoom }, { ground: this.#camera.groundAt(...at), at });
  }
  turnBy(quarters: number) {
    const turn = this.#glide?.to.turn ?? this.#camera.turn;
    this.#glideTo({ turn: turn + quarters * QUARTER });
  }
  faceNorth() {
    const round = 4 * QUARTER;
    this.#glideTo({ turn: Math.round(this.#camera.turn / round) * round });
  }
  tiltTo(tilt: number) {
    this.#glideTo({ tilt });
  }
  /** True if the key moves the map. */
  press({ code }: KeyboardEvent): boolean {
    if (code === "Space") return (this.#hasSpace = true);
    if (!WAYS[code]) return false;
    this.#stop();
    this.#held.add(code);
    this.#hand.wake();
    return true;
  }
  release({ code }: KeyboardEvent) {
    // While Cmd is down a Mac doesn't say that a letter came up.
    if (code.startsWith("Meta")) return this.releaseAll();
    this.#held.delete(code);
    if (code === "Space") this.#hasSpace = false;
  }
  /** The page is no longer told when a key comes up. */
  releaseAll = () => {
    this.#held.clear();
    this.#hasSpace = false;
  };

  // ---- Fingers, and the button of a trackpad or mouse

  #at({ clientX, clientY }: MouseEvent): At {
    const { left, top } = this.#canvas.getBoundingClientRect();
    return [clientX - left, clientY - top];
  }
  down = (event: PointerEvent) => {
    const isTouch = event.pointerType === "touch";
    // A second button of a mouse that is already doing something.
    if (!isTouch && this.#act) return;
    const at = this.#at(event);
    this.#canvas.setPointerCapture(event.pointerId);
    this.#pointers.set(event.pointerId, at);
    this.#stop();
    if (this.#pointers.size > 2) return;
    if (this.#pointers.size === 2) {
      // The first finger had begun something.
      if (this.#act === "draw") this.#hand.cancel();
      this.#act = "two";
      this.#tap = null;
      return this.#beginTwo();
    }
    const tap = this.#tap;
    const isAgain =
      isTouch && tap && event.timeStamp - tap.time < AGAIN.ms && far(tap.at, at) < AGAIN.near;
    this.#start = this.#last = at;
    this.#isMoved = false;
    this.#trail = [];
    if (event.button === 2 || event.shiftKey || event.altKey || event.ctrlKey) this.#act = "steer";
    else if (this.#hand.hasTool() && event.button === 0 && !this.#hasSpace) {
      this.#act = "draw";
      this.#hand.begin(at);
    } else this.#act = isAgain ? "zoom" : "pan";
  };
  move = (event: PointerEvent) => {
    const at = this.#at(event);
    if (!this.#pointers.has(event.pointerId)) {
      if (event.pointerType !== "touch") this.#hand.point((this.#over = at));
      return;
    }
    this.#pointers.set(event.pointerId, at);
    if (this.#over) this.#over = at;
    if (this.#act === "two") return this.#moveTwo();
    if (!this.#isMoved && far(this.#start, at) < SLIP) return;
    // The few pixels before it was a drag count too, or the ground slips from under the finger.
    const [x, y] = [at[0] - this.#last[0], at[1] - this.#last[1]];
    this.#isMoved = true;
    this.#last = at;
    switch (this.#act) {
      case "pan":
        this.#camera.pan(x, y);
        this.#trail.push({ time: event.timeStamp, at });
        if (this.#trail.length > SWIPE.points) this.#trail.shift();
        break;
      case "steer":
        this.#camera.steer(x * DRAG_STEER.turn, -y * DRAG_STEER.tilt);
        break;
      case "zoom":
        this.#camera.zoomTo(this.#camera.zoom * Math.exp(y * THUMB_ZOOM), ...this.#start);
        break;
      case "draw":
        this.#hand.drag(at);
        // At the edge the map goes on moving while the finger is still.
        this.#hand.wake();
    }
  };
  up = (event: PointerEvent) => {
    if (!this.#pointers.delete(event.pointerId)) return;
    const [left] = this.#pointers.values();
    if (left) {
      if (this.#pointers.size === 2) this.#beginTwo();
      else {
        // The finger that is left moves the map on, also with a tool in hand.
        this.#act = "pan";
        this.#isMoved = true;
        this.#trail = [];
        this.#start = this.#last = left;
      }
      return;
    }
    const act = this.#act;
    this.#act = this.#tap = this.#two = null;
    if (act === "draw") return this.#hand.drop(event.pointerType === "touch");
    if (this.#isMoved) return act === "pan" ? this.#swipeOn(event.timeStamp) : undefined;
    if (act === "zoom") return this.zoomBy(2, this.#start);
    if (act !== "pan" || event.button !== 0) return;
    this.#tap = { time: event.timeStamp, at: this.#start };
    this.#hand.choose(this.#start);
  };
  #swipeOn(now: number) {
    const [first, last] = [this.#trail[0], this.#trail.at(-1)];
    if (!first || !last || now - last.time > SWIPE.last || isCalm()) return;
    const ms = last.time - first.time;
    if (ms <= 0) return;
    this.#swipe = [(last.at[0] - first.at[0]) / ms, (last.at[1] - first.at[1]) / ms];
    this.#hand.wake();
  }
  /** Also when the browser took the pointer away. */
  cancel = (event: PointerEvent) => {
    if (!this.#pointers.delete(event.pointerId)) return;
    if (this.#act === "draw") this.#hand.cancel();
    if (this.#pointers.size === 2) this.#beginTwo();
    else this.#two = null;
    if (!this.#pointers.size) this.#act = null;
  };

  leave = () => {
    this.#over = null;
  };

  #beginTwo() {
    const first = [...this.#pointers.values()].slice(0, 2) as Pair;
    this.#two = { first, last: first, does: null, twist: 0 };
  }
  #moveTwo() {
    const two = this.#two;
    if (!two || this.#pointers.size !== 2) return;
    const now = [...this.#pointers.values()] as Pair;
    if (!two.does) {
      const went = now.map((at, i) => far(at, two.first[i]!));
      const [least, most] = [Math.min(...went), Math.max(...went)];
      if (most < TWO_SLIP || (least < SECOND.least && most < SECOND.wait)) return;
      two.does = !this.#hand.hasTool() && isTilt(two.first, now) ? "tilt" : "move";
    }
    const { last } = two;
    two.last = now;
    const camera = this.#camera;
    if (two.does === "tilt")
      return camera.steer(0, (middle(last)[1] - middle(now)[1]) * DRAG_STEER.tilt);
    const ground = camera.groundAt(...middle(last));
    const by = slant(now) - slant(last);
    // The short way around.
    const twist = Math.atan2(Math.sin(by), Math.cos(by));
    if (Math.abs(two.twist) > TWIST) camera.turn += twist;
    else two.twist += twist;
    camera.zoom = camera.zoomWithin((camera.zoom * far(...now)) / Math.max(1, far(...last)));
    camera.hold(ground, ...middle(now));
  }

  // ---- Two fingers on a trackpad. A pinch is a wheel with Ctrl, or in Safari an event that also knows how it twists

  wheel = (event: WheelEvent) => {
    event.preventDefault();
    this.#stop();
    const size = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : 1;
    const [x, y] = [event.deltaX * size, event.deltaY * size];
    const { zoom } = this.#camera;
    const at = this.#at(event);
    if (event.ctrlKey)
      this.#camera.zoomTo(zoom * Math.exp(-limit(y, MOST_WHEEL.pinch) * PINCH_ZOOM), ...at);
    else if (event.altKey) this.#camera.steer(-x * WHEEL_STEER.turn, y * WHEEL_STEER.tilt);
    else if (event.metaKey)
      this.#camera.zoomTo(zoom * Math.exp(-limit(y, MOST_WHEEL.wheel) * WHEEL_ZOOM), ...at);
    else this.#camera.pan(-x, -y);
    this.#follow();
  };
  gesture = (event: Event) => {
    event.preventDefault();
    // Real fingers on a phone are counted above.
    if (this.#pointers.size) return;
    const { scale, rotation } = event as GestureEvent;
    if (event.type === "gesturestart") {
      this.#stop();
      this.#gesture = { scale: 1, rotation: 0, isTurning: false };
    }
    const gesture = this.#gesture;
    if (!gesture || event.type !== "gesturechange") return;
    const at = this.#at(event as GestureEvent);
    const ground = this.#camera.groundAt(...at);
    const turned = (rotation * Math.PI) / 180;
    if (gesture.isTurning) this.#camera.turn += turned - gesture.rotation;
    gesture.isTurning ||= Math.abs(turned) > TWIST;
    gesture.rotation = turned;
    this.#camera.zoom = this.#camera.zoomWithin((this.#camera.zoom * scale) / gesture.scale);
    gesture.scale = scale;
    this.#camera.hold(ground, ...at);
    this.#follow();
  };
}

type Goal = Pick<Camera, "turn" | "tilt" | "zoom">;

/** Two fingers side by side that go up or down together. */
function isTilt(first: Pair, now: Pair): boolean {
  const [a, b] = now.map((at, i): At => [at[0] - first[i]![0], at[1] - first[i]![1]]) as Pair;
  const isUpright = ([x, y]: At) => Math.abs(y) > 1.5 * Math.abs(x);
  const [one, other] = [Math.abs(a[1]), Math.abs(b[1])];
  const isTogether = a[1] * b[1] > 0 && Math.min(one, other) > 0.4 * Math.max(one, other);
  const [left, right] = first;
  const isBeside = Math.abs(left[1] - right[1]) < 1.2 * Math.abs(left[0] - right[0]);
  return isUpright(a) && isUpright(b) && isTogether && isBeside;
}
