import { expect, test } from "vite-plus/test";
import { QUICK } from "../../bench/quick";
import {
  act,
  type Action,
  type City,
  explain,
  layers,
  newCity,
  quote,
  report,
  RULES,
  step,
} from "./index";
import { tileAt } from "./index";

/** A river from top to bottom, narrow enough for any bridge. */
const RIVER = Array.from({ length: 300 }, (_, n) => tileAt(50 + (n % 3), Math.floor(n / 3)));
const START = { name: "Test", seed: 5, funds: 1e6, rules: QUICK } as const;
/** A street with its own power, that needs more than 50 water when it is grown. */
const street = (x: number, y: number): Action[] => [
  { do: "road", kind: "road", from: [x, y], to: [x + 29, y] },
  { do: "zone", use: "homes", density: "medium", from: [x, y - 3], to: [x + 14, y + 3] },
  { do: "zone", use: "shops", density: "medium", from: [x + 15, y - 3], to: [x + 20, y + 3] },
  { do: "zone", use: "works", density: "medium", from: [x + 21, y - 3], to: [x + 29, y + 3] },
  { do: "build", type: "gas", at: [x - 3, y - 1] },
];
const make = (city: City, actions: Action[]) => {
  for (const action of actions) expect(act(city, action)).toMatchObject({ ok: true });
  return city;
};
const weeks = (city: City, n: number) => {
  for (let i = 0; i < n; i++) step(city);
  return city;
};
const water = (city: City) => report(city).water;
const across = { from: [40, 20], to: [56, 20] } as const;

test("a new city grows its first houses dry, and a lot says when it needs water", () => {
  const city = weeks(make(newCity({ ...START, map: "empty" }), street(10, 20)), 40);
  const now = report(city);
  expect(now.people).toBeGreaterThan(400);
  expect(now.levels.slice(3)).toEqual([0, 0, 0]);
  expect(now.water).toMatchObject({ makes: 0, uses: 0, dry: 0 });
  expect(now.water.waiting).toBeGreaterThan(20);
  expect(now.water.networks[0]!.lack.why).toBe("The city has no pump or water tower");
  const home = [...city.use.keys()].find((i) => city.use[i] === 2 && city.level[i] === 2)!;
  expect(explain(city, home).lot!.next).toContainEqual({
    need: "water",
    has: 0,
    needs: RULES.water.uses[3],
    ok: false,
  });

  make(city, [{ do: "build", type: "tower", at: [40, 19] }]);
  for (let i = 0; i < 40; i++) {
    const { uses, dry } = water(weeks(city, 1));
    expect(uses).toBeLessThanOrEqual(100);
    expect(dry).toBe(0);
  }
  expect(report(city).levels[3]).toBeGreaterThan(500);
});

test("when a pump is lost the farthest lots go dry first, and a new one brings the water back", () => {
  const rules = { water: { makes: { tower: 30 } } };
  const city = make(newCity({ ...START, map: RIVER, rules: { ...QUICK, ...rules } }), [
    ...street(10, 20),
    { do: "road", kind: "road", from: [40, 20], to: [47, 20] },
    { do: "build", type: "pump", at: [46, 21] },
    { do: "build", type: "tower", at: [41, 21] },
  ]);
  weeks(city, 80);
  const { uses } = water(city);
  /** What a lot of level 3 uses. */
  const each = RULES.water.uses[3]!;
  expect(uses).toBeGreaterThan(50);
  make(city, [{ do: "clear", what: "surface", from: [46, 21], to: [46, 21] }]);
  const now = water(city);
  expect(now).toMatchObject({ makes: 30, uses, dry: (uses - 30) / each });
  expect(now.networks[0]!.lack.why).toContain("pumps and towers make 30");
  const lots = [...city.use.keys()].filter((i) => city.use[i]! >= 2 && city.level[i] === 3);
  const map = layers(city).water!;
  const dry = lots.filter((i) => map[i] === 0.5).map((i) => i % 120);
  const wet = lots.filter((i) => map[i] === 1).map((i) => i % 120);
  expect(dry.length).toBe((uses - 30) / each);
  expect(Math.max(...dry)).toBeLessThanOrEqual(Math.min(...wet) + 3);

  // Dry buildings shrink to what the rest of the water is enough for, and no further.
  const shrunk = water(weeks(structuredClone(city), 150));
  expect(shrunk.dry).toBeLessThan(5);
  expect(shrunk.uses).toBeGreaterThan(20);
  make(city, [{ do: "build", type: "pump", at: [46, 21] }]);
  expect(water(city)).toMatchObject({ dry: 0, uses });
});

