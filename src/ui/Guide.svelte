<script lang="ts">
  import type { Game } from "./game.svelte";
  import { firstSteps } from "./guide";
  import Icon from "./Icon.svelte";
  import type { MapState } from "./map.svelte";
  import { recall, store } from "./settings";
  import { toolName } from "./text";

  let { game, map }: { game: Game; map: MapState } = $props();

  let over = $state(recall("guide") === "done");
  function finish() {
    over = true;
    store("guide", "done");
  }

  /** Null when it has nothing to teach: a scenario, or a city that has grown up without it. */
  const steps = $derived.by(() => {
    const city = game.live;
    return over || city.scenario || city.years.length ? null : firstSteps(city);
  });
  const next = $derived(steps?.findIndex((step) => !step.done) ?? -1);
  const ready = $derived(!!steps && next < 0);
  $effect(() => {
    if (ready && game.speed) finish();
  });
</script>

{#if steps}
  <section class="panel over" aria-labelledby="guide">
    <header>
      <h2 id="guide">First steps</h2>
      <button
        type="button"
        class="button small icon ghost"
        aria-label="Close the first steps for good"
        title="Close for good"
        onclick={finish}
      >
        <Icon name="close" />
      </button>
    </header>
    <ol>
      {#each steps as { text, hint, tool, done }, n (text)}
        <li class={{ done }} aria-current={n === next ? "step" : undefined}>
          <span class="mark" aria-hidden="true">{done ? "✓" : n + 1}</span>
          <div>
            {text}{#if done}<span class="unseen">, done</span>{/if}
            {#if n === next}
              <p class="muted">{hint}</p>
              {#if map.tool !== tool}
                <button type="button" class="button small" onclick={() => map.pick(tool)}>
                  Pick {toolName(tool)}
                </button>
              {/if}
            {/if}
          </div>
        </li>
      {/each}
    </ol>
    {#if ready}
      <p>All set. Let time run, and people will move in.</p>
      <button type="button" class="button small primary" onclick={() => game.pause()}>
        Start time
      </button>
    {/if}
  </section>
{/if}

<style>
  section {
    box-sizing: border-box;
    width: 17rem;
    padding: var(--space-1) var(--space-1) var(--space-3) var(--space-3);
    font-size: var(--text-sm);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: var(--text-sm);
  }

  ol {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0 var(--space-2) 0 0;
    list-style: none;
  }

  li {
    display: flex;
    gap: var(--space-2);
  }

  .done {
    color: var(--color-text-muted);
  }

  .mark {
    display: grid;
    flex: none;
    place-items: center;
    width: 1.25rem;
    height: 1.25rem;
    border: var(--border-width) solid var(--color-text-muted);
    border-radius: 50%;
    font-size: var(--text-xs);
  }

  .done .mark {
    border-color: var(--color-ok);
    color: var(--color-ok);
  }

  [aria-current] .mark {
    border-color: var(--color-accent);
    background: var(--color-accent);
    color: var(--color-on-accent);
  }

  p {
    margin: var(--space-1) 0 var(--space-2);
  }
</style>
