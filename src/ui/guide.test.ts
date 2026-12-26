import { expect, test, vi } from "vite-plus/test";
import { planBuild, type Tool } from "../sim/build";
import { at, newCity } from "../sim/city";
import { Game } from "./game.svelte";
import { firstSteps } from "./guide";

test("each first step is ticked off by building it, even while the city is paused", () => {
  const city = newCity("Test", 1);
  const game = new Game(city, { changed: vi.fn(), aged: vi.fn() });
  const build = (tool: Tool, from: [number, number], to = from) =>
    expect(game.build(planBuild(city, tool, at(...from), at(...to)))).toBe(true);
  const done = () => firstSteps(city).map((step) => step.done);

  expect(done()).toEqual([false, false, false, false]);
  build("coal", [10, 10]);
  expect(done()).toEqual([true, false, false, false]);
  build("homes", [20, 10], [22, 12]);
  build("shops", [23, 10], [24, 12]);
  expect(firstSteps(city)[1]).toMatchObject({ tool: "works", done: false });
  build("works", [25, 10], [27, 12]);
  expect(done()).toEqual([true, true, false, false]);
  build("road", [20, 13], [27, 13]);
  expect(done()).toEqual([true, true, true, false]);
  build("wire", [12, 10], [19, 10]);
  expect(done()).toEqual([true, true, true, true]);
});
