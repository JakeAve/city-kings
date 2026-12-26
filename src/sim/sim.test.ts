import { expect, test } from "vite-plus/test";
import { MAX_TAX, PLANT_POWER } from "../balance";
import { at, newCity, place, put, Tile } from "./city";
import { forecast } from "./money";
import { robot, run, smallTown } from "./robot";
import { tick, wake } from "./tick";
import { why } from "./why";

const YEARS = 12;
const after = (years: number, options: Parameters<typeof smallTown>[0] = {}) => {
  const city = smallTown(options);
  run(city, years * YEARS);
  return city;
};

test("a sensible town grows, much as the original's would", () => {
  const people = [1, 2].map((seed) => after(5, { seed }).people);
  // The research's worked town has 3,340 after 5 years.
  for (const n of people) expect(n).toBeGreaterThan(1_500);
  for (const n of people) expect(n).toBeLessThan(5_000);
});

test("nothing grows without power, or without roads", () => {
  for (const options of [{ wires: false }, { roads: false }]) {
    const city = after(3, options);
    expect(city.people).toBeLessThan(700);
    const lot = city.tiles.indexOf(Tile.Homes);
    const reasons = why(city, lot).reasons.map((r) => r.text);
    expect(reasons).toContain(
      options.wires === false
        ? "No power. Connect it to a power plant."
        : "No road or rail within 3 tiles.",
    );
  }
});

test("the highest tax empties a town", () => {
  const city = after(5);
  const before = city.people;
  city.taxRate = MAX_TAX;
  run(city, 5 * YEARS);
  expect(city.people).toBeLessThan(before / 2);
});

test("a well-run city becomes a big one", () => {
  const city = newCity("Robot", 1);
  city.disasters = false;
  // Rich from the start, and only half way, to keep this quick. `scripts/measure-city.ts` plays from the usual funds
  // to over 100,000 people.
  city.funds = 300_000;
  wake(city);
  const play = robot(city, { rail: true });
  let years = 0;
  while (city.people < 50_000 && years++ < 30) play(YEARS);
  expect(city.people).toBeGreaterThanOrEqual(50_000);
  expect(city.tiles.some((tile, i) => tile === Tile.Homes && city.side[i]! > 1)).toBe(true);
  expect(city.tiles).toContain(Tile.Hospital);
});

test("a plant feeds only so many tiles, whole buildings at a time", () => {
  const city = newCity("Test", 1);
  place(city, 0, Tile.Coal, 4);
  for (let i = at(0, 4); i < at(0, 14); i++) put(city, i, Tile.Homes);
  wake(city);
  expect(city.power).toEqual({
    made: PLANT_POWER.coal,
    used: PLANT_POWER.coal,
    unpowered: 1_216 - PLANT_POWER.coal,
  });
});

test("without enough money, roads are paid first, then fire, then police", () => {
  const city = smallTown();
  run(city, 11);
  place(city, at(0, 0), Tile.FireStation, 3);
  city.taxRate = 0;
  city.taxSum = 0;
  const { full } = forecast(city);
  city.funds = full.roads + 30;
  run(city, 1);
  expect(city.lastBudget).toEqual({ tax: 0, roads: full.roads, fire: 30, police: 0 });
  expect(city.effect).toEqual({ roads: 1, fire: 0.3, police: 0 });
  expect(city.funding).toEqual({ roads: 100, fire: 30, police: 0 });
  expect([city.funds, city.autoBudget]).toEqual([0, false]);
});

test("the year's tax uses the average rate, and matches the forecast", () => {
  const city = after(2);
  run(city, 11);
  city.taxRate = MAX_TAX;
  const { tax } = forecast(city);
  run(city, 1);
  // Up all year at 7%, and 20% for the last month: about 8%, not 20%.
  expect(city.lastBudget!.tax).toBeLessThan(tax * 1.3);
  expect(city.lastBudget!.tax).toBeGreaterThan(tax * 0.7);
});

test("two cities with the same seed live the same life", () => {
  const [a, b] = [after(1), after(1)];
  expect(a).toEqual(b);
  tick(b);
  expect(a).not.toEqual(b);
});
