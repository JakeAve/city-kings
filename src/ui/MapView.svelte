<script lang="ts">
  import { modelFor } from "../art";
  import { SIDES } from "../balance";
  import { createRenderer } from "../draw";
  import { type Plan, toolShape, waterSide } from "../sim/build";
  import { CIVIC_TILES, type Civic, type Tile } from "../sim/city";
  import type { Game } from "./game.svelte";
  import type { MapState } from "./map.svelte";
  import { dollars, TILE_NAMES, toolName } from "./text";
  import { Shake } from "./shake";
  import { sound } from "./sound.svelte";
  import type { Point } from "./view";

  let { game, map }: { game: Game; map: MapState } = $props();

  let canvas = $state<HTMLCanvasElement>();
  /** Takes the keyboard from whatever button has it. If none has, the keys come here anyway. */
  export function takeKeys() {
    if (document.activeElement !== document.body) canvas?.focus();
  }

  /** The building that a plan would put up. Not a park, which picks one of its designs as it is built. */
  function modelOf({ tool, tiles }: Plan) {
    if (toolShape(tool) !== "one" || tool === "park") return;
    const [kind, first] = [tool as Civic, tiles[0]!];
    const look = kind === "seaport" ? waterSide(game.city, first, SIDES[kind]) : 0;
    return modelFor(CIVIC_TILES[kind], SIDES[kind], 0, look);
  }

  const shake = new Shake();

  function live(canvas: HTMLCanvasElement) {
    const renderer = createRenderer(canvas);
    map.renderer = renderer;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      if (!width || !height) return;
      // Safari can't say how many of the screen's own pixels it is.
      const exact = entry!.devicePixelContentBoxSize?.[0];
      const pixels = exact
        ? { width: exact.inlineSize, height: exact.blockSize }
        : { width: width * devicePixelRatio, height: height * devicePixelRatio };
      renderer.resize(Math.round(pixels.width), Math.round(pixels.height), pixels.width / width);
      map.resized({ width, height });
    });
    try {
      observer.observe(canvas, { box: "device-pixel-content-box" });
    } catch {
      observer.observe(canvas);
    }
    // The browser stops these while the page is hidden, and the city with them.
    let last = performance.now();
    let next = requestAnimationFrame(function frame(now) {
      next = requestAnimationFrame(frame);
      const ms = Math.max(0, now - last);
      last = now;
      map.frame(now, ms);
      if (!document.querySelector("dialog:modal")) game.pass(ms);
      if (shake.feel(game.city, now)) sound.effect("explosion");
      const { plan } = map;
      renderer.draw(
        {
          city: game.city,
          view: shake.move(map.view, now),
          time: map.time,
          layer: map.layer,
          hover: map.tool ? null : map.hover,
          selected: map.selected,
          ghost: plan && {
            tiles: plan.tiles,
            ok: !plan.problem,
            clear: plan.tool === "bulldoze",
            model: modelOf(plan),
          },
          between: game.between,
        },
        now,
      );
    });
    return () => {
      cancelAnimationFrame(next);
      observer.disconnect();
      map.renderer = null;
    };
  }

  // ---- The mouse, a pen or fingers

  /** How far a press may slip and still be a click, in pixels. */
  const SLIP = 4;
  const [TURN, TILT] = [0.008, 0.006];

  /** Where each finger or the mouse is. */
  const down = new Map<number, Point>();
  let act: "build" | "move" | "steer" | "pinch" | null = null;
  let pressed: Point | null = null;
  let moved = $state(false);

  const pointOf = (event: PointerEvent): Point => ({ x: event.offsetX, y: event.offsetY });

  function press(event: PointerEvent & { currentTarget: Element }) {
    // A second button of the mouse changes nothing about a drag that is on.
    if (event.pointerType === "mouse" && act) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const at = pointOf(event);
    down.set(event.pointerId, at);
    map.byKeys = false;
    map.pointer = at;
    pressed = at;
    moved = false;
    map.space &&= "used";
    if (down.size > 1) {
      map.start = null;
      act = "pinch";
    } else if (event.shiftKey) act = "steer";
    else if (map.tool && event.button === 0 && !map.space) {
      act = "build";
      map.begin();
    } else act = "move";
  }

  function move(event: PointerEvent) {
    const at = pointOf(event);
    const last = down.get(event.pointerId);
    // Always kept up to date, because a second finger can make a pinch of anything.
    if (last) down.set(event.pointerId, at);
    if (!last || !act) {
      map.byKeys = false;
      map.pointer = at;
      return;
    }
    if (act === "pinch") return pinch(event.pointerId, last, at);
    if (act === "build") {
      map.pointer = at;
      return;
    }
    if (!moved && pressed && Math.hypot(at.x - pressed.x, at.y - pressed.y) <= SLIP) return;
    const from = moved || !pressed ? last : pressed;
    moved = true;
    map.pointer = null;
    const [x, y] = [at.x - from.x, at.y - from.y];
    if (act === "steer") map.steer(x * TURN, y * TILT);
    else map.pan(-x, -y);
  }

  function pinch(id: number, last: Point, at: Point) {
    const other = [...down].find(([each]) => each !== id)?.[1];
    if (!other) return;
    moved = true;
    const middle = (a: Point) => ({ x: (a.x + other.x) / 2, y: (a.y + other.y) / 2 });
    const wide = (a: Point) => Math.max(1, Math.hypot(a.x - other.x, a.y - other.y));
    const [from, to] = [middle(last), middle(at)];
    map.pan(from.x - to.x, from.y - to.y);
    map.zoom(wide(at) / wide(last), to);
  }

  function lift(event: PointerEvent) {
    if (!down.delete(event.pointerId)) return;
    if (down.size) {
      // The finger that is left of a pinch moves the map on.
      if (down.size === 1) act = "move";
      moved = true;
      return;
    }
    const at = pointOf(event);
    if (act === "build") {
      map.pointer = at;
      map.finish();
    } else if (!moved && event.button === 2) map.cancel();
    else if (!moved && act === "move" && event.button === 0 && !map.tool) map.selected = map.hover;
    act = null;
    moved = false;
    map.pointer = event.pointerType === "mouse" ? at : null;
  }

  /** Something took the pointer away, so whatever was begun must not happen. */
  function lose(event: PointerEvent) {
    if (!down.delete(event.pointerId)) return;
    map.start = null;
    act = null;
    moved = false;
  }

  function wheel(event: WheelEvent) {
    event.preventDefault();
    const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    // A pinch on a trackpad arrives as small turns of a wheel with Ctrl held. A mouse's wheel comes in big jumps.
    const by = event.deltaY * lines * (event.ctrlKey ? 5 : 1);
    map.zoom(Math.exp(-Math.max(-120, Math.min(120, by)) / 500), {
      x: event.offsetX,
      y: event.offsetY,
    });
  }

  // ---- What the tool would do, beside the pointer

  const price = $derived.by(() => {
    if (!map.plan) return "";
    const { cost, tiles, tool } = map.plan;
    const many = tiles.length > 1 && map.start !== null ? `${tiles.length} tiles, ` : "";
    return `${toolName(tool)}: ${many}${dollars(cost)}`;
  });
  /** For a screen reader, what the keys point at. */
  const spoken = $derived.by(() => {
    if (!map.byKeys || map.hover === null) return "";
    if (map.plan) return `${price}. ${map.plan.problem ?? ""}`;
    return TILE_NAMES[game.live.tiles[map.hover]! as Tile];
  });
