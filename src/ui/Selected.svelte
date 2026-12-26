<script lang="ts">
  import { conducts, isZone, readField, xOf, yOf, type FieldName, type Tile } from "../sim/city";
  import type { Game } from "./game.svelte";
  import Icon from "./Icon.svelte";
  import type { MapState } from "./map.svelte";
  import { grade, GRADES, LAYERS, TILE_NAMES } from "./text";

  let { game, map, tile }: { game: Game; map: MapState; tile: number } = $props();

  // Why it is or isn't growing goes under these facts, once the simulation can say.
  const about = $derived.by(() => {
    const city = game.live;
    const what = city.tiles[tile]! as Tile;
    const first = city.plot[tile]!;
    const facts = (Object.keys(GRADES) as FieldName[]).map((field) => ({
      name: LAYERS[field].name,
      value: grade(readField(city.fields[field], xOf(tile), yOf(tile)), GRADES[field]!),
    }));
    return {
      name: what === 0 && city.ground[tile] ? "Water" : TILE_NAMES[what],
      size: !isZone(what) ? "" : city.level[first] ? `Size ${city.level[first]} of 4` : "Empty lot",
      power: conducts(what) ? (city.powered[first] ? "Powered" : "No power") : "",
      facts,
    };
  });
</script>

<section class="panel over" aria-label="Selected place">
  <header>
    <h2>{about.name}</h2>
    <button
      type="button"
      class="button small icon ghost"
      aria-label="Close"
      onclick={() => (map.selected = null)}
    >
      <Icon name="close" />
    </button>
  </header>
  {#if about.size || about.power}
    <p>
      {about.size}{about.size && about.power ? " · " : ""}
      {#if about.power}
        <span class={about.power === "No power" ? "none" : "muted"}>{about.power}</span>
      {/if}
    </p>
  {/if}
  <dl>
    {#each about.facts as { name, value } (name)}
      <dt class="muted">{name}</dt>
      <dd>{value}</dd>
    {/each}
  </dl>
</section>

<style>
  section {
    box-sizing: border-box;
    width: 15rem;
    padding: var(--space-2) var(--space-2) var(--space-3) var(--space-4);
    font-size: var(--text-sm);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: var(--text-base);
  }

  p {
    margin: 0 0 var(--space-1);
  }

  .none {
    color: var(--color-warn);
    font-weight: var(--weight-bold);
  }

  dl {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: var(--space-1) var(--space-3);
    margin: 0;
    padding-right: var(--space-2);
  }

  dd {
    margin: 0;
  }
</style>
