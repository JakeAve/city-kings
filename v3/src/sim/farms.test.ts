import { expect, test } from "vite-plus/test";
import { act, type At, type City, explain, newCity, quote, report, step, tileAt } from "./index";
import { harvestsOf } from "./farms";
import { layoutOf, lifeOf, rulesOf } from "./world";

/** Land with a dirt road along row 40. */
function land(): City {
  const city = newCity({ name: "Test", seed: 1, map: "empty", funds: 1e6 });
  act(city, { do: "road", kind: "dirt", from: [10, 40], to: [60, 40] });
  return city;
}
const farm = (city: City, from: At, to: At) => act(city, { do: "farm", from, to }).fits;
const at = (city: City, x: number, y: number) => explain(city, tileAt(x, y)).farm!;
const houses = (city: City) =>
  layoutOf(city).farms.map(({ parts }) => parts.filter(({ name }) => name === "farmhouse").length);

test("bigger land is a bigger farm with one farmhouse, and a road splits it", () => {
  const city = land();
  expect(farm(city, [10, 41], [12, 44])).toBe("1 field");
  expect(farm(city, [13, 41], [30, 60])).toMatch(/^[56]\d fields$/);
  expect(houses(city)).toEqual([1]);
  const { fields } = at(city, 20, 50);
  act(city, { do: "clear", what: "surface", from: [20, 41], to: [20, 60] });
  act(city, { do: "road", kind: "dirt", from: [20, 41], to: [20, 60] });
  expect(houses(city)).toEqual([1, 1]);
  expect(at(city, 10, 41).fields + at(city, 30, 41).fields).toBeLessThan(fields);
});

test("land that is too small, or has no street, says so and is never worked", () => {
  const city = land();
  const ask = (from: At, to: At) => quote(city, { do: "farm", from, to }).fits;
  expect(ask([10, 41], [11, 42])).toBe("Too small for a field. It needs 3 by 2 tiles");
  expect(ask([10, 41], [12, 42])).toContain("needs a farmhouse");
  expect(farm(city, [10, 41], [12, 42])).toContain("Too small");
  expect(farm(city, [10, 50], [20, 60])).toContain("no use without a street within 3 tiles");
  step(city);
  expect(at(city, 10, 41)).toMatchObject({ part: null, isWorked: false, jobs: 0 });
  expect(at(city, 10, 50)).toMatchObject({ isWorked: false, jobs: 0, filled: 0, street: -1 });
});

test("one dirt road at its side is enough for all of a farm, with a few jobs and a little tax", () => {
  const city = land();
  farm(city, [10, 41], [29, 60]);
  act(city, { do: "zone", use: "homes", density: "light", from: [31, 41], to: [50, 42] });
  for (let i = 0; i < 30; i++) step(city);
  const { jobs, filled, harvest, brings } = at(city, 15, 58);
  expect(jobs).toBeGreaterThan(350);
  expect(jobs).toBeLessThanOrEqual(400);
  expect(filled).toBeGreaterThan(jobs / 3);
  expect(harvest).toBeGreaterThan(90);
  expect(brings).toBeGreaterThan(0);
  expect(report(city).budget.brings.farms).toBeCloseTo(brings);
  expect(report(city).people).toBeGreaterThan(200);
});

test("pollution makes farmers give up, and they come back when it is gone", () => {
  const city = land();
  farm(city, [10, 41], [15, 46]);
  step(city);
  expect(at(city, 10, 41)).toMatchObject({ isWorked: true, harvest: 100 });
  act(city, { do: "build", type: "coal", at: [16, 41] });
  const { harvest, harvestParts, stops } = at(city, 10, 41);
  expect(harvest).toBeLessThan(stops);
  expect(harvestParts.pollution).toBeLessThan(-70);
  step(city);
  expect(at(city, 10, 41)).toMatchObject({ isWorked: false, jobs: 0 });
  act(city, { do: "clear", what: "surface", from: [16, 41], to: [16, 41] });
  step(city);
  expect(at(city, 10, 41).isWorked).toBe(true);
});

test("traffic and dear land take from the harvest, each with its own number", () => {
  const city = land();
  farm(city, [10, 41], [15, 43]);
  const parts = () => harvestsOf(city, rulesOf(city), layoutOf(city), lifeOf(city)).farms[0]!;
  expect(parts()).toMatchObject({ best: 100 });
  expect(parts().traffic + parts().dearLand).toBeCloseTo(0);
  layoutOf(city).net.load.fill(5_000);
  expect(parts().traffic).toBeCloseTo(-40);
  layoutOf(city).net.load.fill(0);
  act(city, { do: "park", from: [10, 44], to: [20, 50] });
  expect(parts().dearLand).toBeLessThan(-10);
});

test("farms feed a biogas plant by their tiles", () => {
  const city = land();
  farm(city, [10, 41], [29, 50]);
  act(city, { do: "build", type: "biogas", at: [30, 41] });
  expect(report(city).power.makes).toBe(200 / 4);
});
