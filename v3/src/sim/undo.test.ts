import { expect, test } from "vite-plus/test";
import {
  act,
  type Action,
  type At,
  type City,
  density,
  newCity,
  pack,
  quote,
  report,
  RULES,
  step,
  tileAt,
  toolOf,
  TOOLS,
  unpack,
  Use,
} from "./index";
import { isOpen } from "./network";
import { roomOf } from "./trips";
import { layoutOf, lifeOf } from "./world";

const UNDO: Action = { do: "undo" };
const TOWN: Action[] = [
  { do: "fare", dollars: 50 },
  { do: "road", kind: "road", from: [40, 40], to: [70, 40] },
  { do: "road", kind: "dirt", from: [55, 30], to: [55, 60] },
  { do: "zone", use: "homes", density: "medium", from: [40, 37], to: [54, 43] },
  { do: "zone", use: "shops", density: "medium", from: [56, 37], to: [62, 43] },
  { do: "zone", use: "works", density: "light", from: [63, 37], to: [70, 43] },
  { do: "build", type: "gas", at: [72, 38] },
  { do: "build", type: "police1", at: [47, 45] },
  { do: "bus", from: [40, 40], to: [70, 40] },
  { do: "powerLine", from: [72, 45], to: [72, 58] },
  { do: "track", kind: "rail", from: [56, 32], to: [56, 58] },
  { do: "station", at: [56, 41] },
  { do: "ferry", from: [42, 50], to: [50, 50] },
];
/** Water below the homes, so that everything has a place nearby. */
const LAKE = Array.from(
  { length: 12 * 8 },
  (_, n) => (48 + Math.floor(n / 12)) * 120 + 40 + (n % 12),
);

function town(weeks = 60): City {
  const city = newCity({ name: "Test", seed: 7, map: LAKE, funds: 1_000_000 });
  for (const action of TOWN) expect(act(city, action)).toMatchObject({ ok: true });
  return pass(city, weeks);
}
function pass(city: City, weeks: number): City {
  for (let i = 0; i < weeks; i++) step(city);
  return city;
}
/** Always the same numbers from 0 up to `most`. */
function dice(seed: number) {
  return (most: number) => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor((seed / 2 ** 32) * most);
  };
}

/** What only the player changes. */
const made = ({ ground, use, kind, heritage, track, powerLine, bus, stops, ...city }: City) =>
  JSON.stringify([
    [ground, use, kind, heritage, track, powerLine, bus, stops].map((bytes) => bytes.join("")),
    city.buildings,
    city.ferries,
  ]);
/** Tries every tool twice in random places, with `between` after each, and undoes a part of it on the way.
 * After each undo, `look` must say the same as before the action. */
function play(
  city: City,
  seed: number,
  look: (city: City) => string,
  between: (roll: (most: number) => number) => void = () => {},
  check: (weeks: number) => void = () => {},
) {
  const roll = dice(seed);
  const worked = new Set<string>();
  const cities = [look(city)];
  const at = (): At => [38 + roll(38), 30 + roll(32)];
  const undo = () => {
    const { ok, undoes } = act(city, UNDO);
    expect(ok).toBe(true);
    cities.pop();
    expect(look(city) === cities.at(-1)).toBe(true);
    check(undoes!.weeks);
  };
  for (let n = 0; n < 2 * TOOLS.length; n++) {
    const tool = TOOLS[n % TOOLS.length]!;
    const action = () => {
      const [[x, y], far] = [at(), 1 + roll(7)];
      if (tool.drag === "area") return tool.action([x, y], [x + roll(5), y + roll(5)]);
      return tool.action([x, y], roll(2) ? [x + far, y] : [x, y + far]);
    };
    // Some things have few places where they can be.
    let next = action();
    for (let tries = 0; tries < 500 && !quote(city, next).ok; tries++) next = action();
    if (act(city, next).ok) {
      worked.add(tool.name);
      cities.push(look(city));
    }
    between(roll);
    while (cities.length > 1 && roll(4) === 0) undo();
  }
  while (cities.length > 1) undo();
  expect(TOOLS.map(({ name }) => name).filter((name) => !worked.has(name))).toEqual([]);
  expect(act(city, UNDO).ok).toBe(false);
}

