import { expect, test } from "vite-plus/test";
import { act, type Action, type City, newCity, pack, report, step, tileAt, unpack } from "./index";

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
