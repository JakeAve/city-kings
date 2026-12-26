<script lang="ts">
  import type { Game } from "./game.svelte";
  import { THEMES } from "./settings";
  import Switch from "./Switch.svelte";

  let { game }: { game: Game } = $props();

  let dialog = $state<HTMLDialogElement>();
  export const show = () => dialog?.showModal();
</script>

<dialog class="panel" bind:this={dialog} aria-labelledby="options">
  <h2 id="options">Options</h2>
  <Switch
    label="Disasters"
    hint="Fires, floods and worse can happen by themselves. You can always start one."
    on={game.live.disasters}
    onchange={(on) => game.setOption("disasters", on)}
  />
  <Switch
    label="Clear land while building"
    hint="Trees and rubble make way for what you build."
    on={game.live.autoBulldoze}
    onchange={(on) => game.setOption("autoBulldoze", on)}
  />
  <Switch
    label="Automatic budget"
    hint="Pays every January without asking."
    on={game.live.autoBudget}
    onchange={(on) => game.setOption("autoBudget", on)}
  />
  <div class="theme">
    <span id="theme">Colors</span>
    <div class="segments" role="group" aria-labelledby="theme">
      {#each THEMES as { theme, name } (theme)}
        <button
          type="button"
          class="button small"
          aria-pressed={game.theme === theme}
          onclick={() => (game.theme = theme)}
        >
          {name}
        </button>
      {/each}
    </div>
  </div>
  <div class="actions">
    <button type="button" class="button primary" onclick={() => dialog?.close()}>Done</button>
  </div>
</dialog>

<style>
  .theme {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: var(--space-2) 0;
  }
</style>
