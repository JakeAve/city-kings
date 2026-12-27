import { expect, test } from "vite-plus/test";
import {
  act,
  type Action,
  type At,
  type City,
  explain,
  newCity,
  quote,
  report,
  type RoadKind,
  RULES,
  step,
  tileAt,
} from "./index";
import { canShipsPass } from "./roads";

/** Land with a river from north to south, `wide` tiles from x = 50. */
function river(wide: number): City {
  const water = Array.from({ length: wide * 100 }, (_, n) =>
    tileAt(50 + (n % wide), Math.floor(n / wide)),
  );
  return newCity({ name: "Test", seed: 5, map: water, funds: 1e7 });
}
const road = (kind: RoadKind, from: At, to: At): Action => ({ do: "road", kind, from, to });
const rail = (from: At, to: At): Action => ({ do: "track", kind: "rail", from, to });
function all(city: City, actions: Action[]) {
  for (const action of actions) expect(act(city, action)).toMatchObject({ ok: true });
  return city;
}
function weeks(city: City, n: number) {
  for (let i = 0; i < n; i++) step(city);
  return city;
}
const across = (city: City, kind: RoadKind, wide: number, y = 50) =>
  quote(city, road(kind, [48, y], [50 + wide, y]));

test.each([
  ["dirt", 4],
  ["unpainted", 6],
  ["road", 10],
  ["avenue", 16],
] as const)("a bridge of %s reaches %i tiles and no more", (kind, longest) => {
  const { price } = RULES.roads[kind];
  const answer = across(river(longest), kind, longest);
  expect(answer).toMatchObject({ ok: true, price: (3 + longest * RULES.roads.bridge) * price });
  expect(across(river(longest + 1), kind, longest + 1).why).toContain(`${longest + 1} tiles wide`);
  expect(across(river(longest + 1), "highway", longest + 1).ok).toBe(true);
});

test("a bridge is straight, whole, and apart from others", () => {
  const city = river(7);
  expect(quote(city, road("road", [48, 50], [53, 50])).why).toContain("bank to bank");
  expect(quote(city, road("road", [53, 50], [53, 50])).why).toContain("bank to bank");
  expect(quote(city, road("highway", [53, 0], [53, 99])).why).toContain("no land");
  all(city, [road("road", [48, 50], [58, 50])]);
  expect(across(city, "road", 7, 51).why).toContain("touch");
  expect(across(city, "road", 7, 52).ok).toBe(true);
  // One tile of water can be crossed with one click, either way.
  expect(quote(river(1), road("dirt", [50, 50], [50, 50])).ok).toBe(true);
});

test("a better road costs the difference, on land and water, and leaves what is beside it", () => {
  const city = all(river(7), [
    road("road", [40, 50], [60, 50]),
    { do: "zone", use: "homes", density: "light", from: [40, 48], to: [46, 49] },
  ]);
  const before = city.use.slice();
  const { avenue, road: plain, bridge } = RULES.roads;
  const answer = act(city, road("avenue", [40, 50], [60, 50]));
  expect(answer.price).toBe((avenue.price - plain.price) * (14 + 7 * bridge));
  expect(answer.upkeep).toBeCloseTo(((avenue.upkeep - plain.upkeep) * (14 + 7 * bridge)) / 12);
  expect(city.use).toEqual(before);
  // A worse road over a better bridge changes nothing, also where its own kind is too short.
  expect(quote(city, road("dirt", [40, 50], [60, 50])).why).toContain("already");
  // A part of a bridge can be better than the rest.
  expect(act(city, road("highway", [52, 50], [53, 50])).price).toBe(2 * 35 * bridge);
});

test("ships pass under avenues and highways only", () => {
  const city = all(river(4), [
    road("dirt", [48, 10], [54, 10]),
    road("avenue", [48, 20], [54, 20]),
    rail([48, 30], [54, 30]),
  ]);
  const passes = [10, 20, 30, 40].map((y) => canShipsPass(city, RULES, tileAt(51, y)));
  expect(passes).toEqual([false, true, false, true]);
});