test("undoing many random actions of every tool gives back exactly the same city", () => {
  const city = town();
  const twin = unpack(pack(city));
  play(city, 1, pack);
  // Also what was worked out from it is as before.
  expect(pack(pass(city, 6)) === pack(pass(twin, 6))).toBe(true);
});

/** Everything that people did fits what stands on the map. */
function isSound(city: City, weeks = 1) {
  const { land } = RULES;
  const { net, farms, streets } = layoutOf(city);
  const wrong: string[] = [];
  const check = (isRight: boolean, what: string, i: number) => {
    if (!isRight) wrong.push(`${what} at ${i}`);
  };
  city.use.forEach((use, i) => {
    const level = city.level[i]!;
    if (use >= Use.Homes && use <= Use.Works)
      check(level <= (city.heritage[i] || land[density(city, i)].top), "too big", i);
    else if (use !== Use.Farm) check(!level, "a level", i);
    // Nobody waits a week to look for work or Shops.
    if (use === Use.Homes && level && streets.door[i]! >= 0)
      check(city.work.has(2 * i) && city.shop.has(2 * i), "no trips", i);
  });
  for (const { tiles } of farms)
    check(new Set(tiles.map((i) => city.level[i])).size === 1, "half a farm", tiles[0]!);
  for (const trips of [city.work, city.shop])
    for (const [key, { count, left, routes }] of trips) {
      const [home, hasCar] = [key >> 1, key % 2 === 0];
      check(city.use[home] === Use.Homes && city.level[home]! > 0, "trips of nobody", home);
      check(count <= land.holds.homes[city.level[home]!]!, "trips of too many", home);
      const going = routes.reduce((sum, route) => sum + route.count, 0);
      check(left + going === count, "a wrong sum", home);
      check(
        routes.every(({ path }) => isOpen(net, path, hasCar)),
        "a closed route",
        home,
      );
    }
  // Nobody goes to a job or a Shop that is gone. In the same week all is as it was, also people who just lost theirs.
  const { work, shop } = roomOf(city, RULES, layoutOf(city));
  if (weeks)
    for (const { room } of [work, shop]) room.forEach((n, i) => check(n >= 0, "too few places", i));
  const { shopless, jobless } = lifeOf(city).traffic;
  for (const part of [shopless, jobless])
    part.forEach((n, i) => check(n > -1e-4 && n < 1 + 1e-4, "a wrong part", i));
  if (city.stops.some(Boolean) || city.ferries.length) check(city.fare !== null, "no fare", 0);
  expect(wrong).toEqual([]);
}

test("weeks between random actions and their undos leave a sound city", () => {
  const city = town();
  const { week } = city;
  const pause = (roll: (most: number) => number) => {
    // All of it within a year.
    if (roll(3) === 0 && city.week < week + RULES.undo.weeks) step(city);
  };
  play(city, 2, made, pause, (weeks) => isSound(city, weeks));
  expect(city.week).toBeGreaterThan(week + 20);
  expect(report(city).people).toBeGreaterThan(0);
  isSound(pass(city, 6));
  expect(pack(unpack(pack(city)))).toBe(pack(city));
});

/** Undo is refused with this reason, and nothing changes. */
function refuses(city: City, why: string) {
  const before = pack(city);
  expect(act(city, UNDO).why).toContain(why);
  expect(pack(city)).toBe(before);
}

test("what was in use for a year gives its full price back, newest first", () => {
  const city = town(8);
  const before = made(city);
  const actions: Action[] = [
    { do: "build", type: "coal", at: [80, 50] },
    { do: "road", kind: "avenue", from: [40, 40], to: [50, 40] },
    { do: "park", from: [80, 60], to: [81, 61] },
    { do: "track", kind: "subway", from: [80, 70], to: [90, 70] },
    { do: "dredge", from: [90, 80], to: [91, 81] },
  ];
  const prices = actions.map((action) => act(city, action).price);
  pass(city, RULES.undo.weeks);
  for (const [n, action] of [...actions.entries()].reverse()) {
    const { funds } = city;
    expect(act(city, UNDO)).toMatchObject({
      ok: true,
      price: -prices[n]!,
      undoes: { action, weeks: RULES.undo.weeks, owed: 0 },
    });
    expect(city.funds).toBeCloseTo(funds + prices[n]!);
  }
  expect(made(city)).toBe(before);
});

