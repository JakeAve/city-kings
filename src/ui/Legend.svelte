<script lang="ts">
  import type { Layer } from "../draw";
  import type { Game } from "./game.svelte";
  import Icon from "./Icon.svelte";
  import { gradientOf } from "./scale";
  import { count, LAYERS } from "./text";

  let { game, layer, hide }: { game: Game; layer: Layer; hide: () => void } = $props();
  const about = $derived(LAYERS[layer]);
</script>

<section class="panel over" aria-label="Map layer">
  <header>
    <h2>{about.name}</h2>
    <button
      type="button"
      class="button small icon ghost"
      aria-label="Hide {about.name.toLowerCase()}"
      onclick={hide}
    >
      <Icon name="close" />
    </button>
  </header>
  {#if layer === "power"}
    <p>
      <span class="swatch dark"></span>
      {about.low}
      <span class="swatch"></span>
      {about.high}
    </p>
    <p>
      The city uses {count(game.live.power.used)} of the {count(game.live.power.made)} units its
      plants make.
    </p>
  {:else}
    <div class="scale"><span style:background={gradientOf(layer)}></span></div>
    <p class="ends">
      <span>{about.low}</span>
      {#if about.middle}<span>{about.middle}</span>{/if}
      <span>{about.high}</span>
    </p>
  {/if}
</section>

<style>
  section {
    box-sizing: border-box;
    width: 17rem;
    padding: 0 var(--space-1) var(--space-2) var(--space-3);
    font-size: var(--text-xs);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: var(--text-sm);
  }

  /* The land shows through the weaker colors here, as it does on the map. */
  .scale {
    margin-right: var(--space-2);
    border-radius: var(--radius-sm);
    background: var(--color-map-land);
    overflow: hidden;
  }

  .scale span {
    display: block;
    height: var(--space-3);
  }

  p {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-1) var(--space-2) 0 0;
  }

  .ends {
    justify-content: space-between;
  }

  .swatch {
    width: var(--space-3);
    height: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--color-map-powered);
  }

  .swatch.dark {
    background: var(--color-map-unpowered);
  }

  .swatch:not(.dark) {
    margin-left: var(--space-3);
  }
</style>
