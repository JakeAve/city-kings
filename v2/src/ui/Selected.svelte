<script lang="ts">
  import { isZone, Tile } from "../sim/city";
  import { why } from "../sim/why";
  import type { Game } from "./game.svelte";
  import Icon from "./Icon.svelte";
  import type { MapState } from "./map.svelte";
  import { count, TILE_NAMES } from "./text";

  let { game, map, tile }: { game: Game; map: MapState; tile: number } = $props();

  const about = $derived.by(() => {
    const city = game.live;
    const what = city.tiles[tile]! as Tile;
    const { reasons, facts } = why(city, tile);
    const level = city.level[city.plot[tile]!]!;
    const lot = [
      ...(isZone(what) ? [level ? `Size ${level} of 4` : "Empty lot"] : []),
      ...(facts.people
        ? [`${count(facts.people)} ${what === Tile.Homes ? "people" : "jobs"}`]
        : []),
    ];
    return {
      name: what === Tile.Empty && city.ground[tile] ? "Water" : TILE_NAMES[what],
      lot: lot.join(", "),
      power: facts.power,
      reasons,
      facts: [
        { name: "Land value", value: facts.value },
        { name: "Pollution", value: facts.pollution },
        { name: "Crime", value: facts.crime },
        { name: "Traffic", value: facts.traffic },
        { name: "Growth", value: facts.growth },
      ],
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
  {#if about.lot || about.power !== null}
    <p>
      {about.lot}{about.lot && about.power !== null ? " · " : ""}
      {#if about.power !== null}
        <span class={about.power ? "muted" : "none"}>{about.power ? "Powered" : "No power"}</span>
      {/if}
    </p>
  {/if}
  {#if about.reasons.length}
    <ul>
      {#each about.reasons as { text, good } (text)}
        <li class={{ bad: !good }}>
          <span class="unseen">{good ? "Good:" : "Bad:"}</span>
          {text}
        </li>
      {/each}
    </ul>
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
    width: 17rem;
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

  ul {
    margin: 0 0 var(--space-2);
    padding: 0 var(--space-2) 0 0;
    list-style: none;
  }

  li {
    position: relative;
    padding-left: var(--space-4);
  }

  li::before {
    content: "+";
    position: absolute;
    left: 0;
    color: var(--color-ok);
    font-weight: var(--weight-bold);
  }

  .bad::before {
    content: "−";
    color: var(--color-danger);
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

  dd::first-letter {
    text-transform: uppercase;
  }
</style>
