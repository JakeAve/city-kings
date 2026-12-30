import { beforeAll, expect, test } from "vite-plus/test";
import { QUICK, SLOW } from "../../bench/quick";
import {
  act,
  type Action,
  type City,
  explain,
  layers,
  type BudgetLine,
  newCity,
  opened,
  pack,
  quote,
  report,
  RULES,
  SIZE,
  step,
  tileAt,
  unpack,
  Use,
  WIDTH,
} from "./index";
import { budgetOf } from "./money";
import { layoutOf, lifeOf, rulesOf } from "./world";

const sum = (lines: object): number =>
  Object.values(lines).reduce((a: number, b: number) => a + b, 0);
const weeks = (city: City, n: number) => {
  for (let i = 0; i < n; i++) step(city);
  return city;
};
function build(city: City, actions: Action[]) {
  for (const action of actions)
    expect(act(city, action), JSON.stringify(action)).toMatchObject({ ok: true });
  return city;
}

const KINDS = [
  ["metro", "metro"],
  ["bus", "buses"],
  ["ferry", "ferries"],
] as const;
/** Something for every line of the budget, with a river below row 60 that people cross by bridge, train and ferry. */
const EVERYTHING: Action[] = [
  { do: "fare", dollars: 50 },
  { do: "road", kind: "road", from: [40, 40], to: [75, 40] },
  { do: "road", kind: "avenue", from: [55, 20], to: [55, 80] },
  { do: "road", kind: "unpainted", from: [40, 50], to: [75, 50] },
  { do: "road", kind: "dirt", from: [40, 58], to: [75, 58] },
  { do: "road", kind: "road", from: [40, 70], to: [75, 70] },
  { do: "road", kind: "highway", from: [80, 20], to: [80, 50] },
  { do: "zone", use: "homes", density: "medium", from: [40, 37], to: [54, 43] },
  { do: "zone", use: "homes", density: "heavy", from: [40, 47], to: [54, 53] },
  { do: "zone", use: "homes", density: "light", from: [40, 55], to: [54, 58] },
  { do: "zone", use: "shops", density: "medium", from: [56, 37], to: [62, 43] },
  { do: "zone", use: "works", density: "medium", from: [63, 37], to: [70, 43] },
  { do: "zone", use: "works", density: "light", from: [56, 67], to: [70, 73] },
  { do: "farm", from: [56, 47], to: [62, 49] },
  { do: "park", from: [40, 44], to: [45, 46] },
  { do: "park", from: [64, 47], to: [66, 49] },
  { do: "airport", from: [71, 41], to: [77, 46] },
  { do: "seaport", from: [68, 51], to: [75, 59] },
  { do: "build", type: "gas", at: [72, 36] },
  { do: "build", type: "wind", at: [76, 36] },
  { do: "build", type: "pump", at: [57, 56] },
  { do: "build", type: "tower", at: [20, 20] },
  { do: "build", type: "treatment", at: [24, 20] },
  { do: "build", type: "police1", at: [47, 45] },
  { do: "build", type: "fire2", at: [50, 44] },
  { do: "build", type: "stadium1", at: [47, 33] },
  { do: "build", type: "stadium1", at: [57, 33] },
  { do: "powerLine", from: [66, 60], to: [66, 66] },
  { do: "bus", from: [40, 40], to: [70, 40] },
  { do: "bus", from: [55, 22], to: [55, 50] },
  { do: "track", kind: "subway", from: [54, 38], to: [54, 72] },
  { do: "station", at: [54, 41] },
  { do: "station", at: [54, 51] },
  { do: "station", at: [54, 71] },
  { do: "track", kind: "rail", from: [90, 38], to: [90, 42] },
  { do: "ferry", from: [45, 60], to: [45, 67] },
  { do: "ferry", from: [45, 60], to: [50, 60] },
];
const RIVER = Array.from({ length: WIDTH * 8 }, (_, n) => 60 * WIDTH + n);
let saved = "";
/** What the quotes said all of it would cost a month. */
let quoted = 0;
beforeAll(() => {
  const city = newCity({ name: "Test", seed: 7, map: RIVER, funds: 1e6 });
  for (const action of EVERYTHING) {
    quoted += quote(city, action).upkeep;
    build(city, [action]);
  }
  weeks(city, 60);
  // Only what has grown can be kept.
  const old: Action = { do: "heritage", on: true, from: [40, 37], to: [44, 43] };
  quoted += quote(city, old).upkeep;
  build(city, [old]);
  saved = pack(city);
});
const everything = () => unpack(saved);

