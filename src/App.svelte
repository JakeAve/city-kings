<script lang="ts">
  import { newCity } from "./city";
  import CityMap from "./CityMap.svelte";

  const city = newCity();
</script>

<div class="game">
  <header class="panel">
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path fill="currentColor" d="M4 42V14l12 11v17zM19 42V6h10v36zM32 42V25l12-11v28z" />
    </svg>
    <h1>City Kings</h1>
  </header>
  <CityMap {city} />
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    box-sizing: border-box;
    height: 100vh;
    padding: var(--space-3);
  }

  header {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-4);
  }

  header svg {
    width: 2rem;
    color: var(--color-accent);
  }

  h1 {
    margin: 0;
    font-size: var(--text-xl);
  }
</style>
