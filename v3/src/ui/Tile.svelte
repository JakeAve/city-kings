<script lang="ts">
  import type { Game } from "../page/game.svelte";
  import { dollars, tileWords, words } from "../page/words";
  import Icon from "./Icon.svelte";

  let { game, tile, onclose }: { game: Game; tile: number; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally
  const seen = game.look(() => ({ see: "tile", tile }));
  const here = $derived(seen.now);
</script>

{#if here}
  <section class="panel col" aria-label="Tile">
    <div class="row between">
      <div>
        <h2>{words(here.is)}</h2>
        <p class="muted">Tile {here.x}, {here.y}</p>
      </div>
      <button class="button square" aria-label="Close" onclick={onclose}>
        <Icon name="close" />
      </button>
    </div>
    {#each tileWords(here) as sentence, n (n)}<p>{sentence}.</p>{/each}
    <ul class="lines">
      <li><span>Brings a month</span><strong>{dollars(here.brings)}</strong></li>
      <li><span>Costs a month</span><strong>{dollars(here.costs)}</strong></li>
    </ul>
  </section>
{/if}

<style>
  section {
    position: absolute;
    inset: auto var(--space-2) calc(var(--height-dock) + var(--space-2));
    max-height: var(--height-sheet);
    overflow-y: auto;
  }
  h2 {
    text-transform: none;
  }
  @media (min-width: 60rem) {
    section {
      inset: var(--top-controls) calc(var(--size-button) + var(--space-4)) auto auto;
      width: var(--width-panel);
    }
  }
</style>
