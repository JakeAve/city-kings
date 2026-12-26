<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import { HEIGHT, WIDTH } from "../balance";
  import type { Game } from "./game.svelte";
  import type { MapState } from "./map.svelte";
  import { drawMini } from "./mini";

  let { game, map }: { game: Game; map: MapState } = $props();

  const dark = new MediaQuery("(prefers-color-scheme: dark)");

  /** The part of the map that is on the screen. */
  const seen = $derived.by(() => {
    const { renderer, view, screen } = map;
    if (!renderer) return "";
    return [
      [0, 0],
      [screen.width, 0],
      [screen.width, screen.height],
      [0, screen.height],
    ]
      .map(([x, y]) => renderer.placeAt(view, x!, y!))
      .map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`)
      .join(" ");
  });

  function go(event: PointerEvent & { currentTarget: Element }) {
    if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId);
    else if (!event.buttons) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    map.goTo(((event.clientX - left) / width) * WIDTH, ((event.clientY - top) / height) * HEIGHT);
  }
</script>

<!-- For the mouse. The keyboard moves the map itself. -->
<div class="panel over" aria-hidden="true" onpointerdown={go} onpointermove={go}>
  <canvas
    {@attach (canvas) => {
      void dark.current;
      void game.theme;
      drawMini(canvas, game.live);
    }}
  ></canvas>
  <svg viewBox="0 0 {WIDTH} {HEIGHT}"><polygon points={seen} /></svg>
</div>

<style>
  div {
    position: relative;
    width: 15rem;
    overflow: hidden;
    line-height: 0;
    cursor: crosshair;
    touch-action: none;
  }

  canvas {
    width: 100%;
    image-rendering: pixelated;
  }

  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  polygon {
    fill: none;
    stroke: var(--color-highlight);
    stroke-width: 2;
    vector-effect: non-scaling-stroke;
  }

  @media (max-height: 48rem) {
    div {
      width: 12rem;
    }
  }
</style>