test("every dollar of the budget belongs to one thing on the map, for a city with everything", () => {
  const city = everything();
  city.office[city.use.findIndex((use, i) => use === Use.Shops && city.level[i]! > 0)] = 1;
  // In a town this small it is luck whether anybody is rich or poor.
  const isHome = (use: number, i: number) => use === Use.Homes && city.level[i]! > 0;
  city.income[city.use.findIndex(isHome)] = 3;
  city.income[city.use.findLastIndex(isHome)] = 1;
  const { budget, fares } = report(city);
  // Worked out in other places than the budget, so a dollar without an owner shows up here.
  expect(sum(budget.costs)).toBeCloseTo(quoted, 6);
  // Everyone with a job works in one place. Those who work for the city bring no tax.
  const { filled, jobless, people } = report(city);
  expect(sum(filled)).toBeCloseTo(people * (1 - jobless), 3);
  for (const name of ["shops", "works", "city", "businesses"] as const)
    expect(filled[name]).toBeGreaterThan(0);
  const { businessJobs } = budget.brings;
  const { pays } = RULES.money;
  expect(businessJobs * 12).toBeCloseTo(
    (filled.businesses / 1000) * pays.business * city.taxes.shops,
    3,
  );
  expect(budget.brings.fares).toBeCloseTo((fares / 1000) * (city.fare! / 12), 2);
  // Transit is shared out twice, over the map and over its lines, and both give the budget.
  const { lines } = report(city);
  expect(new Set(lines.map(({ id }) => id)).size).toBe(lines.length);
  for (const [kind, name] of KINDS)
    expect(sum(lines.map((line) => (line.kind === kind ? line.costs : 0)))).toBeCloseTo(
      budget.costs[name],
      6,
    );
  expect(sum(lines.map(({ brings }) => brings))).toBeCloseTo(budget.brings.fares, 6);
  // People get on near their homes, and off at the Works across the river.
  expect(explain(city, tileAt(54, 51)).brings).toBeGreaterThan(0);
  expect(explain(city, tileAt(54, 71)).brings).toBe(0);
  const seen = new Set<string>();
  const map = { brings: 0, costs: 0 };
  for (let i = 0; i < SIZE; i++) {
    const { building, brings, costs } = explain(city, i);
    const plot = building && `${building.x},${building.y}`;
    if (plot && seen.has(plot)) continue;
    if (plot) seen.add(plot);
    map.brings += brings;
    map.costs += costs;
  }
  const byTile = layers(city);
  for (const side of ["brings", "costs"] as const) {
    expect(map[side]).toBeCloseTo(sum(budget[side]), 6);
    expect(sum([...byTile[side]!])).toBeCloseTo(sum(budget[side]), 2);
    for (const [line, dollars] of Object.entries(budget[side])) {
      // Farms are free to keep. Anything else at 0 means that this city doesn't test it.
      if (side !== "costs" || line !== "farms") expect(dollars, line).toBeGreaterThan(0);
      const things = opened(city, side, line as BudgetLine).map((thing) => thing.dollars);
      expect(sum(things), line).toBeCloseTo(dollars, 6);
      expect(things).toEqual(things.toSorted((a, b) => b - a));
    }
  }
});

test("metro, buses and ferries open to their lines, each at what the line says it costs, and farm tax to farms", () => {
  const city = everything();
  const costs = (all: { dollars: number }[]) => all.map(({ dollars }) => dollars.toFixed(6)).sort();
  const { lines } = report(city);
  for (const [kind, name] of KINDS) {
    const own = lines.filter((line) => line.kind === kind);
    expect(own, name).toHaveLength(2);
    expect(costs(opened(city, "costs", name))).toEqual(
      costs(own.map((line) => ({ dollars: line.costs }))),
    );
  }
  expect(opened(city, "brings", "farms")).toMatchObject([{ name: "farm" }]);
});