test("undoing marked land takes the buildings and their people away with it", () => {
  const city = town();
  act(city, { do: "zone", use: "homes", density: "medium", from: [52, 31], to: [54, 36] });
  pass(city, 12);
  const homes = tileAt(54, 36);
  const { undoes, price } = quote(city, UNDO);
  expect(undoes!.lots).toBeGreaterThan(1);
  expect(price).toBeLessThan(0);
  const { people } = report(city);
  act(city, UNDO);
  expect(people - report(city).people).toBe(undoes!.people);
  expect([city.use[homes], city.level[homes], city.work.has(2 * homes)]).toEqual([0, 0, false]);
});

test("undoing what the city runs weeks later takes its jobs away, and its workers look again", () => {
  const city = town();
  // Too little other work, so that these jobs are taken.
  act(city, { do: "clear", what: "surface", from: [57, 37], to: [70, 39] });
  act(city, { do: "clear", what: "surface", from: [57, 41], to: [70, 43] });
  const actions: Action[] = [
    { do: "build", type: "police3", at: [58, 41] },
    { do: "build", type: "coal", at: [63, 41] },
    { do: "station", at: [56, 39] },
  ];
  const jobs = () => layoutOf(city).firms.reduce((sum, firm) => sum + firm.jobs, 0);
  const counts = actions.map((action) => {
    const before = jobs();
    expect(act(city, action)).toMatchObject({ ok: true });
    expect(jobs()).toBeGreaterThan(before);
    return before;
  });
  pass(city, 3);
  for (const before of counts.reverse()) {
    const doors = layoutOf(city).firms.map(({ door }) => door);
    for (const door of doors) expect(lifeOf(city).traffic.staffed[door]).toBeGreaterThan(0.5);
    expect(act(city, UNDO).ok).toBe(true);
    expect(jobs()).toBe(before);
    isSound(city);
  }
});

test("undoing a higher density keeps the buildings, as big as the old one allows", () => {
  const city = town(8);
  const [from, to]: At[] = [
    [40, 37],
    [54, 43],
  ];
  act(city, { do: "zone", use: "homes", density: "light", from, to });
  act(city, { do: "zone", use: "homes", density: "heavy", from, to });
  // As if they had grown in the weeks since.
  city.use.forEach((use, i) => use === Use.Homes && (city.level[i] = 5));
  step(city);
  expect(act(city, UNDO)).toMatchObject({ ok: true, undoes: { lots: 0 } });
  const levels = [...city.level].filter((_, i) => city.use[i] === Use.Homes);
  expect(new Set(levels)).toEqual(new Set([RULES.land.light.top]));
  isSound(city);
});

test("clearing for a while and undoing it saves no upkeep", () => {
  const [city, twin] = [town(8), town(8)];
  for (const each of [city, twin]) act(each, { do: "build", type: "police3", at: [90, 70] });
  act(city, { do: "clear", what: "surface", from: [90, 70], to: [90, 70] });
  pass(city, 12);
  pass(twin, 12);
  // A quarter of a year.
  expect(quote(city, UNDO).price).toBeCloseTo(RULES.buildings.police3.upkeep / 4);
  expect(act(city, UNDO).ok).toBe(true);
  expect(city.buildings).toEqual(twin.buildings);
  expect(city.funds).toBeCloseTo(twin.funds);

  act(city, { do: "clear", what: "surface", from: [90, 70], to: [90, 70] });
  pass(city, RULES.undo.weeks + 1);
  refuses(city, "too long ago");
});

test("undo pays back what was paid, also when prices have changed, and skips taxes", () => {
  const city = town(0);
  const { funds } = city;
  act(city, { do: "build", type: "nuclear", at: [90, 70] });
  act(city, { do: "rules", changes: { buildings: { nuclear: { price: 99_000 } } } });
  act(city, { do: "taxes", rates: { low: 3 } });
  expect(act(city, UNDO).ok).toBe(true);
  expect([city.funds, city.taxes.low]).toEqual([funds, 3]);
});

test("an opened city has nothing to undo", () => refuses(unpack(pack(town(0))), "nothing to undo"));

test("the tool of every action can be found again, to say what undo takes back", () => {
  for (const tool of TOOLS) expect(toolOf(tool.action([5, 5], [5, 7]))?.name).toBe(tool.name);
  expect(toolOf({ do: "fare", dollars: 5 })).toBeUndefined();
});
