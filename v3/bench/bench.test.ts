import { expect, test } from "vite-plus/test";
import { report, RULES, step } from "../src/sim/index";
import { CITIES } from "./cities";
import { type Row, withTries } from "./grow";
import { build } from "./pen";
import { QUICK, SLOW } from "./quick";
import { stillWorks } from "./still-works";
import { agreement, compare, likeness, table } from "./table";

// Two files grow these, this one and `still.test.ts`, so that two cores share the work.
stillWorks([
  ["farms", 250],
  ["garden", 850],
  ["villages", 7_000],
  ["river", 5_000],
]);

test("a town with ferries alone grows like one with a bridge, for less, and best with both", () => {
  const [none, ferry, bridge, both] = ["-none", "-ferry", "-bridge", ""].map((how) => {
    const city = build(how, CITIES.find(({ id }) => id === `crossing${how}`)!.draw, 1, {
      ...QUICK,
      ...SLOW,
    });
    const cost = 1e9 - city.funds;
    for (let week = 0; week < 60; week++) step(city);
    return { cost, people: report(city).people };
  });
  // Without a crossing, people still work at the plants, stations and bus stops on their own bank.
  expect(ferry!.people).toBeGreaterThan(2 * none!.people);
  expect(ferry!.people).toBeGreaterThan(bridge!.people / 2);
  expect(both!.people).toBeGreaterThan(Math.max(ferry!.people, bridge!.people));
  expect(ferry!.cost - none!.cost).toBeLessThan((bridge!.cost - none!.cost) / 2);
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

test("two ways of counting are compared beside what other dice do", () => {
  expect(likeness([1, 2, 3], [2, 4, 6])).toBeCloseTo(1);
  expect(likeness([1, 2, 1, 2], [1, 1, 2, 2])).toBeCloseTo(0);
  const row = (seed: number, people: number, jobless: number): Row => ({
    id: "a",
    name: "A",
    seed,
    settled: true,
    weeks: 50,
    numbers: { people, jobless },
    traffic: [seed, 2, 3],
  });
  const before = [row(1, 1_000, 0.1), row(2, 1_010, 0.1), row(3, 990, 0.1)];
  const text = agreement([row(1, 1_100, 0.1), row(2, 1_110, 0.1), row(3, 1_090, 0.1)], before);
  expect(text).toContain("+10.0% / 0.8 !");
  expect(text).toContain("0.0 / 0.0 ");
  expect(text).toContain("1.000 / ");
});