test("roads and rails cross straight, and never run along each other", () => {
  const city = all(river(4), [
    road("highway", [10, 20], [10, 40]),
    road("dirt", [20, 20], [20, 40]),
    rail([5, 30], [30, 30]),
    road("avenue", [15, 25], [15, 35]),
    road("road", [48, 50], [54, 50]),
  ]);
  expect(quote(city, road("road", [12, 30], [25, 30])).why).toContain("straight");
  expect(quote(city, rail([20, 22], [20, 28])).why).toContain("straight");
  expect(quote(city, rail([51, 40], [51, 60])).why).toContain("on land");
  expect(quote(city, { do: "track", kind: "subway", from: [20, 22], to: [20, 28] }).ok).toBe(true);
  // One tile after the other is no way around it.
  all(city, [road("road", [12, 30], [12, 30])]);
  expect(quote(city, road("road", [13, 30], [13, 30])).why).toContain("straight");
  all(city, [rail([20, 24], [20, 24])]);
  expect(quote(city, rail([20, 25], [20, 25])).why).toContain("straight");
  // A crossing can still get a better road.
  expect(quote(city, road("avenue", [20, 20], [20, 40])).ok).toBe(true);
});

/** People drive from homes in the west to jobs in the east: over the highway, or by a long way of dirt. */
const HIGHWAY = 40;
const loadOn = (city: City, x: number, y: number) => explain(city, tileAt(x, y)).road!.traffic;
const onHighway = (streets: Action[]) =>
  weeks(
    all(newCity({ name: "Test", seed: 3, map: "empty", funds: 1e6 }), [
      road("highway", [10, HIGHWAY], [60, HIGHWAY]),
      ...streets,
      { do: "zone", use: "homes", density: "light", from: [14, 30], to: [26, 36] },
      { do: "zone", use: "works", density: "light", from: [44, 30], to: [56, 36] },
    ]),
    30,
  );

test("a street that ends at a highway joins it, and one that crosses or runs along it doesn't", () => {
  const ends = onHighway([road("road", [20, 30], [20, 39]), road("road", [50, 30], [50, 39])]);
  expect(loadOn(ends, 35, HIGHWAY)).toBeGreaterThan(50);

  const crosses = onHighway([road("road", [20, 30], [20, 45]), road("road", [50, 30], [50, 45])]);
  expect(loadOn(crosses, 35, HIGHWAY)).toBe(0);

  const along = onHighway([road("road", [14, 39], [26, 39]), road("road", [44, 39], [56, 39])]);
  expect(loadOn(along, 35, HIGHWAY)).toBe(0);
});

test("lots don't use a highway, but it leads to jobs beyond the map", () => {
  const city = all(newCity({ name: "Test", seed: 3, map: "empty", funds: 1e6 }), [
    road("highway", [0, HIGHWAY], [30, HIGHWAY]),
    { do: "zone", use: "homes", density: "light", from: [10, 41], to: [20, 43] },
  ]);
  expect(report(city).heldBack.noStreet).toBe(33);
  all(city, [road("road", [15, 41], [15, 43])]);
  const now = report(weeks(city, 30));
  expect(now.jobs).toBe(RULES.roads.jobsBeyond.highway);
  expect(now.people).toBeGreaterThan(100);
  expect(now.noWork.noWay).toBe(0);
});

/** Full homes from x = `west` on one bank, and as many jobs on the other. All ways lead over one bridge. */
function banks(west: number, bridge: RoadKind | null, leading: RoadKind) {
  const city = all(river(4), [
    road(leading, [west, 50], [49, 50]),
    road(leading, [54, 50], [75, 50]),
    { do: "zone", use: "homes", density: "medium", from: [west, 47], to: [west + 14, 53] },
    { do: "zone", use: "works", density: "medium", from: [58, 47], to: [75, 53] },
  ]);
  if (bridge) all(city, [road(bridge, [49, 50], [54, 50])]);
  city.level.forEach((_, i) => (city.level[i] = city.use[i] ? 3 : 0));
  return weeks(city, 3);
}
test.each([
  ["noWay", 30, null, "avenue"],
  ["tooFar", 2, "road", "road"],
  ["bridgeFull", 34, "dirt", "avenue"],
  ["streetsFull", 34, "highway", "unpainted"],
] as const)("a badly joined bank says %s", (problem, west, bridge, leading) => {
  const city = banks(west, bridge, leading);
  expect(explain(city, tileAt(west, 52)).work!.problem).toBe(problem);
});
