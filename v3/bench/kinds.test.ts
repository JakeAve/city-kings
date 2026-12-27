import { expect, test } from "vite-plus/test";
import { act, newCity, report, step } from "../src/sim/index";
import { Pen } from "./pen";
import { QUICK } from "./quick";
import { stillWorks } from "./still-works";

// A suburb with jobs, a factory town and a port. The metropolis is in a file of its own, on another core.
stillWorks([
  ["factory", 27_000],
  ["harbor", 45_000],
]);
// It starts slowly.
stillWorks([["mixed", 12_000]], 5);

test("an ordinary first town can be paid for with the first money, and pays its way at the first tax", () => {
  const pen = new Pen();
  pen.water(0, 20, 119, 23);
  const kinds = { h: ["homes", "medium"], s: ["shops", "medium"], w: ["works", "light"] } as const;
  // More homes than jobs, as most beginners build.
  const plan = ["hsh", "whh", "hsh"];
  pen.grid(40, 26, 3, 3, (c, r) => kinds[plan[r]![c] as keyof typeof kinds]);
  pen.zone(48, 34, 49, 35, "park");
  pen.put("gas", 62, 30);
  pen.put("pump", 41, 24);
  pen.put("police1", 48, 34);
  pen.put("fire1", 51, 34);
  const city = newCity({
    name: "Test",
    seed: 1,
    map: [...pen.nature.keys()].filter((i) => pen.nature[i]),
    rules: QUICK,
  });
  for (const action of pen.actions()) expect(act(city, action)).toMatchObject({ ok: true });
  expect(city.funds).toBeGreaterThan(5_000);
  for (let week = 0; week < 100; week++) step(city);
  const { people, budget } = report(city);
  expect(people).toBeGreaterThan(3_000);
  expect(people).toBeLessThan(6_000);
  expect(budget.net).toBeGreaterThan(10);
});
