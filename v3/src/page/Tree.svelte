<script lang="ts">
  import Tree from "./Tree.svelte";
  import { line, words } from "./words";

  /** Any object of the engine, such as a report. New parts show up by themselves. */
  let { value }: { value: object } = $props();
</script>

<dl>
  {#each Object.entries(value) as [key, part] (key)}
    <dt>{words(key)}</dt>
    <dd>
      {#if line(part) === null}<Tree value={part as object} />{:else}{line(part)}{/if}
    </dd>
  {/each}
</dl>
