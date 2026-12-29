<script lang="ts">
  import { onMount } from "svelte";
  import { Game } from "../page/game.svelte";
  import {
    addCity,
    browserFolder,
    canPickFolder,
    downloadFile,
    ENDING,
    type Folder,
    type Listed,
    listCities,
    mayWrite,
    openCity,
    pickFolder,
    reason,
    rememberedFolder,
    rememberFolder,
  } from "../save/store";
  import { type City, pack, unpack } from "../sim";
  import Icon from "./Icon.svelte";
  import NewCity from "./NewCity.svelte";
  import Play from "./Play.svelte";

  /** The folder from last time, the one just picked, or the browser's own. */
  let folder: Folder | null = $state.raw(null);
  /** The folder is one in the browser's storage, because this browser can't pick one. */
  let inBrowser = $state(false);
  /** The folder may be used, so its cities are listed. */
  let isOpen = $state(false);
  let cities: Listed[] = $state.raw([]);
  let game: Game | null = $state.raw(null);
  let problem: string | null = $state(null);
  /** Nothing can be clicked twice. */
  let isBusy = $state(true);
  /** False until it is known whether the folder may be used. */
  let isReady = $state(false);
  let isMaking = $state(false);

  const newest = $derived(cities[0]);

  /** Does one thing at a time and says what went wrong. */
  async function attempt(work: () => Promise<void>) {
    isBusy = true;
    problem = null;
    try {
      await work();
    } catch (error) {
      problem = reason(error);
    }
    isBusy = false;
  }
  async function list() {
    cities = await listCities(folder!);
    isOpen = true;
  }

  onMount(async () => {
    await attempt(async () => {
      if (canPickFolder()) {
        folder = await rememberedFolder();
        if (folder && (await mayWrite(folder, false))) await list();
      } else {
        inBrowser = true;
        folder = await browserFolder();
        if (folder) await list();
      }
    });
    isReady = true;
  });

  const pick = () =>
    attempt(async () => {
      const picked = await pickFolder();
      await rememberFolder(picked);
      folder = picked;
      // Never the cities of the folder before under this one's name.
      cities = [];
      isOpen = false;
      await list();
    });
  const allow = () =>
    attempt(async () => {
      if (await mayWrite(folder!, true)) await list();
      else problem = "Without permission, City Kings can't read or save cities in this folder.";
    });
  const open = (file: string) =>
    attempt(async () => {
      const { open, text } = await openCity(folder!, file);
      game = await Game.start(text, folder, open);
    });
  /** In a file of its own if there is a folder, or else only on the page. */
  async function add(city: City, isNew: boolean) {
    const text = pack(city);
    if (!isOpen) game = await Game.start(text, null, null, isNew);
    else {
      // Without this a browser may delete what it keeps when it runs short of space.
      if (inBrowser) void navigator.storage.persist?.();
      game = await Game.start(text, folder, await addCity(folder!, city.name, text));
    }
    isMaking = false;
  }
  const read = (input: HTMLInputElement) =>
    attempt(async () => {
      const file = input.files?.[0];
      input.value = "";
      if (file) await add(unpack(await file.text()), false);
    });
  const leave = () => {
    game = null;
    if (isOpen) void attempt(list);
  };

  const cityName = (file: string) => file.slice(0, -ENDING.length);
  function when(saved: number) {
    const date = new Date(saved);
    const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    if (date.toDateString() === new Date().toDateString()) return `Saved today, ${time}`;
    return `Saved ${date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
  }
</script>

<!-- Files may have changed while the player was away. -->
<svelte:window
  onfocus={() => {
    if (!game && isOpen && !isBusy) void attempt(list);
  }}
/>

{#snippet file(label: string, classes: string)}
  <label class="button file {classes}">
    <Icon name="file" />{label}
    <input type="file" disabled={isBusy} onchange={(event) => read(event.currentTarget)} />
  </label>
{/snippet}

{#snippet keep(name: string)}
  {#if inBrowser}
    <button
      class="button square"
      aria-label="Download {cityName(name)}"
      onclick={() => attempt(() => downloadFile(folder!, name))}
    >
      <Icon name="download" />
    </button>
  {/if}
{/snippet}

{#if game}
  <Play {game} onleave={leave} />
{:else}
  <main class="col">
    <header class="row">
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <path fill="currentColor" d="M4 42V14l12 11v17zM19 42V6h10v36zM32 42V25l12-11v28z" />
      </svg>
      <div>
        <h1>City Kings 3</h1>
        <p class="muted">Beta. An update may stop a city opening.</p>
      </div>
    </header>
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}

    {#if !isReady}
      <p role="status">Looking for your cities…</p>
    {:else if isMaking}
      <NewCity
        busy={isBusy}
        oncancel={() => (isMaking = false)}
        onstart={(city) => attempt(() => add(city, true))}
      />
    {:else if !inBrowser && !isOpen}
      <section class="panel col card">
        {#if folder}
          <h2>Welcome back</h2>
          <p>Your browser wants a tap before City Kings can open your folder again.</p>
          <button class="button primary" disabled={isBusy} onclick={allow}>
            <Icon name="folder" />Open “{folder.name}” again
          </button>
          <button class="button" disabled={isBusy} onclick={pick}>Choose another folder</button>
        {:else}
          <h2>Choose a folder for your cities</h2>
          <p>
            Each city is one file in it, on your computer only. City Kings opens the same folder
            next time.
          </p>
          <button class="button primary" disabled={isBusy} onclick={pick}>
            <Icon name="folder" />Choose a folder
          </button>
          {@render file("Open one city file", "")}
        {/if}
      </section>
    {:else}
      <div class="row between">
        <div>
          <h3>Your cities</h3>
          <p class="muted">
            {#if !inBrowser}
              In the folder “{folder?.name}”
            {:else if isOpen}
              Kept in this browser
            {:else}
              This browser can't keep cities
            {/if}
          </p>
        </div>
        {#if !inBrowser}
          <button class="button" disabled={isBusy} onclick={pick}>
            <Icon name="folder" />Change
          </button>
        {/if}
      </div>

      <div class="cities col">
        {#if newest}
          <section class="panel col">
            <div class="row between">
              <div class="grow">
                <h2>{cityName(newest.file)}</h2>
                <p class="muted">{when(newest.saved)}</p>
              </div>
              {@render keep(newest.file)}
            </div>
            <button class="button primary" disabled={isBusy} onclick={() => open(newest.file)}>
              Continue
            </button>
          </section>
          {#each cities.slice(1) as each (each.file)}
            <div class="panel row">
              <button class="city grow" disabled={isBusy} onclick={() => open(each.file)}>
                <strong>{cityName(each.file)}</strong>
                <span class="muted">{when(each.saved)}</span>
              </button>
              {@render keep(each.file)}
            </div>
          {/each}
        {:else}
          <div class="empty col">
            <p><strong>No cities here yet.</strong></p>
            <p class="muted">Start your first one, or add a city file you already have.</p>
          </div>
        {/if}
      </div>

      {#if inBrowser}
        <p class="muted">
          {#if isOpen}
            This browser can't use a folder, so cities are kept in the browser. Clearing its data
            deletes them: download the ones you care about.
          {:else}
            Download a city from its menu to keep it.
          {/if}
        </p>
      {/if}
      <div class="row">
        {@render file("Add a file", "grow")}
        <button class="button primary grow" disabled={isBusy} onclick={() => (isMaking = true)}>
          <Icon name="plus" />New city
        </button>
      </div>
    {/if}
  </main>
{/if}

<style>
  main {
    height: 100dvh;
    max-width: var(--width-column);
    margin: 0 auto;
    padding: var(--space-5) var(--space-4) var(--space-4);
    gap: var(--space-3);
  }
  header {
    gap: var(--space-3);
  }
  header svg {
    width: var(--size-button);
    height: var(--size-button);
    color: var(--color-accent);
  }
  .card {
    margin-top: auto;
    padding: var(--space-5);
    gap: var(--space-4);
  }
  .cities {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }
  .cities > * {
    flex: none;
  }
  .city {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    min-height: var(--size-button);
    border: 0;
    background: none;
    cursor: pointer;
  }
  .empty {
    align-items: center;
    text-align: center;
    padding: var(--space-6) var(--space-4);
    border: var(--border-width) dashed var(--color-border);
    border-radius: var(--radius-lg);
  }
  .file {
    position: relative;
  }
  .file input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }
  .file:focus-within {
    outline: var(--focus-ring);
  }
</style>
