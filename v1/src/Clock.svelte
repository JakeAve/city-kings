<script lang="ts">
  import { POWER_WARNING } from "./balance";
  import Budget from "./Budget.svelte";
  import { COMMANDS, runKey, tooltip, type Actions, type CommandId } from "./commands";
  import type { Game, Speed } from "./game.svelte";
  import { dateOf } from "./simulate";

  let { game }: { game: Game } = $props();

  const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const date = $derived(dateOf(game.day));

  /** How much power is in use, in words that change before it runs out and when a lack of it stops the city. */
  const power = $derived.by((): { state: string; says: string; uses?: string } => {
    const { makes, needs, spare, short } = game.power;
    // Power left over means that it only lacks a road to where it is needed.
    if (short) return { state: "short", says: spare ? "some not joined" : "short of power" };
    const lacks = Object.values(game.lacks);
    if (!makes)
      return lacks.some(Boolean)
        ? { state: "low", uses: "Needs power", says: "to keep growing" }
        : { state: "", uses: "None", says: "power" };
    if (lacks.includes("supply")) return { state: "low", says: "more power needed" };
    if (lacks.includes("road")) return { state: "low", says: "some not joined" };
    if (!spare) return { state: "low", says: "power full" };
    if (needs >= makes * POWER_WARNING) return { state: "low", says: "power nearly full" };
    return { state: "", says: "power used" };
  });

  const SPEEDS: { id: CommandId; speed: Speed }[] = [
    { id: "speed-1", speed: 1 },
    { id: "speed-2", speed: 2 },
    { id: "speed-3", speed: 3 },
  ];
  const actions: Actions = {
    pause: () => game.pause(),
    "speed-1": () => game.setSpeed(1),
    "speed-2": () => game.setSpeed(2),
    "speed-3": () => game.setSpeed(3),
  };

  // The browser draws no frames in a hidden tab, so the city waits there.
  $effect(() => {
    if (!game.speed) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function next(now) {
      game.pass(now - last);
      last = now;
      frame = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<!-- Holding Space must not pause and carry on over and over. -->
<svelte:window onkeydown={(event) => !event.repeat && runKey(event, actions)} />

<Budget {game} />
<div class="stat">
  <strong>{game.demand.homes.has.toLocaleString()}</strong>
  <span>people</span>
</div>
<div class={["stat", "power", power.state]}>
  <strong>
    {power.uses ?? `${game.power.needs.toLocaleString()} / ${game.power.makes.toLocaleString()}`}
  </strong>
  <span>{power.says}</span>
</div>
<div class="stat">
  <strong>{date.day + 1} {MONTHS[date.month]}</strong>
  <span>Year {date.year + 1}</span>
</div>
<div class="speeds" role="group" aria-label="Speed">
  <button
    type="button"
    aria-label={COMMANDS.pause.label}
    aria-pressed={!game.speed}
    title={tooltip("pause")}
    onclick={actions.pause}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12" /></svg>
  </button>
  {#each SPEEDS as { id, speed } (id)}
    <button
      type="button"
      aria-label={COMMANDS[id].label}
      aria-pressed={game.speed === speed}
      title={tooltip(id)}
      onclick={actions[id]}
    >
      {speed}
    </button>
  {/each}
</div>

<style>
  .stat {
    display: grid;
    flex: none;
    /* Wide enough that the header holds still while the numbers change. */
    min-width: 4.5rem;
    line-height: var(--leading-tight);
    font-variant-numeric: tabular-nums;
  }

  .stat span {
    color: var(--color-text-muted);
    font-size: var(--text-sm);
  }

  .power {
    min-width: 8.75rem;
  }

  .low,
  .low span {
    color: var(--color-warn);
  }

  .short,
  .short span {
    color: var(--color-danger);
  }

  .speeds {
    display: flex;
    flex: none;
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-bg);
  }

  button {
    display: grid;
    place-items: center;
    width: 2.75rem;
    height: 2.75rem;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: var(--color-text);
    font: var(--weight-bold) var(--text-sm) var(--font-sans);
    cursor: pointer;
  }

  button:hover {
    background: var(--color-surface-raised);
  }

  button[aria-pressed="true"] {
    background: var(--color-accent);
    color: var(--color-on-accent);
  }

  button:focus-visible {
    outline: 3px solid var(--color-accent);
    outline-offset: 2px;
  }

  svg {
    width: 1.25rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }
</style>
