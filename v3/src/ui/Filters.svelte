<script module lang="ts">
  import type { LayerName } from "../sim";
  import type { Look } from "../page/host";
  import type { Reason } from "../page/words";

  /** Before a reason, among the names of the map's layers. */
  const WAITS = "waits: ";

  /** What to ask the engine for, to color the map by this. */
  export function layerOf(layer: string): Extract<Look, { see: "layer" | "waits" }> | null {
    if (!layer) return null;
    if (!layer.startsWith(WAITS)) return { see: "layer", name: layer as LayerName };
    return { see: "waits", reason: layer.slice(WAITS.length) as Reason };
  }
</script>

<script lang="ts">
  import { topOf } from "../page/draw";
  import type { Game } from "../page/game.svelte";
  import { LEGENDS, number, reasonWords, words } from "../page/words";
  import Icon from "./Icon.svelte";
  import Supply from "./Supply.svelte";

  let {
    game,
    heat,
    layer = $bindable(),
    onclose,
  }: { game: Game; heat: Float32Array | null; layer: string; onclose: () => void } = $props();

  const FILTERS = [
    "",
    "police",
    "fire",
    "landValue",
    "traffic",
    "pollution",
    "crime",
    "power",
    "water",
  ];
  let isStops = $state(false);

  const reasons = $derived(
    (Object.entries(game.now.heldBack) as [Reason, number][]).sort((a, b) => b[1] - a[1]),
  );
  const name = $derived(
    layer.startsWith(WAITS)
      ? reasonWords(layer.slice(WAITS.length) as Reason)
      : layer
        ? words(layer)
        : "City",
  );
</script>

<section class="panel col" aria-label="Map filters">
  <div class="row between">
    <h3>{isStops ? "What stops growth" : name}</h3>
    <button class="button square" aria-label="Close" onclick={onclose}>
      <Icon name="close" />
    </button>
  </div>
  {#if isStops}
    <ul class="lines stops">
      {#each reasons as [reason, lots] (reason)}
        <li>
          <span class="grow">
            <strong>{reasonWords(reason)}</strong><br />
            <span class="muted">{number(lots)} lots</span>
          </span>
          <button
            class="button"
            aria-pressed={layer === WAITS + reason}
            onclick={() => (layer = WAITS + reason)}
          >
            Show
          </button>
        </li>
      {:else}
        <li>No lots yet.</li>
      {/each}
    </ul>
    <button class="button" onclick={() => (isStops = false)}>Back to filters</button>
  {:else}
    {#if layer === "power" || layer === "water"}
      <Supply {game} kind={layer} />
    {/if}
    {#if heat}
      <div>
        <div class="ramp"></div>
        <div class="row between muted"><span>0</span><span>{number(topOf(heat))}</span></div>
        <p class="muted">{LEGENDS[layer]}</p>
      </div>
    {/if}
    <div class="chips" role="group" aria-label="Map filter">
      {#each FILTERS as each (each)}
        <button class="button" aria-pressed={layer === each} onclick={() => (layer = each)}>
          {each ? words(each) : "City"}
        </button>
      {/each}
    </div>
    <button class="button" onclick={() => (isStops = true)}>What stops growth</button>
  {/if}
</section>

<style>
  section {
    position: absolute;
    inset: auto var(--space-2) calc(var(--height-dock) + var(--space-2));
    max-height: var(--height-sheet);
    z-index: var(--z-sheet);
  }
  .stops {
    overflow-y: auto;
    min-height: 0;
  }
  .ramp {
    height: var(--space-3);
    border-radius: var(--radius-sm);
    background: linear-gradient(90deg, var(--color-layer-none), var(--color-layer-most));
  }
  .chips {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-2);
  }
  .chips .button {
    padding: 0;
  }
  @media (min-width: 60rem) {
    section {
      inset: var(--top-controls) var(--space-2) auto auto;
      width: var(--width-panel);
    }
  }
</style>
