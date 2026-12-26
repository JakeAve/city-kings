<script lang="ts">
  import { CRIME_NOTICE } from "./balance";
  import type { Layer } from "./draw";
  import type { Game } from "./game.svelte";

  let { game, onshow }: { game: Game; onshow: (layer: Layer["color"]) => void } = $props();

  type Alert = { id: string; tone: "warn" | "danger"; says: string; show: () => void };

  /** What the player has closed. It stays closed until the city is opened again. */
  let closed = $state.raw<string[]>([]);

  const buildings = (many: number) => `${many.toLocaleString()} building${many === 1 ? "" : "s"}`;
  /** Everything there is to say, the most urgent first. Only the first is shown. */
  const alerts = $derived.by((): Alert[] => {
    const { some, held } = game.crime;
    const crime = { tone: "warn", show: () => onshow("crime") } as const;
    if (held >= CRIME_NOTICE)
      return [
        {
          ...crime,
          id: "crime",
          says: `Crime holds back ${buildings(held)}. Build a police station.`,
        },
      ];
    if (some >= CRIME_NOTICE)
      return [
        {
          ...crime,
          id: "first-crime",
          says: "Crime is starting. A police station keeps it down.",
        },
      ];
    return [];
  });
  const alert = $derived(alerts.find(({ id }) => !closed.includes(id)));
</script>

<div class="alerts" role="status">
  {#if alert}
    <div class="panel">
      <i class={alert.tone}></i>
      <span>{alert.says}</span>
      <button type="button" class="button ghost" onclick={alert.show}>Show</button>
      <button
        type="button"
        class="button ghost"
        aria-label="Close"
        onclick={() => (closed = [...closed, alert.id])}
      >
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
    width: 1rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }
</style>
