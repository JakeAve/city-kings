<script lang="ts">
  import { type Quote, type Tool, withChanges } from "../sim";
  import type { Pending } from "../map/MapView.svelte";
  import type { Game } from "../page/game.svelte";
  import { costs, dollars } from "../page/words";
  import { type Group, GROUPS, type Kind, labelOf, priceOf, toolNamed } from "./catalog";
  import Icon from "./Icon.svelte";
  import Supply from "./Supply.svelte";

  let {
    game,
    offer,
    pending,
    said,
    onpick,
  }: {
    game: Game;
    /** What the tool would cost where the pointer is. */
    offer: Quote | null;
    /** What was drawn with a finger and waits for a yes. */
    pending: Pending | null;
    /** What the last action did. */
    said: string;
    onpick: (tool: Tool | null) => void;
  } = $props();

  let group = $state.raw<Group | null>(null);
  /** Each group remembers the kind and size that were last used in it. See `Kind.from`. */
  let chosen: Record<string, { kind: number; size: number }> = $state({});
  /** The whole group as a list, in place of the tray. */
  let isList = $state(false);

  const rules = $derived(withChanges(game.city.rules));
  const at = $derived((group && chosen[group.id]) || { kind: 0, size: 0 });
  const kind = $derived(group?.kinds[at.kind]);
  /** Where a remembered size is in a kind, or the nearest it has. */
  const indexIn = (of: Kind, size: number) =>
    Math.max(0, Math.min(size - of.from, of.tools.length - 1));
  const toolIn = (of: Kind, size: number) => of.tools[indexIn(of, size)]!;

  function choose(kindAt: number, size: number) {
    chosen[group!.id] = { kind: kindAt, size };
    isList = false;
    onpick(toolNamed(toolIn(group!.kinds[kindAt]!, size)));
  }
  function open(next: Group | null) {
    group = next;
    isList = false;
    if (!next) return onpick(null);
    const { kind, size } = chosen[next.id] ?? { kind: 0, size: 0 };
    onpick(toolNamed(toolIn(next.kinds[kind]!, size)));
  }
  const upkeepWords = (upkeep: number) => (upkeep ? `${dollars(upkeep)} upkeep a month` : "");
</script>

{#snippet price(tool: string)}
  <span class={{ poor: priceOf(rules, tool).price > game.city.funds }}>
    {priceOf(rules, tool).price ? dollars(priceOf(rules, tool).price) : "Free"}
  </span>
{/snippet}

{#if said && !group}<output class="panel said">{said}</output>{/if}

{#if group && kind}
  <section class="panel tray col" aria-label={group.name}>
    <div class="row between">
      <div class="grow">
        <h3>{isList ? group.name : labelOf(kind, indexIn(kind, at.size))}</h3>
        {#if !isList}
          <p class="muted">
            {upkeepWords(priceOf(rules, toolIn(kind, at.size)).upkeep)}
            {#if kind.tools[0] === "station"}
              · on a subway {dollars(rules.transit.subway.station)}
            {/if}
          </p>
        {/if}
      </div>
      <button class="button" aria-expanded={isList} onclick={() => (isList = !isList)}>
        {isList ? "Close" : `All ${group.name.toLowerCase()}`}
      </button>
    </div>
    {#if isList}
      <ul class="lines list">
        {#each group.kinds as each, i (each.name)}
          {#each each.tools as tool, size (tool)}
            <li>
              <button class="entry" onclick={() => choose(i, size + each.from)}>
                <span class="grow">
                  <strong>{labelOf(each, size)}</strong>
                  <span class="muted">{upkeepWords(priceOf(rules, tool).upkeep)}</span>
                </span>
                {@render price(tool)}
              </button>
            </li>
          {/each}
        {/each}
      </ul>
      <p class="muted">Prices in red cost more than the city has.</p>
    {:else}
      {#if group.id === "utilities"}
        <Supply {game} kind="power" />
        <Supply {game} kind="water" />
      {/if}
      <div class="row chips">
        {#each group.kinds as each, i (each.name)}
          <button
            class="button chip"
            aria-pressed={i === at.kind}
            onclick={() => choose(i, at.size)}
          >
            <span>{each.name}</span>
            {@render price(toolIn(each, at.size))}
          </button>
        {/each}
      </div>
      {#if kind.tools.length > 1}
        <div class="row" role="group" aria-label="Size">
          {#each kind.tools as tool, size (tool)}
            <button
              class="button grow"
              aria-pressed={size === indexIn(kind, at.size)}
              onclick={() => choose(at.kind, size + kind.from)}
            >
              {labelOf(kind, size).split(", ")[1]}
            </button>
          {/each}
        </div>
      {/if}
      <output class="muted">{offer ? costs(offer) : said || group.how}</output>
      {#if pending}
        <div class="row">
          <button class="button grow" onclick={pending.cancel}>Cancel</button>
          <button
            class="button primary grow"
            disabled={!offer || (!offer.ok && !offer.asks)}
            onclick={pending.build}
          >
            Build
          </button>
        </div>
      {/if}
    {/if}
  </section>
{/if}

<nav aria-label="Tools">
  <button aria-pressed={!group} onclick={() => open(null)}><Icon name="look" />Look</button>
  {#each GROUPS as each (each.id)}
    <button aria-pressed={group === each} onclick={() => open(each)}>
      <Icon name={each.id} />{each.name}
    </button>
  {/each}
</nav>

<style>
  nav {
    position: absolute;
    inset: auto 0 0;
    height: var(--height-dock);
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    padding: var(--space-1);
    background: var(--color-surface);
    border-top: var(--border-width) solid var(--color-border);
  }
  nav button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    cursor: pointer;
  }
  nav button[aria-pressed="true"] {
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  .tray,
  .said {
    position: absolute;
    inset: auto var(--space-2) calc(var(--height-dock) + var(--space-2));
  }
  .tray {
    max-height: var(--height-sheet);
  }
  .chips {
    overflow-x: auto;
    flex: none;
  }
  .chip {
    flex: none;
    flex-direction: column;
    gap: 0;
    padding: var(--space-2);
  }
  .chip span {
    font-size: var(--text-xs);
  }
  [role="group"] .grow {
    text-transform: capitalize;
  }
  .poor {
    color: var(--color-danger);
  }
  .chip[aria-pressed="true"] .poor {
    color: inherit;
  }
  .list {
    overflow-y: auto;
    min-height: 0;
  }
  .entry {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    padding: var(--space-1) 0;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  .entry .grow {
    display: flex;
    flex-direction: column;
  }
  @media (min-width: 60rem) {
    nav {
      inset: var(--top-controls) auto var(--space-2) var(--space-2);
      width: var(--width-rail);
      height: auto;
      grid-template-columns: none;
      grid-template-rows: repeat(7, minmax(0, var(--height-dock)));
      border: var(--border-width) solid var(--color-border);
      border-radius: var(--radius-lg);
    }
    .tray,
    .said {
      inset: auto auto var(--space-2) calc(var(--width-rail) + var(--space-4));
      width: var(--width-panel);
    }
  }
</style>
