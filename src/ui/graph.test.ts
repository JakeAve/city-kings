import { expect, test } from "vite-plus/test";
import { MONTHS_IN_YEAR, STEPS_IN_MONTH, STEPS_IN_YEAR } from "../balance";
import { newCity, type Reading } from "../sim/city";
import { down, MEASURES, pathOf, readingsOf, scaleOf } from "./graph";

const reading = (step: number, people = 0): Reading => ({
  step,
  people,
  homes: 0,
  shops: 0,
  works: 0,
  funds: 0,
  crime: 0,
  pollution: 0,
  landValue: 0,
  traffic: 0,
});

test("a scale has round numbers around every value, and 0", () => {
  expect(scaleOf("people", [120, 2_710])).toMatchObject({ low: 0, high: 3_000 });
  const funds = scaleOf("money", [-400, 21_000]);
  expect(funds.low).toBeLessThanOrEqual(-400);
  expect(funds.high).toBeGreaterThanOrEqual(21_000);
  expect(funds.ticks.map((tick) => tick.text)).toContain("$0");
  expect(funds.ticks[0]!.text).toMatch(/^−\$/);
  // Nothing to show yet must not divide by nothing.
  const empty = scaleOf("people", [0, 0]);
  expect(down(empty, 0)).toBe(100);
});

test("a line goes from the left edge to the right one", () => {
  const readings = [reading(4, 0), reading(8, 50), reading(12, 100)];
  const scale = { low: 0, high: 100, ticks: [] };
  expect(pathOf(readings, MEASURES[0]!, scale)).toBe("M0.00 100.00L50.00 50.00L100.00 0.00");
});

test("recent is ten years of months, and all is every year and now", () => {
  const city = newCity("Test", 1);
  city.months = Array.from({ length: 200 }, (_, n) => reading((n + 1) * STEPS_IN_MONTH));
  expect(readingsOf(city, "all")).toHaveLength(10 * MONTHS_IN_YEAR);
  city.years = Array.from({ length: 16 }, (_, n) => reading((n + 1) * STEPS_IN_YEAR));
  expect(readingsOf(city, "recent")).toHaveLength(10 * MONTHS_IN_YEAR);
  expect(readingsOf(city, "all").map((each) => each.step)).toEqual([
    ...city.years.map((each) => each.step),
    200 * STEPS_IN_MONTH,
  ]);
});
