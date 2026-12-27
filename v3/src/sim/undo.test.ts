import { expect, test } from "vite-plus/test";
import {
  act,
  type Action,
  type At,
  type City,
  newCity,
  pack,
  quote,
  RULES,
  step,
  TOOLS,
  unpack,
} from "./index";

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

test("undoing many random actions of every tool gives back exactly the same city", () => {
  const city = town();
  const twin = unpack(pack(city));
  const roll = dice(1);
  const worked = new Set<string>();
  const cities = [pack(city)];
  const at = (): At => [38 + roll(38), 30 + roll(32)];
  const undo = () => {
    expect(act(city, UNDO).ok).toBe(true);
    cities.pop();
    expect(pack(city) === cities.at(-1)).toBe(true);
  };
  for (let n = 0; n < 3 * TOOLS.length; n++) {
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
      cities.push(pack(city));
    }
    while (cities.length > 1 && (cities.length > RULES.undo.most || roll(4) === 0)) undo();
  }
  while (cities.length > 1) undo();
  expect(TOOLS.map(({ name }) => name).filter((name) => !worked.has(name))).toEqual([]);
  expect(act(city, UNDO).ok).toBe(false);
  // Also what was worked out from it is as before.
  expect(pack(pass(city, 6)) === pack(pass(twin, 6))).toBe(true);
});

test("undo takes back clears and big plots with the people and their ways to work", () => {
  const city = town();
  const before = pack(city);
  const all: Action = { do: "clear", what: "surface", from: [38, 30], to: [76, 60] };
  expect(act(city, all).ok).toBe(true);
  expect(city.work.size).toBe(0);
  expect(act(city, UNDO).ok).toBe(true);
  expect(city.work.size).toBeGreaterThan(0);
  expect(pack(city)).toBe(before);
});

/** Undo is refused with this reason, and nothing changes. */
function refuses(city: City, why: string) {
  const before = pack(city);
  expect(act(city, UNDO).why).toContain(why);
  expect(pack(city)).toBe(before);
}

test("nothing used for a week gives its price back, or a plant that let homes grow would be free", () => {
  const city = town(8);
  for (const action of [
    { do: "build", type: "coal", at: [80, 50] },
    { do: "road", kind: "avenue", from: [40, 40], to: [50, 40] },
    { do: "park", from: [80, 60], to: [81, 61] },
  ] as Action[]) {
    act(city, action);
    step(city);
    refuses(city, "in use");
  }
});

test("empty lots can be undone later, but not where somebody has built", () => {
  const city = town(8);
  act(city, { do: "zone", use: "homes", density: "heavy", from: [100, 80], to: [104, 84] });
  // A street far from everything, so that `income` changes on the empty lots but nobody comes.
  pass(city, 5);
  const { funds } = city;
  expect(act(city, UNDO)).toMatchObject({ ok: true, price: -25 * RULES.land.heavy.price });
  expect(city.funds).toBeCloseTo(funds + 25 * RULES.land.heavy.price);
  expect(city.use[80 * 120 + 100]).toBe(0);

  act(city, { do: "farm", from: [44, 34], to: [54, 36] });
  pass(city, 3);
  refuses(city, "has changed at");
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
