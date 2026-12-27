import { expect, test } from "vite-plus/test";
import {
  AID_FUNDS,
  LOST_TRIPS,
  MAX_CRIME,
  MAX_TAX,
  PLANT_POWER,
  STATION_UPKEEP,
  STEPS_IN_YEAR,
  TICKS_IN_STEP,
} from "../balance";
import { at, isZone, newCity, place, put, stepOf, Tile, wreck } from "./city";
import { strike } from "./disasters";
import { forecast } from "./money";
import { findBreak } from "./power";
import { robot, run, smallTown } from "./robot";
import { makeLand } from "./terrain";
import { tick, wake } from "./tick";
import { why } from "./why";
import { heldBackBy, stepZones } from "./zones";

const YEARS = 12;
const after = (years: number, options: Parameters<typeof smallTown>[0] = {}) => {
  const city = smallTown(options);
  run(city, years * YEARS);
  return city;
};

test("a sensible town fills in two years, and then pays for itself", () => {
  const city = after(2);
  const lots = [...city.tiles.keys()].filter((i) => isZone(city.tiles[i]!));
  expect(lots.filter((i) => city.level[i] === 0).length).toBeLessThan(lots.length / 5);
  // The research's worked town has 1,210 then.
  expect(city.people).toBeGreaterThan(1_500);
  expect(city.people).toBeLessThan(4_500);
  const { tax, roads, fire, police } = city.lastBudget!;
  expect(tax).toBeGreaterThan(roads + fire + police);
});

