<script lang="ts">
  import { Autosave } from "../save/autosave.svelte";
  import { ENDING, pack } from "../save/format";
  import { download, explain, fileName, mayWrite, type Folder, type OpenCity } from "../save/store";
  import { wake } from "../sim/tick";
  import { Game } from "./game.svelte";
  import Play from "./Play.svelte";
  import { setTheme, themeNow } from "./settings";
  import { sound } from "./sound.svelte";
  import Start from "./Start.svelte";

  setTheme(themeNow());

  let folder = $state.raw<Folder | null>(null);
  let open = $state.raw<OpenCity | null>(null);
  let game = $state.raw<Game | null>(null);
  const autosave = new Autosave(async () => open?.save());

  let notSaved = $state<HTMLDialogElement>();
  let busy = $state(false);
  /** What came of the player's last try at fixing a failed save. */
  let result = $state<string | null>(null);

  function showNotSaved() {
    result = null;
    if (!notSaved?.open) notSaved?.showModal();
  }

  async function tryAgain() {
    busy = true;
    try {
      if (folder && "queryPermission" in folder) await mayWrite(folder, true);
      await autosave.now();
      result = autosave.state === "failed" ? "Tried again. It still isn't saved." : null;
    } catch (problem) {
      result = explain(problem);
    } finally {
      busy = false;
    }
  }

  async function keepCopy() {
    if (!open) return;
    try {
      download(fileName(open.city.name) + ENDING, await pack(open.city));
    } catch (problem) {
      showNotSaved();
      result = explain(problem);
    }
  }

  function play(city: OpenCity) {
    wake(city.city);
    open = city;
    game = new Game(city.city, autosave);
  }

  async function leave() {
    // Time that passed while it was being saved would be lost.
    game?.setSpeed(0);
    autosave.changed();
    await autosave.now();
    if (autosave.state === "failed") return showNotSaved();
    await close();
  }
  async function close() {
    const old = open;
    open = game = null;
    autosave.forget();
    await old?.close();
  }
</script>

<svelte:head>
  <title>{open ? `${open.city.name} · City Kings` : "City Kings"}</title>
</svelte:head>
<svelte:document
  onvisibilitychange={() => {
    sound.hidden(document.hidden);
    if (document.hidden) void autosave.now();
  }}
/>
<!-- Sound may only begin with a press or a key. -->
<svelte:window
  onpointerdown={sound.unlock}
  onpointerup={sound.unlock}
  onkeydown={sound.unlock}
  onclick={(event) => {
    if ((event.target as Element).closest("button, a, label")) sound.effect("click");
  }}
  onpagehide={() => autosave.now()}
  onbeforeunload={(event) => {
    if (autosave.state !== "saved") event.preventDefault();
  }}
/>

{#if game}
  <Play {game} saving={autosave.state} {showNotSaved} {keepCopy} {leave} />
{:else}
  <Start bind:folder onopen={play} />
{/if}

{#if open}
  <dialog
    class="panel wide"
    bind:this={notSaved}
    aria-labelledby="not-saved"
    {@attach (dialog) => {
      if (autosave.state === "failed") showNotSaved();
      else dialog.close();
    }}
  >
    <h2 id="not-saved">Couldn't save</h2>
    <p>{autosave.error && explain(autosave.error)}</p>
    <p class="muted">
      {open.city.name} is safe while this tab stays open. Try again, or download a copy that you can
      open from the first screen.
    </p>
    <p class="error" role="alert">{result}</p>
    <div class="actions">
      <button type="button" class="button ghost" onclick={() => notSaved?.close()}>
        Keep playing
      </button>
      <button type="button" class="button danger" onclick={close}>Leave without saving</button>
      <button type="button" class="button" onclick={keepCopy}>Download a copy</button>
      <button type="button" class="button primary" disabled={busy} onclick={tryAgain}>
        Try again
      </button>
    </div>
  </dialog>
{/if}

<style>
  .wide {
    width: min(40rem, 100% - 2 * var(--space-5));
  }
</style>
