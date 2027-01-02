<script module lang="ts">
  /** What was drawn with a finger, until the player says so. */
  export interface Pending {
    build: () => void;
    cancel: () => void;
  }
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import {
    type Action,
    type At,
    builtPart,
    HEIGHT,
    inside,
    type Quote,
    tileAt,
    type Tool,
    WIDTH,
    wholeMap,
    xOf,
    yOf,
  } from "../sim";
  import { circlesOf, markOf, reachOf } from "../page/aim";
  import { paint } from "../page/draw";
  import type { Game } from "../page/game.svelte";
  import { COMMANDS, isFree, runKey, tooltip } from "../ui/commands";
  import Icon from "../ui/Icon.svelte";
  import { Camera, TILT } from "./camera.svelte";
  import { Controls } from "./controls";
  import { drawOver } from "./overlay";
  import { type Designs, Renderer } from "./renderer";

  let {
    game,
    tool,
    heat,
    chosen = $bindable(),
    offer = $bindable(),
    pending = $bindable(),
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
    pending: Pending | null;
    ondone: (answer: Quote, action: Action) => void;
  } = $props();

  /** The first look at a city is not closer than this, and has so many tiles around it. */
  const [CLOSE, MARGIN] = [40, 3];
  const ZOOM_STEP = 1.5;

  const camera = new Camera();
  let hasGrid = $state(false);
  const toggleGrid = () => (hasGrid = !hasGrid);
  let canvas: HTMLCanvasElement;
  let over: HTMLCanvasElement;
  let designs: Designs | null = $state.raw(null);
  let renderer: Renderer | null = $state.raw(null);
  let problem: string | null = $state(null);

  // ---- Drawing: at most once a frame, and only when something is new

  let frame = 0;
  function wake() {
    frame ||= requestAnimationFrame((now) => {
      frame = 0;
      const isBusy = controls?.step(now);
      if (renderer && camera.width && camera.height) {
        renderer.draw(camera, !!heat, hasGrid);
        drawOver(over, camera, game.city, heat ? null : renderer, mark, chosen, circles);
      }
      if (isBusy) wake();
    });
  }
  function start() {
    if (!designs) return;
    try {
      renderer = new Renderer(canvas, designs);
    } catch (error) {
      problem = (error as Error).message;
    }
  }
  $effect(() => {
    let isGone = false;
    import("./designs.json").then(
      (file) => {
        if (isGone) return;
        designs = file.default as unknown as Designs;
        start();
      },
      () => (problem = "The buildings couldn't be loaded. Reload the page to try again."),
    );
    return () => {
      isGone = true;
      cancelAnimationFrame(frame);
      renderer?.end();
    };
  });
  /** What Svelte has no attributes for: Safari's pinch on a trackpad, and a browser that takes the graphics away. */
  function listen(element: HTMLCanvasElement) {
    for (const type of ["gesturestart", "gesturechange", "gestureend"])
      element.addEventListener(type, (event) => controls?.gesture(event));
    element.addEventListener("webglcontextlost", (event) => {
      // Without this the browser never gives them back.
      event.preventDefault();
      renderer = null;
    });
    element.addEventListener("webglcontextrestored", start);
  }
  const tiles = $derived(designs && paint(game.city, heat, Renderer.grass(designs)));
  $effect(() => {
    if (renderer && tiles) renderer.paint(tiles, game.city);
  });
  $effect(() => renderer?.place(game.city, game.parts));
  $effect(() => {
    void [renderer, tiles, game.parts, mark, chosen, circles, camera.matrix, hasGrid];
    wake();
  });

  // Once, when the size of the page is known: the city is in the middle, or all of an empty map.
  let isPlaced = false;
  $effect(() => {
    if (isPlaced || !camera.width || !camera.height) return;
    isPlaced = true;
    untrack(() => {
      const [built] = builtPart(game.city, MARGIN);
      const { x, y, right, bottom } = built ?? wholeMap()[0]!;
      const fits = Math.min(camera.width / (right - x), camera.height / (bottom - y));
      camera.zoom = camera.zoomWithin(Math.min(CLOSE, fits));
      [camera.x, camera.y] = [(x + right) / 2, (y + bottom) / 2];
    });
  });
  // A tile chosen from a list may be outside of what is on the screen.
  $effect(() => {
    if (chosen === null) return;
    const [x, y] = [xOf(chosen) + 0.5, yOf(chosen) + 0.5];
    untrack(() => {
      const [a, b] = camera.screenAt(x, y);
      if (a < 0 || b < 0 || a > camera.width || b > camera.height) [camera.x, camera.y] = [x, y];
    });
  });

  // ---- Building and choosing

  /** What a tool is drawn over: the tile under the pointer, and where a drag began. */
  interface Aim {
    from: At | null;
    at: At | null;
    /** The finger is up, and the player has to say whether to build it. */
    waits: boolean;
  }
  const NOWHERE: Aim = { from: null, at: null, waits: false };
  let aim: Aim = $state.raw(NOWHERE);
  /** Before this drag began, for when it turns out to be none. */
  let before = NOWHERE;
  /** Where something was just built. What building there again would cost is no news until the pointer moves on. */
  let built: At | null = $state.raw(null);

  const isSame = (a: At, b: At | null) => a[0] === b?.[0] && a[1] === b[1];
  const keep = (n: number, most: number) => Math.min(most - 1, Math.max(0, Math.floor(n)));
  /** Outside of the map it is the nearest tile, so a drag may go over the edge. */
  function tileUnder(at: At): At {
    const [x, y] = camera.groundAt(...at);
    return [keep(x, WIDTH), keep(y, HEIGHT)];
  }

  const ends = $derived.by(() => {
    const { from, at } = aim;
    if (!tool || !at || (!from && isSame(at, built))) return null;
    return reachOf(tool, from ?? at, at);
  });
  const action = $derived(tool && ends && tool.action(...ends));
  // svelte-ignore state_referenced_locally
  const cost = game.look(() => action && { see: "quote", action });
  $effect(() => {
    offer = cost.now;
  });
  const mark = $derived(ends && action && markOf(game.city, ends, action, cost.now));
  const circles = $derived(circlesOf(game.city, chosen, action));
  $effect(() => {
    pending = aim.waits ? { build: () => void build(), cancel: forget } : null;
  });
  // What was drawn with one tool is nothing for the next.
  $effect(() => {
    void tool;
    forget();
  });

  function forget() {
    aim = NOWHERE;
  }
  async function build() {
    const { at, waits } = aim;
    const wanted = action;
    aim = waits ? NOWHERE : { ...NOWHERE, at };
    if (!wanted) return;
    const answer = await game.act(wanted);
    // The pointer may have moved on since.
    if (answer.ok && at && aim.at && isSame(at, aim.at)) built = at;
    ondone(answer, wanted);
  }

  let controls: Controls | undefined = $state.raw();
  $effect(() => {
    controls = new Controls(canvas, camera, {
      hasTool: () => !!tool,
      choose: (at) => {
        if (!renderer) return;
        // From far away or under a layer nothing stands on the map.
        const tall = heat || camera.isFlat ? null : renderer.tallAt(camera, ...at);
        const [x, y] = camera.groundAt(...at);
        chosen = tall ?? (inside(x, y) ? tileAt(Math.floor(x), Math.floor(y)) : null);
      },
      point: (at) => {
        if (aim.waits) return;
        const next = tileUnder(at);
        if (!isSame(next, built)) built = null;
        // The same tile again is no new question.
        if (!isSame(next, aim.at)) aim = { ...NOWHERE, at: next };
      },
      begin: (at) => {
        before = aim;
        const tile = tileUnder(at);
        aim = { from: tile, at: tile, waits: false };
      },
      drag: (at) => {
        const next = tileUnder(at);
        if (aim.from && !isSame(next, aim.at)) aim = { ...aim, at: next };
      },
      drop: (isTouch) => {
        if (isTouch) aim = { ...aim, waits: !!aim.from };
        else if (aim.from) void build();
      },
      cancel: () => (aim = before.waits ? before : NOWHERE),
      wake,
    });
  });

  // ---- Keys and buttons

  const isAbove = $derived(camera.tilt < TILT / 2);
  const zoomIn = () => controls?.zoomBy(ZOOM_STEP);
  const zoomOut = () => controls?.zoomBy(1 / ZOOM_STEP);
  const turnLeft = () => controls?.turnBy(-1);
  const turnRight = () => controls?.turnBy(1);
  function key(event: KeyboardEvent) {
    runKey(event, {
      ...(aim.waits && { build }),
      cancel: () => (aim.from ? forget() : (chosen = null)),
      "zoom-in": zoomIn,
      "zoom-out": zoomOut,
      "turn-left": turnLeft,
      "turn-right": turnRight,
      grid: toggleGrid,
    });
    if (event.metaKey || event.ctrlKey || event.altKey || !isFree(event)) return;
    // Space presses the button that the keyboard is on.
    if (event.code === "Space" && (event.target as Element).closest("button")) return;
    if (controls?.press(event)) event.preventDefault();
  }
  /** After a click on a button the keys are for the map again. */
  function giveKeys(event: MouseEvent) {
    const isClicked = event.detail > 0 && (event.target as Element).closest("button");
    if (isClicked && !document.querySelector("dialog:modal")) canvas.focus({ preventScroll: true });
  }
