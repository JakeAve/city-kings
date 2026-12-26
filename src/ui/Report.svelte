<script lang="ts">
  import { CLASSES, MAX_SCORE } from "../balance";
  import type { Problem } from "../sim/city";
  import { classOf } from "../sim/report";
  import type { Game } from "./game.svelte";
  import { count, dollars } from "./text";

  let { game, showGraphs }: { game: Game; showGraphs: () => void } = $props();

  let dialog = $state<HTMLDialogElement>();
  let open = $state(false);
  export function show() {
    open = true;
    dialog?.showModal();
  }

  const PROBLEMS: Record<Problem, string> = {
    crime: "Crime",
    pollution: "Pollution",
    housing: "Homes cost too much",
    taxes: "High taxes",
    traffic: "Traffic",
    unemployment: "Not enough jobs",
    fire: "Fires",
  };

  const about = $derived.by(() => {
    if (!open) return null;
    const { people, report } = game.live;
    const next = CLASSES.find(({ above }) => above > 0 && people <= above);
    return { people, report, now: classOf(people), next };
  });
  const moved = (by: number) =>
    by ? `${by > 0 ? "Up" : "Down"} ${count(Math.abs(by))} in a year` : "The same as a year before";
</script>

{#snippet bar(part: number)}
  <span class="bar" aria-hidden="true"><span style:width="{part * 100}%"></span></span>
{/snippet}

<dialog class="panel" bind:this={dialog} aria-labelledby="report" onclose={() => (open = false)}>
  <h2 id="report">City report</h2>
  {#if about}
    {const { people, report, now, next } = $derived(about)}
    {#if report}
      <p class="muted">How the year up to this January went.</p>
      <div class="top">
        <section>
          <h3>Score</h3>
          <p class="big">{count(report.score)} <small>of {count(MAX_SCORE)}</small></p>
          {@render bar(report.score / MAX_SCORE)}
          <p class={["note", report.scoreChange > 0 && "up", report.scoreChange < 0 && "fell"]}>
            {moved(report.scoreChange)}
          </p>
        </section>
        <section>
          <h3>Approval</h3>
          <p class="big">{report.approval}%</p>
          {@render bar(report.approval / 100)}
          <p class="note">of people like how you run the city</p>
        </section>
      </div>

      <section>
        <h3>What people complain about most</h3>
        {#if report.problems.length}
          <ul>
            {#each report.problems as { problem, share } (problem)}
              <li>
                <span>{PROBLEMS[problem] ?? problem}</span>
                {@render bar(share / 100)}
                <span>{share}%</span>
              </li>
            {/each}
          </ul>
          <p class="note">Each one's share of all complaints.</p>
        {:else}
          <p>Nothing. Nobody has a complaint.</p>
        {/if}
      </section>
    {:else}
      <p>
        Every January, people say what they think of the city. Your score, their approval and their
        complaints will be here after the first one.
      </p>
    {/if}

    <section>
      <h3>Size now</h3>
      <p class="size">
        <strong>{now}</strong>
        <span>{count(people)} people</span>
      </p>
      {#if next}
        {@render bar(people / next.above)}
        <p class="note">Becomes a {next.name.toLowerCase()} above {count(next.above)} people.</p>
      {:else}
        <p class="note">There is no bigger kind of city.</p>
      {/if}
    </section>
    {#if report}
      <p class="worth">
        <span>Worth of the roads, rail and city buildings</span>
        <strong>{dollars(report.assessed)}</strong>
      </p>
    {/if}
  {/if}
  <div class="actions">
    <button
      type="button"
      class="button"
      onclick={() => {
        dialog?.close();
        showGraphs();
      }}
    >
      Graphs
    </button>
    <!-- svelte-ignore a11y_autofocus -->
    <button type="button" class="button primary" autofocus onclick={() => dialog?.close()}>
      Done
    </button>
  </div>
</dialog>

<style>
  dialog {
    width: min(34rem, 100% - 2 * var(--space-5));
    font-variant-numeric: tabular-nums;
  }

  p {
    margin: 0;
  }

  dialog > p {
    margin-top: var(--space-1);
  }

  section {
    margin-top: var(--space-4);
  }

  h3 {
    margin: 0 0 var(--space-1);
    color: var(--color-text-muted);
    font-size: var(--text-xs);
  }

  .top {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-5);
  }

  .big {
    font-size: var(--text-3xl);
    font-variant-numeric: proportional-nums;
    font-weight: var(--weight-bold);
    line-height: var(--leading-tight);
  }

  small {
    color: var(--color-text-muted);
    font-size: var(--text-sm);
    font-weight: var(--weight-normal);
  }

  .note {
    margin-top: var(--space-1);
    color: var(--color-text-muted);
    font-size: var(--text-sm);
  }

  .up {
    color: var(--color-ok);
  }

  .fell {
    color: var(--color-danger);
  }

  .bar {
    display: block;
    height: var(--space-2);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--color-accent) 20%, transparent);
    overflow: hidden;
  }

  .bar span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--color-accent);
  }

  ul {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: var(--space-1) var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: center;
  }

  li > :last-child {
    text-align: right;
  }

  .size,
  .worth {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .size {
    margin-bottom: var(--space-1);
  }

  dialog > .worth {
    margin-top: var(--space-4);
    padding-top: var(--space-3);
    border-top: var(--border-width) solid var(--color-border);
  }
</style>
