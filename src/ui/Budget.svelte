<script lang="ts">
  import { MAX_TAX } from "../balance";
  import type { Budget, Service } from "../sim/city";
  import { forecast } from "../sim/money";
  import type { Game } from "./game.svelte";
  import Switch from "./Switch.svelte";
  import { change, dollars } from "./text";

  let { game }: { game: Game } = $props();

  // The city waits while any dialog is open.
  let dialog = $state<HTMLDialogElement>();
  let open = $state(false);
  export function show() {
    open = true;
    dialog?.showModal();
  }

  $effect(() => {
    if (game.budgetDue) show();
  });

  const SERVICES: { service: Service; name: string }[] = [
    { service: "roads", name: "Roads and rail" },
    { service: "police", name: "Police" },
    { service: "fire", name: "Fire" },
  ];
  const last = $derived(game.live.lastBudget);
  /** Only while it shows, because it counts the whole map. */
  const next = $derived(open ? forecast(game.live) : null);
  const total = (budget: Budget) => budget.tax - budget.roads - budget.police - budget.fire;
</script>

<dialog class="panel" bind:this={dialog} aria-labelledby="budget" onclose={() => (open = false)}>
  <h2 id="budget">Budget</h2>
  <p class="muted">
    Taxes come in and services are paid once a year, in January. You have
    <strong>{dollars(game.live.funds)}</strong>.
  </p>

  <table>
    <thead>
      <tr>
        <td></td>
        <th scope="col">Setting</th>
        <th scope="col">Last January</th>
        <th scope="col">Next, about</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <th scope="row"><label for="tax">Tax rate</label></th>
        <td class="slider">
          <input
            id="tax"
            type="range"
            min="0"
            max={MAX_TAX}
            value={game.live.taxRate}
            aria-valuetext="{game.live.taxRate}%"
            oninput={(event) => game.setTax(event.currentTarget.valueAsNumber)}
          />
          <output>{game.live.taxRate}%</output>
        </td>
        <td>{last ? change(last.tax) : "–"}</td>
        <td>{next && change(next.tax)}</td>
      </tr>
      {#each SERVICES as { service, name } (service)}
        <tr>
          <th scope="row"><label for="fund-{service}">{name}</label></th>
          <td class="slider">
            <input
              id="fund-{service}"
              type="range"
              min="0"
              max="100"
              value={game.live.funding[service]}
              aria-valuetext="{game.live.funding[service]}%"
              oninput={(event) => game.setFunding(service, event.currentTarget.valueAsNumber)}
            />
            <output>{game.live.funding[service]}%</output>
          </td>
          <td>{last ? change(-last[service]) : "–"}</td>
          <td>{next && change(-next.asked[service])}</td>
        </tr>
      {/each}
    </tbody>
    <tfoot>
      <tr>
        <th scope="row">Change in funds</th>
        <td></td>
        <td>{last ? change(total(last)) : "–"}</td>
        <td>{next && change(next.after - game.live.funds)}</td>
      </tr>
    </tfoot>
  </table>
  {#if next && next.after < 0}
    <p class="error">
      You'll be {dollars(-next.after)} short in January, so services will get less than you set.
    </p>
  {/if}

  <Switch
    label="Automatic budget"
    hint="Pays every January without asking. Turn it off to see this before each one."
    on={game.live.autoBudget}
    onchange={(on) => game.setOption("autoBudget", on)}
  />
  <div class="actions">
    <!-- svelte-ignore a11y_autofocus -->
    <button type="button" class="button primary" autofocus onclick={() => dialog?.close()}>
      Done
    </button>
  </div>
</dialog>

<style>
  dialog {
    width: min(42rem, 100% - 2 * var(--space-5));
    font-variant-numeric: tabular-nums;
  }

  table {
    width: 100%;
    margin: var(--space-4) 0 var(--space-3);
    border-collapse: collapse;
    font-size: var(--text-sm);
  }

  :is(th, td) {
    padding: var(--space-2) 0;
    font-weight: var(--weight-normal);
    text-align: right;
  }

  th[scope="row"] {
    text-align: left;
    white-space: nowrap;
  }

  thead :is(th, td) {
    padding: 0;
    color: var(--color-text-muted);
  }

  tfoot :is(th, td) {
    border-top: var(--border-width) solid var(--color-border);
    font-weight: var(--weight-bold);
  }

  .slider {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding-left: var(--space-4);
  }

  input {
    flex: 1;
    min-width: 0;
    accent-color: var(--color-accent);
  }

  output {
    min-width: 2.75rem;
    font-weight: var(--weight-bold);
  }
</style>