</script>

<svelte:window
  onkeydown={key}
  onkeyup={(event) => controls?.release(event)}
  onblur={() => controls?.releaseAll()}
  onclick={giveKeys}
/>

<div class="map" bind:clientWidth={camera.width} bind:clientHeight={camera.height}>
  <canvas
    bind:this={canvas}
    class={{ tool }}
    tabindex="0"
    aria-label="Map of {game.city.name}"
    onpointerdown={controls?.down}
    onpointermove={controls?.move}
    onpointerup={controls?.up}
    onpointercancel={controls?.cancel}
    onpointerleave={() => {
      controls?.leave();
      if (!aim.from) forget();
    }}
    onwheel={controls?.wheel}
    oncontextmenu={(event) => event.preventDefault()}
    {@attach listen}
  ></canvas>
  <canvas bind:this={over} class="over" aria-hidden="true"></canvas>
  {#if problem}<p class="panel problem" role="alert">{problem}</p>{/if}
</div>

<button class="button square view" popovertarget="map-view" aria-label="View">
  <Icon name="view" />
</button>
<div id="map-view" class="panel" popover="manual" role="group" aria-label="View">
  <button class="button square" aria-label="Zoom in" title={tooltip("zoom-in")} onclick={zoomIn}>
    <Icon name="plus" />
  </button>
  <button class="button square" aria-label="Zoom out" title={tooltip("zoom-out")} onclick={zoomOut}>
    <Icon name="minus" />
  </button>
  <button
    class="button square"
    aria-label={COMMANDS["turn-left"].label}
    title={tooltip("turn-left")}
    onclick={turnLeft}
  >
    <Icon name="left" />
  </button>
  <button
    class="button square"
    aria-label={COMMANDS["turn-right"].label}
    title={tooltip("turn-right")}
    onclick={turnRight}
  >
    <Icon name="right" />
  </button>
  <button class="button square" aria-label="North up" onclick={() => controls?.faceNorth()}>
    <span class="north" style:rotate="{camera.turn}rad"><Icon name="north" /></span>
  </button>
  <button
    class="button square"
    aria-label="From above"
    aria-pressed={isAbove}
    onclick={() => controls?.tiltTo(isAbove ? TILT : 0)}
  >
    <Icon name="above" />
  </button>
  <button
    class="button square"
    aria-label={COMMANDS.grid.label}
    title={tooltip("grid")}
    aria-pressed={hasGrid}
    onclick={toggleGrid}
  >
    <Icon name="grid" />
  </button>
</div>

<style>
  .map {
    position: absolute;
    inset: 0;
    background: var(--color-bg);
  }
  canvas {
    position: absolute;
    width: 100%;
    height: 100%;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    cursor: grab;
    outline-offset: -3px;
  }
  canvas:active {
    cursor: grabbing;
  }
  canvas.tool {
    cursor: crosshair;
  }
  canvas.over {
    pointer-events: none;
  }
  .problem {
    position: absolute;
    inset: auto var(--space-2) calc(var(--height-dock) + var(--space-2));
  }
  /* Under the two buttons of the game at this side. */
  .view {
    position: absolute;
    right: var(--space-2);
    top: calc(var(--top-controls) + 2 * (var(--size-button) + var(--space-2)));
  }
  #map-view {
    inset: calc(var(--top-controls) + 2 * (var(--size-button) + var(--space-2)))
      calc(var(--size-button) + 2 * var(--space-2)) auto auto;
    margin: 0;
    padding: var(--space-1);
    color: var(--color-text);
  }
  #map-view:popover-open {
    display: grid;
    grid-template-columns: repeat(2, auto);
    gap: var(--space-1);
  }
  .north {
    display: flex;
  }
</style>
