<script lang="ts">
  import { type Budget, type BudgetLine, type Side, tileAt } from "../sim";
  import type { Game } from "./game.svelte";
  import { dollars, number, signed, words } from "./words";

  let {
    game,
    budget,
    chosen = $bindable(),
  }: { game: Game; budget: Budget; chosen: number | null } = $props();

  /** So many things of a line are listed. */
  const MOST = 20;
  const SIDES: Side[] = ["brings", "costs"];

  let open: { side: Side; line: BudgetLine } | null = $state.raw(null);
  const isOpen = (side: Side, line: string) => open?.side === side && open.line === line;
  // svelte-ignore state_referenced_locally
  const seen = game.look(() => open && { see: "opened", ...open });
  const things = $derived(seen.now ?? []);
</script>

<details>
  <summary>Budget, a month: {signed(budget.net)}</summary>
  {#each SIDES as side (side)}
    <h3>{words(side)}</h3>
    <ul>
      {#each Object.entries(budget[side]).filter(([, sum]) => sum) as [name, sum] (name)}
        <li>
          <button
            aria-expanded={isOpen(side, name)}
            onclick={() => (open = isOpen(side, name) ? null : { side, line: name as BudgetLine })}
          >
            {words(name)}
          </button>
          {dollars(sum)}
          {#if isOpen(side, name)}
            <ol>
              {#each things.slice(0, MOST) as thing, n (n)}
                <li>
                  {words(thing.name)} at {thing.x}, {thing.y}, {number(thing.tiles)} tiles:
                  {dollars(thing.dollars)}
                  <button onclick={() => (chosen = tileAt(thing.x, thing.y))}>Show</button>
                </li>
              {/each}
            </ol>
            {#if things.length > MOST}and {number(things.length - MOST)} more{/if}
          {/if}
        </li>
      {/each}
    </ul>
  {/each}
</details>