test("a road tile gives its whole street, and each tile is in one street", () => {
  const city = newCity({ name: "Test", seed: 1, map: "empty" });
  build(city, [
    { do: "road", kind: "road", from: [10, 10], to: [33, 10] },
    { do: "road", kind: "road", from: [20, 5], to: [20, 14] },
  ]);
  const street = explain(city, tileAt(12, 10)).road!.street;
  expect(street).toMatchObject({ from: [10, 10], to: [33, 10], tiles: 24 });
  expect(street.costs).toBeCloseTo((24 * RULES.roads.road.upkeep) / 12);
  // The crossing belongs to the longer street.
  expect(explain(city, tileAt(20, 10)).road!.street).toEqual(street);
  expect(explain(city, tileAt(20, 13)).road!.street.tiles).toBe(9);
  expect(opened(city, "costs", "roads").map(({ tiles }) => tiles)).toEqual([24, 9]);
});

test("a stadium, airport and seaport have their own books, and the tax of their boost is not in them", () => {
  const city = everything();
  const [rules, layout, life] = [rulesOf(city), layoutOf(city), lifeOf(city)];
  const all = [tileAt(47, 33), tileAt(57, 33), tileAt(71, 41), tileAt(68, 51), tileAt(68, 59)].map(
    (tile) => explain(city, tile).books!,
  );
  for (const each of all)
    expect(each.net).toBeCloseTo(each.visitors + each.jobTax - each.upkeep, 9);
  const { brings, costs } = report(city).budget;
  expect(sum(all.map((each) => each.visitors))).toBeCloseTo(
    brings.stadium + brings.runway + brings.pier,
  );
  expect(sum(all.map((each) => each.upkeep))).toBeCloseTo(costs.businesses);
  const boost = { homes: 0, shops: 0, offices: 0, works: 0 };
  const without = { ...life, businesses: { ...life.businesses, boost } };
  const lost = budgetOf(city, rules, layout, life).net - budgetOf(city, rules, layout, without).net;
  expect(lost).toBeGreaterThan(0);
  expect(sum(all.map((each) => each.moreTax))).toBeCloseTo(lost, 6);
});

test("a tax, fare or price can be tried, and gives the total it then really has", () => {
  const actions: Action[] = [
    { do: "taxes", rates: { low: 9, shops: 3 } },
    { do: "fare", dollars: 120 },
    { do: "price", business: "stadium", share: 0.6 },
  ];
  for (const action of actions) {
    const city = everything();
    const before = report(city).budget.net;
    const { net } = quote(city, action);
    expect(pack(city)).toBe(saved);
    expect(net).not.toBeCloseTo(before, 2);
    act(city, action);
    expect(report(city).budget.net).toBeCloseTo(net!, 6);
  }
});

test("running out of money is seen coming, and a city in debt can pay it back and build again", () => {
  const city = newCity({ name: "Test", seed: 7, map: "empty", funds: 1e6, rules: QUICK });
  build(city, [
    { do: "road", kind: "road", from: [40, 40], to: [70, 40] },
    { do: "zone", use: "homes", density: "medium", from: [40, 37], to: [54, 43] },
    { do: "zone", use: "shops", density: "medium", from: [55, 37], to: [60, 43] },
    { do: "zone", use: "works", density: "light", from: [61, 37], to: [70, 43] },
    { do: "build", type: "wind", at: [72, 40] },
    { do: "build", type: "stadium1", at: [50, 33] },
    { do: "taxes", rates: { low: 6, middle: 6, high: 6, shops: 6, works: 6 } },
  ]);
  weeks(city, 40);
  city.funds = 60;
  const { monthsLeft, budget, people } = report(city);
  expect(budget.net).toBeLessThan(0);
  let months = 0;
  for (; city.funds >= 0; months++) weeks(city, 4);
  expect(Math.abs(months - monthsLeft!)).toBeLessThan(2);
  expect(report(city).monthsLeft).toBe(0);

  const road: Action = { do: "road", kind: "dirt", from: [1, 1], to: [1, 1] };
  const freeButKept: Action = { do: "bus", from: [40, 40], to: [50, 40], every: 0 };
  for (const action of [road, freeButKept]) expect(quote(city, action).why).toContain("owes");
  // Nobody leaves because of the debt.
  weeks(city, 40);
  expect(report(city).people).toBeGreaterThan(people * 0.8);
  build(city, [{ do: "clear", what: "surface", from: [50, 33], to: [50, 33] }]);
  for (months = 0; city.funds < 10 && months < 60; months++) weeks(city, 4);
  expect(quote(city, road).ok).toBe(true);
});

