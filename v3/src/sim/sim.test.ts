import { expect, test } from "vite-plus/test";
import {
  act,
  type Action,
  type City,
  explain,
  FORMAT,
  newCity,
  pack,
  quote,
  report,
  SIZE,
  step,
  TOOLS,
  unpack,
} from "./index";
import { forget } from "./world";

const TOWN: Action[] = [
  { do: "fare", dollars: 50 },
  { do: "road", kind: "road", from: [40, 40], to: [70, 40] },
  { do: "road", kind: "road", from: [55, 20], to: [55, 70] },
  { do: "road", kind: "dirt", from: [40, 50], to: [70, 50] },
  { do: "zone", use: "homes", density: "medium", from: [40, 37], to: [54, 43] },
  { do: "zone", use: "shops", density: "medium", from: [56, 37], to: [62, 43] },
  { do: "zone", use: "works", density: "light", from: [63, 37], to: [70, 43] },
  { do: "zone", use: "homes", density: "heavy", from: [52, 48], to: [58, 60] },
  { do: "park", from: [40, 44], to: [45, 46] },
  { do: "airport", from: [72, 41], to: [77, 46] },
  { do: "build", type: "gas", at: [72, 36] },
  { do: "build", type: "police1", at: [47, 45] },
  { do: "bus", from: [40, 40], to: [70, 40] },
  { do: "powerLine", from: [72, 44], to: [72, 52] },
  { do: "track", kind: "subway", from: [55, 22], to: [55, 68] },
  { do: "station", at: [55, 41] },
  { do: "station", at: [55, 58] },
];
function town(funds = 100_000): City {
  const city = newCity({ name: "Test", seed: 7, map: "empty", funds });
  for (const action of TOWN) expect(act(city, action)).toMatchObject({ ok: true });
  return city;
}
const weeks = (city: City, n: number) => {
  for (let i = 0; i < n; i++) step(city);
  return city;
};

test("a town grows, and people work", () => {
  const now = report(weeks(town(), 80));
  expect(now.people).toBeGreaterThan(1_000);
  expect(now.jobless).toBeLessThan(0.3);
});

test("the same seed and actions give the same city, also from a file or without its caches", () => {
  const [a, b] = [weeks(town(), 60), town()];
  let c = town();
  for (let i = 0; i < 60; i++) {
    forget(b);
    step(b);
    if (i % 7 === 0) c = unpack(pack(c));
    report(c);
    step(c);
  }
  expect(pack(b)).toBe(pack(a));
  expect(pack(c)).toBe(pack(a));
});

test("people whose road is gone look for another way, and the others stay", () => {
  const city = weeks(town(), 60);
  const before = report(city);
  act(city, { do: "clear", what: "surface", from: [55, 45], to: [55, 45] });
  act(city, { do: "clear", what: "track", from: [55, 45], to: [55, 45] });
  const cut = report(city);
  expect(cut.jobless).toBeGreaterThan(before.jobless);
  expect(cut.jobless).toBeLessThan(1);
  for (const trip of city.work.values())
    for (const { path } of trip.routes) expect(path.map((at) => at % 12_000)).not.toContain(5_455);
  expect(pack(weeks(unpack(pack(city)), 8))).toBe(pack(weeks(city, 8)));
});

test("a quote is what an action does, and money adds up", () => {
  const city = weeks(town(), 43);
  const road: Action = { do: "road", kind: "avenue", from: [40, 40], to: [75, 40] };
  const [before, asked] = [report(city), quote(city, road)];
  expect(pack(city)).toBe(pack(city));
  expect(act(city, road)).toEqual(asked);
  expect(city.funds).toBeCloseTo(before.funds - asked.price);
  expect(report(city).budget.costs.roads - before.budget.costs.roads).toBeCloseTo(asked.upkeep);
  const funds = city.funds;
  step(city);
  expect(city.funds - funds).toBeCloseTo(city.lastMonth!);
  expect(city.lastMonth! / report(city).budget.net).toBeCloseTo(1, 1);
});

