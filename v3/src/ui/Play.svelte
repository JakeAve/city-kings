<script lang="ts">
  import { tick } from "svelte";
  import { type Action, type Quote, toolOf, type Tool, WEEKS_A_MONTH } from "../sim";
  import FareChoice from "../page/FareChoice.svelte";
  import { type Game, SPEEDS, WEEKS_A_YEAR } from "../page/game.svelte";
  import Map from "../page/Map.svelte";
  import { costs, dollars, number, signed } from "../page/words";
  import Budget from "./Budget.svelte";
  import { toolLabel } from "./catalog";
  import Filters, { layerOf } from "./Filters.svelte";
  import Icon from "./Icon.svelte";
  import Tile from "./Tile.svelte";
  import Tools from "./Tools.svelte";

  let { game, onleave }: { game: Game; onleave: () => void } = $props();

  let tool: Tool | null = $state.raw(null);
  let layer = $state("");
  let chosen: number | null = $state(null);
  let offer: Quote | null = $state.raw(null);
  /** What the last action did, or why not. */
  let said = $state("");
  let sheet: "filters" | "budget" | null = $state(null);
  let menu: HTMLDivElement;

  const city = $derived(game.city);
  const now = $derived(game.now);
  // svelte-ignore state_referenced_locally
  const seen = {
    // The layer before stays on the map until the next one is there.
    heat: game.look<"layer" | "waits">(() => layerOf(layer), true),
    undo: game.look(() => ({ see: "quote", action: { do: "undo" } })),
  };
  const date = $derived(
    `Year ${Math.floor(city.week / WEEKS_A_YEAR) + 1}, month ${Math.floor((city.week % WEEKS_A_YEAR) / WEEKS_A_MONTH) + 1}`,
  );
  const saved = $derived(
    game.isDirty ? (game.file ? "Not saved yet" : "Not saved: use Download") : "Saved",
  );

  function done(answer: Quote, action: Action) {
    const what = action.do === "undo" ? "Undo" : toolLabel(toolOf(action)?.name ?? action.do);
    said = `${answer.ok ? "Done" : "Not done"}: ${what}. ${costs(answer)}.`;
  }
  /** What waits until the player has chosen the fare. */
  let waiting: Action | null = $state.raw(null);
  function built(answer: Quote, action: Action) {
    if (answer.asks) waiting = action;
    else done(answer, action);
  }
  async function chooseFare(fare: Action | null) {
    const action = waiting;
    waiting = null;
    if (fare && action && (await game.act(fare)).ok) done(await game.act(action), action);
    else said = "Nothing was built.";
  }
  const undo = async () => done(await game.act({ do: "undo" }), { do: "undo" });
  function key(event: KeyboardEvent) {
    const isUndo = (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey;
    if (!isUndo || event.key.toLowerCase() !== "z") return;
    // What a dialog covers is left alone.
    if (document.querySelector("dialog:modal")) return;
    // A box has its own undo.
    if ((event.target as Element).closest?.("input, textarea, select")) return;
    event.preventDefault();
    if (!event.repeat) void undo();
  }
  function pick(next: Tool | null) {
    tool = next;
    said = "";
    chosen = null;
    sheet = null;
  }
  /** A tile is looked at on the map, so what covers it goes. */
  async function show(tile: number) {
    sheet = null;
    chosen = null;
    await tick();
    chosen = tile;
  }

  async function leave() {
    menu.hidePopover();
    if (await game.close(false)) return onleave();
    if (!confirm("The latest changes aren't saved. Leave the city anyway?")) return;
    await game.close(true);
    onleave();
  }
</script>

<svelte:window
  onkeydown={key}
  onbeforeunload={(event) => {
    if (!game.isDirty) return;
    void game.save();
    event.preventDefault();
  }}
/>
<svelte:document
  onvisibilitychange={() => {
    game.sleep(document.hidden);
    if (document.hidden) void game.save();
  }}
/>

{#if waiting}<FareChoice onchoose={chooseFare} />{/if}

<main>
  <Map {game} {tool} heat={seen.heat.now} bind:chosen bind:offer ondone={built} />

  <header class="col">
    <div class="panel row">
      <button class="button square" popovertarget="city-menu" aria-label="City menu">
        <Icon name="menu" />
      </button>
      <div class="grow">
        <h1>{city.name}</h1>
        <p class="muted">{date} · {saved}</p>
      </div>
      <button class="button money" onclick={() => (sheet = "budget")}>
        <span>{dollars(city.funds)}</span>
        <small class={{ down: now.budget.net < 0 }}>{signed(now.budget.net)} a month</small>
      </button>
    </div>
    <div class="row between">
      <p class="panel people"><strong>{number(now.people)}</strong> people</p>
      <div class="panel row speeds" role="group" aria-label="Speed, weeks a second">
        {#each SPEEDS as speed (speed)}
          <button
            class="button square"
            aria-pressed={game.speed === speed}
            aria-label={speed ? `${speed} weeks a second` : "Pause"}
            onclick={() => game.run(speed)}
          >
            {#if speed}{speed}{:else}<Icon name="pause" />{/if}
          </button>
        {/each}
      </div>
    </div>
    {#if game.stopped}
      <p class="panel problem" role="alert">The simulation stopped. {game.stopped}</p>
    {/if}
    {#if game.problem}
      <div class="panel col" role="alert">
        <p class="problem">Couldn't save{game.file ? ` to ${game.file}` : ""}. {game.problem}</p>
        {#if game.file}
          <div class="row">
            <button class="button" onclick={() => void game.retry()}>Try again</button>
            <button class="button" onclick={() => void game.saveAsNew()}>Save as a new file</button>
          </div>
        {/if}
      </div>
    {/if}
  </header>

  <div id="city-menu" class="panel col" popover bind:this={menu}>
    <button class="button" onclick={leave}>All cities</button>
    <button class="button" onclick={() => void game.download()}>Download</button>
  </div>

  <div class="actions col">
    <button
      class="button square"
      aria-label="Map filters"
      aria-pressed={sheet === "filters" || !!layer}
      onclick={() => (sheet = sheet === "filters" ? null : "filters")}
    >
      <Icon name="layers" />
    </button>
    <button
      class="button square"
      aria-label="Undo"
      title="{seen.undo.now ? `${costs(seen.undo.now)}. ` : ''}Cmd+Z or Ctrl+Z"
      onclick={undo}
    >
      <Icon name="undo" />
    </button>
  </div>

  {#if sheet === "filters"}
    <Filters {game} heat={seen.heat.now} bind:layer onclose={() => (sheet = null)} />
  {:else if chosen !== null && !tool}
    <Tile {game} tile={chosen} onclose={() => (chosen = null)} />
  {/if}

  <Tools {game} {offer} {said} onpick={pick} />

  {#if sheet === "budget"}
    <Budget {game} onshow={show} onclose={() => (sheet = null)} />
  {/if}
</main>

<style>
  main {
    position: fixed;
    inset: 0;
    overflow: hidden;
  }
  header {
    position: absolute;
    inset: var(--space-2) var(--space-2) auto;
    pointer-events: none;
  }
  header > :global(*) {
    pointer-events: auto;
  }
  header .panel {
    padding: var(--space-1);
  }
  header > .row {
    pointer-events: none;
  }
  header > .row > * {
    pointer-events: auto;
  }
  h1 {
    font-size: var(--text-base);
    text-transform: none;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .money {
    flex-direction: column;
    align-items: flex-end;
    gap: 0;
    line-height: var(--leading-tight);
    border: 0;
    background: var(--color-surface-raised);
  }
  .money span {
    font-size: var(--text-lg);
  }
  small {
    color: var(--color-ok);
  }
  small.down {
    color: var(--color-danger);
  }
  header .people {
    padding: var(--space-2) var(--space-3);
  }
  .speeds {
    gap: var(--space-1);
  }
  .speeds .button {
    border: 0;
  }
  #city-menu {
    inset: var(--size-button) auto auto var(--space-2);
    margin: var(--space-5) 0 0;
    color: var(--color-text);
  }
  #city-menu:not(:popover-open) {
    display: none;
  }
  .actions {
    position: absolute;
    right: var(--space-2);
    /* Above the tray of tools and its price. */
    top: var(--top-controls);
  }
</style>
