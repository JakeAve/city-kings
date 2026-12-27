<script lang="ts">
  import { NAMES, TOOLS, type Tool } from "./build";
  import { isStation } from "./city";
  import { COMMANDS, keyLabel, tooltip } from "./commands";
  import { MARKS } from "./draw";

  import type { Game } from "./game.svelte";
  import { dollars, priceOf } from "./money";
  import Wanted from "./Wanted.svelte";

  let {
    game,
    tool,
    onpick,
  }: { game: Game; tool: Tool | null; onpick: (tool: Tool | null) => void } = $props();

  const priceTag = (tool: Tool) => {
    const price = priceOf(game.money, tool);
    return price ? dollars(price) : "Free";
  };
</script>

<div class="rail panel">
  <nav aria-label="Building tools">
    {#each TOOLS as each (each)}
      <button
        type="button"
        class={["button", tool === each ? "primary" : "ghost"]}
        aria-pressed={tool === each}
        title={tooltip(`tool-${each}`)}
        onclick={() => onpick(tool === each ? null : each)}
      >
        <svg class={each} viewBox="0 0 24 24" aria-hidden="true">
          {#if each === "road"}
            <path d="M8 3 5 21M16 3l3 18M12 5v2M12 11v2M12 17v2" />
          {:else if each === "main"}
            <path d="M6 3 3 21M18 3l3 18M10.5 4v16M13.5 4v16" />
          {:else if each === "homes"}
            <circle cx="12" cy="12" r="7" />
          {:else if each === "shops"}
            <rect x="5" y="5" width="14" height="14" rx="2" />
          {:else if each === "works"}
            <rect x="3" y="8" width="18" height="8" rx="1" />
          {:else if each === "park"}
            <path d="M12 3 5 16h14zM12 16v5" />
          {:else if each === "coal"}
            <path d="M3 21V9h7v7h11v5zM15 12V3h4v9" />
          {:else if each === "solar"}
            <path d="M7 5h14l-4 14H3zM5 12h14M14 5l-4 14" />
          {:else if isStation(each)}
            <path d={MARKS[each]} />
          {:else}
            <path d="M3 17h11V9H8L6 13H3zM14 12h4l3 7M5 20h9" />
          {/if}
        </svg>
        <span class="name">{NAMES[each]}</span>
        <span class="price">{priceTag(each)}</span>
        <kbd aria-hidden="true">{keyLabel(COMMANDS[`tool-${each}`].keys[0])}</kbd>
      </button>
    {/each}
  </nav>
  <Wanted demand={game.demand} lacks={game.lacks} />
</div>

<style>
  .rail {
    display: flex;
    flex: none;
    flex-direction: column;
    box-sizing: border-box;
    width: 15rem;
  }

  /* In a window too short for all of it the tools scroll, so what is wanted stays in sight. */
  nav {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-height: 0;
    padding: var(--space-2);
    overflow-y: auto;
  }

  button {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-2);
    padding: 0 var(--space-3);
  }

  @media (max-height: 53rem) {
    nav {
      gap: 0;
    }

    button {
      min-height: 2.25rem;
    }
  }

  svg {
    flex: none;
    width: 1.25rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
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

  .ghost .park {
    color: var(--color-map-park);
  }

  .ghost .coal,
  .ghost .solar {
    color: var(--color-map-power);
  }

  .ghost .police {
    color: var(--color-map-police);
  }

  .ghost .fire {
    color: var(--color-map-fire);
  }

  .name {
    flex: 1;
    text-align: left;
    white-space: nowrap;
  }

  .price,
  kbd {
    font: var(--weight-normal) var(--text-sm) var(--font-sans);
  }
</style>
