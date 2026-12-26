<script lang="ts">
  import { monthOf } from "./text";
  import { stepOf } from "../sim/city";
  import type { Game } from "./game.svelte";
  import { goalsOf } from "./goals";

  let { game, leave }: { game: Game; leave: () => void } = $props();

  // A city that was already won or lost says nothing when it is opened again.
  // svelte-ignore state_referenced_locally
  const before = game.city.outcome;
  const outcome = $derived(before ? null : game.live.outcome);
  let dialog = $state<HTMLDialogElement>();
  $effect(() => {
    if (outcome) dialog?.showModal();
  });
</script>

{#if outcome}
  <dialog class="panel" bind:this={dialog} aria-labelledby="outcome">
    <h2 id="outcome">{outcome === "won" ? "You did it!" : "Time is up"}</h2>
    <p>
      {#if outcome === "won"}
        It is {monthOf(game.city.startYear, stepOf(game.city))}, and {game.city.name} is out of
        trouble.
      {:else}
        {game.city.name} is still in trouble. You can start it again from the first screen.
      {/if}
    </p>
    <ul>
      {#each goalsOf(game.city) as { name, now, want, met } (name)}
        <li>
          <span class={["dot", met ? "good" : "danger"]}></span>
          <span>{name}: <strong>{now}</strong></span>
          <span class="muted">{want}{met ? "" : ". Missed"}</span>
        </li>
      {/each}
    </ul>
    <p class="muted">You can keep playing for as long as you like.</p>
    <div class="actions">
      <button
        type="button"
        class="button"
        onclick={() => {
          dialog?.close();
          leave();
        }}
      >
        Save and close
      </button>
      <!-- svelte-ignore a11y_autofocus -->
      <button type="button" class="button primary" autofocus onclick={() => dialog?.close()}>
        Keep playing
      </button>
    </div>
  </dialog>
{/if}

<style>
  ul {
    display: grid;
    gap: var(--space-2);
    margin: var(--space-4) 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
</style>
