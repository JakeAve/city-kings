import { expect, test } from "vite-plus/test";
import {
  act,
  type Action,
  type City,
  explain,
  newCity,
  quote,
  report,
  step,
  tileAt,
} from "./index";

/** Homes in the west and Works in the east, with no road between them. */
const TWO_TOWNS: Action[] = [
  { do: "road", kind: "road", from: [10, 40], to: [20, 40] },
  { do: "road", kind: "road", from: [70, 40], to: [80, 40] },
  { do: "zone", use: "homes", density: "medium", from: [10, 38], to: [20, 42] },
  { do: "zone", use: "works", density: "medium", from: [70, 38], to: [80, 42] },
  { do: "build", type: "gas", at: [6, 38] },
  { do: "build", type: "gas", at: [82, 38] },
];
const FREE: Action = { do: "fare", dollars: 0 };
const MIDDLE: Action = { do: "track", kind: "subway", from: [30, 43], to: [60, 43] };
const RAIL: Action[] = [
  { do: "track", kind: "rail", from: [12, 43], to: [29, 43] },
  { do: "track", kind: "rail", from: [61, 43], to: [78, 43] },
];
const STATIONS: Action[] = [
  { do: "station", at: [15, 43] },
  { do: "station", at: [75, 43] },
];

function city(...actions: Action[]): City {
  const made = newCity({ name: "Test", seed: 7, map: "empty", funds: 1_000_000 });
  for (const action of [FREE, ...actions]) expect(act(made, action)).toMatchObject({ ok: true });
  return made;
}
function grown(...actions: Action[]): City {
  const made = city(...TWO_TOWNS, ...actions);
  for (let week = 0; week < 80; week++) step(made);
  return made;
}
const track = (x0: number, y0: number, x1: number, y1: number): Action => ({
  do: "track",
  kind: "rail",
  from: [x0, y0],
  to: [x1, y1],
});
const names = (made: City) => report(made).lines.map(({ name }) => name);

test("rail and subway that meet end to end are one line, and it carries people to work", () => {
  const made = grown(...RAIL, MIDDLE, ...STATIONS);
  const now = report(made);
  expect(now.lines).toHaveLength(1);
  const [line] = now.lines;
  expect(line).toMatchObject({
    name: "Metro row 43",
    rail: 36,
    subway: 31,
    stops: 2,
    why: null,
  });
  expect(now.people).toBeGreaterThan(50);
  expect(line!.riders).toBeGreaterThan(50);
  // Everybody gets on at one station and off at the other.
  for (const { users } of now.busiest) expect(Math.abs(users - line!.riders)).toBeLessThan(2);
  const { metro } = explain(made, tileAt(15, 43));
  expect(metro!.stop).toMatchObject({ users: line!.riders, jobs: 0 });
  expect(metro!.stop!.people).toBeGreaterThan(0);
  expect(Math.abs(explain(made, tileAt(40, 43)).metro!.riders - line!.riders)).toBeLessThan(2);
});

test("track without two stations carries nobody, and says why", () => {
  for (const [stations, why] of [
    [[], "no station"],
    [STATIONS.slice(0, 1), "only one station"],
    [[STATIONS[0]!, { do: "station", at: [45, 43] }], "Fewer than two"],
  ] as [Action[], string][]) {
    const made = grown(...RAIL, MIDDLE, ...stations);
    expect(report(made).riders.train).toBeCloseTo(0, 1);
    expect(report(made).lines[0]).toMatchObject({ riders: 0, why: expect.stringContaining(why) });
    expect(explain(made, tileAt(30, 43)).metro!.why).toContain(why);
  }
});

