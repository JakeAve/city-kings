<script lang="ts">
  import type { Autosave } from "../save/autosave.svelte";
  import { dateOf, Ground, Tile } from "../sim/city";
  import { DISASTERS, type Disaster } from "../sim/disasters";
  import { classOf } from "../sim/report";
  import { COMMANDS, tooltip } from "./commands";
  import Demand from "./Demand.svelte";
  import type { Game, Speed } from "./game.svelte";
  import Icon from "./Icon.svelte";
  import Logo from "./Logo.svelte";
  import type { MapState } from "./map.svelte";
  import SoundControl from "./SoundControl.svelte";
  import { count, DISASTER_NAMES, dollars, MONTHS } from "./text";

  let {
    game,
    map,
    saving,
    showNotSaved,
    keepCopy,
    leave,
    showBudget,
    showReport,
    showGraphs,
    showNews,
    showOptions,
    showKeys,
  }: {
    game: Game;
    map: MapState;
    saving: Autosave["state"];
    showNotSaved: () => void;
    keepCopy: () => void;
    leave: () => void;
    showBudget: () => void;
    showReport: () => void;
    showGraphs: () => void;
    showNews: () => void;
    showOptions: () => void;
    showKeys: () => void;
  } = $props();

  const SPEEDS: Speed[] = [1, 2, 3, 4];
  const date = $derived(dateOf(game.live));
  /** A running city is never quite saved, so it doesn't say that it is. */
  const saved = $derived(saving === "saving" ? "Saving…" : game.speed ? "Autosaving" : "Saved");

  let menu = $state<HTMLElement>();
  let choosing = $state(false);
  /** Some need something to begin from. */
  const possible = $derived.by((): Partial<Record<Disaster, boolean>> => {
    if (!choosing) return {};
    const { ground, tiles } = game.live;
    const water = ground.includes(Ground.Water);
    return {
      ...Object.fromEntries(DISASTERS.map((each) => [each, true])),
      flood: water,
      monster: water,
      meltdown: tiles.includes(Tile.Nuclear),
    };
  });
  let disasters = $state<HTMLElement>();
  const from = (panel: HTMLElement | undefined, run: () => void) => () => {
    panel?.hidePopover();
    run();
  };
</script>

<header class="panel over">
  <Logo />
  <div class="city">
    <h1 title={game.city.name}>{game.city.name}</h1>
    {#if saving === "failed"}
      <button type="button" class="failed" onclick={showNotSaved}>Not saved</button>
    {:else}
      <span class="muted">{saved}</span>
    {/if}
  </div>

  <div class="stat date">
    <strong>{MONTHS[date.month]} {date.year}</strong>
    <span class="muted">{game.speed ? "" : "Paused"}</span>
  </div>
  <button type="button" class="stat opens funds" title={tooltip("budget")} onclick={showBudget}>
    <strong>{dollars(game.live.funds)}</strong>
    <span class="muted">Budget</span>
  </button>
  <button type="button" class="stat opens people" title={tooltip("graphs")} onclick={showGraphs}>
    <strong>{count(game.live.people)} <span class="unseen">people</span></strong>
    <span class="muted">{classOf(game.live.people)}</span>
  </button>
  <button type="button" class="stat opens" title={tooltip("report")} onclick={showReport}>
    <strong>{game.live.report ? count(game.live.report.score) : "–"}</strong>
    <span class="muted">Score</span>
  </button>

  <Demand
    demand={{ ...game.live.demand }}
    needs={{ ...game.live.needs }}
    pick={(tool) => map.tool !== tool && map.pick(tool)}
  />

  <div class="segments speed" role="group" aria-label="Speed">
    <button
      type="button"
      class="button small icon"
      aria-pressed={game.speed === 0}
      aria-label={COMMANDS.pause.label}
      title={tooltip("pause")}
      onclick={() => game.pause()}
    >
      <Icon name="pause" />
    </button>
    {#each SPEEDS as speed (speed)}
      <button
        type="button"
        class="button small icon"
        aria-pressed={game.speed === speed}
        aria-label={COMMANDS[`speed-${speed as 1}`].label}
        title={tooltip(`speed-${speed as 1}`)}
        onclick={() => game.setSpeed(speed)}
      >
        {speed}
      </button>
    {/each}
  </div>

  <button
    type="button"
    class="button small icon"
    aria-label="Start a disaster"
    title="Start a disaster"
    popovertarget="disasters"
  >
    <Icon name="storm" />
  </button>
  <div
    class="panel over menu"
    id="disasters"
    popover
    bind:this={disasters}
    ontoggle={(event) => (choosing = event.newState === "open")}
  >
    {#each DISASTERS as disaster (disaster)}
      <button
        type="button"
        class="button small ghost"
        disabled={!possible[disaster]}
        onclick={from(disasters, () => game.strike(disaster))}
      >
        {DISASTER_NAMES[disaster]}
      </button>
    {/each}
  </div>

  <SoundControl />

  <button
    type="button"
    class="button small icon"
    aria-label="Menu"
    title="Menu"
    popovertarget="menu"
  >
    <Icon name="menu" />
  </button>
  <div class="panel over menu" id="menu" popover bind:this={menu}>
    <button type="button" class="button small ghost" onclick={from(menu, showReport)}>
      City report
    </button>
    <button type="button" class="button small ghost" onclick={from(menu, showGraphs)}>
      Graphs
    </button>
    <button type="button" class="button small ghost" onclick={from(menu, showNews)}>News</button>
    <button type="button" class="button small ghost" onclick={from(menu, showOptions)}>
      Options
    </button>
    <button type="button" class="button small ghost" onclick={from(menu, showKeys)}>Keys</button>
    <button type="button" class="button small ghost" onclick={from(menu, keepCopy)}>
      Download a copy
    </button>
    <button type="button" class="button small ghost" onclick={from(menu, leave)}>
      Save and close
    </button>
  </div>
</header>

<style>
  header {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-1) var(--space-2) var(--space-1) var(--space-3);
    font-variant-numeric: tabular-nums;
    line-height: var(--leading-tight);
  }

  .city {
    display: grid;
    flex: 1;
    min-width: 5rem;
  }

  h1 {
    margin: 0;
    overflow: hidden;
    font-size: var(--text-base);
    text-overflow: ellipsis;
    text-transform: none;
    white-space: nowrap;
  }

  .muted {
    font-size: var(--text-xs);
  }

  .failed {
    justify-self: start;
    padding: 0;
    border: 0;
    background: none;
    color: var(--color-danger);
    font: var(--weight-bold) var(--text-xs) var(--font-sans);
    text-decoration: underline;
    cursor: pointer;
  }

  .stat {
    display: grid;
    flex: none;
    text-align: left;
  }

  .stat .muted {
    min-height: 1lh;
  }

  /* Wide enough that the bar holds still while the numbers change. */
  .date {
    min-width: 5.25rem;
  }

  .people {
    min-width: 4.5rem;
  }

  .funds {
    min-width: 6.5rem;
  }

  .opens {
    padding: var(--space-1) var(--space-2);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    background: none;
    color: var(--color-text);
    font: inherit;
    line-height: inherit;
    cursor: pointer;
  }

  .opens:hover {
    background: var(--color-surface-raised);
  }

  .speed {
    flex: none;
  }

  .button {
    flex: none;
  }

  @media (max-width: 64rem) {
    header {
      flex-wrap: wrap;
      gap: var(--space-2);
    }
  }
</style>
