<script lang="ts">
  import type { Reading } from "../sim/city";
  import type { Game } from "./game.svelte";
  import {
    across,
    down,
    MEASURES,
    pathOf,
    readingsOf,
    say,
    scaleOf,
    valueOf,
    type Measure,
    type Range,
  } from "./graph";
  import { monthOf } from "./text";

  let { game }: { game: Game } = $props();

  let dialog = $state<HTMLDialogElement>();
  let open = $state(false);
  export function show() {
    open = true;
    at = null;
    dialog?.showModal();
  }

  const RANGES: { value: Range; name: string }[] = [
    { value: "recent", name: "Last 10 years" },
    { value: "all", name: "All years" },
  ];
  let range = $state<Range>("recent");
  let asTable = $state(false);
  let hidden = $state<Measure["key"][]>([]);
  /** The reading that is pointed at. Null is the newest. */
  let at = $state<number | null>(null);

  const measures = $derived(MEASURES.filter(({ key }) => !hidden.includes(key)));
  const readings = $derived(open ? readingsOf(game.live, range) : []);
  const pointed = $derived(readings[at ?? readings.length - 1]);
  const month = (reading: Reading) => monthOf(game.city.startYear, reading.step);

  const graphs = $derived.by(() => {
    if (readings.length < 2) return [];
    const valuesOf = (measure: Measure) => readings.map((each) => valueOf(measure, each));
    const zones = MEASURES.filter(({ key }) => ["homes", "shops", "works"].includes(key));
    // The three zones share a scale, so that they can be compared.
    const zoneValues = zones.flatMap(valuesOf);
    return measures.map((measure) => {
      const values = zones.includes(measure) ? zoneValues : valuesOf(measure);
      const scale = scaleOf(measure.kind, values);
      return { measure, scale, path: pathOf(readings, measure, scale) };
    });
  });
  const columns = $derived(graphs.length === 4 ? 2 : Math.min(3, graphs.length));
  const rows = $derived(Math.ceil(graphs.length / columns));

  function point(event: PointerEvent & { currentTarget: Element }) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const here = ((event.clientX - left) / width) * 100;
    let nearest = 0;
    readings.forEach(({ step }, n) => {
      const away = (each: number) => Math.abs(across(readings, each) - here);
      if (away(step) < away(readings[nearest]!.step)) nearest = n;
    });
    at = nearest;
  }

  function toggle(key: Measure["key"]) {
    hidden = hidden.includes(key) ? hidden.filter((each) => each !== key) : [...hidden, key];
  }
</script>

