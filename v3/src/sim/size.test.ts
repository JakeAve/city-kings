import { expect, test } from "vite-plus/test";
import {
  act,
  type Action,
  type City,
  layers,
  newCity,
  pack,
  report,
  RULES,
  step,
  tileAt,
  unpack,
} from "./index";

/** A small town in the corner farthest from tile 0, so its tiles have the highest numbers. */
function town(size?: { width: number; height: number }): City {
  const city = newCity({ name: "Test", seed: 4, map: "empty", funds: 1e6, size });
  const [x, y] = [city.width - 40, city.height - 20];
  const actions: Action[] = [
    { do: "road", kind: "road", from: [x, y], to: [x + 30, y] },
    { do: "zone", use: "homes", density: "medium", from: [x, y - 3], to: [x + 14, y + 3] },
    { do: "zone", use: "works", density: "medium", from: [x + 15, y - 3], to: [x + 30, y + 3] },
    { do: "build", type: "gas", at: [x + 32, y] },
  ];
  for (const action of actions) expect(act(city, action)).toMatchObject({ ok: true });
  return city;
}
const weeks = (city: City, n: number) => {
  for (let week = 0; week < n; week++) step(city);
};

test("each city has a map of its own size, and cities of other sizes don't disturb each other", () => {
  const [small, large] = [town(), town({ width: 384, height: 300 })];
  const alone = town({ width: 384, height: 300 });
  weeks(alone, 20);
  for (let week = 0; week < 20; week++) for (const city of [small, large]) step(city);
  expect(pack(large)).toBe(pack(alone));
  expect(report(large).people).toBeGreaterThan(300);
  expect([small.use.length, large.use.length]).toEqual([12_000, 384 * 300]);

  const opened = unpack(pack(large));
  expect([opened.width, opened.height]).toEqual([384, 300]);
  weeks(large, 5);
  weeks(opened, 5);
  expect(pack(opened)).toBe(pack(large));
});

test("a town on the largest map lives as on a small one, and is the same after it is saved and opened", () => {
  const [large, small] = [town({ width: 1024, height: 1024 }), town({ width: 256, height: 256 })];
  weeks(large, 12);
  weeks(small, 12);
  const [a, b] = [report(large), report(small)];
  expect(a.people).toBeGreaterThan(100);
  // The dice of a lot depend on its tile, so the two are only alike.
  expect(a.people / b.people).toBeCloseTo(1, 0);
  const text = pack(large);
  // Land without anything on it takes no room for tracks, buses and so on.
  expect(JSON.parse(text).city).toMatchObject({ track: "", bus: "", heritage: "" });
  const opened = unpack(text);
  expect(opened.track).toEqual(large.track);
  weeks(large, 3);
  weeks(opened, 3);
  // Not `toBe` on the texts: they are so long that a failure would print for minutes.
  expect(pack(opened) === pack(large)).toBe(true);
});

test("crime and pollution are known on land far from the city too", () => {
  const city = town({ width: 512, height: 512 });
  weeks(city, 8);
  const { crime, pollution } = layers(city);
  const { base } = RULES.crime;
  expect([crime[0], pollution[0]]).toEqual([Math.fround(base), 0]);
  expect(pollution.some((n) => n > 0)).toBe(true);
});

test("undo finds tiles with numbers over 65,535", () => {
  const city = town({ width: 384, height: 384 });
  const before = city.use.slice();
  act(city, { do: "park", from: [350, 380], to: [360, 382] });
  expect(city.use[tileAt(355, 381)]).not.toBe(before[tileAt(355, 381)]);
  expect(act(city, { do: "undo" }).ok).toBe(true);
  expect(city.use).toEqual(before);
});

test("a map can't be too small, too large or of an odd width", () => {
  for (const [width, height] of [
    [20, 100],
    [4_000, 100],
    [122, 100],
    [120, 99.5],
  ] as const)
    expect(() => newCity({ name: "", seed: 1, map: "empty", size: { width, height } })).toThrow(
      "40 to 1024",
    );
});
