<script lang="ts">
  import { type BudgetLine, type Taxes, tileAt } from "../sim";
  import type { Game } from "../page/game.svelte";
  import { costs, dollars, number, signed, words } from "../page/words";
  import Icon from "./Icon.svelte";

  let {
    game,
    onshow,
    onclose,
  }: { game: Game; onshow: (tile: number) => void; onclose: () => void } = $props();

  /** So many things of a line are listed. */
  const MOST = 20;
  /** A press of a button changes a tax by this many percent, and the fare by so many dollars. */
  const [TAX_STEP, FARE_STEP] = [0.5, 5];

  const budget = $derived(game.now.budget);
  const lines = $derived(Object.entries(budget.costs).filter(([, sum]) => sum));
  let open: BudgetLine | null = $state(null);
  /** Taxes and a fare that the player hasn't agreed to yet. */
  let rates: Partial<Taxes> = $state({});
  let fare: number | null = $state(null);
  const isTaxed = $derived(Object.keys(rates).length > 0);

  // svelte-ignore state_referenced_locally
  const seen = {
    things: game.look(() => open && { see: "opened", side: "costs", line: open }),
    taxes: game.look(() =>
      Object.keys(rates).length
        ? { see: "quote", action: { do: "taxes", rates: { ...rates } } }
        : null,
    ),
    fare: game.look(() =>
      fare === null ? null : { see: "quote", action: { do: "fare", dollars: fare } },
    ),
  };
  const things = $derived(seen.things.now ?? []);

  const nameOf = (key: string) => (key in game.now.incomes ? `Homes, ${key} income` : words(key));
  function change(key: keyof Taxes, by: number) {
    const rate = Math.max(0, (rates[key] ?? game.city.taxes[key]) + by);
    if (rate === game.city.taxes[key]) delete rates[key];
    else rates[key] = rate;
  }
  async function agreeTaxes() {
    const action = { do: "taxes", rates: $state.snapshot(rates) } as const;
    rates = {};
    await game.act(action);
  }
  async function agreeFare() {
    const action = { do: "fare", dollars: fare! } as const;
    fare = null;
    await game.act(action);
  }
</script>

{#snippet stepper(name: string, value: string, less: () => void, more: () => void)}
  <button class="button square" aria-label="Lower: {name}" onclick={less}>−</button>
  <strong class="rate">{value}</strong>
  <button class="button square" aria-label="Raise: {name}" onclick={more}>+</button>
{/snippet}

<dialog aria-label="Budget" {@attach (dialog) => dialog.showModal()} {onclose}>
  <div class="row between">
    <h2>Budget</h2>
    <button class="button square" aria-label="Close" onclick={onclose}>
      <Icon name="close" />
    </button>
  </div>
  <div class="row totals">
    <p><strong>{signed(budget.net)}</strong><br /><span class="muted">a month</span></p>
    <p><strong>{dollars(game.city.funds)}</strong><br /><span class="muted">in the bank</span></p>
  </div>

  <h3>Taxes</h3>
  <ul class="lines">
    {#each Object.keys(game.city.taxes) as key (key)}
      <li>
        <span class="grow">{nameOf(key)}</span>
        {@render stepper(
          nameOf(key),
          `${number(rates[key as keyof Taxes] ?? game.city.taxes[key as keyof Taxes])}%`,
          () => change(key as keyof Taxes, -TAX_STEP),
          () => change(key as keyof Taxes, TAX_STEP),
        )}
      </li>
    {/each}
  </ul>
  {#if isTaxed}
    <p role="status">{seen.taxes.now ? costs(seen.taxes.now) : "One moment"}.</p>
    <div class="row">
      <button class="button grow" onclick={() => (rates = {})}>Cancel</button>
      <button class="button primary grow" disabled={!seen.taxes.now?.ok} onclick={agreeTaxes}>
        Agree
      </button>
    </div>
  {/if}

  <h3>Costs a month</h3>
  <ul class="lines">
    {#each lines as [name, sum] (name)}
      <li>
        <button
          class="button"
          aria-expanded={open === name}
          onclick={() => (open = open === name ? null : (name as BudgetLine))}
        >
          {words(name)}
        </button>
        <strong>{dollars(sum)}</strong>
        {#if open === name}
          <ul class="lines things">
            {#each things.slice(0, MOST) as thing, n (n)}
              <li>
                <span class="grow muted">{words(thing.name)}, {thing.x}, {thing.y}</span>
                {dollars(thing.dollars)}
                <button class="button" onclick={() => onshow(tileAt(thing.x, thing.y))}>
                  Show
                </button>
              </li>
            {/each}
            {#if things.length > MOST}<li>and {number(things.length - MOST)} more</li>{/if}
          </ul>
        {/if}
      </li>
    {:else}
      <li>Nothing yet.</li>
    {/each}
  </ul>

  <h3>Fare</h3>
  {#if game.city.fare === null}
    <p>No stop yet. The city asks when you build its first one.</p>
  {:else}
    <ul class="lines">
      <li>
        <span class="grow">A year for 1,000 riders a day</span>
        {@render stepper(
          "Fare",
          dollars(fare ?? game.city.fare),
          () => (fare = Math.max(0, (fare ?? game.city.fare!) - FARE_STEP)),
          () => (fare = (fare ?? game.city.fare!) + FARE_STEP),
        )}
      </li>
    </ul>
    {#if fare !== null && fare !== game.city.fare}
      <p role="status">{seen.fare.now ? costs(seen.fare.now) : "One moment"}.</p>
      <div class="row">
        <button class="button grow" onclick={() => (fare = null)}>Cancel</button>
        <button class="button primary grow" disabled={!seen.fare.now?.ok} onclick={agreeFare}>
          Agree
        </button>
      </div>
    {/if}
  {/if}
</dialog>

<style>
  dialog {
    width: 100%;
    height: 100%;
    max-height: 100%;
  }
  h3 {
    margin-top: var(--space-4);
  }
  .totals {
    gap: var(--space-5);
    margin-top: var(--space-3);
  }
  .totals strong {
    font-size: var(--size-money);
  }
  .rate {
    min-width: var(--size-button);
    text-align: center;
  }
  .things {
    width: 100%;
    padding-left: var(--space-3);
  }
</style>
