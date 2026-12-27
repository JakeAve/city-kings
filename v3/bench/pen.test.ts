import { expect, test } from "vite-plus/test";
import { CITIES } from "./cities";
import { build } from "./pen";

// A file of its own, so that another core builds them while `bench.test.ts` grows cities.
test.each(CITIES)("$name can be built as a player would", ({ name, draw }) => {
  expect(build(name, draw, 1).buildings.length).toBeGreaterThan(0);
});
