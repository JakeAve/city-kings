import { expect, test } from "vite-plus/test";
import { act, type Action, type City, explain, newCity, report, step, tileAt } from "./index";
import { layoutOf, lifeOf } from "./world";

/** Homes in the west and Works in the east. Two roads lead there, and the one in the south is a long way around. */
const TOWN: Action[] = [
  { do: "road", kind: "road", from: [20, 40], to: [70, 40] },
  { do: "road", kind: "road", from: [30, 40], to: [30, 52] },
  { do: "road", kind: "road", from: [30, 52], to: [60, 52] },
  { do: "road", kind: "road", from: [60, 40], to: [60, 52] },
  { do: "zone", use: "homes", density: "medium", from: [20, 37], to: [29, 43] },
  { do: "zone", use: "works", density: "medium", from: [61, 37], to: [70, 43] },
  { do: "build", type: "gas", at: [72, 38] },
];
function town(weeks: number, rules: City["rules"] = {}): City {
  const city = newCity({ name: "Test", seed: 7, map: "empty", funds: 1e6, rules });
  for (const action of TOWN) expect(act(city, action)).toMatchObject({ ok: true });
  for (let week = 0; week < weeks; week++) step(city);
  return city;
}
const sum = (all: Float32Array) => all.reduce((a, b) => a + b, 0);
const driving = (city: City, x: number, y: number) => explain(city, tileAt(x, y)).road!.traffic;

/** Most people have a car, or a small town that loses its jobs for a while stays poor and far from work. */
const CARS = { trips: { noCar: { low: 0.12 } } };
/** Everybody with a job has one place, and no street has more people than jobs. */
function isWhole(city: City) {
  const { net, trips } = layoutOf(city);
  const { crowd } = lifeOf(city).traffic;
  for (const kind of ["work", "shop"] as const) {
    const { onFoot, byCar, taken } = trips[kind];
    expect(Math.abs(sum(onFoot) + sum(byCar) - sum(taken))).toBeLessThan(0.5);
    for (const at of net.feet) expect(taken[at]!).toBeLessThan(crowd.size[kind][at]! + 0.02);
  }
}

test("people take the quicker way, and the other when it is cut", () => {
  const city = town(40, CARS);
  isWhole(city);
  const [{ jobless }, before] = [report(city), driving(city, 45, 40)];
  expect(before).toBeGreaterThan(300);
  expect(driving(city, 45, 52)).toBe(0);
  act(city, { do: "clear", what: "surface", from: [45, 40], to: [45, 40] });
  isWhole(city);
  // Whoever drove over it has no job until the next week.
  expect(report(city).jobless).toBeGreaterThan(jobless + 0.3);
  for (let week = 0; week < 4; week++) step(city);
  isWhole(city);
  expect(driving(city, 45, 52)).toBeGreaterThan(0.7 * before);
  expect(report(city).jobless).toBeLessThan(jobless + 0.1);
});

test("when workplaces close, their people look for others, and new homes find jobs", () => {
  const city = town(40, CARS);
  const { people, jobless } = report(city);
  const before = lifeOf(city).traffic.joblessPeople;
  act(city, { do: "clear", what: "surface", from: [61, 37], to: [65, 43] });
  act(city, { do: "road", kind: "road", from: [61, 40], to: [65, 40] });
  isWhole(city);
  expect(report(city).jobs).toBeLessThan(people);
  expect(lifeOf(city).traffic.joblessPeople).toBeGreaterThan(before + 100);
  act(city, { do: "zone", use: "works", density: "medium", from: [61, 37], to: [65, 43] });
  for (let week = 0; week < 60; week++) step(city);
  isWhole(city);
  expect(report(city).jobless).toBeLessThan(jobless + 0.05);
});

test("a city that is counted in turns grows and settles like one that isn't", () => {
  const [usual, turns] = [
    town(80),
    town(80, { counting: { from: [0, 0, 1e9], stretch: [0, 0, 0] } }),
  ];
  isWhole(turns);
  const [a, b] = [report(usual), report(turns)];
  expect(b.people / a.people).toBeGreaterThan(0.8);
  expect(b.people / a.people).toBeLessThan(1.25);
  expect(Math.abs(b.jobless - a.jobless)).toBeLessThan(0.05);
});

test("a city goes on with odd rules, and homes without a car grow where work is near", () => {
  const usual = report(town(40));
  for (const trips of [{ nobody: 0 }, { sharp: 0 }])
    expect(report(town(12, { trips })).people).toBeGreaterThan(0);
  // Without cars, homes that are near enough to walk to work still grow.
  const noCar = { low: 1, middle: 1, high: 1 };
  expect(report(town(40, { trips: { noCar, walk: 15 } })).people).toBeGreaterThan(
    0.5 * usual.people,
  );
});

test("a cut at one edge of the map costs nobody a job at the other edge", () => {
  const city = newCity({ name: "Test", seed: 7, map: "empty", funds: 1e6 });
  const east = city.width - 1;
  const along = (x: number, by: number): Action[] => {
    const lots = (y: number) => ({ from: [x + by, y], to: [x + 3 * by, y + 8] }) as const;
    return [
      { do: "road", kind: "road", from: [x, 30], to: [x, 70] },
      { do: "zone", use: "homes", density: "medium", ...lots(30) },
      { do: "zone", use: "works", density: "medium", ...lots(62) },
      { do: "build", type: "gas", at: [x + (by > 0 ? 4 : -7), 62] },
    ];
  };
  for (const action of [...along(0, 1), ...along(east, -1)])
    expect(act(city, action)).toMatchObject({ ok: true });
  for (let week = 0; week < 60; week++) step(city);
  const working = (isEast: boolean) => {
    const { net, trips } = layoutOf(city);
    const { onFoot, byCar } = trips.work;
    return [...net.feet]
      .filter((at) => net.nodeAt[at]! % city.width > 60 === isEast)
      .reduce((all, at) => all + onFoot[at]! + byCar[at]!, 0);
  };
  const before = [working(false), working(true)] as const;
  expect(Math.min(...before)).toBeGreaterThan(20);
  act(city, { do: "clear", what: "surface", from: [0, 50], to: [0, 50] });
  expect(working(false)).toBeLessThan(before[0] / 2);
  expect(working(true)).toBeCloseTo(before[1], 0);
});