test("lots that say they are growing do grow, and the others say what is missing with its number", () => {
  // Far more homes than jobs, so that most of them wait for work.
  const rules = { ...QUICK, ...SLOW };
  const roads: Action[] = [
    { do: "road", kind: "road", from: [20, 40], to: [90, 40] },
    { do: "road", kind: "dirt", from: [40, 30], to: [40, 50] },
    { do: "zone", use: "homes", density: "medium", from: [20, 37], to: [70, 43] },
    { do: "zone", use: "works", density: "light", from: [71, 37], to: [76, 43] },
    { do: "zone", use: "shops", density: "light", from: [77, 37], to: [90, 43] },
    { do: "build", type: "gas", at: [92, 38] },
  ];
  const isLot = (use: number) => use === Use.Homes || use === Use.Shops || use === Use.Works;
  // When one opens, its neighbors can lack what it took. So it is the street that grows.
  let [said, asked, grew, all] = [0, 0, 0, 0];
  const texts = new Set<string>();
  // Only a few streets grow in one city, so chance decides much there.
  for (let seed = 1; seed <= 6; seed++) {
    const city = build(newCity({ name: "Test", seed, map: "empty", funds: 1e6, rules }), roads);
    // Early, because it settles within a few weeks.
    weeks(city, 2);
    const lots = [...city.use.keys()].filter((i) => isLot(city.use[i]!));
    all += 6 * lots.length;
    for (let round = 0; round < 6; round++) {
      const growing = new Map<number, number>();
      for (const i of lots) {
        const { needs } = explain(city, i).lot!;
        if (needs.startsWith("It has all")) growing.set(i, city.level[i]!);
        else texts.add(needs);
      }
      const streets = new Set([...growing.keys()].map((i) => explain(city, i).lot!.street));
      const ups = new Set<number>();
      for (let week = 0; week < 6; week++) {
        step(city);
        for (const [i, level] of growing)
          if (city.level[i]! > level) ups.add(explain(city, i).lot!.street);
      }
      said += growing.size;
      asked += streets.size;
      grew += ups.size;
    }
  }
  expect(said).toBeGreaterThan(20);
  expect(said / all).toBeLessThan(0.1);
  expect(grew / asked).toBeGreaterThan(0.7);
  expect(
    [...texts].some((text) => /^Level \d needs \d+ open jobs within 40 minutes/.test(text)),
  ).toBe(true);
  for (const text of texts) expect(text).toMatch(/\d/);
  expect([...texts].join()).not.toMatch(/undefined|NaN|Infinity/);
});

test("a farm that nobody works says what harvest farmers need", () => {
  const city = newCity({ name: "Test", seed: 3, map: "empty" });
  build(city, [
    { do: "road", kind: "road", from: [20, 40], to: [30, 40] },
    { do: "farm", from: [20, 41], to: [27, 46] },
  ]);
  const needs = () => explain(city, tileAt(21, 42)).lot!.needs;
  expect(needs()).toContain("farmers come next week");
  act(city, { do: "rules", changes: { farms: { starts: 101 } } });
  expect(needs()).toMatch(/^Farmers need a harvest of 101%, and it is \d+%$/);
});

test("an empty lot waits when nobody would come, or those on its street have no workers", () => {
  const city = newCity({ name: "Test", seed: 3, map: "empty" });
  build(city, [
    { do: "road", kind: "road", from: [20, 40], to: [20, 40] },
    { do: "zone", use: "shops", density: "light", from: [19, 41], to: [21, 41] },
  ]);
  // The first on a street asks who would come, and nobody lives here.
  expect(explain(city, tileAt(21, 41)).lot!.needs).toBe(
    "Level 1 needs people who would come to work here for 85% of its jobs, and there are enough for 0%",
  );
  const later = unpack(pack(city));
  later.level[tileAt(19, 41)] = 1;
  expect(explain(later, tileAt(21, 41)).lot!.needs).toBe(
    "Level 1 needs 85% of the jobs on its street taken, and it is 0%",
  );
});
