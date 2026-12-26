<script lang="ts">
  import type { Zone } from "../sim/city";
  import { wanted } from "./text";

  let { demand }: { demand: Record<Zone, number> } = $props();

  const ZONES: { zone: Zone; name: string }[] = [
    { zone: "homes", name: "Homes" },
    { zone: "shops", name: "Shops" },
    { zone: "works", name: "Works" },
  ];
  const rows = $derived(
    ZONES.map((each) => ({ ...each, now: Math.max(-1, Math.min(1, demand[each.zone])) })),
  );
</script>

<div class="demand" role="group" aria-label="Wanted">
  {#each rows as { zone, name, now } (zone)}
    <div title="{name}: {wanted(now)}">
      <span>{name}</span>
      <span class="unseen">: {wanted(now)}</span>
      <div class="bar" aria-hidden="true">
        <div
          class={["fill", zone]}
          style:left="{50 + Math.min(0, now) * 50}%"
          style:width="{Math.abs(now) * 50}%"
        ></div>
      </div>
    </div>
  {/each}
</div>

<style>
  .demand {
    display: flex;
    flex: none;
    gap: var(--space-3);
    font-size: var(--text-xs);
  }

  .bar {
    position: relative;
    width: 4rem;
    height: var(--space-2);
    margin-top: var(--space-1);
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
