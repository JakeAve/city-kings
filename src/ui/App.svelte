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
  /** Each city has its own, so that a late save can't be taken for the next city's. */
  let autosave = $state.raw<Autosave | null>(null);

  let notSaved = $state<HTMLDialogElement>();
  let busy = $state(false);
  /** What came of the player's last try at fixing a failed save. */
  let result = $state<string | null>(null);

  function showNotSaved() {
    result = null;
    if (!notSaved?.open) notSaved?.showModal();
  }

  async function tryAgain() {
    if (!autosave) return;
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
    game = new Game(city.city, (autosave = new Autosave(city.save)));
  }
  /** Plays a city, or lets go of it if that can't be. */
  async function enter(city: OpenCity) {
    if (open) return city.close();
    try {
      play(city);
    } catch (problem) {
      open = game = autosave = null;
      await city.close();
      throw problem;
    }
  }

  async function leave() {
    const [playing, saving] = [game, autosave];
    if (!playing || !saving) return;
    // The player can start time again during a slow save, and what passed then must be saved too.
    do {
      playing.setSpeed(0);
      saving.changed();
      await saving.now();
    } while (playing.speed && saving.state !== "failed");
    if (game !== playing) return;
    if (saving.state === "failed") return showNotSaved();
    await close();
  }
  async function close() {
    const [city, saving] = [open, autosave];
    open = game = autosave = null;
    // Another tab may only have the city once nothing here writes to it.
    await saving?.forget();
    await city?.close();
  }
</script>

<svelte:head>
  <title>{open ? `${open.city.name} · City Kings` : "City Kings"}</title>
</svelte:head>
<svelte:document
  onvisibilitychange={() => {
    sound.hidden(document.hidden);
    if (document.hidden) void autosave?.now();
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
  onpagehide={() => autosave?.now()}
  onbeforeunload={(event) => {
    // The last moment of a running city isn't worth a warning at every close. This save often still makes it.
    if (autosave && autosave.state !== "saved") event.preventDefault();
    void autosave?.now();
  }}
/>

{#if game && autosave}
  {#key game}
    <Play {game} saving={autosave.state} {showNotSaved} {keepCopy} {leave} />
  {/key}
{:else}
  <Start bind:folder onopen={enter} />
{/if}

{#if open && autosave}
  <dialog
    class="panel wide"
    bind:this={notSaved}
    aria-labelledby="not-saved"
    {@attach (dialog) => {
      if (autosave?.state === "failed") showNotSaved();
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
