import { expect, test } from "vite-plus/test";
import { tileWords } from "../page/words";
import { act, type City, explain, newCity, pack, report, RULES, step, unpack, Use } from "./index";

function town(): City {
  const city = newCity({ name: "Test", seed: 3, map: "empty", funds: 1e6 });
  for (const action of [
    { do: "road", kind: "road", from: [10, 40], to: [70, 40] },
    { do: "build", type: "coal", at: [72, 40] },
    { do: "build", type: "tower", at: [68, 42] },
    { do: "build", type: "tower", at: [70, 42] },
    { do: "build", type: "police1", at: [30, 43] },
    { do: "zone", use: "homes", density: "medium", from: [11, 38], to: [35, 42] },
    { do: "zone", use: "shops", density: "light", from: [36, 38], to: [48, 42] },
    { do: "zone", use: "works", density: "light", from: [49, 38], to: [66, 42] },
  ] as Parameters<typeof act>[1][])
    expect(act(city, action).why ?? "").toBe("");
  return weeks(city, 60);
}
function weeks(city: City, n: number) {
  for (let i = 0; i < n; i++) step(city);
  return city;
}
const low = (city: City) => {
  const { incomes, people } = report(city);
  return incomes.low / people;
};

test("the parts that make a place poor add up to 1", () => {
  const { parts } = RULES.income.poor;
  expect(Object.values(parts).reduce((sum, part) => sum + part, 0)).toBe(1);
});

test("a town with all it needs has no low incomes, a long power cut brings them, and they go when it is back", () => {
  const city = town();
  expect(report(city).people).toBeGreaterThan(200);
  expect(low(city)).toBe(0);
  act(city, { do: "clear", what: "surface", from: [72, 40], to: [72, 40] });
  weeks(city, 3);
  expect(low(city)).toBe(0);
  weeks(city, 12);
  expect(low(city)).toBeGreaterThan(0.8);
  const home = city.use.findIndex((use, i) => use === Use.Homes && city.income[i] === 1);
  expect(tileWords(explain(city, home)).join()).toContain("Low income because of power or water");
  // The points are in the file too.
  const opened = unpack(pack(city));
  expect(opened.outage).toEqual(city.outage);
  act(city, { do: "build", type: "coal", at: [72, 40] });
  weeks(city, 40);
  expect(low(city)).toBeLessThan(0.1);
});
