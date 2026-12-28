import { expect, test } from "vite-plus/test";
import { act, type Action, type City, newCity, pack, step, unpack } from "./index";
import { countingFor } from "./step";
import { layoutOf, rulesOf } from "./world";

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
    step(saved);
  }
  expect(pack(saved)).toBe(pack(weeks(city, 10)));
});
