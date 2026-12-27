import { expect, test } from "vite-plus/test";
import {
  DAYS_IN_YEAR,
  HOLDS,
  LAND_GRADES,
  LAND_SLACK,
  LAND_VALUE,
  PARK_REACH,
  PARK_STEP,
  POLLUTION_REACH,
  POLLUTION_STEP,
} from "./balance";
import { areaOf, build } from "./build";
import type { City } from "./city";
import { biggest, landOf } from "./land";
import { expected, total } from "./money";
import { demand, tick } from "./simulate";
import { cityOf, fireproof, guarded, powered, streets, wide } from "./test-city";

function years(city: City, count: number): number {
  let busy = 0;
  for (let day = 0; day < count * DAYS_IN_YEAR; day++) if (tick(city)) busy++;
  return busy;
}
const people = (city: City) => demand(city).homes.has;
/** Without the plants and stations, which only stand in for a city's own. */
const monthly = (city: City) => {
  const bill = expected(city, demand(city));
  return total(bill) - bill.power - bill.stations;
};

test("land value is what parks add less what Works take off, for every lot", () => {
  // Every kind of land, all mixed up, checked against the rule written the slow way.
  const row = (at: number) =>
    Array.from({ length: 23 }, (_, col) => ".#HSWWP"[(at * at * 3 + col * col + at * col) % 7]);
  const city = cityOf(...Array.from({ length: 17 }, (_, at) => row(at).join("")));
  city.sizes = city.tiles.map((land, at) => (land in HOLDS ? at % 4 : 0));
  const all = city.tiles.map((_, at) => landOf(city)(at));
  const { width, tiles, sizes } = city;
  const sum = (at: number, reach: number, source: (from: number) => number) =>
    tiles.reduce((total, _, from) => {
      const across = Math.abs((at % width) - (from % width));
      const down = Math.abs(Math.floor(at / width) - Math.floor(from / width));
      return total + source(from) * Math.max(0, reach + 1 - Math.max(across, down));
    }, 0);
  tiles.forEach((_, at) => {
    const green = sum(at, PARK_REACH, (from) => (tiles[from] === "park" ? 1 : 0));
    const dirt = sum(at, POLLUTION_REACH, (from) => (tiles[from] === "works" ? sizes[from]! : 0));
    const { parks, pollution, value } = all[at]!;
    expect(parks).toBe(Math.round(green * PARK_STEP));
    expect(pollution).toBe(Math.round(dirt * POLLUTION_STEP));
    const { least, plain, most } = LAND_VALUE;
    expect(value).toBe(Math.max(least, Math.min(most, plain + parks - pollution)));
  });
  expect(new Set(all.map(({ value }) => value)).size).toBeGreaterThan(20);
});

test("empty Works don't pollute, and bigger ones do more", () => {
  const next = [0, 1, 2, 3].map((size) => {
    const city = cityOf("WH");
    city.sizes = [size, 0];
    return landOf(city)(1).pollution;
  });
  expect(next[0]).toBe(0);
  for (let size = 1; size < next.length; size++)
    expect(next[size]).toBeGreaterThan(next[size - 1]!);
});

test("better land allows bigger Homes and Shops, and Works don't mind", () => {
  LAND_GRADES.forEach(({ from }, grade) => {
    for (const zone of ["homes", "shops"] as const) {
      expect(biggest(zone, from, true)).toBe(grade + 1);
      if (from) expect(biggest(zone, from - 1, true)).toBe(grade);
    }
    expect(biggest("works", from, true)).toBe(HOLDS.works.length - 1);
  });
  // Every size there is has land that allows it.
  expect(LAND_GRADES.length).toBe(HOLDS.homes.length - 1);
  expect(LAND_GRADES.length).toBe(HOLDS.shops.length - 1);
  // Plain land has to allow what it did before there was any land value.
  expect(biggest("homes", LAND_VALUE.plain, true)).toBe(3);
});