</script>

<!-- The game reads the keys itself, which is what this role tells a screen reader. -->
<!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
<canvas
  bind:this={canvas}
  tabindex="0"
  role="application"
  aria-label="Map of {game.city.name}"
  class={{ steady: map.tool && !map.space, moving: moved }}
  {@attach live}
  onpointerdown={press}
  onmousedown={(event) => {
    // Takes the focus off a button without a ring around the whole map.
    event.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
  }}
  onpointermove={move}
  onpointerup={lift}
  onpointercancel={lose}
  onlostpointercapture={lose}
  onpointerleave={() => (map.pointer = null)}
  oncontextmenu={(event) => event.preventDefault()}
  onwheel={wheel}
></canvas>
<p class="unseen" aria-live="polite">{spoken}</p>

{#if map.aim && map.plan}
  <div
    class={[
      "tip panel over",
      map.aim.x > map.screen.width - 300 && "flip",
      map.aim.y > map.screen.height - 120 && "rise",
    ]}
    aria-hidden="true"
    style:left="{map.aim.x}px"
    style:top="{map.aim.y}px"
  >
    <strong>{price}</strong>
    {#if map.plan.problem}<span class="error">{map.plan.problem}</span>{/if}
  </div>
{/if}

<style>
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    cursor: grab;
    touch-action: none;
  }

  /* Inside, because the map reaches every edge of the window. */
  canvas:focus-visible {
    outline-offset: -3px;
  }

  .steady {
    cursor: crosshair;
  }

  .moving {
    cursor: grabbing;
  }

  .tip {
    display: grid;
    position: absolute;
    z-index: 1;
    max-width: 16rem;
    width: max-content;
    margin: var(--space-4);
    padding: var(--space-1) var(--space-3);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }

  .flip {
    translate: calc(-100% - 2 * var(--space-4)) 0;
  }

  .rise {
    translate: 0 calc(-100% - 2 * var(--space-4));
  }

  .flip.rise {
    translate: calc(-100% - 2 * var(--space-4)) calc(-100% - 2 * var(--space-4));
  }
</style>
