<script lang="ts">
  import { untrack } from "svelte";
  import {
    CRIME_NOTICE,
    CUT_OFF_NOTICE,
    FIRE_NEWS,
    FIRES_FROM,
    FIRES_NOTICE,
    JAMS_BLAME,
    ROAD_GRADES,
    TRAFFIC_NOTICE,
  } from "./balance";
  import type { Layer } from "./draw";
  import type { Game } from "./game.svelte";

  let {
    game,
    onlayer,
    onlot,
  }: { game: Game; onlayer: (layer: Layer["color"]) => void; onlot: (at: number) => void } =
    $props();

  /** From how full a road is worth a warning. */
  const NEARLY = ROAD_GRADES[2].from;

  type Alert = { id: string; tone: "warn" | "danger"; says: string; show?: () => void };

  $effect(() => {
    if (game.burned === null) return;
    const gone = setTimeout(() => (game.burned = null), FIRE_NEWS);
    return () => clearTimeout(gone);
  });

  /** What the player has closed. It stays closed until the city is opened again, but the next fire is another message. */
  let closed = $state.raw<string[]>([]);
  function close({ id }: Alert) {
    if (id === "burned") game.burned = null;
    else closed = [...closed, id];
  }
  // The next fire may begin on the same lot.
  $effect(() => {
    if (!game.fire) closed = untrack(() => closed.filter((id) => !id.startsWith("fire ")));
  });

  const buildings = (many: number) => `${many.toLocaleString()} building${many === 1 ? "" : "s"}`;
  /** Everything there is to say, the most urgent first. Only the first is shown. */
  const alerts = $derived.by((): Alert[] => {
    const { city, crime, jams, fire, burned, demand } = game;
    const all: Alert[] = [];
    if (fire?.bare) {
      const { lots, bare } = fire;
      const reach =
        bare < lots.length
          ? `${bare} out of a fire station's reach.`
          : "No fire station reaches it.";
      all.push({
        id: `fire ${fire.first}`,
        tone: "danger",
        says: `Fire: ${buildings(lots.length)} burning. ${reach}`,
        show: () => onlot(lots[0]!),
      });
    } else if (burned !== null)
      all.push({
        id: "burned",
        tone: "danger",
        says: `The fire is out. ${burned ? buildings(burned) : "No buildings"} lost.`,
      });
    const homes = jams.cutOff.filter((at) => city.tiles[at] === "homes");
    const jobs = jams.cutOff.filter((at) => city.tiles[at] !== "homes");
    const cutOff = homes.length >= CUT_OFF_NOTICE ? homes : jobs;
    if (cutOff.length >= CUT_OFF_NOTICE)
      all.push({
        id: "cut-off",
        tone: "warn",
        says: `${buildings(cutOff.length)} have no way by road to ${cutOff === homes ? "jobs" : "Homes"}.`,
        show: () => onlot(cutOff[0]!),
      });
    const traffic: Alert[] = [];
    const seeRoad = () => {
      onlayer("traffic");
      onlot(jams.fullest);
    };
    if (jams.held >= TRAFFIC_NOTICE)
      traffic.push({
        id: "traffic",
        tone: "warn",
        says:
          jams.jammed >= JAMS_BLAME * jams.held
            ? `Traffic holds back ${buildings(jams.held)}. See which roads are full.`
            : `Long trips hold back ${buildings(jams.held)}. Put Shops and Works nearer to Homes.`,
        show: seeRoad,
      });
    else if (jams.full >= NEARLY)
      traffic.push({
        id: "first-traffic",
        tone: "warn",
        says: `A road is ${jams.full < 1 ? "nearly full" : "full"}. See where.`,
        show: seeRoad,
      });
    // Whichever of crime and traffic holds back more comes first.
    if (jams.held > crime.held) all.push(...traffic.splice(0));
    if (crime.held >= CRIME_NOTICE)
      all.push({
        id: "crime",
        tone: "warn",
        says: `Crime holds back ${buildings(crime.held)}. Build a police station.`,
        show: () => onlayer("crime"),
      });
    else if (crime.some >= CRIME_NOTICE)
      all.push({
        id: "first-crime",
        tone: "warn",
        says: "Crime is starting. A police station keeps it down.",
        show: () => onlayer("crime"),
      });
    all.push(...traffic);
    if (demand.homes.has >= FIRES_NOTICE && !city.tiles.includes("fire"))
      all.push({
        id: "first-fire",
        tone: "warn",
        says: `Fires can start ${demand.homes.has < FIRES_FROM ? "soon" : "any day"}. A fire station keeps them small.`,
        show: () => onlayer("fire"),
      });
    return all;
  });
  const alert = $derived(alerts.find(({ id }) => !closed.includes(id)));
</script>

<div class="alerts" role="status">
  {#if alert}
    <div class="panel">
      <i class={alert.tone}></i>
      <span>{alert.says}</span>
      {#if alert.show}
        <button type="button" class="button ghost" onclick={alert.show}>Show</button>
      {/if}
      <button type="button" class="button ghost" aria-label="Close" onclick={() => close(alert)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </div>
  {/if}
</div>

<style>
  .alerts {
    margin-left: auto;
    pointer-events: auto;
  }

  .panel {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 0 var(--space-1) 0 var(--space-4);
    background: var(--color-surface-raised);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }

  i {
    flex: none;
    width: var(--space-2);
    height: var(--space-2);
    border-radius: 50%;
  }

  .warn {
    background: var(--color-warn);
  }

  .danger {
    background: var(--color-danger);
  }

  .button {
    min-height: 2.5rem;
    padding: 0 var(--space-3);
    color: var(--color-accent);
  }

  svg {
    display: block;
    width: 1rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }
</style>