<dialog class="panel" bind:this={dialog} aria-labelledby="graphs" onclose={() => (open = false)}>
  <header>
    <h2 id="graphs">Graphs</h2>
    <div class="segments" role="group" aria-label="Years">
      {#each RANGES as { value, name } (value)}
        <button
          type="button"
          class="button small"
          aria-pressed={range === value}
          onclick={() => {
            range = value;
            at = null;
          }}
        >
          {name}
        </button>
      {/each}
    </div>
    <div class="segments" role="group" aria-label="Show as">
      {#each [false, true] as table (table)}
        <button
          type="button"
          class="button small"
          aria-pressed={asTable === table}
          onclick={() => (asTable = table)}
        >
          {table ? "Table" : "Graphs"}
        </button>
      {/each}
    </div>
  </header>

  <div class="shown" role="group" aria-label="What to show">
    {#each MEASURES as { key, name } (key)}
      {const on = $derived(!hidden.includes(key))}
      <button type="button" class="button small" aria-pressed={on} onclick={() => toggle(key)}>
        <span class="tick" aria-hidden="true">{on ? "✓" : ""}</span>
        {name}
      </button>
    {/each}
  </div>

  {#if readings.length < 2}
    <p class="empty muted">The graphs start once the city is two months old.</p>
  {:else if !measures.length}
    <p class="empty muted">Pick something to show.</p>
  {:else if asTable}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (so that the arrow keys can scroll it) -->
    <div class="table" tabindex="0" role="region" aria-labelledby="graphs">
      <table>
        <thead>
          <tr>
            <th scope="col">Date</th>
            {#each measures as { key, name } (key)}<th scope="col">{name}</th>{/each}
          </tr>
        </thead>
        <tbody>
          {#each readings.toReversed() as reading (reading.step)}
            <tr>
              <th scope="row">{month(reading)}</th>
              {#each measures as measure (measure.key)}
                <td>{say(measure, valueOf(measure, reading))}</td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if pointed}
    <label class="when">
      <span class="muted">Values in</span>
      <strong>{month(pointed)}</strong>
      <input
        type="range"
        min="0"
        max={readings.length - 1}
        value={at ?? readings.length - 1}
        aria-valuetext="{month(pointed)}. {measures
          .map((each) => `${each.name}: ${say(each, valueOf(each, pointed))}`)
          .join(', ')}"
        oninput={(event) => (at = event.currentTarget.valueAsNumber)}
      />
    </label>
    <div class="graphs" style:--columns={columns} style:--rows={rows}>
      {#each graphs as { measure, scale, path } (measure.key)}
        {const value = $derived(valueOf(measure, pointed))}
        {const left = $derived(across(readings, pointed.step))}
        <figure class={measure.key}>
          <figcaption>
            <span>{measure.name}</span>
            <strong>{say(measure, value)}</strong>
          </figcaption>
          <div class="plot" aria-hidden="true">
            <div class="scale">
              {#each scale.ticks as { value, text } (value)}
                <span style:top="{down(scale, value)}%">{text}</span>
              {/each}
            </div>
            <div
              class="area"
              role="presentation"
              onpointermove={point}
              onpointerdown={point}
              onpointerleave={() => (at = null)}
            >
              {#each scale.ticks as { value } (value)}
                <i class={["line", value === 0 && "zero"]} style:top="{down(scale, value)}%"></i>
              {/each}
              <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                <path class="fill" d="{path}V{down(scale, 0)}H0Z" />
                <path class="stroke" d={path} />
              </svg>
              <i class="cross" style:left="{left}%"></i>
              <i class="dot-at" style:left="{left}%" style:top="{down(scale, value)}%"></i>
            </div>
            <div class="dates">
              <span>{month(readings[0]!)}</span>
              <span>{month(readings.at(-1)!)}</span>
            </div>
          </div>
        </figure>
      {/each}
    </div>
  {/if}

  <div class="actions">
    <!-- svelte-ignore a11y_autofocus -->
    <button type="button" class="button primary" autofocus onclick={() => dialog?.close()}>
      Done
    </button>
  </div>
</dialog>

<style>
  dialog {
    width: min(72rem, 100% - 2 * var(--space-4));
    font-variant-numeric: tabular-nums;
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  h2 {
    flex: 1;
  }

  .shown {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin-top: var(--space-3);
  }

  .shown .button[aria-pressed="false"] {
    border-style: dashed;
    color: var(--color-text-muted);
  }

  .tick {
    display: inline-block;
    width: 1em;
    color: var(--color-accent);
  }

  .empty {
    padding: var(--space-6);
    text-align: center;
  }

  .when {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-top: var(--space-3);
    font-size: var(--text-sm);
  }

  .when strong {
    min-width: 4.5rem;
  }

  .when input {
    flex: 1;
    accent-color: var(--color-accent);
  }

  .graphs {
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    gap: var(--space-3) var(--space-5);
    margin-top: var(--space-2);
  }

  @media (max-width: 48rem) {
    .graphs {
      grid-template-columns: 1fr;
    }
  }

  figure {
    --ink: var(--color-accent);
    margin: 0;
  }

  .homes {
    --ink: var(--color-map-homes);
  }

  .shops {
    --ink: var(--color-map-shops);
  }

  .works {
    --ink: var(--color-map-works);
  }

  figcaption {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin-bottom: var(--space-2);
    font-size: var(--text-sm);
  }

  .plot {
    display: grid;
    grid-template-columns: 3.75rem 1fr;
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    line-height: var(--leading-tight);
  }

  /* The rows share what a window leaves them, down to where a line can still be read. */
  .scale,
  .area {
    position: relative;
    height: clamp(4.5rem, (100vh - 24rem) / var(--rows) - 3.5rem, 22rem);
  }

  .scale span {
    position: absolute;
    right: var(--space-2);
    translate: 0 -50%;
    white-space: nowrap;
  }

  .area {
    touch-action: pan-y;
  }

  i {
    position: absolute;
    pointer-events: none;
  }

  .line {
    inset-inline: 0;
    border-top: var(--border-width) solid var(--color-border);
  }

  .zero {
    border-color: var(--color-text-muted);
  }

  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
  }

  .fill {
    fill: var(--ink);
    opacity: 0.1;
  }

  .stroke {
    fill: none;
    stroke: var(--ink);
    stroke-linejoin: round;
    stroke-width: 2;
    vector-effect: non-scaling-stroke;
  }

  .cross {
    inset-block: 0;
    border-left: var(--border-width) solid var(--color-text-muted);
  }

  .dot-at {
    width: var(--space-2);
    height: var(--space-2);
    border: 2px solid var(--color-surface);
    border-radius: 50%;
    background: var(--ink);
    translate: -50% -50%;
  }

  .dates {
    display: flex;
    grid-column: 2;
    justify-content: space-between;
    margin-top: var(--space-1);
  }

  .table {
    max-height: calc(100vh - 20rem);
    margin-top: var(--space-3);
    overflow: auto;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--text-sm);
  }

  :is(th, td) {
    padding: var(--space-1) var(--space-2);
    border-bottom: var(--border-width) solid var(--color-border);
    font-weight: var(--weight-normal);
    text-align: right;
    white-space: nowrap;
  }

  :is(th, td):first-child {
    text-align: left;
  }

  thead th {
    position: sticky;
    top: 0;
    background: var(--color-surface);
    color: var(--color-text-muted);
  }
</style>
