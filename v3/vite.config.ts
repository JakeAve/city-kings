import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, lazyPlugins } from "vite-plus";

// Formatting and lint rules are in the root `vite.config.ts`: `vp check` always uses those.
export default defineConfig({
  // `dev.html` is the plain page for developers, with every number of a city.
  build: { rolldownOptions: { input: ["index.html", "dev.html"] } },
  // Long, because the slow tests take several times as long on a busy computer.
  test: { testTimeout: 180_000, hookTimeout: 180_000 },
  plugins: lazyPlugins(() => [svelte()]),
});