test("on bad land, buildings shrink one size at a time to what it allows", () => {
  const city = fireproof(powered(streets(29, "HHSW")));
  city.sizes = city.tiles.map((land) => (land in HOLDS ? 3 : 0));
  const tooBig = () => {
    const landAt = landOf(city);
    return city.tiles.filter(
      (land, at) =>
        (land === "homes" || land === "shops") &&
        city.sizes[at]! > biggest(land, landAt(at).value + LAND_SLACK, true),
    ).length;
  };
  expect(tooBig()).toBeGreaterThan(50);
  for (let day = 0; day < 2 * DAYS_IN_YEAR; day++) {
    const before = [...city.sizes];
    tick(city);
    city.sizes.forEach((size, at) => expect(before[at]! - size).toBeLessThanOrEqual(1));
  }
  expect(tooBig()).toBe(0);
  // They stop there: hardly any Homes are empty.
  const homes = city.sizes.filter((_, at) => city.tiles[at] === "homes");
  expect(homes.filter((size) => size === 0).length).toBeLessThan(0.05 * homes.length);
});

/** Puts parks in every whole block of Homes and Shops, over whatever is there. */
function withParks(city: City, spots: [col: number, row: number][]): City {
  const next: City = structuredClone(city);
  // Money isn't the question here.
  next.money.funds = 1e9;
  for (let at = 0; at < next.tiles.length; at++) {
    const [col, row] = [at % next.width, Math.floor(at / next.width)];
    const land = next.tiles[at];
    if (
      (land === "homes" || land === "shops") &&
      spots.some(([c, r]) => col % 7 === c && row % 7 === r)
    )
      build(next, "park", areaOf(next, "park", { col, row }, { col, row }));
  }
  return next;
}
const TWO: [number, number][] = [
  [2, 2],
  [5, 5],
];
const NINE = [1, 3, 5].flatMap((col) => [1, 3, 5].map((row): [number, number] => [col, row]));

test("the same city does clearly better with Works apart, and parks help one that is jumbled", () => {
  const plain = [streets(64, "HHSW"), streets(64, "HHSW", true)] as const;
  const lots = (city: City) => [...city.tiles].sort().join();
  expect(lots(plain[0])).toBe(lots(plain[1]));
  const [jumbled, apart] = plain.map((city) => wide(powered(guarded(city)))) as [City, City];
  // A start is hardly any harder, however it is laid out.
  years(jumbled, 1);
  years(apart, 1);
  expect(people(jumbled)).toBeGreaterThan(2000);
  years(jumbled, 5);
  years(apart, 5);
  expect(people(apart)).toBeGreaterThan(1.25 * people(jumbled));

  const cleaned = withParks(jumbled, TWO);
  years(cleaned, 3);
  expect(people(cleaned)).toBeGreaterThan(1.3 * people(jumbled));
});

test("some parks pay for themselves in a full city, and too many never do", () => {
  // Enough Works for the people who will come.
  const city = fireproof(powered(guarded(streets(43, "HHSWHW", true))));
  // Upkeep let off would count as money made.
  city.money.funds = 1e9;
  years(city, 8);
  const [some, many] = [withParks(city, [[3, 3]]), withParks(city, NINE)];
  for (const each of [city, some, many]) years(each, 4);
  expect(people(some)).toBeGreaterThan(1.2 * people(city));

  expect(monthly(some)).toBeGreaterThan(1.1 * monthly(city));
  expect(monthly(many)).toBeLessThan(0.5 * monthly(city));
});

test.for([
  ["HHSW", false],
  ["HHSW", true],
  ["HWSW", false],
  ["HHHHW", false],
] as const)(
  "a settled city stays settled, though Works, pollution and people depend on each other: %s, apart %s",
  ([zones, apart]) => {
    for (const seed of [1, 2]) {
      const city = { ...withParks(fireproof(powered(streets(29, zones, apart))), [[3, 3]]), seed };
      years(city, 12);
      expect(years(city, 5)).toBeLessThan(5);
    }
  },
);
