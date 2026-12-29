import { expect, test } from "vite-plus/test";
import { checksFor, isLot, missingFor, totalsOf } from "./growth";
import { desireAt } from "./income";
import { act, type Action, heldBack, newCity, report, step } from "./index";
import { layoutOf, lifeOf, rulesOf } from "./world";

const TOWN: Action[] = [
  { do: "fare", dollars: 50 },
  { do: "road", kind: "road", from: [10, 40], to: [100, 40] },
  { do: "road", kind: "dirt", from: [50, 20], to: [50, 60] },
  { do: "zone", use: "homes", density: "medium", from: [10, 37], to: [49, 43] },
  { do: "zone", use: "homes", density: "light", from: [48, 22], to: [52, 30] },
  { do: "zone", use: "shops", density: "medium", from: [51, 37], to: [62, 43] },
  { do: "zone", use: "works", density: "medium", from: [63, 37], to: [90, 43] },
  { do: "zone", use: "works", density: "light", from: [5, 70], to: [8, 72] },
  { do: "build", type: "gas", at: [102, 38] },
];

test("what the report says first of a lot is the first thing in the whole list", () => {
  const city = newCity({ name: "Test", seed: 5, map: "empty", funds: 1e6 });
  for (const action of TOWN) expect(act(city, action)).toMatchObject({ ok: true });
  const seen = new Set<string>();
  for (let week = 0; week < 120; week++) {
    step(city);
    if (week % 12) continue;
    const [rules, layout, life] = [rulesOf(city), layoutOf(city), lifeOf(city)];
    const totals = totalsOf(city, rules, layout, life);
    const counts: Record<string, number> = {};
    city.use.forEach((use, i) => {
      if (!isLot(use)) return;
      let first = "noStreet";
      if (layout.streets.door[i]! >= 0) {
        const limit = desireAt(city, rules, layout, life, i);
        const lot = [city, rules, layout, life, totals, i, limit] as const;
        const failed = (isQuick: boolean) =>
          checksFor(...lot, isQuick).flatMap(({ ok, need }) => (ok ? [] : [need]));
        const quick = failed(true);
        const isSlow = quick.every((need) => need === "power" || need === "water");
        const all = isSlow ? failed(false) : quick;
        const short = missingFor(...lot);
        expect(short[0]).toBe(all[0]);
        // Whether a lot waits only for power or water needs the whole list.
        if (all[0] === "power" || all[0] === "water") expect(short).toEqual(all);
        first = all[0] ?? "growing";
      }
      counts[first] = (counts[first] ?? 0) + 1;
      seen.add(first);
    });
    expect(report(city).heldBack).toEqual(counts);
    for (const [reason, lots] of Object.entries(counts))
      expect(heldBack(city, reason as "growing").reduce((sum, n) => sum + n, 0)).toBe(lots);
  }
  expect([...seen]).toEqual(expect.arrayContaining(["noStreet", "water", "jobs", "betterRoad"]));
});
