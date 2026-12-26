import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, lazyPlugins } from "vite-plus";

// Formatting and lint rules are in the root `vite.config.ts`: `vp check` always uses those.
export default defineConfig({
  test: { testTimeout: 60_000 },
  plugins: lazyPlugins(() => [svelte()]),
});
