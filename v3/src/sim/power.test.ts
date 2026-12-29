import { expect, test } from "vite-plus/test";
import { act, type Action, type City, explain, newCity, report, step, tileAt } from "./index";

/** A river from top to bottom, narrow enough for any bridge. */
const RIVER = Array.from({ length: 300 }, (_, n) => tileAt(50 + (n % 3), Math.floor(n / 3)));
const START = { name: "Test", seed: 5, funds: 1e6 } as const;
/** A street with homes, Shops and Works, that needs more than 100 power when it is grown. */
const street = (x: number, y: number): Action[] => [
  { do: "road", kind: "road", from: [x, y], to: [x + 29, y] },
  { do: "zone", use: "homes", density: "medium", from: [x, y - 3], to: [x + 14, y + 3] },
  { do: "zone", use: "shops", density: "medium", from: [x + 15, y - 3], to: [x + 20, y + 3] },
  { do: "zone", use: "works", density: "light", from: [x + 21, y - 3], to: [x + 29, y + 3] },
];
const make = (city: City, actions: Action[]) => {
  for (const action of actions) expect(act(city, action)).toMatchObject({ ok: true });
  return city;
};
const weeks = (city: City, n: number) => {
  for (let i = 0; i < n; i++) step(city);
  return city;
};
const power = (city: City) => report(city).power;

test("each joined part has its own power, and never grows past it", () => {
  const city = make(newCity({ ...START, map: "empty" }), [
    ...street(10, 20),
    ...street(10, 70),
    { do: "build", type: "wind", at: [41, 19] },
    { do: "build", type: "coal", at: [41, 69] },
  ]);
  for (let i = 0; i < 80; i++) {
    step(city);
    for (const { makes, uses, dark } of power(city).networks) {
      expect(uses).toBeLessThanOrEqual(makes);
      expect(dark).toBe(0);
    }
  }
  const { networks } = power(city);
  const small = networks.find(({ sources }) => sources[0] === "wind")!;
  const big = networks.find(({ sources }) => sources[0] === "coal")!;
  expect(small).toMatchObject({ makes: 30, uses: 30 });
  expect(small.waiting).toBeGreaterThan(20);
  expect(big.uses).toBeGreaterThan(small.uses);
  expect(big.waiting).toBe(0);
});

test("a cut road says who is dark and where it broke, until it is mended", () => {
  const city = make(newCity({ ...START, map: "empty" }), [
    ...street(10, 20),
    { do: "road", kind: "road", from: [40, 20], to: [60, 20] },
    { do: "build", type: "coal", at: [57, 22] },
  ]);
  weeks(city, 80);
  expect(power(city).dark).toBe(0);
  const { uses } = power(city);
  make(city, [{ do: "clear", what: "surface", from: [48, 20], to: [48, 20] }]);
  const cut = power(city);
  expect(cut.dark).toBeGreaterThan(20);
  expect(cut.uses).toBe(uses);
  expect(cut.networks[0]!.lack).toMatchObject({ breakAt: [48, 20], missing: 1 });
  const [x, y] = cut.networks[0]!.at;
  expect(explain(city, tileAt(x, y)).power).toMatchObject({
    on: false,
    lack: { breakAt: [48, 20], missing: 1 },
  });
  // Most people leave a dark place in the end. Some with low incomes stay.
  const shrunk = structuredClone(city);
  expect(power(weeks(shrunk, 160)).dark).toBeLessThan(cut.dark / 2);

  make(city, [{ do: "powerLine", from: [47, 20], to: [49, 20] }]);
  expect(power(city)).toMatchObject({ dark: 0, uses });
});

test("a plant that is lost darkens the farthest lots first", () => {
  const city = make(newCity({ ...START, map: "empty" }), [
    ...street(10, 20),
    { do: "build", type: "wind", at: [41, 19] },
    { do: "build", type: "coal", at: [41, 22] },
  ]);
  weeks(city, 80);
  make(city, [{ do: "clear", what: "surface", from: [41, 22], to: [41, 22] }]);
  const now = power(city);
  expect(now.makes).toBe(30);
  expect(now.dark).toBeGreaterThan(20);
  expect(now.networks[0]!.lack).toMatchObject({ breakAt: null });
  expect(now.networks[0]!.lack.why).toContain("plants make 30");
  const lots = [...city.use.keys()].filter((i) => explainable(city, i));
  const dark = lots.filter((i) => !explain(city, i).power!.on).map((i) => i % 120);
  const lit = lots.filter((i) => explain(city, i).power!.on).map((i) => i % 120);
  expect(Math.max(...dark)).toBeLessThanOrEqual(Math.min(...lit) + 3);
});
const explainable = (city: City, i: number) =>
  city.use[i]! >= 2 && city.use[i]! <= 4 && city.level[i]! > 1;

test("bridges and power lines carry power, and dirt roads don't", () => {
  const start = () =>
    make(newCity({ ...START, map: RIVER }), [
      ...street(10, 20),
      { do: "build", type: "gas", at: [60, 19] },
      { do: "road", kind: "road", from: [57, 20], to: [59, 20] },
    ]);
  const joined = (last: Action) =>
    power(weeks(make(start(), [last]), 30)).networks.some(
      ({ makes, uses }) => makes > 0 && uses > 0,
    );
  const across = { from: [40, 20], to: [56, 20] } as const;
  expect(joined({ do: "road", kind: "dirt", ...across })).toBe(false);
  expect(joined({ do: "road", kind: "unpainted", ...across })).toBe(true);
  expect(joined({ do: "powerLine", ...across })).toBe(true);
});

test("power follows every paved road that touches, also a highway beside a street that cars can't join", () => {
  const city = make(newCity({ ...START, map: "empty" }), [
    ...street(10, 20),
    { do: "road", kind: "road", from: [40, 20], to: [45, 20] },
    { do: "road", kind: "highway", from: [42, 21], to: [60, 21] },
    { do: "build", type: "coal", at: [57, 23] },
  ]);
  expect(power(weeks(city, 30)).uses).toBeGreaterThan(20);
});

test("a power line crosses fields that are in use, and can be undone", () => {
  const city = make(newCity({ ...START, map: "empty" }), [
    { do: "road", kind: "dirt", from: [10, 20], to: [30, 20] },
    { do: "farm", from: [10, 21], to: [29, 23] },
  ]);
  weeks(city, 2);
  const { funds } = city;
  make(city, [{ do: "powerLine", from: [15, 18], to: [15, 26] }]);
  expect(explain(city, tileAt(15, 22)).hasPowerLine).toBe(true);
  make(city, [{ do: "undo" }]);
  expect(explain(city, tileAt(15, 22)).hasPowerLine).toBe(false);
  expect(city.funds).toBe(funds);
});

test("plants of a kind share what they burn", () => {
  const farm = make(newCity({ ...START, map: "empty" }), [
    { do: "road", kind: "road", from: [10, 20], to: [30, 20] },
    { do: "farm", from: [10, 21], to: [29, 30] },
    { do: "build", type: "biogas", at: [10, 17] },
    { do: "build", type: "biogas", at: [13, 17] },
  ]);
  expect(power(farm).makes).toBe(200 / 4);
});
