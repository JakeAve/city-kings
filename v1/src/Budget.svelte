<script lang="ts">
  import { GRANT, MOST_TAX } from "./balance";
  import type { Bill } from "./city";
  import { COMMANDS, runKey, tooltip } from "./commands";
  import type { Game } from "./game.svelte";
  import { change, dollars, total } from "./money";

  let { game }: { game: Game } = $props();

  let dialog = $state<HTMLDialogElement>();
  const show = () => dialog?.showModal();

  const money = $derived(game.money);
  const monthly = $derived(total(money.next));
  /** Whole months until the funds can't cover one, or null while they grow. */
  const left = $derived(
    monthly < 0 && money.funds >= 0 ? Math.floor(money.funds / -monthly) : null,
  );
  const outlook = $derived.by(() => {
    if (left === null || left > 12) return `${change(monthly)} a month`;
    if (!left) return "Runs out this month";
    return `Runs out in ${left} month${left === 1 ? "" : "s"}`;
  });

  const LINES: { line: keyof Bill; label: string }[] = [
    { line: "homes", label: "Taxes from Homes" },
    { line: "shops", label: "Taxes from Shops" },
    { line: "works", label: "Taxes from Works" },
    { line: "grant", label: "Grant" },
    { line: "roads", label: "Road upkeep" },
    { line: "parks", label: "Park upkeep" },
    { line: "power", label: "Power upkeep" },
    { line: "stations", label: "Police and fire upkeep" },
    { line: "building", label: "Building" },
    { line: "letOff", label: "Upkeep let off" },
  ];
  /** Most cities never have any upkeep let off, so that line only shows when there was some. */
  const lines = $derived(
    LINES.filter(({ line }) => line !== "letOff" || money.last?.letOff || money.next.letOff),
  );
</script>

<svelte:window onkeydown={(event) => runKey(event, { budget: show })} />

<button
  type="button"
  class={["funds", money.funds < 0 ? "owes" : left !== null && left <= 12 && "low"]}
  title={tooltip("budget")}
  onclick={show}
>
  <strong>{dollars(money.funds)}</strong>
  <span>{outlook}</span>
</button>

<dialog
  class="panel"
  bind:this={dialog}
  aria-labelledby="budget"
  {@attach () => {
    if (game.ranOut) show();
  }}
>
  <h2 id="budget">{COMMANDS.budget.label}</h2>
  {#if money.funds < 0}
    <p class="error">
      <strong>You owe {dollars(-money.funds)}.</strong>
      You can't pay for anything until you're back above $0. Raise taxes, clear roads, parks, plants
      and stations you don't need, or undo.
    </p>
  {/if}
  <table>
    <thead>
      <tr>
        <td></td>
        <th scope="col">Last month</th>
        <th scope="col">Next month, about</th>
      </tr>
    </thead>
    <tbody>
      {#each lines as { line, label } (line)}
        <tr>
          <th scope="row">{label}</th>
          <td>{money.last ? change(money.last[line]) : "–"}</td>
          <td>{line === "building" ? "–" : change(money.next[line])}</td>
        </tr>
      {/each}
    </tbody>
    <tfoot>
      <tr>
        <th scope="row">Change in funds</th>
        <td>{money.last ? change(total(money.last)) : "–"}</td>
        <td>{change(monthly)}</td>
      </tr>
    </tfoot>
  </table>
  <label>
    Tax rate
    <input
      type="range"
      min="0"
      max={MOST_TAX}
      value={money.tax}
      aria-valuetext="{money.tax}%"
      oninput={(event) => game.setTax(event.currentTarget.valueAsNumber)}
    />
    <output>{money.tax}%</output>
  </label>
  <p class="muted">
    Higher taxes bring in more now, but make Homes, Shops and Works less wanted. Set them too high
    and people start to leave. Every city gets a grant of {dollars(GRANT)} a month.
  </p>
  <div class="actions">
    <button type="button" class="button primary" onclick={() => dialog?.close()}>Done</button>
  </div>
</dialog>

<style>
  .funds {
    display: grid;
    flex: none;
    align-content: center;
    /* Wide enough that the header holds still while the numbers change. */
    min-width: 11rem;
    min-height: 2.75rem;
    padding: 0 var(--space-3);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    background: none;
    color: var(--color-text);
    font: inherit;
    line-height: var(--leading-tight);
    text-align: left;
    cursor: pointer;
  }

  .funds:hover {
    background: var(--color-surface-raised);
  }

  .funds:focus-visible {
    outline: 3px solid var(--color-accent);
    outline-offset: 2px;
  }

  .funds span {
    color: var(--color-text-muted);
    font-size: var(--text-sm);
  }

  .funds.low span {
    color: var(--color-warn);
  }

  .funds.owes :is(strong, span) {
    color: var(--color-danger);
  }

  .funds,
  dialog {
    font-variant-numeric: tabular-nums;
  }

  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }

  table {
    width: 100%;
    margin: var(--space-4) 0;
    border-collapse: collapse;
    font-size: var(--text-sm);
  }

  :is(th, td) {
    padding: var(--space-1) 0;
    font-weight: var(--weight-normal);
    text-align: right;
  }

  th[scope="row"] {
    text-align: left;
  }

  thead th {
    color: var(--color-text-muted);
  }

  tfoot :is(th, td) {
    border-top: var(--border-width) solid var(--color-border);
    font-weight: var(--weight-bold);
  }

  label {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--text-sm);
  }

  input {
    flex: 1;
    min-width: 0;
    accent-color: var(--color-accent);
  }

  output {
    min-width: 2.5rem;
    font-weight: var(--weight-bold);
    text-align: right;
  }
</style>
