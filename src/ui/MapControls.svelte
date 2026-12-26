<script lang="ts">
  import { tooltip, COMMANDS, type CommandId } from "./commands";
  import Icon from "./Icon.svelte";
  import type { IconName } from "./icons";
  import type { MapState } from "./map.svelte";
  import { LAYER_ORDER, LAYERS, TIMES } from "./text";

  let { map }: { map: MapState } = $props();

  const shown = $derived(map.layer && LAYERS[map.layer]);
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

{#if shown}
  <section class="panel over layer" aria-label="Map layer">
    <strong>{shown.name}</strong>
    <span class="muted">{shown.low} to {shown.high.toLowerCase()}</span>
    <button
      type="button"
      class="button small icon ghost"
      aria-label="Hide {shown.name.toLowerCase()}"
      onclick={() => (map.layer = null)}
    >
      <Icon name="close" />
    </button>
  </section>
{/if}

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
  .bar,
  .layer {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1);
  }

  .layer {
    gap: var(--space-3);
    padding-left: var(--space-3);
    font-size: var(--text-sm);
  }
</style>
