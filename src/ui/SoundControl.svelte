<script lang="ts">
  import { tooltip } from "./commands";
  import Icon from "./Icon.svelte";
  import { sound } from "./sound.svelte";
  import Switch from "./Switch.svelte";

  const VOLUMES = [
    { key: "music", name: "Music" },
    { key: "effects", name: "Effects" },
  ] as const;
  const muted = $derived(sound.settings.muted);
</script>

<button
  type="button"
  class="button small icon"
  aria-label={muted ? "Sound, muted" : "Sound"}
  title={`Sound. ${tooltip("mute")}`}
  popovertarget="sound"
>
  <Icon name={muted ? "muted" : "sound"} />
</button>
<div class="panel over menu" id="sound" popover>
  {#each VOLUMES as { key, name } (key)}
    <label>
      <span>{name}</span>
      <input
        type="range"
        min="0"
        max="100"
        value={Math.round(sound.settings[key] * 100)}
        disabled={muted}
        oninput={(event) => sound.set({ [key]: event.currentTarget.valueAsNumber / 100 })}
        onchange={() => key === "effects" && sound.effect("build")}
      />
    </label>
  {/each}
  <Switch label="Mute all" on={muted} onchange={(on) => sound.set({ muted: on })} />
</div>

<style>
  div {
    width: 17rem;
    padding: var(--space-3) var(--space-4) var(--space-2);
    font-size: var(--text-sm);
  }

  label {
    display: grid;
    grid-template-columns: 4rem 1fr;
    align-items: center;
    gap: var(--space-3);
    min-height: var(--size-control);
  }

  input {
    width: 100%;
    margin: 0;
    accent-color: var(--color-accent);
  }
</style>
