import { expect, test } from "vite-plus/test";
import { act, type Action, type City, newCity, pack, report, step, tileAt, unpack } from "./index";
import { dueNow, Waits } from "./turns";
import { countLife, layoutOf, rulesOf } from "./world";

const TOWN: Action[] = [
  { do: "fare", dollars: 50 },
  { do: "road", kind: "road", from: [0, 40], to: [100, 40] },
  { do: "road", kind: "avenue", from: [50, 20], to: [50, 60] },
  { do: "zone", use: "homes", density: "medium", from: [10, 37], to: [49, 43] },
  { do: "zone", use: "shops", density: "medium", from: [51, 37], to: [62, 43] },
  { do: "zone", use: "works", density: "medium", from: [63, 37], to: [90, 43] },
  { do: "farm", from: [92, 41], to: [100, 48] },
  { do: "farm", from: [14, 66], to: [22, 70] },
  { do: "road", kind: "road", from: [14, 40], to: [14, 65] },
  { do: "build", type: "gas", at: [102, 38] },
  { do: "build", type: "police1", at: [51, 34] },
  { do: "build", type: "stadium1", at: [54, 30] },
  { do: "bus", from: [10, 40], to: [100, 40] },
  { do: "park", from: [66, 46], to: [72, 46] },
];
const tileOn = (x: number, y: number) => y * 120 + x;
/** The park is a beach, and the Works above make it dirty. */
const LAKE = Array.from({ length: 7 * 3 }, (_, n) => tileOn(66 + (n % 7), 47 + Math.floor(n / 7)));
/** A line of 0 means that every city is over it. The town lies in four districts. */
function town(level: 2 | 3, weeks: number): City {
  const rules = { counting: { from: level === 2 ? [0, 0, 1e9] : [0, 0, 0] } };
  const city = newCity({ name: "Test", seed: 7, map: LAKE, funds: 1e6, rules });
  for (const action of TOWN) expect(act(city, action)).toMatchObject({ ok: true });
  return pass(city, weeks);
}
function pass(city: City, weeks: number): City {
  for (let week = 0; week < weeks; week++) step(city);
  return city;
}
const dueIn = (city: City) => dueNow(city, rulesOf(city), layoutOf(city))!;

test.each([2, 3] as const)(
  "at level %i a file plays on the same, and looking changes nothing",
  (level) => {
    const city = town(level, 30);
    let saved = unpack(pack(city));
    for (let week = 0; week < 20; week++) {
      saved = unpack(pack(saved));
      report(saved);
      step(saved);
    }
    expect(pack(saved)).toBe(pack(pass(city, 20)));
  },
);

test("a week counts for its lots what a week of the whole map would", () => {
  const city = town(3, 60);
  for (let week = 0; week < 8; week++) {
    const [rules, layout, due] = [rulesOf(city), layoutOf(city), dueIn(city)];
    const [some, all] = [countLife(city, rules, layout, due), countLife(city, rules, layout)];
    const near = (a: Float32Array, b: Float32Array, i: number) =>
      expect(Math.abs(a[i]! - b[i]!)).toBeLessThan(1e-3 * Math.max(1, Math.abs(b[i]!)));
    for (const i of due.lots) {
      for (const name of ["pollution", "crime"] as const)
        near(some.surroundings[name], all.surroundings[name], i);
      for (const name of ["police", "fire"] as const)
        near(some.surroundings.cover[name], all.surroundings.cover[name], i);
      for (const name of ["jobless", "shopless", "minutes"] as const)
        near(some.traffic[name], all.traffic[name], i);
      near(some.businesses.visitors, all.businesses.visitors, i);
    }
    const [a, b] = [some.businesses.fromElsewhere, all.businesses.fromElsewhere];
    expect(a.come).toBeGreaterThan(0);
    expect(a.come / b.come).toBeCloseTo(1, 4);
    expect(b.for.beaches).toBeGreaterThan(0);
    expect(a.for.beaches / b.for.beaches).toBeCloseTo(1, 4);
    step(city);
  }
});

test("quiet districts take turns, and one where the player builds is counted every week, for that week alone", () => {
  const city = town(2, 120);
  const every = rulesOf(city).counting.every[1]!;
  city.turns!.busy.fill(0);
  const turns = Array.from({ length: every }, () => {
    const { weeks } = dueIn(city);
    step(city);
    city.turns!.busy.fill(0);
    return weeks;
  });
  // Each has one turn, for all the weeks since the last.
  for (let at = 0; at < 4; at++)
    expect(turns.map((weeks) => weeks[at]).filter((n) => n)).toEqual([every]);
  // Far from the other districts.
  expect(act(city, { do: "park", from: [5, 5], to: [5, 5] })).toMatchObject({ ok: true });
  const { weeks, grows } = dueIn(city);
  expect(weeks[0]).toBeGreaterThan(0);
  expect(grows[0]).toBe(1);
  step(city);
  city.turns!.busy.fill(0);
  const next = dueIn(city);
  expect([next.weeks[0], next.grows[0]]).toEqual([1, 1]);
  expect(next.weeks.filter((n) => n).length).toBeLessThan(4);
});

test("a tax of today doesn't count for the weeks before it", () => {
  const city = town(2, 60);
  expect(Math.max(...dueIn(city).grows)).toBeGreaterThan(1);
  expect(act(city, { do: "taxes", rates: { ...city.taxes } })).toMatchObject({ ok: true });
  expect(Math.max(...dueIn(city).grows)).toBe(1);
});

test("nor does it when something of the same week is undone", () => {
  const city = town(2, 60);
  expect(act(city, { do: "park", from: [5, 5], to: [5, 5] })).toMatchObject({ ok: true });
  expect(act(city, { do: "taxes", rates: { ...city.taxes } })).toMatchObject({ ok: true });
  expect(act(city, { do: "undo" })).toMatchObject({ ok: true });
  expect(Math.max(...dueIn(city).grows)).toBe(1);
});

test.each([2, 3] as const)("at level %i a farm can lie where a home waited to grow", (level) => {
  const city = town(level, 20);
  let farms = 0;
  for (let week = 0; week < 60; week++) {
    const tile = city.turns!.waits.findIndex((n, i) => (n & Waits.Grows) > 0 && city.use[i]! > 0);
    if (tile >= 0) {
      const at: [number, number] = [tile % 120, Math.floor(tile / 120)];
      act(city, { do: "clear", what: "surface", from: at, to: at });
      if (act(city, { do: "farm", from: at, to: at }).ok) farms++;
    }
    step(city);
  }
  expect(farms).toBeGreaterThan(5);
});

test("a city that goes over a line is not counted anew at once, so what changes comes over some weeks", () => {
  const { weeks } = dueIn(town(2, 4));
  expect(weeks.filter((n) => n)).toEqual([1]);
});

test("undo in the same week leaves nothing of an action, also not in the turns", () => {
  const city = town(2, 60);
  const before = pack(city);
  expect(act(city, { do: "park", from: [5, 5], to: [6, 6] })).toMatchObject({ ok: true });
  expect(city.turns!.touched[0]).toBe(city.week);
  expect(act(city, { do: "undo" })).toMatchObject({ ok: true });
  expect(pack(city)).toBe(before);
  expect(city.use[tileAt(5, 5)]).toBe(unpack(before).use[tileAt(5, 5)]);
});
