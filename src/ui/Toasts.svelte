<script lang="ts">
  import type { Game } from "./game.svelte";
  import Icon from "./Icon.svelte";
  import type { MapState } from "./map.svelte";

  let { game, map }: { game: Game; map: MapState } = $props();
</script>

<div class="toasts" role="log" aria-label="News">
  {#each game.toasts as toast (toast.id)}
    <div class="panel over toast">
      <span class={["dot", toast.severity]}></span>
      <p>{toast.text}</p>
      {#if toast.at !== undefined}
        <button type="button" class="button small ghost show" onclick={() => map.show(toast.at!)}>
          Show
        </button>
      {/if}
      <button
        type="button"
        class="button small icon ghost"
        aria-label="Close"
        onclick={() => game.dismiss(toast.id)}
      >
        <Icon name="close" />
      </button>
    </div>
  {/each}
</div>

<style>
  .toasts {
    display: grid;
    gap: var(--space-2);
    width: min(24rem, 100%);
    min-height: 0;
    overflow: hidden;
  }

  .toast {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-1) var(--space-1) var(--space-1) var(--space-3);
    background: var(--color-surface-raised);
    font-size: var(--text-sm);
  }

  p {
    flex: 1;
    margin: 0;
    padding: var(--space-1) 0;
  }

  .dot {
    flex: none;
    width: var(--space-2);
    height: var(--space-2);
    border-radius: 50%;
    background: var(--color-highlight);
  }

  .good {
    background: var(--color-ok);
  }

  .warn {
    background: var(--color-warn);
  }

  .danger {
    background: var(--color-danger);
  }

  .show {
    color: var(--color-accent);
  }
</style>
