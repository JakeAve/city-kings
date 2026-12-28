<script lang="ts">
  import type { Action, Quote } from "../sim";
  import type { Game } from "./game.svelte";

  let {
    game,
    name,
    value,
    step,
    action,
    say,
    ondone,
  }: {
    game: Game;
    name: string;
    /** What it is in the city now. */
    value: number;
    step: string;
    action: (n: number) => Action;
    say: (answer: Quote) => string;
    ondone: (answer: Quote) => void;
  } = $props();

  let input: HTMLInputElement;
  /** What the player typed and hasn't agreed to yet. */
  let typed: number | null = $state(null);
  // svelte-ignore state_referenced_locally
  const offer = game.look(() =>
    typed === null || typed === value ? null : { see: "quote", action: action(typed) },
  );
  const answer = $derived(offer.now);

  async function agree(event: SubmitEvent) {
    event.preventDefault();
    if (typed === null || !answer?.ok) return;
    const wanted = action(typed);
    typed = null;
    ondone(await game.act(wanted));
  }
  function cancel() {
    typed = null;
    input.value = String(value);
  }
</script>

<form onsubmit={agree}>
  <label>
    {name}
    <input
      bind:this={input}
      type="number"
      min="0"
      {step}
      {value}
      oninput={() => (typed = input.valueAsNumber)}
    />
  </label>
  {#if answer}
    <output>{say(answer)}</output>
    <button disabled={!answer.ok}>Agree</button>
    <button type="button" onclick={cancel}>Cancel</button>
  {/if}
</form>
