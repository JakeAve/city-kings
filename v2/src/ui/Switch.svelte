<script lang="ts">
  let {
    label,
    hint,
    on,
    onchange,
  }: { label: string; hint?: string; on: boolean; onchange: (on: boolean) => void } = $props();
  const id = $props.id();
</script>

<div class="row">
  <div>
    <span id="{id}-label">{label}</span>
    {#if hint}<p class="muted" id="{id}-hint">{hint}</p>{/if}
  </div>
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-labelledby="{id}-label"
    aria-describedby={hint && `${id}-hint`}
    onclick={() => onchange(!on)}
  >
    <span class="knob"></span>
  </button>
</div>

<style>
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    padding: var(--space-2) 0;
  }

  p {
    margin: 0;
  }

  button {
    flex: none;
    width: 2.75rem;
    padding: 0.125rem;
    border: var(--border-width) solid var(--color-text-muted);
    border-radius: 1rem;
    background: var(--color-bg);
    cursor: pointer;
  }

  .knob {
    display: block;
    width: 1.125rem;
    height: 1.125rem;
    border-radius: 50%;
    background: var(--color-text-muted);
    transition: translate var(--duration-fast);
  }

  button[aria-checked="true"] {
    border-color: var(--color-accent);
    background: var(--color-accent);
  }

  button[aria-checked="true"] .knob {
    background: var(--color-on-accent);
    translate: 1.25rem;
  }
</style>