test("nothing grows without power, or without roads", () => {
  for (const options of [{ wires: false }, { roads: false }]) {
    const city = after(2, options);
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

test("the highest tax drives people away", () => {
  const city = after(2);
  const before = city.people;
  const fair = structuredClone(city);
  city.taxRate = MAX_TAX;
  for (const each of [city, fair]) run(each, 3 * YEARS);
  expect(city.people).toBeLessThan(before);
  expect(city.people).toBeLessThan(fair.people * 0.6);
});

test("a well-run city on real land grows big, repairs what a disaster breaks, and has big buildings", () => {
  const city = newCity("Robot", 3);
  makeLand(city);
  city.disasters = false;
  // Rich, to keep this quick. `scripts/measure-city.ts` plays from the usual funds to over 100,000 people.
  city.funds = 200_000;
  wake(city);
  const play = robot(city);
  play(9 * YEARS);
  strike(city, "earthquake");
  play(3 * YEARS);
  expect(city.people).toBeGreaterThan(15_000);
  expect(city.tiles.some((tile, i) => tile === Tile.Homes && city.side[i]! > 1)).toBe(true);
  expect(city.tiles).toContain(Tile.Hospital);
  expect(city.tiles.filter((tile) => tile === Tile.Fire).length).toBe(0);
});

test("a 2x2 and some lots join into a 3x3, but not one that sticks out of the square", () => {
  const joined = (x: number) => {
    const city = newCity("Test", 1);
    for (let i = 0; i < 9; i++)
      place(city, at(10 + (i % 3), 10 + Math.floor(i / 3)), Tile.Works, 1, 0, 4);
    place(city, at(x, 10), Tile.Works, 2, 0, 4);
    city.demand.works = 1;
    for (let i = at(10, 9); i < at(20, 9); i++) put(city, i, Tile.Road);
    put(city, at(9, 9), Tile.Homes);
    city.powered.fill(1);
    for (let n = 0; n < 400 && city.side[at(10, 10)] !== 3; n++) stepZones(city, 0, 1);
    return city.side[at(10, 10)];
  };
  expect(joined(10)).toBe(3);
  expect(joined(12)).not.toBe(3);
});

test("the state helps a poor city that lost its power, once in a while", () => {
  const city = after(1);
  wreck(city, city.tiles.indexOf(Tile.Coal));
  city.funds = 10;
  run(city, 2);
  expect(city.funds).toBe(AID_FUNDS);
  city.funds = 10;
  run(city, 2);
  expect(city.funds).toBe(10);
});

test("too much crime holds homes back", () => {
  const city = newCity("Test", 1);
  put(city, at(10, 10), Tile.Homes);
  put(city, at(11, 10), Tile.Road);
  city.fields.crime.data.fill(MAX_CRIME + 1);
  // First houses come anyway, or a new block in a rough part of town would stay bare.
  expect(heldBackBy(city, at(10, 10))).toBeNull();
  city.level[at(10, 10)] = 1;
  city.fields.density.data.fill(255);
  expect(heldBackBy(city, at(10, 10))).toBe("crime");
  city.fields.crime.data.fill(MAX_CRIME);
  expect(heldBackBy(city, at(10, 10))).toBeNull();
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

test("news of a blackout shows where the line to the most buildings is broken", () => {
  const city = newCity("Test", 1);
  city.disasters = false;
  place(city, at(10, 10), Tile.Coal, 4);
  // One lot close by that never had a wire, and a whole part of town whose line has a hole in it.
  put(city, at(16, 10), Tile.Homes);
  for (let x = 14; x < 30; x++) put(city, at(x, 12), Tile.Wire);
  for (let i = 0; i < 100; i++) put(city, at(30 + (i % 10), 10 + Math.floor(i / 10)), Tile.Homes);
  wake(city);
  expect(findBreak(city)).toBe(at(16, 11));
  put(city, at(16, 11), Tile.Wire);
  wake(city);
  expect(findBreak(city)).toBeUndefined();
  for (let x = 21; x < 24; x++) wreck(city, at(x, 12));
  // The lack of roads is news first.
  run(city, 6);
  const { news } = city;
  expect(news.find(({ text }) => text.startsWith("Many zones have no power"))?.at).toBe(at(22, 12));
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
  // Traffic may have changed what the roads need by a few dollars.
  const { roads, fire } = city.lastBudget!;
  expect(fire).toBe(full.roads + 30 - roads);
  expect(fire).toBeGreaterThan(0);
  expect(city.lastBudget).toEqual({ tax: 0, roads, fire, police: 0 });
  expect(city.effect).toEqual({ roads: 1, fire: fire / STATION_UPKEEP, police: 0 });
  expect(city.funding).toEqual({ roads: 100, fire, police: 0 });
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

test("a tax rate that is only high for a moment earns no more than people felt", () => {
  const city = after(1);
  city.taxRate = 0;
  // From one January to the next, high only at the start of each month.
  while (stepOf(city) % STEPS_IN_YEAR !== 0) tick(city);
  city.taxSum = 0;
  for (let t = 0; t < STEPS_IN_YEAR * TICKS_IN_STEP; t++) {
    if (t === 100) expect(forecast(city).tax).toBe(0);
    city.taxRate = (t + 1) % (4 * TICKS_IN_STEP) === 0 ? MAX_TAX : 0;
    tick(city);
  }
  expect(city.lastBudget!.tax).toBe(0);
});

test("a steady rate is forecast as itself on every day of the year", () => {
  const city = after(1);
  for (let t = 0; t < 70; t++) {
    const { tax } = forecast(city);
    const { taxSum } = city;
    // As if it were still January 1.
    const { tick: now } = city;
    city.tick = 0;
    city.taxSum = 0;
    expect(tax).toBe(forecast(city).tax);
    city.tick = now;
    city.taxSum = taxSum;
    tick(city);
  }
});

test("a lot whose trips get nowhere isn't joined by its neighbors", () => {
  const joins = (lost: number) => {
    const city = newCity("Test", 1);
    for (let i = 0; i < 4; i++) place(city, at(10 + (i % 2), 10 + (i >> 1)), Tile.Works, 1, 0, 4);
    for (let x = 9; x < 14; x++) put(city, at(x, 9), Tile.Road);
    put(city, at(9, 8), Tile.Homes);
    city.powered.fill(1);
    city.demand.works = 1;
    for (let n = 0; n < 3000; n++) {
      city.since[at(11, 11)] = lost;
      // The left two, which have nothing in their way.
      stepZones(city, at(10, 10) % 8, 8);
      if (city.side[at(10, 10)] === 2) return true;
    }
    return false;
  };
  expect(joins(0)).toBe(true);
  expect(joins(LOST_TRIPS)).toBe(false);
});

test("a city with nobody and nothing gets one new start", () => {
  const city = newCity("Test", 1);
  city.funds = 0;
  run(city, YEARS + 2);
  expect(city.funds).toBe(AID_FUNDS);
  city.funds = 0;
  run(city, YEARS);
  expect(city.funds).toBe(0);
});

test("a plant that just manages isn't blamed", () => {
  const city = newCity("Test", 1);
  place(city, at(10, 10), Tile.Coal, 4);
  city.power = { made: 700, used: 700, unpowered: 0 };
  city.powered.fill(1);
  expect(why(city, at(10, 10)).reasons).toEqual([]);
  city.power.unpowered = 1;
  expect(why(city, at(10, 10)).reasons).toHaveLength(1);
});

test("two cities with the same seed live the same life", () => {
  const [a, b] = [after(1), after(1)];
  expect(a).toEqual(b);
  tick(b);
  expect(a).not.toEqual(b);
});
