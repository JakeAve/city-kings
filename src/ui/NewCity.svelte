<script lang="ts">
  import { LONGEST_NAME } from "../save/format";
  import { HEIGHT, WIDTH } from "../balance";
  import { drawMiniMap } from "../draw";
  import { newCity, type City, type Difficulty } from "../sim/city";
  import { makeLand } from "../sim/terrain";
  import { wake } from "../sim/tick";
  import { DIFFICULTIES, dollars } from "./text";

  let {
    ready,
    taken,
    onstart,
  }: { ready: boolean; taken: string[]; onstart: (city: City) => void } = $props();

  const NAMES = [
    "Riverton",
    "Fairbank",
    "Millbrook",
    "Eastwick",
    "Copperfield",
    "Lakemont",
    "Ashford",
    "Pinehurst",
    "Marlow",
    "Stonebridge",
    "Halden",
    "Westerly",
  ];

  const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
  let seed = $state(newSeed());
  const first = newSeed() % NAMES.length;
  const names = [...NAMES.slice(first), ...NAMES.slice(0, first)];
  let typed = $state<string | null>(null);
  const name = $derived(typed ?? names.find((each) => !taken.includes(each)) ?? names[0]!);
  let difficulty = $state<Difficulty>(0);

  function found(called: string): City {
    const city = newCity(called, seed, difficulty);
    makeLand(city);
    wake(city);
    return city;
  }
  const preview = $derived(found(""));

  function submit(event: SubmitEvent) {
    event.preventDefault();
    onstart(found(name.trim()));
  }
</script>

<form class="panel" onsubmit={submit} aria-labelledby="new">
  <h2 id="new">New city</h2>

  <div class="preview">
    <canvas
      width={WIDTH}
      height={HEIGHT}
      {@attach (canvas) => drawMiniMap(canvas.getContext("2d")!, preview)}
    >
      The land your city would start on
    </canvas>
    <button type="button" class="button small" onclick={() => (seed = newSeed())}>Another</button>
  </div>

  <div class="fields">
    <label class="field">
      <span class="muted">Name</span>
      <input
        bind:value={() => name, (value) => (typed = value)}
        required
        maxlength={LONGEST_NAME}
        pattern=".*\S.*"
        autocomplete="off"
      />
    </label>

    <fieldset>
      <legend class="muted">Difficulty</legend>
      {#each DIFFICULTIES as each (each.value)}
        <label class="button">
          <input type="radio" name="difficulty" value={each.value} bind:group={difficulty} />
          <span>{each.name}</span>
          <span class="muted">{dollars(each.funds)}</span>
        </label>
      {/each}
    </fieldset>

    <button class="button primary" disabled={!ready}>Start the city</button>
  </div>
</form>

<style>
  form {
    display: grid;
    gap: var(--space-4);
    min-width: 0;
    padding: var(--space-5);
  }

  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }

  @media (min-width: 40rem) {
    form {
      grid-template-columns: 3fr 2fr;
      column-gap: var(--space-5);
    }

    h2 {
      grid-column: 1 / -1;
    }
  }

  .fields {
    display: grid;
    align-content: start;
    gap: var(--space-4);
  }

  .preview {
    position: relative;
    align-self: start;
  }

  canvas {
    display: block;
    width: 100%;
    border-radius: var(--radius-md);
    image-rendering: pixelated;
  }

  .preview button {
    position: absolute;
    right: var(--space-3);
    bottom: var(--space-3);
  }

  .field {
    display: grid;
    gap: var(--space-1);
  }

  .field input {
    box-sizing: border-box;
    width: 100%;
    height: var(--size-button);
    padding: 0 var(--space-3);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-bg);
    color: var(--color-text);
    font: inherit;
  }

  fieldset {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0 0 var(--space-1);
  }

  fieldset label {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  fieldset label:has(:checked) {
    border-color: var(--color-accent);
    outline: var(--border-width) solid var(--color-accent);
  }

  fieldset label:has(:focus-visible) {
    outline: var(--focus-ring);
    outline-offset: 2px;
  }

  fieldset input {
    position: absolute;
    opacity: 0;
  }
</style>
