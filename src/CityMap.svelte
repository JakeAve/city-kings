<script lang="ts">
  import type { City, Tile } from "./city";
  import { drawMap, mapColors, type Colors } from "./draw";
  import {
    CLOSEST,
    farthest,
    openView,
    reveal,
    settle,
    tileAt,
    zoomAt,
    type Point,
    type Size,
    type View,
  } from "./view";

  let { city }: { city: City } = $props();

  /** The canvas in CSS pixels, and in the screen's own. Null until it has been measured. */
  let screen = $state.raw<(Size & { pixels: Size; density: number }) | null>(null);
  let view = $state.raw<View | null>(null);
  let pointer = $state.raw<Point | null>(null);
  let dragging = $state(false);
  let selected = $state.raw<Tile | null>(null);
  const hover = $derived(view && pointer && !dragging ? tileAt(view, pointer, city) : null);

  function live(canvas: HTMLCanvasElement) {
    let colors = $state.raw<Colors>(mapColors(canvas));
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      if (!width || !height) return;
      const device = entry!.devicePixelContentBoxSize[0]!;
      const pixels = { width: device.inlineSize, height: device.blockSize };
      screen = { width, height, pixels, density: pixels.width / width };
      view = view ? settle(view, city, screen) : openView(city, screen);
    });
    // Counted in the screen's own pixels, so moving to a sharper screen is noticed too.
    observer.observe(canvas, { box: "device-pixel-content-box" });
    const theme = matchMedia("(prefers-color-scheme: dark)");
    const recolor = () => (colors = mapColors(canvas));
    theme.addEventListener("change", recolor);
    $effect(() => {
      if (screen && view) drawMap(canvas, { city, view, ...screen, colors, hover, selected });
    });
    return () => {
      observer.disconnect();
      theme.removeEventListener("change", recolor);
      held.clear();
    };
  }

  function pan(x: number, y: number) {
    if (view && screen) view = settle({ ...view, x: view.x + x, y: view.y + y }, city, screen);
  }

  function zoom(by: number, at?: Point) {
    if (!view || !screen) return;
    view = zoomAt(view, by, at ?? { x: screen.width / 2, y: screen.height / 2 }, city, screen);
  }

  const STEP = 1.25;

  // A trackpad pinch arrives as a wheel with Ctrl held.
  function wheel(event: WheelEvent) {
    event.preventDefault();
    if (!event.ctrlKey && !event.metaKey) return pan(-event.deltaX, -event.deltaY);
    // A mouse wheel moves in far bigger jumps than a pinch, so one notch is capped.
    const by = Math.max(-25, Math.min(25, event.deltaY));
    zoom(Math.exp(-by / 100), { x: event.offsetX, y: event.offsetY });
  }

  /** Where a press began, or where a drag last was. */
  let press: Point | null = null;
  const SLIP = 4;

  function down(event: PointerEvent & { currentTarget: HTMLCanvasElement }) {
    if (event.button > 1) return;
    press = { x: event.offsetX, y: event.offsetY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent) {
    pointer = { x: event.offsetX, y: event.offsetY };
    // A context menu can swallow the button coming up.
    if (!event.buttons) release();
    if (!press) return;
    const [x, y] = [pointer.x - press.x, pointer.y - press.y];
    if (!dragging && Math.hypot(x, y) <= SLIP) return;
    dragging = true;
    press = pointer;
    pan(x, y);
  }

  function up(event: PointerEvent) {
    if (!press || dragging || event.button !== 0 || !view) return;
    selected = tileAt(view, { x: event.offsetX, y: event.offsetY }, city);
  }

  function release() {
    press = null;
    dragging = false;
  }

  const ARROWS: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  };

  function step([cols, rows]: [number, number]) {
    if (!view || !screen) return;
    selected = selected
      ? {
          col: Math.max(0, Math.min(city.width - 1, selected.col + cols)),
          row: Math.max(0, Math.min(city.height - 1, selected.row + rows)),
        }
      : tileAt(view, { x: screen.width / 2, y: screen.height / 2 }, city);
    if (selected) view = reveal(view, selected, city, screen);
  }

  /** Which of WASD are down, by where they are on the keyboard. */
  const held = new Set<string>();
  const GLIDE = { KeyA: [1, 0], KeyD: [-1, 0], KeyW: [0, 1], KeyS: [0, -1] } as Record<
    string,
    [number, number]
  >;
  /** In pixels a millisecond. */
  const SPEED = 0.9;

  let gliding = false;

  function glide(last: number) {
    gliding = true;
    requestAnimationFrame((now) => {
      if (!held.size) return (gliding = false);
      // Coming back to a paused tab shouldn't leap.
      const far = Math.min(50, now - last) * SPEED;
      let [x, y] = [0, 0];
      for (const key of held) {
        x += GLIDE[key]![0] * far;
        y += GLIDE[key]![1] * far;
      }
      pan(x, y);
      glide(now);
    });
  }

  function keydown(event: KeyboardEvent) {
    // Browser shortcuts stay the browser's. A Mac also never says a key came up while Cmd is down.
    if (event.metaKey || event.ctrlKey || event.altKey) return held.clear();
    const arrow = ARROWS[event.key];
    if (arrow) step(arrow);
    else if (GLIDE[event.code]) {
      held.add(event.code);
      if (!gliding) glide(performance.now());
    } else if (event.key === "+" || event.key === "=") zoom(STEP);
    else if (event.key === "-") zoom(1 / STEP);
    else if (event.key === "0") zoom(0);
    else if (event.key === "Escape") selected = null;
    else return;
    event.preventDefault();
  }
