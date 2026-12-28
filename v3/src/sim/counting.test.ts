import { expect, test } from "vite-plus/test";
import {
  act,
  type Action,
  type City,
  newCity,
  pack,
  quote,
  report,
  step,
  tileAt,
  unpack,
} from "./index";
import { timesTo } from "./flow";
import { CAR, FAR, footOf, MINUTE, rideAt, withLonger } from "./network";
import { countingFor } from "./step";
import { layoutOf, lifeOf, placesOf, rulesOf } from "./world";

const TOWN: Action[] = [
  { do: "fare", dollars: 50 },
  { do: "road", kind: "road", from: [20, 40], to: [70, 40] },
  { do: "road", kind: "avenue", from: [30, 20], to: [30, 60] },
  { do: "road", kind: "road", from: [30, 52], to: [60, 52] },
  { do: "road", kind: "road", from: [60, 40], to: [60, 52] },
  { do: "zone", use: "homes", density: "medium", from: [20, 37], to: [40, 43] },
  { do: "zone", use: "homes", density: "heavy", from: [27, 49], to: [40, 55] },
  { do: "zone", use: "shops", density: "medium", from: [41, 37], to: [50, 43] },
  { do: "zone", use: "works", density: "medium", from: [51, 37], to: [70, 43] },
  { do: "build", type: "gas", at: [72, 38] },
  { do: "bus", from: [20, 40], to: [70, 40] },
];
function town(rules: City["rules"] = {}): City {
  const city = newCity({ name: "Test", seed: 7, map: "empty", funds: 1e6, rules });
  for (const action of TOWN) expect(act(city, action)).toMatchObject({ ok: true });
  return city;
}
const weeks = (city: City, n: number) => {
  for (let week = 0; week < n; week++) step(city);
  return city;
};

test("a city goes up a level over a line, and down again only well under it", () => {
  const rules = rulesOf(town());
  const [, second, third] = rules.counting.from as [number, number, number];
  expect(countingFor(rules, second, 1)).toBe(1);
  expect(countingFor(rules, second + 1, 1)).toBe(2);
  expect(countingFor(rules, second * 0.9, 2)).toBe(2);
  expect(countingFor(rules, second * 0.7, 2)).toBe(1);
  expect(countingFor(rules, third + 1, 1)).toBe(3);
  expect(countingFor(rules, 100, 3)).toBe(1);
});

test("the level changes at the end of a month, and is the same from a file", () => {
  const places = layoutOf(town()).net.nodeAt.length;
  const city = town({ counting: { from: [0, places + 10, 1e9] } });
  expect(weeks(city, 6).counting).toBe(1);
  act(city, { do: "road", kind: "road", from: [70, 40], to: [70, 60] });
  let saved = unpack(pack(city));
  expect(weeks(city, 1).counting).toBe(1);
  expect(weeks(city, 1).counting).toBe(2);
  for (let week = 0; week < 12; week++) {
    saved = unpack(pack(saved));
    // Looking changes nothing.
    report(saved);
    step(saved);
  }
  expect(pack(saved)).toBe(pack(weeks(city, 10)));
});

/** A line of 0 means that every city is over it. */
const COARSE = { counting: { from: [0, 0, 1e9] } };
const sum = (all: Float32Array) => all.reduce((a, b) => a + b, 0);

test("a stretch ends at crossings and is as long in minutes as the rules say", () => {
  const counting = { ...COARSE.counting, onFoot: [0, 4, 4] };
  const { net } = layoutOf(weeks(town({ counting }), 4));
  const { of, tiles, between } = net.stretches!;
  const at = (x: number, y: number) => of[net.car[footOf(net, tileAt(x, y))]!]!;
  // From crossing to crossing are 29 tiles of half a minute each, and a stretch has 4 minutes at most.
  const row = Array.from({ length: 29 }, (_, n) => at(31 + n, 40));
  expect(new Set(row).size).toBe(4);
  expect(Math.max(...row.map((a) => tiles[a]!))).toBe(8);
  expect(tiles[at(30, 40)]).toBe(1);
  expect(row).not.toContain(at(29, 40));
  // On foot a tile takes two and a half minutes, so two are together.
  const walks = row.map((_, n) => of[footOf(net, tileAt(31 + n, 40))]!);
  expect(Math.max(...walks.map((a) => tiles[a]!))).toBe(2);
  expect(Math.max(...walks.map((a) => between[a]!))).toBe(2.5 * MINUTE);
});

