<script lang="ts">
  import type { City } from "../sim/city";
  import { SCENARIOS, startScenario, type Scenario } from "../sim/scenarios";
  import { DIFFICULTIES, TROUBLES } from "./text";

  let { ready, onstart }: { ready: boolean; onstart: (city: City) => void } = $props();

  let dialog = $state<HTMLDialogElement>();
  let picked = $state.raw<Scenario>(SCENARIOS[0]!);
</script>

<section class="panel" aria-labelledby="scenarios">
  <h2 id="scenarios">Scenarios</h2>
  <ul>
    {#each SCENARIOS as scenario (scenario.id)}
      <li>
        <button
          type="button"
          onclick={() => {
            picked = scenario;
            dialog?.showModal();
          }}
        >
          <strong>{scenario.name}</strong>
          <span class="muted">{scenario.year} · {TROUBLES[scenario.trouble]}</span>
        </button>
      </li>
    {/each}
  </ul>
</section>

<dialog class="panel" bind:this={dialog} aria-labelledby="scenario">
  <h2 id="scenario">{picked.name}</h2>
  <p class="muted">
    {picked.year} · {TROUBLES[picked.trouble]} · {DIFFICULTIES[picked.difficulty]!.name}
  </p>
  <p>{picked.story}</p>
  <p><strong>Your goal:</strong> {picked.goal} You have {picked.years} years.</p>
  <div class="actions">
    <button type="button" class="button" onclick={() => dialog?.close()}>Not this one</button>
    <button
      type="button"
      class="button primary"
      disabled={!ready}
      onclick={() => {
        dialog?.close();
        onstart(startScenario(picked.id));
      }}
    >
      Start
    </button>
  </div>
</dialog>

<style>
  section {
    padding: var(--space-5);
  }

  h2 {
    margin: 0 0 var(--space-4);
    font-size: var(--text-lg);
  }

  dialog h2 {
    margin: 0;
  }

  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li button {
    display: grid;
    width: 100%;
    padding: var(--space-1) var(--space-3);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-raised);
    color: var(--color-text);
    font: inherit;
    font-size: var(--text-sm);
    text-align: left;
    cursor: pointer;
  }

  li button:hover {
    border-color: var(--color-accent);
  }

  li .muted {
    font-size: var(--text-xs);
  }
</style>
