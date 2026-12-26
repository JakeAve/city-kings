import { HEIGHT, WIDTH } from "../balance";
import type { Layer, Renderer, Time, View } from "../draw";
import { planBuild, type Tool } from "../sim/build";
import { type News, xOf, yOf } from "../sim/city";
import type { Game } from "./game.svelte";
import { recall, store } from "./settings";
import { LAYER_ORDER, TIMES } from "./text";
import {
  between,
  nearestTile,
  openView,
  pan,
  QUARTER,
  settle,
  zoomAt,
  type Point,
  type Size,
} from "./view";

/** How long a move that the player didn't steer takes, in milliseconds. */
const GLIDE = 280;
/** How fast held keys move the map, in pixels a millisecond. */
const PACE = 0.9;
/** The closest a jump to a place starts from, so that the place can be made out. */
const CLOSE = 36;

/** Which way each held key looks, right and down. By place on the keyboard, so WASD is a cross on every one. */
const WAYS: Record<string, [number, number]> = {
  KeyA: [-1, 0],
  KeyD: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** What the player is doing with the map: where they look from, what is in their hand and what they point at. */
export class MapState {
  readonly #game: Game;
  /** Null until the canvas is there. */
  renderer: Renderer | null = null;
  screen = $state.raw<Size>({ width: 1, height: 1 });
  view = $state.raw<View>()!;

  tool = $state.raw<Tool | null>(null);
  /** The tile a build began on. Nothing is built until the player finishes it. */
  start = $state.raw<number | null>(null);
  selected = $state.raw<number | null>(null);
  layer = $state.raw<Layer | null>(null);
  time = $state.raw<Time>(TIMES.find(({ time }) => time === recall("time"))?.time ?? "day");

  /** Where the mouse is over the map. Null when it isn't, or while it moves the map. */
  pointer = $state.raw<Point | null>(null);
  /** Whether the keyboard was used last. It points at the middle of the screen. */
  byKeys = $state.raw(false);
  readonly aim = $derived<Point | null>(
    this.byKeys ? { x: this.screen.width / 2, y: this.screen.height / 2 } : this.pointer,
  );
  /** Building goes by the ground. Looking goes by what is seen there, roofs and all. */
  readonly hover = $derived.by(() => {
    const { aim, renderer, view } = this;
    if (!aim || !renderer) return null;
    return this.tool ? renderer.tileAt(view, aim.x, aim.y) : renderer.pickAt(view, aim.x, aim.y);
  });
  /** The tile the last build ended on, until the player points at another. */
  #done = $state.raw<number | null>(null);
  /** What the tool would do if the player let go now. Nothing right after a build, or it would say that something is in the way. */
  readonly plan = $derived.by(() => {
    if (!this.tool || !this.renderer) return null;
    const { start, aim, hover } = this;
    if (start === null && hover === this.#done) return null;
    // A drag that leaves the map goes on along its edge.
    const to = hover ?? (start !== null && aim ? nearestTile(this.renderer, this.view, aim) : null);
    return to === null ? null : planBuild(this.#game.live, this.tool, start ?? to, to);
  });

  /** Whether Space is down, and whether a drag has used it. On its own it pauses. */
  space = $state.raw<false | "held" | "used">(false);
  /** Whether the last build was begun by the mouse or a finger. */
  #byDrag = false;

  #glide: { from: View; to: View; began: number } | null = null;
  readonly #held = new Set<string>();

  constructor(game: Game) {
    this.#game = game;
    this.view = openView(game.city);
  }

  resized(screen: Size) {
    this.screen = screen;
    this.view = settle(this.view, screen);
  }

  // ---- Looking around

  #glideTo(change: Partial<View>) {
    const to = settle({ ...(this.#glide?.to ?? this.view), ...change }, this.screen);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) this.view = to;
    else this.#glide = { from: this.view, to, began: performance.now() };
  }
  pan(right: number, down: number) {
    this.#glide = null;
    if (this.renderer) this.view = pan(this.renderer, this.view, this.screen, right, down);
  }
  zoom(by: number, at: Point = { x: this.screen.width / 2, y: this.screen.height / 2 }) {
    this.#glide = null;
    if (this.renderer) this.view = zoomAt(this.renderer, this.view, this.screen, by, at);
  }
  /** Turns and tilts as the player drags. */
  steer(yaw: number, pitch: number) {
    this.#glide = null;
    const { view } = this;
    this.view = settle({ ...view, yaw: view.yaw + yaw, pitch: view.pitch + pitch }, this.screen);
  }
  turn(quarters: number) {
    this.#glideTo({ yaw: (this.#glide?.to ?? this.view).yaw + quarters * QUARTER });
  }
  wholeMap() {
    this.#glideTo({ zoom: 0, x: WIDTH / 2, y: HEIGHT / 2 });
  }
  goTo(x: number, y: number) {
    this.#glideTo({ x, y });
  }
  /** Shows what a piece of news is about up close: whatever moves, or else its tile, which it selects. */
  show({ at, actor }: Pick<News, "at" | "actor">) {
    const mover = this.#game.city.actors.find(({ id }) => id === actor);
    if (at === undefined) return;
    this.pick(null);
    this.selected = mover ? null : at;
    this.#glideTo({
      x: mover?.x ?? xOf(at) + 0.5,
      y: mover?.y ?? yOf(at) + 0.5,
      zoom: Math.max(CLOSE, this.view.zoom),
    });
  }

  /** Whether this key moves the map. */
  hold(code: string): boolean {
    if (!WAYS[code]) return false;
    this.#held.add(code);
    if (!this.#dragging) this.byKeys = true;
    return true;
  }
  letGo(code?: string) {
    if (code) this.#held.delete(code);
    else this.#held.clear();
  }

  /** Moves on whatever is moving by itself. `ms` is since the last frame. */
  frame(now: number, ms: number) {
    if (this.#glide) {
      const { from, to, began } = this.#glide;
      const part = Math.min(1, Math.max(0, (now - began) / GLIDE));
      this.view = between(from, to, part);
      if (part === 1) this.#glide = null;
    }
    if (this.hover !== this.#done) this.#done = null;
    let [right, down] = [0, 0];
    for (const code of this.#held) {
      right += WAYS[code]![0];
      down += WAYS[code]![1];
    }
    const far = PACE * Math.min(50, ms);
    if (right || down) this.pan(right * far, down * far);
  }

  // ---- Building and selecting

  pick(tool: Tool | null) {
    this.tool = this.tool === tool ? null : tool;
    this.#done = null;
    this.start = null;
    if (tool) this.selected = null;
  }
  /** While a drag builds, keys can move the map under it but don't change what it points at. */
  get #dragging() {
    return this.#byDrag && this.start !== null;
  }
  /** Begins a build that ends when the mouse or finger lets go. */
  begin() {
    this.#byDrag = true;
    this.start = this.hover;
  }
  finish() {
    const { plan, start } = this;
    this.start = null;
    // With a problem it builds nothing, and says why.
    if (start !== null && plan && this.#game.build(plan)) this.#done = this.hover;
  }
  /** The keyboard's way to click: selects, or begins a build and then finishes it. */
  use() {
    if (this.#dragging) return;
    this.byKeys = true;
    if (!this.tool) this.selected = this.hover;
    else if (this.start !== null) this.finish();
    else {
      this.#byDrag = false;
      this.start = this.hover;
    }
  }
  cancel() {
    if (this.start !== null) this.start = null;
    else if (this.tool) this.tool = null;
    else if (this.selected !== null) this.selected = null;
    else this.layer = null;
  }

  // ---- What the map shows

  nextLayer() {
    const next = this.layer ? LAYER_ORDER.indexOf(this.layer) + 1 : 0;
    this.layer = LAYER_ORDER[next] ?? null;
  }
  setTime(time: Time) {
    this.time = time;
    store("time", time);
  }
  nextTime() {
    const at = TIMES.findIndex(({ time }) => time === this.time);
    this.setTime(TIMES[(at + 1) % TIMES.length]!.time);
  }
}
