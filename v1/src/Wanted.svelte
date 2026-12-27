<script lang="ts">
  import { NAMES } from "./build";
  import { ZONES, type Zone } from "./city";
  import type { Demand, Lack } from "./simulate";

  let { demand, lacks }: { demand: Record<Zone, Demand>; lacks: Record<Zone, Lack> } = $props();

  /** A bar is full when this part of what the city has, or wants, is missing or too many. */
  const FULL = 0.2;

  /** From -1, far too many, to 1, many more wanted. */
  function level({ has, wants, most }: Demand): number {
    if (has < wants) return Math.min(1, (wants - has) / wants / FULL);
    if (has > most) return -Math.min(1, (has - most) / has / FULL);
    return 0;
  }
  const rows = $derived(ZONES.map((zone) => ({ zone, now: level(demand[zone]) })));
</script>

<section aria-labelledby="wanted">
  <h2 id="wanted">Wanted</h2>
  {#each rows as { zone, now } (zone)}
    <div class="row">
      <span>{NAMES[zone]}</span>
      <!-- The land is there. What its lots are waiting for is power. -->
      {#if lacks[zone]}
        <span class="lacks">Needs power</span>
      {:else}
        <span class="muted">{now > 0 ? "More" : now < 0 ? "Too many" : "Enough"}</span>
      {/if}
    </div>
    <div class="bar" aria-hidden="true">
      <div
        class={["fill", zone]}
        style:left="{50 + Math.min(0, now) * 50}%"
        style:width="{Math.abs(now) * 50}%"
      ></div>
    </div>
  {/each}
</section>

<style>
  section {
    padding: var(--space-3);
    border-top: var(--border-width) solid var(--color-border);
    font-size: var(--text-sm);
  }

  h2 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-sm);
  }

  .row {
    display: flex;
    justify-content: space-between;
  }

  .lacks {
    color: var(--color-warn);
  }

  .bar {
    position: relative;
    height: var(--space-2);
    margin: var(--space-1) 0 var(--space-3);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-bg);
    overflow: hidden;
  }

  /* The middle, where the city has enough. */
  .bar::after {
    content: "";
    position: absolute;
    inset: 0 50%;
    width: var(--border-width);
    background: var(--color-text-muted);
  }

  .fill {
    position: absolute;
    inset-block: 0;
  }

  .homes {
    background: var(--color-map-homes);
  }

  .shops {
    background: var(--color-map-shops);
  }

  .works {
    background: var(--color-map-works);
  }
</style>
