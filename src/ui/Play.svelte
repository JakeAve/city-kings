<script lang="ts">
  import type { Autosave } from "../save/autosave.svelte";
  import { sceneAt } from "../sound";
  import Budget from "./Budget.svelte";
  import { runKey, typesCommand, type Actions } from "./commands";
  import type { Game, Speed } from "./game.svelte";
  import Goals from "./Goals.svelte";
  import Graphs from "./Graphs.svelte";
  import Guide from "./Guide.svelte";
  import Keys from "./Keys.svelte";
  import MapControls from "./MapControls.svelte";
  import MapView from "./MapView.svelte";
  import { MapState } from "./map.svelte";
  import MiniMap from "./MiniMap.svelte";
  import News from "./News.svelte";
  import Options from "./Options.svelte";
  import Outcome from "./Outcome.svelte";
  import Report from "./Report.svelte";
  import Selected from "./Selected.svelte";
  import { sound } from "./sound.svelte";
  import { TOOLS } from "./tools";
  import Toasts from "./Toasts.svelte";
  import Tools from "./Tools.svelte";
  import TopBar from "./TopBar.svelte";

  let {
    game,
    saving,
    showNotSaved,
    keepCopy,
    leave,
  }: {
    game: Game;
    saving: Autosave["state"];
    showNotSaved: () => void;
    keepCopy: () => void;
    leave: () => void;
  } = $props();

  /** How often the sounds of the city follow the view, in milliseconds. */
  const LISTEN = 250;

  // A new city is a new screen, so the map belongs to the first game it is given.
  // svelte-ignore state_referenced_locally
  const map = new MapState(game);

  let view = $state<MapView>();
  // However it was picked, the next Enter is for the map and not for the button that was pressed.
  $effect(() => {
    if (map.tool) view?.takeKeys();
  });

  $effect(() => {
    const listening = setInterval(
      () => sound.ambience(sceneAt(game.city, map.view, map.time)),
      LISTEN,
    );
    return () => {
      clearInterval(listening);
      sound.ambience(null);
    };
  });

  let budget = $state<Budget>();
  let options = $state<Options>();
  let keys = $state<Keys>();
  let report = $state<Report>();
  let graphs = $state<Graphs>();
  let news = $state<News>();

  const actions: Actions = {
    ...Object.fromEntries(TOOLS.map((tool) => [`tool-${tool}`, () => map.pick(tool)])),
    ...Object.fromEntries(
      ([1, 2, 3, 4] satisfies Speed[]).map((speed) => [
        `speed-${speed}`,
        () => game.setSpeed(speed),
      ]),
    ),
    // Only once it comes up, because a drag with it moves the map.
    pause: () => (map.space ||= "held"),
    use: () => map.use(),
    cancel: () => {
      map.cancel();
      view?.takeKeys();
    },
    "zoom-in": () => map.zoom(1.25),
    "zoom-out": () => map.zoom(0.8),
    "zoom-whole": () => map.wholeMap(),
    "turn-left": () => map.turn(-1),
    "turn-right": () => map.turn(1),
    layer: () => map.nextLayer(),
    time: () => map.nextTime(),
    budget: () => budget?.show(),
    report: () => report?.show(),
    graphs: () => graphs?.show(),
    news: () => news?.show(),
    mute: () => sound.set({ muted: !sound.settings.muted }),
    keys: () => keys?.show(),
  };

  function keydown(event: KeyboardEvent) {
    const on = event.target as Element;
    const button = on.closest("button, summary, a");
    // Enter presses the button you have moved to, as it does everywhere else.
    if (event.key === "Enter" && button) return;
    // Escape closes an open menu, and nothing more.
    if (event.key === "Escape" && document.querySelector(":popover-open")) return;
    const busy = on.closest("input, select, textarea") || document.querySelector("dialog:modal");
    // A Mac never says a key came up while Cmd is down.
    if (event.metaKey || event.ctrlKey || event.altKey) map.letGo();
    // By place, so on some keyboards a tool's letter is where W, A, S or D would be. The letter wins.
    else if (!busy && !typesCommand(event) && map.hold(event.code)) {
      view?.takeKeys();
      return event.preventDefault();
    }
    // Holding a key down would pick a tool up and put it down again, over and over.
    if (event.repeat && !busy && !["+", "=", "-"].includes(event.key)) return;
    runKey(event, actions);
  }

  function keyup(event: KeyboardEvent) {
    map.letGo(event.code);
    if (event.key !== " ") return;
    if (map.space === "held") game.pause();
    map.space = false;
  }

  /**
   * Gives the keys back to the map after a mouse click, or Space would press that button instead of pausing. Runs before
   * the button's own click, because a dialog that it opens gives the focus back to whatever had it.
   */
  function clicked(event: MouseEvent) {
    const target = event.target as Element;
    // A button pressed with the keyboard also clicks, but counts no clicks, and it keeps its focus.
    if (event.detail && target.closest("button") && !target.closest("dialog"))
      (document.activeElement as HTMLElement | null)?.blur();
  }
