<script lang="ts">
  import { untrack } from "svelte";
  import {
    type Action,
    type At,
    type BuildingType,
    builtPart,
    HEIGHT,
    inside,
    type Quote,
    tileAt,
    type Tool,
    WIDTH,
    wholeMap,
    withChanges,
    xOf,
    yOf,
  } from "../sim";
  import { type Circle, draw, type Mark, paint, type View } from "./draw";
  import type { Game } from "./game.svelte";

  let {
    game,
    tool,
    heat,
    chosen = $bindable(),
    offer = $bindable(),
    ondone,
  }: {
    game: Game;
    /** Null to look around: a click then chooses a tile. */
    tool: Tool | null;
    /** One value a tile to color the map by, or null for the city itself. */
    heat: Float32Array | null;
    chosen: number | null;
    /** What the tool would cost where the pointer is. */
    offer: Quote | null;
    ondone: (answer: Quote, action: Action) => void;
  } = $props();

  const BIGGEST = 48;
  /** A big map can be made smaller than this, until all of it is on the screen. */
  const SMALLEST = 2;
  /** The first look at a city is not closer than this, and has so many tiles around it. */
  const [CLOSE, MARGIN] = [7, 6];
  /** A pointer that moved less than this many pixels was a click. */
  const CLICK = 4;

  let canvas: HTMLCanvasElement;
  let width = $state(0);
  let height = $state(0);
  let view: View = $state.raw({ zoom: CLOSE, x: 0, y: 0 });
  const smallest = $derived(Math.min(SMALLEST, width / WIDTH, height / HEIGHT));

  // Once, when the size of the page is known: the city is in the middle, or all of an empty map.
  let isPlaced = false;
  $effect(() => {
    if (isPlaced || !width || !height) return;
    isPlaced = true;
    const [built] = untrack(() => builtPart(game.city, MARGIN));
    const { x, y, right, bottom } = built ?? wholeMap()[0]!;
    const fits = Math.min(width / (right - x), height / (bottom - y));
    const zoom = Math.min(CLOSE, Math.max(smallest, fits));
    view = {
      zoom,
      x: (width - (x + right) * zoom) / 2,
      y: (height - (y + bottom) * zoom) / 2,
    };
  });
  /** The tile under the pointer, and where a drag began. */
  let at: At | null = $state.raw(null);
  let from: At | null = $state.raw(null);
  /** Where something was just built. What building there again would cost is no news until the pointer moves on. */
  let built: At | null = $state.raw(null);
  let pan: { x: number; y: number; view: View; moved: boolean } | null = null;

  const keep = (n: number, most: number) => Math.min(most - 1, Math.max(0, n));
  /** Outside of the map it is the nearest tile, so a drag may go over the edge. */
  function tileUnder(event: PointerEvent): At {
    const x = Math.floor((event.offsetX - view.x) / view.zoom);
    const y = Math.floor((event.offsetY - view.y) / view.zoom);
    return [keep(x, WIDTH), keep(y, HEIGHT)];
  }

  const isSame = (a: At, b: At | null) => a[0] === b?.[0] && a[1] === b[1];
  const ends = $derived.by((): [At, At] | null => {
    if (!tool || !at || (!from && isSame(at, built))) return null;
    if (!from || tool.drag === "tile") return [at, at];
    if (tool.drag !== "line") return [from, at];
    const isAcross = Math.abs(at[0] - from[0]) >= Math.abs(at[1] - from[1]);
    return [from, isAcross ? [at[0], from[1]] : [from[0], at[1]]];
  });
  const action = $derived(tool && ends && tool.action(...ends));
  // svelte-ignore state_referenced_locally
  const cost = game.look(() => action && { see: "quote", action });
  const answer = $derived(cost.now);
  $effect(() => {
    offer = answer;
  });

  const mark = $derived.by((): Mark | null => {
    if (!ends || !action) return null;
    const [a, b] = ends;
    const size =
      action.do === "build" ? withChanges(game.city.rules).buildings[action.type].size : 1;
    return {
      from: a,
      to: [b[0] + size - 1, b[1] + size - 1],
      ok: answer && (answer.ok || !!answer.asks),
    };
  });
  /** The area of a station before it is built, and of the one that is chosen. */
  const circles = $derived.by((): Circle[] => {
    const { buildings, cover } = withChanges(game.city.rules);
    const around = (type: BuildingType, x: number, y: number): Circle[] => {
      if (!(type in cover)) return [];
      const half = buildings[type].size / 2;
      return [{ x: x + half, y: y + half, reach: cover[type as keyof typeof cover].reach }];
    };
    const [a, b] = chosen === null ? [-1, -1] : [xOf(chosen), yOf(chosen)];
    const old = game.city.buildings.find(({ type, x, y }) => {
      const { size } = buildings[type];
      return a >= x && b >= y && a < x + size && b < y + size;
    });
    return [
      ...(old ? around(old.type, old.x, old.y) : []),
      ...(action?.do === "build" ? around(action.type, ...action.at) : []),
    ];
  });
  const tiles = $derived(paint(game.city, heat));
  $effect(() => {
    // The canvas has to be painted again when its size changes.
    void [width, height];
    draw(canvas, game.city, game.parts, tiles, view, mark, chosen, circles);
  });

  // A tile chosen from a list may be outside of what is on the screen.
  $effect(() => {
    if (chosen === null) return;
    const [x, y] = [xOf(chosen) + 0.5, yOf(chosen) + 0.5];
    untrack(() => {
      const [a, b] = [view.x + x * view.zoom, view.y + y * view.zoom];
      if (a >= 0 && b >= 0 && a <= width && b <= height) return;
      view = { ...view, x: width / 2 - x * view.zoom, y: height / 2 - y * view.zoom };
    });
  });

  // Only the first finger counts.
  function down(event: PointerEvent) {
    if (!event.isPrimary) return;
    canvas.setPointerCapture(event.pointerId);
    if (tool && event.button === 0) return void (from = at = tileUnder(event));
    from = null;
    pan = { x: event.clientX, y: event.clientY, view, moved: false };
  }
  function move(event: PointerEvent) {
    if (!event.isPrimary) return;
    const next = tileUnder(event);
    // The same tile again is no new question.
    if (!isSame(next, at)) at = next;
    if (!isSame(next, built)) built = null;
    if (!pan) return;
    const [x, y] = [event.clientX - pan.x, event.clientY - pan.y];
    pan.moved ||= Math.hypot(x, y) > CLICK;
    if (pan.moved) view = { ...view, x: pan.view.x + x, y: pan.view.y + y };
  }
  async function up(event: PointerEvent) {
    if (!event.isPrimary) return;
    at = tileUnder(event);
    if (pan) {
      const [x, y] = [
        Math.floor((event.offsetX - view.x) / view.zoom),
        Math.floor((event.offsetY - view.y) / view.zoom),
      ];
      if (!pan.moved && event.button === 0) chosen = inside(x, y) ? tileAt(x, y) : null;
      pan = null;
    }
    const [wanted, end] = [from && action, at];
    from = null;
    if (!wanted) return;
    const answer = await game.act(wanted);
    // The pointer may have moved on since.
    if (answer.ok && at && isSame(end, at)) built = end;
    ondone(answer, wanted);
  }
  function cancel() {
    from = pan = null;
  }

  /** Bigger or smaller, around a point of the screen. */
  function zoomBy(factor: number, x: number, y: number) {
    const zoom = Math.min(BIGGEST, Math.max(smallest, view.zoom * factor));
    const share = zoom / view.zoom;
    view = { zoom, x: x - (x - view.x) * share, y: y - (y - view.y) * share };
  }
  function wheel(event: WheelEvent) {
    event.preventDefault();
    zoomBy(Math.exp(-event.deltaY / 300), event.offsetX, event.offsetY);
    // A drag goes on from here.
    if (pan) pan = { x: event.clientX, y: event.clientY, view, moved: true };
  }
</script>

<svelte:window onkeydown={(event) => event.key === "Escape" && cancel()} />

<div class="map" bind:clientWidth={width} bind:clientHeight={height}>
  <canvas
    bind:this={canvas}
    aria-label="Map of {game.city.name}"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={cancel}
    onpointerleave={() => (at = null)}
    onwheel={wheel}
    oncontextmenu={(event) => event.preventDefault()}
  ></canvas>
  <div class="zoom">
    <button aria-label="Zoom in" onclick={() => zoomBy(1.5, width / 2, height / 2)}>+</button>
    <button aria-label="Zoom out" onclick={() => zoomBy(1 / 1.5, width / 2, height / 2)}>−</button>
    {#if at}{at[0]}, {at[1]}{/if}
  </div>
</div>