test("lines that cross need a station there to change", () => {
  // West to the middle, then down, along and up again: nobody gets there without changing.
  const lines = [
    track(12, 43, 50, 43),
    track(45, 40, 45, 45),
    track(46, 45, 71, 45),
    track(71, 43, 71, 44),
  ];
  const ends: Action[] = [
    { do: "station", at: [20, 43] },
    { do: "station", at: [71, 43] },
  ];
  const apart = grown(...lines, ...ends);
  expect(report(apart).lines).toHaveLength(2);
  expect(report(apart).riders.train).toBe(0);
  expect(explain(apart, tileAt(45, 43)).metro!.why).toContain("cross here without a station");

  const joined = grown(...lines, ...ends, { do: "station", at: [45, 43] });
  const now = report(joined);
  expect(now.lines[0]!.riders).toBeGreaterThan(50);
  expect(now.lines[1]!.riders).toBe(now.lines[0]!.riders);
  expect(now.lines[0]!.changes).toEqual([now.lines[1]!.name]);
  expect(now.busiest[0]!.users).toBe(now.lines[0]!.riders);
});

test("a line is what you can ride without changing, and keeps its name when others come", () => {
  const made = city(track(10, 20, 40, 20), track(40, 21, 40, 50));
  expect(names(made)).toEqual(["Metro row 20"]);
  // A branch is a line of its own, and tracks side by side don't join.
  act(made, track(20, 21, 20, 80));
  expect(names(made)).toEqual(["Metro row 20", "Metro column 20"]);
  act(made, track(5, 10, 60, 10));
  act(made, track(5, 11, 60, 11));
  expect(names(made).sort()).toEqual([
    "Metro column 20",
    "Metro row 10",
    "Metro row 11",
    "Metro row 20",
  ]);
  act(made, track(70, 10, 80, 10));
  expect(names(made)).toContain("Metro row 10, 2");
});

test("what the lines cost and bring adds up to the budget", () => {
  const made = grown(...RAIL, MIDDLE, track(45, 30, 45, 60), ...STATIONS, {
    do: "station",
    at: [45, 43],
  });
  act(made, track(100, 90, 100, 90));
  act(made, { do: "fare", dollars: 50 });
  const { lines, budget } = report(made);
  const sum = (key: "brings" | "costs") => lines.reduce((all, line) => all + line[key], 0);
  expect(sum("costs")).toBeCloseTo(budget.costs.metro);
  expect(sum("brings")).toBeGreaterThan(0);
  expect(sum("brings")).toBeCloseTo(budget.brings.fares);
});

test("before it is built, a station says whom it would serve", () => {
  const made = grown(...RAIL, MIDDLE, ...STATIONS);
  const asked = quote(made, { do: "station", at: [70, 43] });
  expect(asked.serves).toMatchObject({ people: 0, streets: 3 });
  expect(asked.serves!.jobs).toBeGreaterThan(0);
  act(made, { do: "station", at: [70, 43] });
  expect(explain(made, tileAt(70, 43)).metro!.stop).toMatchObject(asked.serves!);
});

test("clearing what is above a subway leaves it and its stations", () => {
  const made = city(...TWO_TOWNS, { do: "track", kind: "subway", from: [12, 40], to: [78, 40] });
  act(made, { do: "station", at: [15, 40] });
  act(made, { do: "clear", what: "surface", from: [10, 38], to: [20, 42] });
  expect(explain(made, tileAt(15, 40))).toMatchObject({
    is: "empty",
    track: "subway",
    hasStation: true,
  });
});

test("rail needs open land, and a subway goes under anything", () => {
  const made = grown(...RAIL, MIDDLE, ...STATIONS, { do: "park", from: [10, 45], to: [12, 45] });
  const under = (y: number, kind: "rail" | "subway") =>
    quote(made, { do: "track", kind, from: [10, y], to: [20, y] });
  expect(report(made).jobs).toBeGreaterThan(0);
  expect(under(45, "rail").why).toContain("in the way");
  expect(under(45, "subway").ok).toBe(true);
  expect(quote(made, { do: "track", kind: "rail", from: [70, 39], to: [80, 39] }).why).toContain(
    "in the way",
  );
  // Nothing can be built on rail later, but on the land above a subway.
  act(made, track(30, 60, 40, 60));
  const zone: Action = { do: "zone", use: "homes", density: "light", from: [30, 60], to: [40, 60] };
  expect(quote(made, zone).ok).toBe(false);
  act(made, { do: "track", kind: "subway", from: [30, 60], to: [40, 60] });
  expect(quote(made, zone).ok).toBe(true);
});
