<script lang="ts">
  import type { Quote, RuleChanges } from "../sim";
  import type { Game } from "./game.svelte";
  import { type Leaf, leaves, withNumber } from "./rules";
  import { words } from "./words";

  let { game, ondone }: { game: Game; ondone: (answer: Quote) => void } = $props();

  let search = $state("");
  const all = $derived(
    leaves(game.city.rules).map((leaf) => ({ ...leaf, name: leaf.path.map(words).join(", ") })),
  );
  const shown = $derived(
    all.filter(({ name }) => name.toLowerCase().includes(search.toLowerCase())),
  );
  const changed = $derived(all.filter(({ value, base }) => value !== base).length);

  let last: Promise<unknown> = Promise.resolve();
  /** `next` has all changes in it, so it is asked for only when the change before is in the city. */
  function change(next: () => RuleChanges): Promise<boolean> {
    const done = last.then(async () => {
      const answer = await game.act({ do: "rules", changes: next() });
      ondone(answer);
      return answer.ok;
    });
    last = done;
    return done;
  }
  async function set({ path, value }: Leaf, input: HTMLInputElement) {
    const next = input.valueAsNumber;
    const isSet =
      Number.isFinite(next) && (await change(() => withNumber(game.city.rules, path, next)));
    // An empty box, or a number that was refused.
    if (!isSet) input.value = String(value);
  }
</script>

<p>
  <label>Search <input type="search" bind:value={search} /></label>
  {changed} changed
  <button disabled={!changed} onclick={() => change(() => ({}))}>Put all back</button>
</p>
<ul class="rules">
  {#each shown as leaf (leaf.name)}
    <li>
      <label class={{ changed: leaf.value !== leaf.base }}>
        {leaf.name}
        <input
          type="number"
          step="any"
          value={leaf.value}
          onchange={(event) => set(leaf, event.currentTarget)}
        />
      </label>
      {#if leaf.value !== leaf.base}
        <button onclick={() => change(() => withNumber(game.city.rules, leaf.path, leaf.base))}>
          Back to {leaf.base}
        </button>
      {/if}
    </li>
  {/each}
</ul>
