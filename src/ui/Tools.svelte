<script lang="ts">
  import { priceOf } from "../sim/build";
  import { COMMANDS, keyLabel, tooltip } from "./commands";
  import type { Game } from "./game.svelte";
  import Icon from "./Icon.svelte";
  import type { MapState } from "./map.svelte";
  import { dollars, toolName } from "./text";
  import { TOOL_GROUPS } from "./tools";

  let { game, map }: { game: Game; map: MapState } = $props();
</script>

<nav class="panel over" aria-label="Tools">
  {#each TOOL_GROUPS as group (group[0])}
    <div class="group">
      {#each group as tool (tool)}
        <button
          type="button"
          class={["button", map.tool === tool ? "primary" : "ghost"]}
          aria-pressed={map.tool === tool}
          aria-keyshortcuts={COMMANDS[`tool-${tool}`].keys[0]}
          title={tooltip(`tool-${tool}`)}
          onclick={() => map.pick(tool)}
        >
          <span class={["icon", tool]}><Icon name={tool} /></span>
          <span class="name">{toolName(tool)}</span>
          <span class={["price", priceOf(tool) > game.live.funds && "short"]}>
            {dollars(priceOf(tool))}
          </span>
          <kbd aria-hidden="true">{keyLabel(COMMANDS[`tool-${tool}`].keys[0])}</kbd>
        </button>
      {/each}
    </div>
  {/each}
</nav>

<style>
  nav {
    box-sizing: border-box;
    width: 14rem;
    max-height: 100%;
    padding: var(--space-1);
    overflow-y: auto;
  }

  .group + .group {
    margin-top: var(--space-1);
    padding-top: var(--space-1);
    border-top: var(--border-width) solid var(--color-border);
  }

  button {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: var(--size-control);
    padding: 0 var(--space-2);
  }

  .icon {
    display: grid;
  }

  .name {
    flex: 1;
    text-align: left;
    white-space: nowrap;
  }

  .price,
  kbd {
    font: var(--weight-normal) var(--text-xs) var(--font-sans);
    font-variant-numeric: tabular-nums;
  }

  kbd {
    min-width: 0.875rem;
    text-align: center;
  }

  .ghost :is(.price, kbd) {
    color: var(--color-text-muted);
  }

  .ghost .short {
    color: var(--color-danger);
  }

  .ghost .homes {
    color: var(--color-map-homes);
  }

  .ghost .shops {
    color: var(--color-map-shops);
  }

  .ghost .works {
    color: var(--color-map-works);
  }

  @media (max-height: 45rem) {
    button {
      min-height: 2.125rem;
    }
  }

  /* Only the pictures. The words stay for screen readers. */
  @media (max-width: 64rem) {
    nav {
      width: auto;
    }

    .name,
    .price,
    kbd {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  }
</style>
