<script lang="ts">
  import { COMMANDS, keyLabel, type CommandId } from "./commands";
  import { TOOLS } from "./tools";

  let dialog = $state<HTMLDialogElement>();
  export const show = () => dialog?.showModal();

  const command = (id: CommandId) => ({
    what: COMMANDS[id].label,
    keys: keyLabel(COMMANDS[id].keys[0]),
  });
  const GROUPS: { name: string; rows: { what: string; keys: string }[] }[] = [
    { name: "Tools", rows: TOOLS.map((tool) => command(`tool-${tool}`)) },
    {
      name: "Map",
      rows: [
        { what: "Move", keys: "W A S D or arrows" },
        { what: "Move with the mouse", keys: "Drag, or right drag" },
        { what: "Turn and tilt", keys: "Shift and drag" },
        { what: "Zoom", keys: "Scroll or pinch" },
        ...(["zoom-in", "zoom-out", "zoom-whole", "turn-left", "turn-right"] as const).map(command),
        ...(["use", "cancel", "layer", "time"] as const).map(command),
      ],
    },
    {
      name: "City",
      rows: (
        [
          "pause",
          "speed-1",
          "speed-2",
          "speed-3",
          "speed-4",
          "budget",
          "report",
          "graphs",
          "news",
          "mute",
          "keys",
        ] as const
      ).map(command),
    },
  ];
</script>

<dialog class="panel" bind:this={dialog} aria-labelledby="keys">
  <h2 id="keys">Keys</h2>
  <div class="groups">
    {#each GROUPS as { name, rows } (name)}
      <section>
        <h3>{name}</h3>
        <dl>
          {#each rows as { what, keys } (what)}
            <dt>{what}</dt>
            <dd><kbd>{keys}</kbd></dd>
          {/each}
        </dl>
      </section>
    {/each}
  </div>
  <div class="actions">
    <!-- svelte-ignore a11y_autofocus -->
    <button type="button" class="button primary" autofocus onclick={() => dialog?.close()}>
      Done
    </button>
  </div>
</dialog>

<style>
  dialog {
    width: min(60rem, 100% - 2 * var(--space-5));
  }

  .groups {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
    gap: var(--space-5);
    margin-top: var(--space-4);
    font-size: var(--text-sm);
  }

  h3 {
    margin: 0 0 var(--space-2);
    color: var(--color-text-muted);
    font-size: var(--text-xs);
  }

  dl {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: var(--space-1) var(--space-3);
    margin: 0;
  }

  dd {
    margin: 0;
    text-align: right;
  }

  kbd {
    padding: 0 var(--space-1);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-bg);
    font: var(--text-xs) var(--font-sans);
    white-space: nowrap;
  }
</style>