</script>

<main class="panel">
  <!-- Without this role a screen reader keeps the arrow keys for itself. -->
  <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
  <canvas
    class={{ dragging }}
    tabindex="0"
    role="application"
    aria-label="City map. Arrow keys select a lot."
    {@attach live}
    onwheel={wheel}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onlostpointercapture={release}
    onpointerleave={() => (pointer = null)}
    onkeydown={keydown}
    onkeyup={(event) => held.delete(event.code)}
    onblur={() => held.clear()}
  ></canvas>

  <div class="zoom">
    <button
      type="button"
      aria-label="Zoom in"
      disabled={!!view && view.scale >= CLOSEST}
      onclick={() => zoom(STEP)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
    </button>
    <button
      type="button"
      aria-label="Zoom out"
      disabled={!!view && !!screen && view.scale <= farthest(city, screen)}
      onclick={() => zoom(1 / STEP)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
    </button>
  </div>

  <div class="lot" role="status">
    {#if selected}
      <div class="panel">
        <strong>Empty land</strong>
        <span>Lot {selected.col + 1} · {selected.row + 1}</span>
      </div>
    {/if}
  </div>
</main>

<style>
  main {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border-radius: calc(var(--radius-lg) - var(--border-width));
  }

  canvas.dragging {
    cursor: grabbing;
  }

  canvas:focus-visible {
    outline: 3px solid var(--color-accent);
    outline-offset: -3px;
  }

  .zoom,
  .lot {
    position: absolute;
    bottom: var(--space-3);
  }

  .zoom {
    left: var(--space-3);
    display: grid;
    gap: var(--space-2);
  }

  button {
    display: grid;
    place-items: center;
    width: 2.75rem;
    height: 2.75rem;
    padding: 0;
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-text);
    cursor: pointer;
  }

  button:hover {
    filter: brightness(1.15);
  }

  button:focus-visible {
    outline: 3px solid var(--color-accent);
    outline-offset: 2px;
  }

  button:disabled {
    opacity: 0.45;
    filter: none;
    cursor: default;
  }

  svg {
    width: 1.25rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }

  .lot {
    right: var(--space-3);
  }

  .lot .panel {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 16rem;
    box-sizing: border-box;
    padding: var(--space-4);
  }

  .lot span {
    color: var(--color-text-muted);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }
</style>