test("what the map brings and costs adds up to the budget", () => {
  const city = weeks(town(), 40);
  act(city, { do: "build", type: "stadium1", at: [47, 31] });
  weeks(city, 2);
  const { brings, costs } = report(city).budget;
  const sum = { brings: brings.fares, costs: costs.ferries };
  const seen = new Set<string>();
  for (let i = 0; i < SIZE; i++) {
    if (!city.use[i] && !city.track[i] && !city.powerLine[i]) continue;
    const here = explain(city, i);
    if (here.building) {
      const plot = `${here.building.x},${here.building.y}`;
      if (seen.has(plot)) continue;
      seen.add(plot);
    }
    sum.brings += here.brings;
    sum.costs += here.costs;
  }
  const total = (lines: object) => Object.values(lines).reduce((a: number, b: number) => a + b, 0);
  expect(brings.stadium).toBeGreaterThan(0);
  expect(brings.runway).toBeGreaterThan(0);
  expect(sum.brings).toBeCloseTo(total(brings));
  expect(sum.costs).toBeCloseTo(total(costs));
});

test("a city without money can't build", () => {
  const city = newCity({ name: "Test", seed: 1, map: "empty", funds: 9_000 });
  expect(act(city, { do: "build", type: "nuclear", at: [80, 80] }).ok).toBe(false);
});

test("a damaged file is refused", () => {
  const text = pack(town());
  expect(() => unpack(text.replace('"week":0', '"week":9'))).toThrow("damaged");
  expect(() => unpack(text.slice(0, -40))).toThrow("damaged");
  expect(() => unpack(text.replace(FORMAT, "city-kings-3/0"))).toThrow("version");
});

test("a city with a broken number isn't packed", () => {
  const city = town();
  const spoiled = (spoil: (copy: typeof city) => void) => {
    const copy = unpack(pack(city));
    spoil(copy);
    return () => pack(copy);
  };
  expect(spoiled((c) => (c.funds = NaN))).toThrow("(funds)");
  expect(spoiled((c) => (c.lastMonth = -Infinity))).toThrow("(lastMonth)");
  expect(spoiled((c) => (c.taxes.low = NaN))).toThrow("(taxes.low)");
  expect(spoiled((c) => (c.value[7] = Infinity))).toThrow("(value)");
  const trip = { count: Infinity, left: 0, routes: [] };
  expect(spoiled((c) => c.work.set(1, trip))).toThrow("(work)");
  const route = { count: 1, time: 1, path: [NaN] };
  expect(spoiled((c) => c.shop.set(1, { ...trip, count: 1, routes: [route] }))).toThrow("(shop)");
});

test("looking at a city between two actions doesn't change it", () => {
  const [a, b] = [weeks(town(), 40), weeks(town(), 40)];
  const redo: Action[] = [
    { do: "clear", what: "surface", from: [55, 45], to: [55, 45] },
    { do: "road", kind: "road", from: [55, 45], to: [55, 45] },
  ];
  for (const action of redo) {
    act(a, action);
    act(b, action);
    report(b);
  }
  expect(pack(weeks(b, 3))).toBe(pack(weeks(a, 3)));
});

test("a street passes under a highway", () => {
  const city = newCity({ name: "Test", seed: 3, map: "empty", funds: 100_000 });
  const actions: Action[] = [
    { do: "road", kind: "road", from: [40, 40], to: [60, 40] },
    { do: "road", kind: "highway", from: [50, 20], to: [50, 60] },
    { do: "zone", use: "homes", density: "light", from: [40, 38], to: [46, 42] },
    { do: "zone", use: "works", density: "light", from: [54, 38], to: [60, 42] },
  ];
  for (const action of actions) act(city, action);
  const now = report(weeks(city, 30));
  expect(now.people).toBeGreaterThan(300);
  expect(now.jobless).toBeLessThan(0.2);
});

test("every tool makes an action the engine knows, and rules change in a running city", () => {
  const city = weeks(town(), 10);
  for (const { action } of TOOLS)
    expect(quote(city, action([90, 90], [90, 93])).price).toBeGreaterThanOrEqual(0);
  const dearer = { roads: { road: { price: 11 } } };
  expect(act(city, { do: "rules", changes: dearer }).ok).toBe(true);
  const road: Action = { do: "road", kind: "road", from: [1, 1], to: [2, 1] };
  expect(quote(unpack(pack(city)), road).price).toBe(22);
  expect(act(city, { do: "rules", changes: { rode: 1 } as object }).why).toContain("rode");
});

test("a city carries changes to the rules, and a wrong name is refused", () => {
  const start = { name: "Test", seed: 1, map: "empty" } as const;
  const city = newCity({ ...start, rules: { roads: { road: { price: 11 } } } });
  expect(quote(city, { do: "road", kind: "road", from: [1, 1], to: [2, 1] }).price).toBe(22);
  expect(() => newCity({ ...start, rules: { roads: { rode: 1 } } as object })).toThrow("rode");
});