</script>

<svelte:window
  onkeydown={keydown}
  onkeyup={keyup}
  onblur={() => {
    map.letGo();
    map.space = false;
  }}
  onclickcapture={clicked}
/>

<main>
  <MapView bind:this={view} {game} {map} />
  <div class="over">
    <TopBar
      {game}
      {map}
      {saving}
      {showNotSaved}
      {keepCopy}
      {leave}
      showBudget={() => budget?.show()}
      showReport={() => report?.show()}
      showGraphs={() => graphs?.show()}
      showNews={() => news?.show()}
      showOptions={() => options?.show()}
      showKeys={() => keys?.show()}
    />
    <div class="left">
      <Tools {game} {map} />
      <Guide {game} {map} />
      <Goals {game} />
    </div>
    <div class="right">
      <Toasts {game} {map} />
      <div class="corner">
        {#if map.selected !== null}<Selected {game} {map} tile={map.selected} />{/if}
        <div class="stack">
          <MapControls {game} {map} />
          <MiniMap {game} {map} />
        </div>
      </div>
    </div>
  </div>
</main>

<Budget bind:this={budget} {game} />
<Report bind:this={report} {game} showGraphs={() => graphs?.show()} />
<Graphs bind:this={graphs} {game} />
<News bind:this={news} {game} show={(news) => map.show(news)} />
<Options bind:this={options} {game} />
<Keys bind:this={keys} />
<Outcome {game} {leave} />

<style>
  main {
    position: fixed;
    inset: 0;
    overflow: hidden;
  }

  /* Only its panels take the pointer. The map gets the rest. */
  .over {
    display: grid;
    position: absolute;
    inset: 0;
    grid-template: auto minmax(0, 1fr) / auto minmax(0, 1fr);
    gap: var(--space-2);
    padding: var(--space-2);
    pointer-events: none;
  }

  .over :global(.panel) {
    pointer-events: auto;
  }

  .left {
    display: flex;
    align-items: start;
    gap: var(--space-2);
    min-height: 0;
  }

  .right {
    display: flex;
    flex-direction: column;
    align-items: end;
    justify-content: space-between;
    gap: var(--space-2);
    min-height: 0;
  }

  .corner,
  .stack {
    display: flex;
    flex-direction: column;
    align-items: end;
    gap: var(--space-2);
  }

  /* Side by side, so that a long story about a place leaves the news and the small map in sight. */
  @media (min-width: 64rem) {
    .corner {
      flex-direction: row;
    }
  }

  /* On a small screen the news moves to the bottom, clear of the goals and the first steps. */
  @media (max-width: 64rem) {
    .left,
    .right {
      grid-area: 2 / 1 / 3 / -1;
    }

    .right {
      justify-content: end;
      margin-left: calc(var(--size-control) + var(--space-4));
    }
  }
</style>
