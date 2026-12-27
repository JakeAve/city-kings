import { expect, test } from "vite-plus/test";
import { RULES } from "../src/sim/index";
import { type Row, withTries } from "./grow";
import { stillWorks } from "./still-works";
import { compare, table } from "./table";

// Two files grow these, this one and `still.test.ts`, so that two cores share the work.
stillWorks([
  ["farms", 1_500],
  ["garden", 6_000],
  ["villages", 7_000],
  ["river", 7_000],
]);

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
