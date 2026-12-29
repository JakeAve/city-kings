import { expect, test } from "vite-plus/test";
import {
  act,
  type Action,
  type At,
  type BuildingType,
  type City,
  explain,
  newCity,
  report,
  RULES,
  tileAt,
  WIDTH,
  Use,
  unpack,
  pack,
} from "./index";
import { tileWords } from "../page/words";

const RIVER = Array.from({ length: WIDTH * 5 }, (_, n) => 60 * WIDTH + n);
const jobs = (city: City) => report(city).jobs;
const JOBS = RULES.cityJobs;

/** A street along row 40, not to the edge of the map, so there are no jobs beyond it. */
function land(...actions: Action[]): City {
  const city = newCity({ name: "Test", seed: 1, map: RIVER, funds: 1e6 });
  const street: Action = { do: "road", kind: "road", from: [10, 40], to: [60, 40] };
  for (const action of [street, ...actions]) expect(act(city, action).why ?? "").toBe("");
  return city;
}
const build = (type: BuildingType, at: At): Action => ({ do: "build", type, at });

test("what the city builds near a street has jobs, and undo takes them away", () => {
  const city = land(build("police1", [20, 41]));
  expect(jobs(city)).toBe(JOBS.police1);
  expect(explain(city, tileAt(20, 41)).staff).toEqual({
    jobs: JOBS.police1,
    filled: 0,
    street: tileAt(19, 40),
  });
  expect(act(city, build("coal", [30, 41])).ok).toBe(true);
  expect(jobs(city)).toBe(JOBS.police1 + JOBS.coal);
  act(city, { do: "undo" });
  expect(jobs(city)).toBe(JOBS.police1);
});

test("far from a street nobody works in a building, and it says so", () => {
  const { reach } = RULES.business;
  const near = land(build("pump", [20, 57]), {
    do: "road",
    kind: "road",
    from: [10, 57 - reach],
    to: [60, 57 - reach],
  });
  expect(jobs(near)).toBe(JOBS.pump);
  const far = land(build("pump", [20, 57]));
  expect(jobs(far)).toBe(0);
  expect(tileWords(explain(far, tileAt(20, 57)))).toContain(
    "It has no street in reach, so nobody works here",
  );
});

test("wind mills, water towers and parks need nobody", () => {
  const park: Action = { do: "park", from: [30, 41], to: [32, 43] };
  const city = land(build("wind", [20, 41]), build("tower", [24, 41]), park);
  expect(jobs(city)).toBe(0);
  expect(explain(city, tileAt(20, 41)).staff).toBeUndefined();
});

test("stations, bus stops and docks have jobs, which are not among those they serve", () => {
  const city = land(
    { do: "fare", dollars: 50 },
    { do: "track", kind: "subway", from: [20, 43], to: [40, 43] },
    { do: "station", at: [20, 43] },
  );
  expect(jobs(city)).toBe(JOBS.station);
  expect(explain(city, tileAt(20, 43))).toMatchObject({
    staff: { jobs: JOBS.station },
    metro: { stop: { jobs: 0 } },
  });
  act(city, { do: "bus", from: [50, 40], to: [60, 40] });
  const stops = city.stops.filter((bits) => bits & 2).length;
  expect(stops).toBeGreaterThan(1);
  expect(jobs(city)).toBe(JOBS.station + stops * JOBS.busStop);
  // Only one of its docks has a street near it.
  act(city, { do: "road", kind: "road", from: [30, 59], to: [34, 59] });
  act(city, { do: "ferry", from: [30, 60], to: [30, 64] });
  expect(jobs(city)).toBe(JOBS.station + stops * JOBS.busStop + JOBS.dock);
});

test("the first Shop beside a police station still asks who would come to work there", () => {
  const lot: Action = {
    do: "zone",
    use: "works",
    density: "light",
    from: [19, 39],
    to: [19, 39],
  };
  const asks = (city: City) =>
    explain(city, tileAt(19, 39))
      .lot!.next.filter(({ need }) => need === "workers")
      .map(({ needs }) => needs);
  const { workersGrow, workersLeave } = RULES.growth;
  expect(asks(land(lot))).toEqual([workersGrow]);
  expect(asks(land(lot, build("police1", [20, 41])))).toEqual([workersLeave, workersGrow]);
});

test("a station that got smaller since the city was saved leaves free land around it", () => {
  const city = land(build("police1", [20, 41]));
  // As it was saved when it took 2 by 2 tiles.
  const old = [tileAt(21, 41), tileAt(20, 42), tileAt(21, 42)];
  for (const i of old) city.use[i] = Use.Building;
  const opened = unpack(pack(city));
  expect(old.map((i) => opened.use[i])).toEqual([Use.Empty, Use.Empty, Use.Empty]);
  expect(opened.use[tileAt(20, 41)]).toBe(Use.Building);
});
