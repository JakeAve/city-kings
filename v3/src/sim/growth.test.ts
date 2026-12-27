import { expect, test } from "vite-plus/test";
import { QUICK } from "../../bench/quick";
import { act, newCity, step, Use } from "./index";

test("Shops and Works that nobody would come to stay empty, instead of opening and closing", () => {
  const city = newCity({ name: "Test", seed: 3, map: "empty", funds: 1e6, rules: QUICK });
  // Far more Shops and Works than the homes can fill, each on a street of its own.
  for (const action of [
    { do: "road", kind: "road", from: [10, 40], to: [100, 40] },
    { do: "build", type: "coal", at: [102, 40] },
    { do: "zone", use: "homes", density: "medium", from: [10, 38], to: [30, 42] },
    { do: "zone", use: "shops", density: "medium", from: [31, 38], to: [65, 42] },
    { do: "zone", use: "works", density: "medium", from: [66, 38], to: [100, 42] },
  ] as const)
    act(city, action as Parameters<typeof act>[1]);
  const weeks = (n: number, each = () => {}) => {
    for (let week = 0; week < n; week++) {
      step(city);
      each();
    }
  };
  weeks(120);
  const lots = [...city.use.keys()].filter(
    (i) => city.use[i] === Use.Shops || city.use[i] === Use.Works,
  );
  let before = city.level.slice();
  let opened = 0;
  weeks(100, () => {
    for (const i of lots) if (!before[i] && city.level[i]) opened++;
    before = city.level.slice();
  });
  const open = lots.filter((i) => city.level[i]).length;
  expect(open).toBeGreaterThan(0);
  expect(open).toBeLessThan(lots.length / 2);
  expect(opened / lots.length).toBeLessThan(0.1);
});
