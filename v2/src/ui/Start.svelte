<script lang="ts">
  import { ENDING } from "../save/format";
  import {
    addCity,
    browserFolder,
    canPickFolder,
    deleteCity,
    download,
    explain,
    importCity,
    isKept,
    keepStorage,
    listCities,
    mayWrite,
    openCity,
    pickFolder,
    readCity,
    rememberedFolder,
    rememberFolder,
    type Folder,
    type Listed,
    type OpenCity,
  } from "../save/store";
  import type { City } from "../sim/city";
  import Icon from "./Icon.svelte";
  import Logo from "./Logo.svelte";
  import NewCity from "./NewCity.svelte";
  import Scenarios from "./Scenarios.svelte";
  import SoundControl from "./SoundControl.svelte";
  import { count, dollars } from "./text";

  let {
    folder = $bindable(),
    onopen,
  }: { folder: Folder | null; onopen: (city: OpenCity) => Promise<void> } = $props();

  /** The player's own folder, when the browser wants a click before opening it again. */
  let locked = $state.raw<Folder | null>(null);
  /** Whether `folder` is one the player picked. */
  let own = $state(false);
  /** Whether the browser may clear its own storage without asking. */
  let risky = $state(false);
  let cities = $state.raw<Listed[] | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);

  let deleting = $state.raw<Listed | null>(null);
  let confirm = $state<HTMLDialogElement>();
  let upload = $state<HTMLInputElement>();

  const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

  /** Does one thing at a time, and says what went wrong. */
  async function attempt(work: () => Promise<void>) {
    if (busy) return;
    busy = true;
    error = null;
    try {
      await work();
    } catch (problem) {
      error = explain(problem);
    } finally {
      busy = false;
    }
  }

  async function use(next: Folder, picked: boolean) {
    cities = await listCities(next);
    folder = next;
    own = picked;
    locked = null;
    risky = !picked && !(await isKept());
  }
  async function keep() {
    if (!own) risky = !(await keepStorage());
  }
  const useBrowser = async () => use(await browserFolder(), false);

  async function begin() {
    const last = await rememberedFolder();
    if (!last) return useBrowser();
    if (!(await mayWrite(last, false))) {
      // It may still be here from before the last city.
      folder = null;
      locked = last;
      return;
    }
    try {
      await use(last, true);
    } catch (problem) {
      // The folder is gone, so carry on without it.
      await useBrowser();
      throw problem;
    }
  }
  void attempt(begin);

  const choose = () =>
    attempt(async () => {
      const next = await pickFolder();
      await use(next, true);
      await rememberFolder(next);
    });
  const unlock = () =>
    attempt(async () => {
      if (await mayWrite(locked!, true)) await use(locked!, true);
    });
  const leaveFolder = () =>
    attempt(async () => {
      await useBrowser();
      await rememberFolder(null);
    });

  const start = (city: City) =>
    attempt(async () => {
      void keep();
      await onopen(await addCity(folder!, city));
    });
  const carryOn = (file: string) =>
    attempt(async () => {
      void keep();
      await onopen(await openCity(folder!, file));
    });
  const remove = () =>
    attempt(async () => {
      await deleteCity(folder!, deleting!.file);
      await use(folder!, own);
    });
  const bringIn = () =>
    attempt(async () => {
      const file = upload?.files?.[0];
      if (!file) return;
      void keep();
      await importCity(folder!, file).finally(() => (upload!.value = ""));
      await use(folder!, own);
    });

  const nameOf = (city: Listed) => city.head?.name ?? city.file.slice(0, -ENDING.length);
</script>

