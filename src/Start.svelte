<script lang="ts">
  import { newCity } from "./city";
  import {
    canPickFolder,
    createCity,
    explain,
    listCities,
    mayWrite,
    openCity,
    pickFolder,
    rememberedFolder,
    rememberFolder,
    type Folder,
    type Listed,
    type OpenCity,
  } from "./folder";
  import { Refused } from "./kings";

  let { root = $bindable(), onopen }: { root: Folder | null; onopen: (city: OpenCity) => void } =
    $props();

  /** The folder from last time, when the browser wants a click before opening it again. */
  let last = $state.raw<Folder | null>(null);
  let cities = $state.raw<Listed[] | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);
  /** Nothing shows until the folder from last time has been looked for. */
  let ready = $state(!canPickFolder());

  let dialog = $state<HTMLDialogElement>();
  let name = $state("");
  let nameError = $state<string | null>(null);

  const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

  async function list(folder: Folder) {
    try {
      cities = await listCities(folder);
      root = folder;
    } catch (problem) {
      // Without its folder there is nothing to list, so the player chooses one again.
      root = last = cities = null;
      if ((problem as Error).name !== "NotFoundError") throw problem;
      throw new Refused(`${folder.name} was moved or deleted.`);
    }
  }

  /** Does one thing at a time, and says what went wrong. */
  async function attempt(folder: string, work: () => Promise<void>): Promise<string | null> {
    busy = true;
    try {
      await work();
      return null;
    } catch (problem) {
      return explain(problem, folder);
    } finally {
      busy = false;
    }
  }

  async function begin() {
    const folder = root ?? (await rememberedFolder());
    error = await attempt(folder?.name ?? "", async () => {
      if (!folder) return;
      if (await mayWrite(folder, false)) await list(folder);
      else last = folder;
    });
    ready = true;
  }
  if (canPickFolder()) void begin();

  async function choose() {
    error = await attempt("that folder", async () => {
      const folder = await pickFolder();
      await list(folder);
      await rememberFolder(folder);
    });
  }

  async function reopen() {
    const folder = last!;
    error = await attempt(folder.name, async () => {
      if (!(await mayWrite(folder, true))) throw new DOMException("", "NotAllowedError");
      await list(folder);
    });
  }

  async function open(city: string) {
    const folder = root!;
    error = await attempt(folder.name, async () => onopen(await openCity(folder, city)));
  }

  function askName() {
    name = "";
    nameError = null;
    dialog?.showModal();
  }

  async function create(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault();
    const field = event.currentTarget.querySelector("input");
    if (busy || !root) return;
    const folder = root;
    nameError = name.trim()
      ? await attempt(folder.name, async () =>
          onopen(await createCity(folder, newCity(name.trim()))),
        )
      : "Give your city a name.";
    if (!nameError) return;
    field?.focus();
    // A first save that failed late has still left a city that opens.
    cities = await listCities(folder).catch(() => cities);
  }
</script>

<main>
  <section class="panel">
    {#if !canPickFolder()}
      <h2>This browser can't save cities</h2>
      <p>
        City Kings needs Chrome or Edge on a computer. It keeps your cities in a folder you choose,
        and other browsers don't let a page do that.
      </p>
    {:else if cities && root}
      <div>
        <h2>Your cities</h2>
        <p class="muted">Folder: {root.name}</p>
      </div>
      {#if cities.length}
        <ul>
          {#each cities as city (city.folder)}
            <li>
              {#if city.refused}
                <div class="city">
                  <strong>{city.name}</strong>
                  <span class="error">
                    {city.refused.message}
                    {#if city.refused.version}
                      <a href="../{city.refused.version}/">
                        Open City Kings {city.refused.version}
                      </a>
                    {/if}
                  </span>
                </div>
              {:else}
                <button
                  type="button"
                  class="city"
                  disabled={busy}
                  onclick={() => open(city.folder)}
                >
                  <strong>{city.name}</strong>
                  <span class="muted">
                    {#if city.folder !== city.name}In {city.folder} ·{/if}
                    Saved {when.format(city.saved)}
                  </span>
                </button>
              {/if}
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty muted">No cities here yet. Start your first one.</p>
      {/if}
      {@render problem()}
      <div class="actions">
        <button type="button" class="button ghost" disabled={busy} onclick={choose}>
          Change folder
        </button>
        <button type="button" class="button primary" disabled={busy} onclick={askName}>
          New city
        </button>
      </div>
    {:else if last}
      <h2>Welcome back</h2>
      <p>Your browser wants a click before City Kings can open your cities folder again.</p>
      {@render problem()}
      <div class="actions">
        <button type="button" class="button ghost" disabled={busy} onclick={choose}>
          Change folder
        </button>
        <button type="button" class="button primary" disabled={busy} onclick={reopen}>
          Open {last.name} again
        </button>
      </div>
    {:else if ready}
      <h2>Choose a folder for your cities</h2>
      <p>
        Each city is saved there as ordinary files, on your computer only. City Kings opens the same
        folder next time.
      </p>
      {@render problem()}
      <div class="actions">
        <button type="button" class="button primary" disabled={busy} onclick={choose}>
          Choose a folder
        </button>
      </div>
    {/if}
  </section>
</main>

{#snippet problem()}
  <p class="error" role="alert">{error}</p>
{/snippet}

<dialog class="panel" bind:this={dialog} aria-labelledby="new-city">
  <form onsubmit={create}>
    <h2 id="new-city">New city</h2>
    <div>
      <label class="muted" for="city-name">City name</label>
      <input
        id="city-name"
        bind:value={name}
        maxlength="60"
        autocomplete="off"
        aria-invalid={!!nameError}
        aria-describedby="city-name-error"
      />
      <p id="city-name-error" class="error" role="alert">{nameError}</p>
    </div>
    <div class="actions">
      <button type="button" class="button ghost" onclick={() => dialog?.close()}>Cancel</button>
      <button type="submit" class="button primary" disabled={busy}>Start building</button>
    </div>
  </form>
</dialog>

<style>
  main {
    display: grid;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  section,
  form {
    display: grid;
    gap: var(--space-4);
  }

  section {
    box-sizing: border-box;
    width: min(32rem, 100%);
    margin: auto;
    padding: var(--space-5);
  }

  section:empty {
    display: none;
  }

  h2,
  p {
    margin: 0;
  }

  h2 {
    font-size: var(--text-lg);
  }

  ul {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .city {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 var(--space-4);
    box-sizing: border-box;
    width: 100%;
    min-height: 2.75rem;
    padding: var(--space-2) var(--space-4);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    overflow-wrap: anywhere;
  }

  button.city {
    cursor: pointer;
  }

  button.city:hover {
    border-color: var(--color-accent);
  }

  button.city:focus-visible,
  input:focus-visible {
    outline: 3px solid var(--color-accent);
    outline-offset: 2px;
  }

  input + .error {
    margin-top: var(--space-2);
  }

  a {
    color: var(--color-accent);
  }

  .empty {
    padding: var(--space-5);
    border: var(--border-width) dashed var(--color-border);
    border-radius: var(--radius-md);
    text-align: center;
  }

  label {
    display: block;
    margin-bottom: var(--space-1);
  }

  input {
    box-sizing: border-box;
    width: 100%;
    min-height: 2.75rem;
    padding: 0 var(--space-3);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-bg);
    color: var(--color-text);
    font: inherit;
  }
</style>
