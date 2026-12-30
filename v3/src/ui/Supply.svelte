<script lang="ts">
  import type { Game } from "../page/game.svelte";
  import { number, words } from "../page/words";

  let { game, kind }: { game: Game; kind: "power" | "water" } = $props();

  const report = $derived(game.now[kind]);
  const without = $derived("dark" in report ? report.dark : report.dry);
  const used = $derived(Math.ceil(report.uses));
  const made = $derived(Math.floor(report.makes));
</script>

<div>
  <div class="row between">
    <span>{words(kind)}</span>
    <span><strong>{number(used)}</strong> of {number(made)} used</span>
  </div>
  <progress
    class={{ short: without }}
    max={made || 1}
    value={used}
    aria-label="{words(kind)} used"
  ></progress>
  {#if without}
    <p class="problem">{number(without)} {without === 1 ? "lot" : "lots"} without {kind}</p>
  {/if}
</div>

<style>
  progress {
    display: block;
    width: 100%;
    height: var(--space-2);
    accent-color: var(--color-accent);
  }
  progress.short {
    accent-color: var(--color-danger);
  }
</style>
