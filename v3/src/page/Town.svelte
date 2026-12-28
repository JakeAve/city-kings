<script lang="ts">
  import {
    type Action,
    type Business,
    type LayerName,
    type Quote,
    type Taxes,
    type Tool,
    toolOf,
    TOOLS,
    WEEKS_A_MONTH,
    withChanges,
  } from "../sim";
  import { topOf } from "./draw";
  import { type Game, SPEEDS, WEEKS_A_YEAR } from "./game.svelte";
  import FareChoice from "./FareChoice.svelte";
  import Budget from "./Budget.svelte";
  import Map from "./Map.svelte";
  import Rules from "./Rules.svelte";
  import Setting from "./Setting.svelte";
  import Tree from "./Tree.svelte";
  import {
    dollars,
    fareWords,
    LEGENDS,
    number,
    outlook,
    type Reason,
    reasonWords,
    signed,
    tileWords,
    undoWords,
    words,
  } from "./words";

  let { game, onleave }: { game: Game; onleave: () => void } = $props();

  /** Before a reason, among the names of the map's layers. */
  const WAITS = "waits: ";

  let tool: Tool | null = $state.raw(null);
  let layer = $state("");
  let chosen: number | null = $state(null);
  let offer: Quote | null = $state.raw(null);
  /** What the last action did, or why not. */
  let said = $state("");
  let isReportOpen = $state(true);

  let aside: HTMLElement;
  // What a tile says is at the top, and "Show" may be far below.
  $effect(() => {
    if (chosen !== null) aside.scrollTop = 0;
  });

  const city = $derived(game.city);
  const now = $derived(game.now);
  // svelte-ignore state_referenced_locally
  const seen = {
    tile: game.look(() => (chosen === null ? null : { see: "tile", tile: chosen })),
    // The layer before stays on the map until the next one is there.
    heat: game.look<"layer" | "waits">(() => {
      if (!layer) return null;
      if (!layer.startsWith(WAITS)) return { see: "layer", name: layer as LayerName };
      return { see: "waits", reason: layer.slice(WAITS.length) as Reason };
    }, true),
    undo: game.look(() => ({ see: "quote", action: { do: "undo" } })),
  };
  const tile = $derived(seen.tile.now);
  const heat = $derived(seen.heat.now);
  const reasons = $derived.by(() => {
    // The one on the map stays in the list when its last lot is gone.
    const shown = layer.startsWith(WAITS) ? { [layer.slice(WAITS.length)]: 0 } : {};
    const all = Object.entries({ ...shown, ...now.heldBack }) as [Reason, number][];
    return all.sort((a, b) => b[1] - a[1]);
  });

  const date = $derived.by(() => {
    const year = Math.floor(city.week / WEEKS_A_YEAR) + 1;
    const month = Math.floor((city.week % WEEKS_A_YEAR) / WEEKS_A_MONTH) + 1;
    return `Year ${year}, month ${month}, week ${(city.week % WEEKS_A_MONTH) + 1}`;
  });
  const reach = $derived(withChanges(city.rules).roads.reach);
  const costs = ({ ok, price, upkeep, why, fits, net, serves, riders, asks, undoes }: Quote) => {
    if (ok && riders) return fareWords(riders);
    if (ok && net !== undefined)
      return `The city then has ${signed(net)} a month, before anybody moves`;
    const now = price < 0 ? `${dollars(-price)} back` : `${dollars(price)} now`;
    const main = ok || asks ? `${now}, ${signed(upkeep)} upkeep a month` : why;
    const near =
      serves && `In reach of ${number(serves.people)} people and ${number(serves.jobs)} jobs`;
    return [undoes && undoWords(undoes), main, fits, near].filter(Boolean).join(". ");
  };
  /** What waits until the player has chosen the fare. */
  let waiting: Action | null = $state.raw(null);
  async function chooseFare(fare: Action | null) {
    const action = waiting;
    waiting = null;
    if (fare && action && (await game.act(fare)).ok) done(await game.act(action), nameOf(action));
    else said = "Nothing was built.";
  }
  function built(answer: Quote, action: Action) {
    if (answer.asks) waiting = action;
    else done(answer, nameOf(action));
  }
  /** By the action, because the player may have taken another tool since. */
  const nameOf = (action: Action) => words(toolOf(action)?.name ?? action.do);
  const doing = $derived.by(() => (tool ? words(tool.name) : ""));
  function done(answer: Quote, what: string) {
    const { ok, price, upkeep, net } = answer;
    const isFree = !price && !upkeep && net === undefined && !answer.undoes;
    said = `${ok ? "Done" : "Not done"}: ${what}. ${ok && isFree ? "" : `${costs(answer)}.`}`;
  }
  function choose(next: Tool | null) {
    tool = next;
    said = "";
  }

  /** The pointer or the keyboard is at the button, so say what it would do. */
  let isAtUndo = $state(false);
  const undoOffer = $derived(seen.undo.now ? costs(seen.undo.now) : "");
  const undo = async () => done(await game.act({ do: "undo" }), "Undo");
  function key(event: KeyboardEvent) {
    const isUndo = (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey;
    if (!isUndo || event.key.toLowerCase() !== "z") return;
    // A box has its own undo.
    if ((event.target as Element).closest?.("input, textarea, select")) return;
    event.preventDefault();
    if (!event.repeat) void undo();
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
<svelte:document
  onvisibilitychange={() => {
    game.sleep(document.hidden);
    if (document.hidden) void game.save();
  }}
/>

{#snippet setting(name: string, value: number, action: (n: number) => Action, step: string)}
  <Setting
    {game}
    {name}
    {value}
    {step}
    {action}
    say={costs}
    ondone={(answer) => done(answer, name)}
  />
{/snippet}

{#if waiting}<FareChoice onchoose={chooseFare} />{/if}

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
  {#if game.stopped}
    <p class="problem" role="alert">The simulation stopped. {game.stopped}</p>
  {/if}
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
    <button aria-pressed={!tool} onclick={() => choose(null)}>Look</button>
    <button
      title="{undoOffer}. Cmd+Z or Ctrl+Z"
      onclick={undo}
      onpointerenter={() => (isAtUndo = true)}
      onpointerleave={() => (isAtUndo = false)}
      onfocus={() => (isAtUndo = true)}
      onblur={() => (isAtUndo = false)}
    >
      Undo
    </button>
    {#each TOOLS as each (each.name)}
      <button aria-pressed={tool === each} onclick={() => choose(each)}>{words(each.name)}</button>
    {/each}
  </nav>

  <main>
    <Map {game} {tool} {heat} bind:chosen bind:offer ondone={built} />
    <!-- Below the map, so that its length never moves the map during a drag. -->
    <p class="status">
      <label>
        Map
        <select bind:value={layer}>
          <option value="">City</option>
          {#each game.layers as name (name)}<option value={name}>{words(name)}</option>{/each}
          {#each reasons as [reason, lots] (reason)}
            <option value={WAITS + reason}>Lots: {reasonWords(reason)}, {number(lots)}</option>
          {/each}
        </select>
      </label>
      {#if heat}Pale is 0, dark is {number(topOf(heat))}. {LEGENDS[layer]}{/if}
      <output>
        {#if isAtUndo}
          Undo: {undoOffer}.
        {:else if tool}
          {doing}:
          {offer
            ? costs(offer)
            : "point at the map. Drag with the right mouse button to move it, scroll to zoom"}.
        {:else if !now.people}
          Start with a paved road, and mark land for homes, Shops and Works within {reach} tiles of
          it. They need each other. To grow bigger they need a power plant and water, also next to a
          paved road.
        {:else}
          Click a tile to read about it. Drag to move the map, scroll to zoom.
        {/if}
        {#if said}<br />{said}{/if}
      </output>
    </p>
  </main>

  <aside bind:this={aside}>
    {#if tile}
      <details open>
        <summary>Tile {tile.x}, {tile.y}</summary>
        {#each tileWords(tile) as sentence, n (n)}<p>{sentence}.</p>{/each}
        <Tree value={tile} />
      </details>
    {/if}
    <details open>
      <summary>Taxes, fare and prices</summary>
      {#each Object.entries(city.taxes) as [key, rate] (key)}
        {@render setting(
          key in now.incomes ? `Tax on homes, ${key} income, %` : `Tax on ${words(key)}, %`,
          rate,
          (n) => ({ do: "taxes", rates: { [key as keyof Taxes]: n } }),
          "0.5",
        )}
      {/each}
      {#if city.fare === null}
        <p>Fare: the city asks when you build its first stop.</p>
      {:else}
        {@render setting(
          "Fare, $ a year for 1,000 riders a day",
          city.fare,
          (dollars) => ({ do: "fare", dollars }),
          "5",
        )}
      {/if}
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
            {reasonWords(reason)}: {number(lots)} lots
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
      <Rules {game} ondone={(answer) => done(answer, "Rules")} />
    </details>
  </aside>
</div>
