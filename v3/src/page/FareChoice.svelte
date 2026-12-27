<script lang="ts">
  import { type Action, RULES } from "../sim";

  /** Asked once in each city, before its first stop is built. Neither answer is chosen beforehand. */
  let { onchoose }: { onchoose: (fare: Action | null) => void } = $props();

  let dollars: number | null = $state(RULES.money.fare);
  const isFare = $derived(dollars !== null && dollars > 0 && dollars <= RULES.money.mostFare);
</script>

<dialog
  aria-labelledby="fare-title"
  {@attach (dialog) => dialog.showModal()}
  oncancel={(event) => {
    event.preventDefault();
    onchoose(null);
  }}
>
  <!-- The title has the focus, so that Enter doesn't choose. -->
  <!-- svelte-ignore a11y_autofocus -->
  <h2 id="fare-title" tabindex="-1" autofocus>Are rides free, or is there a fare?</h2>
  <p>
    It is the same for the metro, buses and ferries. With free rides more people ride, and taxes pay
    for all of it. With a fare riders pay a part, and fewer people ride. You can change it later.
  </p>
  <p><button onclick={() => onchoose({ do: "fare", dollars: 0 })}>Free rides</button></p>
  <form
    onsubmit={(event) => {
      event.preventDefault();
      if (isFare) onchoose({ do: "fare", dollars: dollars! });
    }}
  >
    <label>
      Dollars a year for 1,000 riders a day
      <input type="number" min="1" max={RULES.money.mostFare} step="any" bind:value={dollars} />
    </label>
    <button disabled={!isFare}>Ask this fare</button>
  </form>
  <p><button onclick={() => onchoose(null)}>Build nothing yet</button></p>
</dialog>
