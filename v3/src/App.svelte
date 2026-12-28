<script lang="ts">
  import { onMount } from "svelte";
  import { Game } from "./page/game.svelte";
  import Town from "./page/Town.svelte";
  import { number } from "./page/words";
  import {
    addCity,
    canPickFolder,
    type Folder,
    type Listed,
    listCities,
    mayWrite,
    openCity,
    pickFolder,
    reason,
    rememberedFolder,
    rememberFolder,
  } from "./save/store";
  import { type City, MAPS, newCity, pack, unpack } from "./sim";

  /** The folder from last time, or the one just picked. */
  let folder: Folder | null = $state.raw(null);
  /** The folder may be used, so its cities are listed. */
  let isOpen = $state(false);
  let cities: Listed[] = $state.raw([]);
  let game: Game | null = $state.raw(null);
  let problem: string | null = $state(null);
  /** Nothing can be clicked twice. */
  let isBusy = $state(true);
  let hasPicker = $state(true);
  /** False until it is known whether the folder may be used. */
  let isReady = $state(false);

  let name = $state("New city");
  let seed = $state(Math.floor(Math.random() * 1e6));
  let map: "river" | "empty" = $state("river");
  let size = $state(MAPS[0]!);
  let funds: number | null = $state(null);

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
    isOpen = false;
    cities = await listCities(folder!);
    isOpen = true;
  }

  onMount(async () => {
    await attempt(async () => {
      hasPicker = canPickFolder();
      if (!hasPicker) return;
      folder = await rememberedFolder();
      if (folder && (await mayWrite(folder, false))) await list();
    });
    isReady = true;
  });

  const pick = () =>
    attempt(async () => {
      folder = await pickFolder();
      await rememberFolder(folder);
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
  /** In a file of its own, or without a folder only on the page. */
  async function add(city: City, isNew: boolean) {
    const text = pack(city);
    if (!hasPicker) game = await Game.start(text, null, null, isNew);
    else game = await Game.start(text, folder, await addCity(folder!, city.name, text));
  }
  const start = () =>
    attempt(async () => {
      const city = newCity({
        name: name.trim() || "City",
        seed,
        map,
        size,
        funds: funds ?? undefined,
      });
      await add(city, true);
    });
  /** A file from anywhere. With a folder, a copy of it is added there. */
  const read = (input: HTMLInputElement) =>
    attempt(async () => {
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      await add(unpack(await file.text()), false);
    });
  const leave = () => {
    game = null;
    if (hasPicker) void attempt(list);
  };
</script>

{#if game}
  <Town {game} onleave={leave} />
{:else}
  <main class="start">
    <h1>City Kings 3</h1>
    <p>Beta, unstable. A city may stop opening after an update.</p>
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}

    {#if isBusy && isReady}<p role="status">One moment…</p>{/if}

    {#if !isReady}
      <p>Looking for your cities…</p>
    {:else if hasPicker && !isOpen}
      {#if folder}
        <p>
          Your cities are in the folder "{folder.name}". The browser needs your OK to open it again.
        </p>
        <button disabled={isBusy} onclick={allow}>Open {folder.name}</button>
        <button disabled={isBusy} onclick={pick}>Choose another folder</button>
      {:else}
        <p>Choose a folder on your computer to keep your cities in. Each city is one file.</p>
        <button disabled={isBusy} onclick={pick}>Choose a folder</button>
      {/if}
    {:else}
      {#if hasPicker}
        <h2>Cities in {folder?.name}</h2>
        <ul>
          {#each cities as { file, saved, bytes } (file)}
            <li>
              <button disabled={isBusy} onclick={() => open(file)}>{file}</button>
              {new Date(saved).toLocaleString()}, {number(bytes / 1000)} KB
            </li>
          {:else}
            <li>None yet.</li>
          {/each}
        </ul>
        <button disabled={isBusy} onclick={() => attempt(list)}>Look again</button>
        <button disabled={isBusy} onclick={pick}>Choose another folder</button>
      {:else}
        <p>
          This browser can't save to a folder, so a city is only saved when you click Download.
          Chrome and Edge on a computer save by themselves.
        </p>
      {/if}
      <p>
        <label>
          {hasPicker ? "Copy a city file into this folder" : "Open a city file"}
          <input type="file" disabled={isBusy} onchange={(event) => read(event.currentTarget)} />
        </label>
      </p>

      <h2>New city</h2>
      <form
        onsubmit={(event) => {
          event.preventDefault();
          void start();
        }}
      >
        <label>Name <input bind:value={name} maxlength="40" required /></label>
        <label>Seed <input type="number" min="0" step="1" bind:value={seed} required /></label>
        <label>
          Land
          <select bind:value={map}>
            <option value="river">River</option>
            <option value="empty">Empty</option>
          </select>
        </label>
        <label>
          Map
          <select bind:value={size}>
            {#each MAPS as each (each.name)}
              <option value={each}>{each.name}, {each.width} by {each.height} tiles</option>
            {/each}
          </select>
        </label>
        <label>
          Money <input type="number" min="0" bind:value={funds} placeholder="As the rules say" />
        </label>
        <button disabled={isBusy}>Start</button>
      </form>
    {/if}
  </main>
{/if}
