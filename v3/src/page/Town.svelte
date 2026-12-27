<script lang="ts">
  import {
    type Action,
    type Business,
    explain,
    heldBack,
    layers,
    type Quote,
    quote,
    report,
    type Taxes,
    type Tool,
    TOOLS,
    WEEKS_A_MONTH,
  } from "../sim";
  import { topOf } from "./draw";
  import { type Game, SPEEDS, WEEKS_A_YEAR } from "./game.svelte";
  import Budget from "./Budget.svelte";
  import Map from "./Map.svelte";
  import Rules from "./Rules.svelte";
  import Tree from "./Tree.svelte";
  import { dollars, number, outlook, signed, words } from "./words";

  let { game, onleave }: { game: Game; onleave: () => void } = $props();

  type Reason = Parameters<typeof heldBack>[1];
  /** Before a reason, among the names of the map's layers. */
  const WAITS = "waits: ";

  let tool: Tool | null = $state.raw(null);
  let layer = $state("");
  let chosen: number | null = $state(null);
  let offer: Quote | null = $state.raw(null);
  /** What the last action did, or why not. */
  let said = $state("");
  let isReportOpen = $state(true);

  // The city changes in place, so everything that reads it reads the turn first.
  const city = $derived((void game.turn, { ...game.city }));
  const now = $derived((void game.turn, report(game.city)));
  const tile = $derived((void game.turn, chosen === null ? null : explain(game.city, chosen)));
  const reasons = $derived(
    Object.entries(now.heldBack).sort((a, b) => b[1] - a[1]) as [Reason, number][],
  );
  const heat = $derived.by(() => {
    void game.turn;
    if (layer.startsWith(WAITS)) return heldBack(game.city, layer.slice(WAITS.length) as Reason);
    return layer ? layers(game.city)[layer]! : null;
  });
  // Which layers there are never changes.
  const names = $derived(Object.keys(layers(game.city)));

  const date = $derived.by(() => {
    const year = Math.floor(city.week / WEEKS_A_YEAR) + 1;
    const month = Math.floor((city.week % WEEKS_A_YEAR) / WEEKS_A_MONTH) + 1;
    return `Year ${year}, month ${month}, week ${(city.week % WEEKS_A_MONTH) + 1}`;
  });
  const costs = ({ ok, price, upkeep, why, fits, net }: Quote) => {
    if (ok && net !== undefined) return `the city then has ${signed(net)} a month`;
    const now = price < 0 ? `${dollars(-price)} back` : `${dollars(price)} now`;
    const main = ok ? `${now}, ${signed(upkeep)} upkeep a month` : why;
    return [main, fits].filter(Boolean).join(". ");
  };
  const done = (answer: Quote) =>
    void (said = answer.ok ? `Done: ${costs(answer)}` : `Not done. ${costs(answer)}`);

  const undo = () => done(game.act({ do: "undo" }));
  function key(event: KeyboardEvent) {
    const isUndo = (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey;
    if (!isUndo || event.key.toLowerCase() !== "z") return;
    // A box has its own undo.
    if ((event.target as Element).closest?.("input, textarea, select")) return;
    event.preventDefault();
    if (!event.repeat) undo();
  }

  /** The number a player is typing for a tax, fare or price, and what it would do. */
  let trial: { name: string; n: number; action: Action } | null = $state.raw(null);
  const outcome = $derived.by(() => {
    void game.turn;
    return trial && quote(game.city, trial.action);
  });
  function agree(event: SubmitEvent) {
    event.preventDefault();
    if (!trial) return;
    const answer = game.act(trial.action);
    done(answer);
    if (answer.ok) trial = null;
  }
  async function leave() {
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
<svelte:document onvisibilitychange={() => document.hidden && void game.save()} />

{#snippet setting(name: string, value: number, action: (n: number) => Action, step: string)}
  <form onsubmit={agree}>
    <label>
      {name}
      <input
        type="number"
        min="0"
        {step}
        value={trial?.name === name ? trial.n : value}
        oninput={({ currentTarget: { valueAsNumber: n } }) =>
          (trial = n === value ? null : { name, n, action: action(n) })
        }
      />
    </label>
    {#if trial?.name === name && outcome}
      <output>{costs(outcome)}</output>
      <button disabled={!outcome.ok}>Agree</button>
      <button type="button" onclick={() => (trial = null)}>Cancel</button>
    {/if}
  </form>
{/snippet}

<div class="town">
  <header>
    <button onclick={leave}>All cities</button>
    <h1>{city.name}</h1>
    <span>{date}</span>
    <strong>{dollars(city.funds)}</strong>
    <span>{outlook(city.funds, now.budget.net, now.monthsLeft)}</span>
    <span>{number(now.people)} people</span>
    <span>
      {#each SPEEDS as speed (speed)}
        <button aria-pressed={game.speed === speed} onclick={() => game.run(speed)}>
          {speed ? `${speed}/s` : "Pause"}
        </button>
      {/each}
      <button onclick={() => game.pass(1)}>One week</button>
      <button onclick={() => game.pass(WEEKS_A_YEAR)}>Grow a year</button>
      {#if game.owed >= 1 && !game.speed}{Math.floor(game.owed)} weeks to go{/if}
    </span>
    <span class="save">
      {#if !game.file}
        {game.isDirty ? "Not saved: use Download" : "Saved"}
      {:else if game.isDirty}
        {game.file}: changes not saved yet
      {:else}
        {game.file}: saved{#if game.savedAt}{" "}at {game.savedAt.toLocaleTimeString()}{/if}
      {/if}
      <button onclick={() => game.download()}>Download</button>
    </span>
  </header>
  {#if game.problem}
    <p class="problem" role="alert">
      Couldn't save{game.file ? ` to ${game.file}` : ""}. {game.problem}
      {#if game.file}
        <button onclick={() => void game.retry()}>Try again</button>
        <button onclick={() => void game.saveAsNew()}>Save as a new file</button>
      {/if}
    </p>
  {/if}

  <nav aria-label="Tools">
    <button aria-pressed={!tool} onclick={() => (tool = null)}>Look</button>
    <button title="Cmd+Z or Ctrl+Z" onclick={undo}>Undo</button>
    {#each TOOLS as each (each.name)}
      <button aria-pressed={tool === each} onclick={() => (tool = each)}>{each.name}</button>
    {/each}
  </nav>

  <main>
    <Map {game} {tool} {heat} bind:chosen bind:offer ondone={done} />
    <!-- Below the map, so that its length never moves the map during a drag. -->
    <p class="status">
      <label>
        Map
        <select bind:value={layer}>
          <option value="">City</option>
          {#each names as name (name)}<option value={name}>{words(name)}</option>{/each}
          {#each reasons as [reason, lots] (reason)}
            <option value={WAITS + reason}>Lots: {words(reason)}, {number(lots)}</option>
          {/each}
        </select>
      </label>
      {#if heat}Pale is 0, dark is {number(topOf(heat))}.{/if}
      <output>
        {#if tool}
          {tool.name}: {offer ? costs(offer) : "point at the map"}.
        {:else}
          Click a tile to read about it. Drag to move the map, scroll to zoom.
        {/if}
        {said}
      </output>
    </p>
  </main>

  <aside>
    {#if tile}
      <details open>
        <summary>Tile {tile.x}, {tile.y}</summary>
        <Tree value={tile} />
      </details>
    {/if}
    <details open>
      <summary>Taxes, fare and prices</summary>
      {#each Object.entries(city.taxes) as [key, rate] (key)}
        {@render setting(
          `${words(key)}, %`,
          rate,
          (n) => ({ do: "taxes", rates: { [key as keyof Taxes]: n } }),
          "0.5",
        )}
      {/each}
      {@render setting("Fare, $", city.fare, (dollars) => ({ do: "fare", dollars }), "5")}
      {#each Object.entries(city.prices) as [key, share] (key)}
        {@render setting(
          `${words(key)} price, 0 to 1`,
          share,
          (n) => ({ do: "price", business: key as Business, share: n }),
          "0.05",
        )}
      {/each}
    </details>
    <Budget {game} budget={now.budget} bind:chosen />
    <details>
      <summary>What stops lots from growing</summary>
      <ul>
        {#each reasons as [reason, lots] (reason)}
          <li>
            {words(reason)}: {number(lots)} lots
            <button onclick={() => (layer = WAITS + reason)}>Show</button>
          </li>
        {/each}
      </ul>
    </details>
    <details bind:open={isReportOpen}>
      <summary>Report</summary>
      {#if isReportOpen}<Tree value={now} />{/if}
    </details>
    <details>
      <summary>Rules of this city</summary>
      <Rules {game} ondone={done} />
    </details>
  </aside>
</div>
