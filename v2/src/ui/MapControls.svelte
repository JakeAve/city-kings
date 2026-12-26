<script lang="ts">
  import { tooltip, COMMANDS, type CommandId } from "./commands";
  import type { Game } from "./game.svelte";
  import Icon from "./Icon.svelte";
  import type { IconName } from "./icons";
  import Legend from "./Legend.svelte";
  import type { MapState } from "./map.svelte";
  import { LAYER_ORDER, LAYERS, TIMES } from "./text";

  let { game, map }: { game: Game; map: MapState } = $props();

  let menu = $state<HTMLElement>();
</script>

{#snippet control(id: CommandId, icon: IconName, run: () => void)}
  <button
    type="button"
    class="button small icon ghost"
    aria-label={COMMANDS[id].label}
    title={tooltip(id)}
    onclick={run}
  >
    <Icon name={icon} />
  </button>
{/snippet}

{#if map.layer}<Legend {game} layer={map.layer} hide={() => (map.layer = null)} />{/if}

<div class="panel over bar">
  <button
    type="button"
    class={["button small icon", map.layer ? "primary" : "ghost"]}
    aria-label="Map layers"
    title="Map layers (V for the next one)"
    popovertarget="layers"
  >
    <Icon name="layers" />
  </button>
  <div class="segments" role="group" aria-label="Time of day">
    {#each TIMES as { time, name } (time)}
      <button
        type="button"
        class="button small icon"
        aria-pressed={map.time === time}
        aria-label={name}
        title="{name} (Y for the next one)"
        onclick={() => map.setTime(time)}
      >
        <Icon name={time} />
      </button>
    {/each}
  </div>
  {@render control("turn-left", "left", () => map.turn(-1))}
  {@render control("turn-right", "right", () => map.turn(1))}
  {@render control("zoom-out", "minus", () => map.zoom(0.8))}
  {@render control("zoom-in", "plus", () => map.zoom(1.25))}
  {@render control("zoom-whole", "whole", () => map.wholeMap())}
</div>

<div class="panel over menu" id="layers" popover bind:this={menu}>
  {#each LAYER_ORDER as layer (layer)}
    <button
      type="button"
      class={["button small", map.layer === layer ? "primary" : "ghost"]}
      aria-pressed={map.layer === layer}
      onclick={() => {
        map.layer = map.layer === layer ? null : layer;
        menu?.hidePopover();
      }}
    >
      {LAYERS[layer].name}
    </button>
  {/each}
</div>

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1);
  }

  @media (max-width: 64rem) {
    .bar {
      flex-wrap: wrap;
      justify-content: end;
    }
  }
</style>
