<script lang="ts">
  import { Autosave } from "./autosave.svelte";
  import CityMap from "./CityMap.svelte";
  import Clock from "./Clock.svelte";
  import {
    copyCity,
    explain,
    mayWrite,
    pickFolder,
    rememberFolder,
    type Folder,
    type OpenCity,
  } from "./folder";
  import { Game } from "./game.svelte";
  import Start from "./Start.svelte";

  let root = $state.raw<Folder | null>(null);
  let open = $state.raw<OpenCity | null>(null);
  let game = $state.raw<Game | null>(null);
  const autosave = new Autosave(async () => open?.save());

  let notSaved = $state<HTMLDialogElement>();
  let busy = $state(false);
  /** What came of the player's last try at fixing a failed save. */
  let result = $state<string | null>(null);

  function showNotSaved() {
    result = null;
    notSaved?.showModal();
  }

  async function attempt(work: () => Promise<unknown>) {
    busy = true;
    result = null;
    try {
      await work();
      if (autosave.state === "failed") result = "Tried again. It still isn't saved.";
    } catch (problem) {
      result = explain(problem, "that folder");
    } finally {
      busy = false;
    }
  }

  const tryAgain = () =>
    attempt(async () => {
      await mayWrite(root!, true);
      await autosave.now();
    });

  const saveElsewhere = () =>
    attempt(async () => {
      const folder = await pickFolder();
      const old = open!;
      open = await copyCity(folder, old.city);
      root = folder;
      await rememberFolder(folder);
      await old.close();
      await autosave.now();
    });

  function play(city: OpenCity) {
    open = city;
    game = new Game(city.city, autosave);
  }

  async function leave() {
    // Days that passed while it was being saved would be lost.
    game?.setSpeed(0);
    await autosave.now();
    if (autosave.state === "failed") return showNotSaved();
    const old = open;
    open = game = null;
    await old?.close();
  }
</script>

<svelte:head>
  <title>{open ? `${open.city.name} · City Kings` : "City Kings"}</title>
</svelte:head>
<svelte:document onvisibilitychange={() => document.hidden && autosave.now()} />
<svelte:window
  onbeforeunload={(event) => {
    if (autosave.state !== "saved") event.preventDefault();
  }}
/>

<div class="game">
  <header class="panel">
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path fill="currentColor" d="M4 42V14l12 11v17zM19 42V6h10v36zM32 42V25l12-11v28z" />
    </svg>
    <h1>City Kings</h1>
    {#if open}
      <div class="city">
        <strong>{open.city.name}</strong>
        {#if autosave.state === "failed"}
          <button type="button" class="button danger" onclick={showNotSaved}>Not saved</button>
        {:else}
          <span class="muted">{autosave.state === "saved" ? "Saved" : "Saving…"}</span>
        {/if}
      </div>
      {#if game}<Clock {game} />{/if}
      <button type="button" class="button" onclick={leave}>Cities</button>
    {/if}
  </header>
  {#if game}
    <CityMap {game} />
  {:else}
    <Start bind:root onopen={play} />
  {/if}
</div>

{#if open && root}
  <dialog
    class="panel"
    bind:this={notSaved}
    aria-labelledby="not-saved"
    {@attach (dialog) => {
      if (autosave.state === "failed") showNotSaved();
      else dialog.close();
    }}
  >
    <h2 id="not-saved">Couldn't save</h2>
    <p>{autosave.error && explain(autosave.error, root.name)}</p>
    <p class="muted">
      {open.city.name} is safe while this tab stays open. Try again, or save it to another folder.
    </p>
    <p class="error" role="alert">{result}</p>
    <div class="actions">
      <button type="button" class="button ghost" onclick={() => notSaved?.close()}>Close</button>
      <button type="button" class="button" disabled={busy} onclick={saveElsewhere}>
        Choose folder
      </button>
      <button type="button" class="button primary" disabled={busy} onclick={tryAgain}>
        Try again
      </button>
    </div>
  </dialog>
{/if}

<style>
  .game {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    box-sizing: border-box;
    height: 100vh;
    padding: var(--space-3);
  }

  header {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 2.75rem;
    padding: var(--space-2) var(--space-4);
  }

  header svg {
    flex: none;
    width: 2rem;
    color: var(--color-accent);
  }

  h1 {
    flex: none;
    margin: 0;
    font-size: var(--text-xl);
  }

  /* In a narrow window the city's own name matters more. Still there for screen readers. */
  @media (max-width: 68rem) {
    header:has(.city) h1 {
      position: absolute;
      clip-path: inset(50%);
    }
  }

  .city {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
    margin-left: var(--space-3);
    padding-left: var(--space-5);
    border-left: var(--border-width) solid var(--color-border);
  }

  .city strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .city > :not(strong) {
    flex: none;
  }

  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }
</style>
