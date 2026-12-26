<script lang="ts">
  import { MONTHS_IN_YEAR, SCENARIO_RULES } from "../balance";
  import { dateOf } from "../sim/city";
  import { type ScenarioId } from "../sim/scenarios";
  import type { Game } from "./game.svelte";
  import { goalsOf, timeLeft } from "./goals";

  let { game }: { game: Game } = $props();

  const about = $derived.by(() => {
    const city = game.live;
    if (!city.scenario || city.outcome) return null;
    const { years, from } = SCENARIO_RULES[city.scenario as ScenarioId];
    const { year, month } = dateOf(city);
    const gone = (year - city.startYear) * MONTHS_IN_YEAR + month;
    return {
      goals: goalsOf(city),
      left: timeLeft(years * MONTHS_IN_YEAR - gone),
      /** The first January that counts, while it is still to come. */
      first: gone < from * MONTHS_IN_YEAR ? city.startYear + from : null,
    };
  });
</script>

{#if about}
  <section class="panel over" aria-labelledby="goals">
    <header>
      <h2 id="goals">Your goal</h2>
      <span class="muted">{about.left} left</span>
    </header>
    <ul>
      {#each about.goals as { name, now, want, met, part } (name)}
        <li>
          <span>{name}</span>
          <span class={["now", met && "met"]}>
            {now}{#if met}
              <span aria-hidden="true">{" "}✓</span><span class="unseen">, reached</span>
            {/if}
          </span>
          <span class="muted want">{want}</span>
          <span class={["bar", met && "full"]}><span style:width="{part * 100}%"></span></span>
        </li>
      {/each}
    </ul>
    <p class="muted">
      {about.first
        ? `Checked each January, first in ${about.first}.`
        : about.goals.every(({ met }) => met)
          ? "Hold on until January, and you win."
          : "Checked each January."}
    </p>
  </section>
{/if}

<style>
  section {
    box-sizing: border-box;
    width: 17rem;
    padding: var(--space-3);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }

  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: var(--text-sm);
  }

  ul {
    display: grid;
    gap: var(--space-3);
    margin: var(--space-2) 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: 1fr auto;
  }

  .now {
    font-weight: var(--weight-bold);
  }

  .met {
    color: var(--color-ok);
  }

  .muted {
    font-size: var(--text-xs);
  }

  .want,
  .bar {
    grid-column: 1 / -1;
  }

  .bar {
    height: var(--space-1);
    margin-top: var(--space-1);
    border-radius: var(--radius-sm);
    background: var(--color-bg);
    overflow: hidden;
  }

  .bar span {
    display: block;
    height: 100%;
    background: var(--color-accent);
  }

  .bar.full span {
    background: var(--color-ok);
  }

  p {
    margin: 0;
  }
</style>