test("water crosses bridges, but not dirt roads and power lines, and the break is shown", () => {
  const start = () =>
    make(newCity({ ...START, map: RIVER }), [
      ...street(10, 20),
      { do: "build", type: "pump", at: [54, 21] },
      { do: "road", kind: "road", from: [57, 20], to: [59, 20] },
    ]);
  const uses = (city: City) => water(weeks(city, 30)).uses;
  expect(uses(make(start(), [{ do: "road", kind: "unpainted", ...across }]))).toBeGreaterThan(0);
  expect(uses(make(start(), [{ do: "powerLine", ...across }]))).toBe(0);
  const city = make(start(), [
    { do: "road", kind: "road", ...across },
    { do: "clear", what: "surface", from: [45, 20], to: [46, 20] },
    { do: "road", kind: "dirt", from: [45, 20], to: [46, 20] },
  ]);
  expect(uses(city)).toBe(0);
  // The pump gives water, but to nobody.
  expect(water(city)).toMatchObject({ makes: 0, idle: 300 });
  expect(explain(city, tileAt(20, 20)).water).toMatchObject({
    on: false,
    lack: { breakAt: [46, 20], missing: 2 },
  });
  expect(explain(city, tileAt(54, 21)).water!.lack.why).toBe("No lots are joined to it");
  make(city, [{ do: "road", kind: "road", ...across }]);
  expect(uses(city)).toBeGreaterThan(0);
});

test("a pump near pollution gives less and says why, until its water is cleaned or the dirt is gone", () => {
  const build: Action = { do: "build", type: "pump", at: [48, 21] };
  const city = make(newCity({ ...START, map: RIVER }), [
    ...street(10, 20),
    { do: "road", kind: "road", from: [40, 20], to: [47, 20] },
  ]);
  expect(quote(city, build).fits).toBe("300 water");
  make(city, [{ do: "build", type: "coal", at: [44, 21] }]);
  expect(quote(city, build).fits).toMatch(/^\d+ of 300 water\. Pollution here is \d+/);
  make(city, [build]);
  const pump = () => explain(city, tileAt(48, 21)).givesWater!;
  expect(pump().makes).toBeLessThan(200);
  expect(pump().why).toContain("treatment plant");
  expect(water(city)).toMatchObject({ makes: pump().makes, dirtyPumps: [{ x: 48, y: 21 }] });

  const treated = make(structuredClone(city), [{ do: "build", type: "treatment", at: [45, 31] }]);
  expect(water(treated)).toMatchObject({ makes: 300, dirtyPumps: [] });
  const far = make(structuredClone(city), [{ do: "build", type: "treatment", at: [45, 33] }]);
  expect(water(far).makes).toBe(pump().makes);
  make(city, [{ do: "clear", what: "surface", from: [44, 21], to: [44, 21] }]);
  expect(pump()).toEqual({ makes: 300, most: 300, why: null });
});

test("the way to a pump never turns over water, where no bridge can", () => {
  const city = make(newCity({ ...START, map: RIVER }), [
    { do: "road", kind: "road", from: [40, 20], to: [49, 20] },
    { do: "road", kind: "road", from: [53, 26], to: [60, 26] },
    { do: "build", type: "pump", at: [54, 28] },
    { do: "park", from: [49, 0], to: [49, 99] },
    { do: "park", from: [53, 0], to: [53, 99] },
  ]);
  const lack = () => explain(city, tileAt(45, 20)).water!.lack;
  expect(lack()).toMatchObject({ breakAt: null, missing: 0 });
  // With one free tile on the bank there is a straight bridge, and then a way on land.
  make(city, [{ do: "clear", what: "surface", from: [49, 26], to: [49, 26] }]);
  expect(lack()).toMatchObject({ breakAt: [52, 26] });
  expect(quote(city, { do: "road", kind: "road", from: [49, 26], to: [53, 26] }).ok).toBe(true);
});

test("a pump never gives more than it can, whatever the rules say", () => {
  const rules = { water: { dirt: { worst: 2 } } };
  const city = make(newCity({ ...START, map: RIVER, rules: { ...QUICK, ...rules } }), [
    { do: "build", type: "coal", at: [44, 21] },
  ]);
  expect(quote(city, { do: "build", type: "pump", at: [48, 21] }).fits).toContain("60 of 300");
});
