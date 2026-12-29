<script lang="ts">
  import { paint } from "../page/draw";
  import { type City, MAPS, newCity } from "../sim";
  import Icon from "./Icon.svelte";

  let {
    busy,
    oncancel,
    onstart,
  }: { busy: boolean; oncancel: () => void; onstart: (city: City) => void } = $props();

  const LANDS = [
    ["river", "River"],
    ["empty", "Empty"],
  ] as const;
  const randomSeed = () => Math.floor(Math.random() * 1e6);

  let name = $state("New city");
  let seed = $state(randomSeed());
  let map: "river" | "empty" = $state("river");
  let size = $state(MAPS[0]!);
  let funds: number | null = $state(null);
  let canvas: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    if (!canvas) return;
    const land = paint(newCity({ name: "Preview", seed: seed || 0, map, size }), null);
    canvas.width = land.width;
    canvas.height = land.height;
    canvas.getContext("2d")!.drawImage(land, 0, 0);
  });

  function start(event: SubmitEvent) {
    event.preventDefault();
    onstart(newCity({ name: name.trim() || "City", seed, map, size, funds: funds ?? undefined }));
  }
</script>

<form class="panel col" aria-label="New city" onsubmit={start}>
  <div class="row between">
    <h2>New city</h2>
    <button type="button" class="button square" aria-label="Cancel" onclick={oncancel}>
      <Icon name="close" />
    </button>
  </div>
  <label class="field">City name <input bind:value={name} maxlength="40" required /></label>
  <canvas bind:this={canvas} aria-label="The land from above"></canvas>
  <div class="row">
    <div class="row grow" role="group" aria-label="Land">
      {#each LANDS as [value, label] (value)}
        <button
          type="button"
          class="button grow"
          aria-pressed={map === value}
          onclick={() => (map = value)}
        >
          {label}
        </button>
      {/each}
    </div>
    <button
      type="button"
      class="button"
      disabled={map === "empty"}
      onclick={() => (seed = randomSeed())}
    >
      <Icon name="another" />Another
    </button>
  </div>
  <label class="field">
    Map size
    <select bind:value={size}>
      {#each MAPS as each (each.name)}
        <option value={each}>{each.name}, {each.width} by {each.height} tiles</option>
      {/each}
    </select>
  </label>
  <details>
    <summary>More options: seed and money</summary>
    <div class="row">
      <label class="field grow">
        Seed <input type="number" min="0" step="1" bind:value={seed} required />
      </label>
      <label class="field grow">
        Money <input type="number" min="0" bind:value={funds} placeholder="As the rules say" />
      </label>
    </div>
  </details>
  <button class="button primary" disabled={busy}>Start building</button>
</form>

<style>
  form {
    margin-top: auto;
    min-height: 0;
    overflow-y: auto;
    gap: var(--space-3);
  }
  form > * {
    flex: none;
  }
  canvas {
    width: 100%;
    height: var(--size-preview);
    object-fit: cover;
    image-rendering: pixelated;
    border-radius: var(--radius-md);
  }
  summary {
    min-height: var(--size-button);
    align-content: center;
    cursor: pointer;
  }
</style>
