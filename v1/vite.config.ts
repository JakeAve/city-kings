import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, lazyPlugins } from "vite-plus";

// Formatting and lint rules are in the root `vite.config.ts`: `vp check` always uses those.
export default defineConfig({
  // Some tests play out years of a city, and shared computers can be slow.
  test: { testTimeout: 180_000 },
  plugins: lazyPlugins(() => [svelte()]),
});