<main>
  <header>
    <Logo --size="3rem" />
    <h1>City Kings</h1>
    <a href="../v1/">Version 1</a>
    <SoundControl />
  </header>

  <p class="error" role="alert">{error}</p>

  <div class="columns">
    <div class="side">
      <NewCity ready={!!folder && !busy} taken={(cities ?? []).map(nameOf)} onstart={start} />
      <Scenarios ready={!!folder && !busy} onstart={start} />
    </div>

    <div class="side">
      <section class="panel" aria-labelledby="cities">
        <h2 id="cities">Your cities</h2>
        {#if locked}
          <p>Your cities are in the folder <strong>{locked.name}</strong>.</p>
          <button type="button" class="button primary" disabled={busy} onclick={unlock}>
            Open the folder
          </button>
        {:else if cities?.length}
          <ul>
            {#each cities as city (city.file)}
              <li>
                {#if city.head}
                  <button
                    type="button"
                    class="city"
                    disabled={busy}
                    onclick={() => carryOn(city.file)}
                  >
                    <strong>{city.head.name}</strong>
                    <span class="muted">
                      {city.head.year} · {count(city.head.people)} people ·
                      {dollars(city.head.funds)}
                    </span>
                    <span class="muted">Saved {when.format(city.saved)}</span>
                  </button>
                {:else}
                  <div class="city">
                    <strong>{nameOf(city)}</strong>
                    <span class="error">{city.problem}</span>
                  </div>
                {/if}
                <button
                  type="button"
                  class="button small icon ghost"
                  aria-label="Download {nameOf(city)}"
                  title="Download"
                  disabled={busy}
                  onclick={() =>
                    attempt(async () => download(city.file, await readCity(folder!, city.file)))
                  }
                >
                  <Icon name="download" />
                </button>
                <button
                  type="button"
                  class="button small icon ghost"
                  aria-label="Delete {nameOf(city)}"
                  title="Delete"
                  disabled={busy}
                  onclick={() => {
                    deleting = city;
                    confirm?.showModal();
                  }}
                >
                  <Icon name="trash" />
                </button>
              </li>
            {/each}
          </ul>
        {:else if cities}
          <p class="empty muted">No cities here yet. Start one, and it is saved as you play.</p>
        {/if}

        {#if !locked && folder}
          <p class="muted where">
            {#if own}
              Saved in the folder <strong>{folder.name}</strong>.
            {:else}
              Saved in this browser. Clearing the browser's data deletes them.
              {#if risky && cities?.length}
                The browser may also delete them by itself, to make room or after a long time away.
                Download the ones you want to keep.
              {/if}
            {/if}
          </p>
        {/if}
        <div class="actions">
          {#if folder}
            <button
              type="button"
              class="button small"
              disabled={busy}
              onclick={() => upload?.click()}
            >
              Open a city file
            </button>
            <input
              type="file"
              accept={ENDING}
              hidden
              bind:this={upload}
              onchange={bringIn}
              aria-label="City file"
            />
          {/if}
          {#if own || locked}
            <button type="button" class="button small" disabled={busy} onclick={leaveFolder}>
              Save in this browser
            </button>
          {/if}
          {#if canPickFolder()}
            <button type="button" class="button small" disabled={busy} onclick={choose}>
              {own || locked ? "Another folder" : "Save in a folder"}
            </button>
          {/if}
        </div>
      </section>
    </div>
  </div>
</main>

<dialog
  class="panel"
  bind:this={confirm}
  aria-labelledby="delete"
  onclose={(event) => {
    if (event.currentTarget.returnValue === "delete") void remove();
    event.currentTarget.returnValue = "";
  }}
>
  <h2 id="delete">Delete {deleting && nameOf(deleting)}?</h2>
  <p>You can't get it back unless you downloaded a copy.</p>
  <form method="dialog" class="actions">
    <!-- svelte-ignore a11y_autofocus -->
    <button class="button" value="" autofocus>Keep it</button>
    <button class="button danger sure" value="delete">Delete</button>
  </form>
</dialog>

<style>
  main {
    box-sizing: border-box;
    max-width: 72rem;
    margin: 0 auto;
    padding: var(--space-5);
  }

  header {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-5);
  }

  h1 {
    margin: 0;
    font-size: var(--text-3xl);
  }

  header a {
    margin-left: auto;
    color: var(--color-text-muted);
    font-size: var(--text-sm);
  }

  .columns {
    display: grid;
    gap: var(--space-5);
  }

  @media (min-width: 56rem) {
    .columns {
      grid-template-columns: 5fr 3fr;
      align-items: start;
    }
  }

  .side {
    display: grid;
    gap: var(--space-5);
    min-width: 0;
  }

  /* All of it fits on a small laptop. */
  @media (max-height: 48rem) {
    main {
      padding-block: var(--space-2);
    }

    header {
      margin-bottom: var(--space-3);
    }

    .side {
      gap: var(--space-3);
    }
  }

  section {
    padding: var(--space-5);
  }

  h2 {
    margin: 0 0 var(--space-4);
    font-size: var(--text-lg);
  }

  ul {
    max-height: 24rem;
    margin: 0 calc(-1 * var(--space-2));
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1) var(--space-2);
  }

  .city {
    display: grid;
    flex: 1;
    min-width: 0;
    padding: var(--space-2) var(--space-3);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-raised);
    color: var(--color-text);
    font: inherit;
    text-align: left;
  }

  button.city {
    cursor: pointer;
  }

  button.city:hover {
    border-color: var(--color-accent);
  }

  .city strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .empty {
    padding: var(--space-5);
    border: var(--border-width) dashed var(--color-border);
    border-radius: var(--radius-md);
    text-align: center;
  }

  .where {
    margin-bottom: var(--space-3);
  }
</style>