test("times over stretches are those over tiles, within a minute or so", () => {
  const [fine, coarse] = [weeks(town(), 4), weeks(town(COARSE), 4)];
  const { net } = layoutOf(fine);
  expect(placesOf(coarse).streamed).toBeLessThan(0.6 * placesOf(coarse).all);
  for (const hasCar of [true, false]) {
    let [all, off, count] = [0, 0, 0];
    for (const [x, y] of [
      [22, 40],
      [30, 25],
      [55, 40],
      [45, 52],
    ] as const) {
      const [a, b] = [fine, coarse].map((city) => {
        const { net } = layoutOf(city);
        const open = new Float32Array(net.nodeAt.length);
        open[footOf(net, tileAt(x, y))] = 1;
        return timesTo(net, open, 1, 40 * MINUTE, hasCar, net.time);
      }) as [Uint16Array, Uint16Array];
      for (const at of net.feet) {
        if (a[at] === FAR || b[at] === FAR) continue;
        count++;
        all += (b[at]! - a[at]!) / MINUTE;
        off += Math.abs(b[at]! - a[at]!) / MINUTE;
      }
    }
    // Neither longer nor shorter on the whole.
    expect(Math.abs(all / count)).toBeLessThan(0.5);
    expect(off / count).toBeLessThan(1.3);
  }
});

test("a city counted by stretches lives like one counted by tiles, and nobody gets lost", () => {
  const [fine, coarse] = [weeks(town(), 60), weeks(town(COARSE), 60)];
  expect(coarse.counting).toBe(2);
  const { net, trips } = layoutOf(coarse);
  const { crowd } = lifeOf(coarse).traffic;
  for (const kind of ["work", "shop"] as const) {
    const { onFoot, byCar, taken } = trips[kind];
    expect(Math.abs(sum(onFoot) + sum(byCar) - sum(taken))).toBeLessThan(0.5);
    for (const at of net.feet) expect(taken[at]!).toBeLessThan(crowd.size[kind][at]! + 0.02);
  }
  const [a, b] = [report(fine), report(coarse)];
  expect(b.people / a.people).toBeGreaterThan(0.85);
  expect(b.people / a.people).toBeLessThan(1.15);
  expect(Math.abs(b.jobless - a.jobless)).toBeLessThan(0.05);
  expect(Math.abs(b.commute.half - a.commute.half)).toBeLessThan(2);
  // A road that is cut, and a fare, reach people over stretches too.
  const riders = (dollars: number) => quote(coarse, { do: "fare", dollars }).riders!.later;
  expect(riders(0)).toBeGreaterThan(riders(200));
  act(coarse, { do: "clear", what: "surface", from: [50, 40], to: [50, 40] });
  expect(report(coarse).jobless).toBeGreaterThan(b.jobless);
});

test("a lower fare never makes a way take less than no time", () => {
  // Pieces of 8 minutes have several tiles on foot, and the way to a stop leaves out half of them.
  const { net } = layoutOf(weeks(town({ counting: { from: [0, 0, 0] } }), 4));
  const cheaper = withLonger(net, (a, b) =>
    (rideAt(a) === null) !== (rideAt(b) === null) ? -MINUTE : 0,
  );
  const { ways } = cheaper.stretches!;
  const times = [...ways.links].filter((_, n) => n % 2).filter((time) => time < CAR);
  expect(Math.min(...times)).toBeGreaterThanOrEqual(0);
});
