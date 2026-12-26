<script lang="ts">
  import type { Game } from "./game.svelte";
  import { monthOf } from "./text";

  let { game, goTo }: { game: Game; goTo: (tile: number) => void } = $props();

  let dialog = $state<HTMLDialogElement>();
  export const show = () => dialog?.showModal();
</script>

<dialog class="panel" bind:this={dialog} aria-labelledby="news">
  <h2 id="news">News</h2>
  {#if game.news.length}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (so that the arrow keys can scroll it) -->
    <ol tabindex="0" aria-labelledby="news">
      {#each game.news as { id, step, text, severity, at } (id)}
        <li>
          <span class={["dot", severity]}></span>
          <span class="date">{monthOf(game.city.startYear, step)}</span>
          <span class="text">{text}</span>
          {#if at !== undefined}
            <button
              type="button"
              class="button small ghost"
              aria-label="Show: {text}"
              onclick={() => {
                dialog?.close();
                goTo(at);
              }}
            >
              Show
            </button>
          {/if}
        </li>
      {/each}
    </ol>
  {:else}
    <p class="muted">Nothing has happened since you opened this city.</p>
  {/if}
  <div class="actions">
    <!-- svelte-ignore a11y_autofocus -->
    <button type="button" class="button primary" autofocus onclick={() => dialog?.close()}>
      Done
    </button>
  </div>
</dialog>

<style>
  dialog {
    width: min(38rem, 100% - 2 * var(--space-5));
  }

  ol {
    max-height: 60vh;
    margin: var(--space-3) 0 0;
    padding: 0;
    overflow-y: auto;
    font-size: var(--text-sm);
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: var(--size-control);
    padding: var(--space-1) 0;
  }

  li + li {
    border-top: var(--border-width) solid var(--color-border);
  }

  .date {
    flex: none;
    width: 4.5rem;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
  }

  .text {
    flex: 1;
  }

  .button {
    flex: none;
  }

  .ghost {
    color: var(--color-accent);
  }
</style>
