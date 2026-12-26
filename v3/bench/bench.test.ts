import { expect, test } from "vite-plus/test";
import { RULES } from "../src/sim/index";
import { CITIES } from "./cities";
import { grow, type Row, withTries } from "./grow";
import { build } from "./pen";
import { compare, table } from "./table";

test.each(CITIES)("$name can be built as a player would", ({ name, draw }) => {
  expect(build(name, draw, 1).buildings.length).toBeGreaterThan(0);
});

// About half of the people of December 2026. Only a real break gets under it, not tuning. The big cities take too long here.
test.each([
  ["farms", 1_500],
  ["garden", 6_000],
  ["villages", 7_000],
  ["river", 7_000],
  ["resort", 9_000],
  ["commuter", 12_000],
  ["everyday", 17_000],
])("%s still works", (id, least) => {
  const { numbers } = grow({ id, seed: 1, tries: {} });
  const people = numbers.people!;
  expect(people).toBeGreaterThan(least);
  expect(numbers.jobless).toBeLessThan(0.25);
  // A small loss can be tuning. The cities that should fail lose ten times as much.
  expect(numbers["budget.net"]).toBeGreaterThan(-people / 200);
});

test("a number can be tried by its path, and nothing else changes", () => {
  const before = JSON.stringify(RULES);
  const rules = { money: { tax: 9 } };
  expect(withTries(rules, { "crime.base": 30, "growth.needs.shops": [0, 1] })).toEqual({
    money: { tax: 9 },
    crime: { base: 30 },
    growth: { needs: { shops: [0, 1] } },
  });
  expect(rules).toEqual({ money: { tax: 9 } });
  expect(JSON.stringify(RULES)).toBe(before);
});

test("the table tells a real change from chance", () => {
  expect(compare([100, 110, 90], [101, 111, 91]).sure).toBe(false);
  expect(compare([200, 210, 190], [100, 110, 90])).toEqual({ by: 100, sure: true });
  expect(compare([200], [100])).toEqual({ by: 100, sure: null });

  const row = (seed: number, people: number, crime: number): Row => ({
    id: "a",
    name: "A",
    seed,
    settled: seed !== 1,
    weeks: 50,
    numbers: { people, crime, jobless: 0, "budget.net": 5, "commute.half": 9 },
  });
  const before = [row(1, 1_000, 40), row(2, 1_010, 42)];
  const text = table([row(1, 2_000, 41), row(2, 2_010, 42)], { before });
  expect(text).toContain("2,005 (+1,000)");
  expect(text).toContain("42 ~");
  expect(text).toContain("1/2, 1 not settled");
});
