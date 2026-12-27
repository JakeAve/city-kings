import { expect, test } from "vite-plus/test";
import { DAYS_IN_YEAR, HOLDS, START_FUNDS } from "./balance";
import { areaOf, build, undo, type Tool } from "./build";
import { isZone, ZONES, type City } from "./city";
import { fromFiles, toFiles } from "./kings";
import { biggest, landOf } from "./land";
import { powerOf } from "./power";
import { dateOf, demand, nearRoad, outlook, tick } from "./simulate";
import { cityOf, fireproof, guarded, powered, streets, wide } from "./test-city";

/** Lets days go by, and counts the days on which something changed. */
function run(city: City, days: number): number {
  let busy = 0;
  for (let day = 0; day < days; day++) if (tick(city)) busy++;
  return busy;
}
const years = (city: City, count: number) => run(city, count * DAYS_IN_YEAR);
const people = (city: City) => demand(city).homes.has;
const jobs = (city: City) => demand(city).shops.has + demand(city).works.has;

/** Blocks three lots deep on one road, the way a first city tends to look, and a way down to its power. */
const FIRST = [
  "SSS.SSS.WWW.",
  "SSS.SSS.WWW.",
  "SSS.SSS.WWW.",
  "############",
  "HHH#HHH.....",
  "HHH#HHH.....",
  "HHH#HHH.....",
];

test("a small first city grows in its first month, fills in a few years, then settles", () => {
  const city = powered(cityOf(...FIRST));
  run(city, 30);
  expect(people(city)).toBeGreaterThan(0);
  years(city, 4);
  // Every Homes lot has filled in, back row included. Six are as big as they get so close to Works.
  expect(people(city)).toBe(12 * HOLDS.homes[3] + 6 * HOLDS.homes[2]);
  // It has twice the Shops it needs, so they stop part way.
  expect(demand(city).shops.has).toBeLessThan(0.6 * 18 * HOLDS.shops[3]);
  expect(years(city, 10)).toBe(0);
});

test("a balanced city keeps growing for years, without exploding, until it is as big as its land allows", () => {
  const city = wide(powered(guarded(streets(64, "HHSW", true))));
  const each: number[] = [];
  for (let year = 0; year < 8; year++) {
    years(city, 1);
    each.push(people(city));
  }
  expect(each[0]).toBeGreaterThan(1000);
  expect(each[0]).toBeLessThan(5000);
  for (let year = 1; year < each.length; year++) {
    expect(each[year]).toBeGreaterThanOrEqual(each[year - 1]!);
    expect(each[year]).toBeLessThan(each[year - 1]! * 5);
  }
  const landAt = landOf(city);
  let room = 0;
  city.tiles.forEach((land, at) => {
    if (land === "homes")
      room += HOLDS.homes[biggest("homes", landAt(at).value, landAt(at).covered)]!;
  });
  expect(each.at(-1)).toBeGreaterThan(0.9 * room);
});

test("a lopsided city stalls", () => {
  const settle = (zones: string) => {
    const city = powered(streets(32, zones));
    years(city, 5);
    return { people: people(city), jobs: jobs(city) };
  };
  expect(settle("H")).toEqual({ people: 100, jobs: 0 });
  expect(settle("W")).toEqual({ people: 0, jobs: 50 });
  expect(settle("S")).toEqual({ people: 0, jobs: 0 });
  expect(settle("HHW").people).toBeLessThan(600);
});

test("a city that loses a lot of Homes shrinks to fit and settles, instead of emptying", () => {
  const city = fireproof(powered(streets(32, "HHSW")));
  years(city, 8);
  const before = jobs(city);
  city.tiles.forEach((land, at) => {
    if (land !== "homes" || at % 2) return;
    city.tiles[at] = "empty";
    city.sizes[at] = 0;
  });
  years(city, 5);
  expect(jobs(city)).toBeLessThan(0.75 * before);
  expect(jobs(city)).toBeGreaterThan(0.4 * before);
  expect(years(city, 5)).toBeLessThan(5);
});

test("a road reaches 3 lots, diagonals included, and stops at the map's edge", () => {
  const city = cityOf("....H", ".....", ".....", ".#...", "....H");
  expect(city.tiles.map((_, at) => (nearRoad(city, at) ? 1 : 0)).join("")).toBe("1".repeat(25));
  const wide = cityOf("#...H", "HHHHH");
  expect(wide.tiles.map((_, at) => (nearRoad(wide, at) ? 1 : 0)).join("")).toBe("1111011110");
});

test("without a road nothing grows, and what is there empties", () => {
  const city = cityOf("HHHH", "WWWW");
  expect(years(city, 3)).toBe(0);
  city.sizes.fill(3);
  years(city, 4);
  expect(city.sizes).toEqual(Array(8).fill(0));
});

test("zoned land that no road reaches doesn't slow down the rest", () => {
  const rows = (zoned: number) =>
    Array.from({ length: 64 }, (_, row) => (row ? (row <= zoned ? "H" : ".") : "#").repeat(64));
  const [strip, whole] = [cityOf(...rows(3)), cityOf(...rows(63))];
  run(strip, 60);
  run(whole, 60);
  expect(people(strip)).toBeGreaterThan(50);
  expect(whole.sizes).toEqual(strip.sizes);
});

test("land and roads never change by themselves, and only zones have buildings", () => {
  const city = powered(streets(32, "H.SW"));
  const land = [...city.tiles];
  years(city, 3);
  expect(city.tiles).toEqual(land);
  for (const [at, size] of city.sizes.entries()) if (size) expect(ZONES).toContain(city.tiles[at]);
  expect(Math.max(...city.sizes)).toBe(3);
});

const reopen = (city: City) => fromFiles(toFiles(city), "Test");
/** The same builds on the same days, with whatever happens in between. */
function story(between: (city: City) => City): string {
  let city = cityOf(...Array(20).fill(".".repeat(20)));
  const until = (day: number) => {
    while (city.day < day) {
      tick(city);
      city = between(city);
    }
  };
  const drag = (tool: Tool, ...at: number[]) => {
    const [c1, r1, c2, r2] = at as [number, number, number, number];
    return build(city, tool, areaOf(city, tool, { col: c1, row: r1 }, { col: c2, row: r2 }));
  };
  drag("road", 0, 9, 19, 9);
  drag("homes", 0, 5, 19, 13);
  until(41);
  drag("works", 0, 5, 7, 8);
  drag("coal", 1, 12, 1, 12);
  drag("shops", 12, 10, 19, 13);
  drag("park", 14, 6, 15, 6);
  until(397);
  city.money.tax = 8;
  city.money.funds += 10_000;
  drag("solar", 16, 4, 16, 4);
  drag("police", 10, 14, 10, 14);
  drag("fire", 14, 14, 14, 14);
  drag("bulldoze", 3, 0, 5, 19);
  const mistake = drag("road", 9, 0, 9, 19)!;
  until(422);
  undo(city, mistake);
  until(600);
  // First one plant goes, then the other, so for the last months nobody has any power.
  drag("bulldoze", 0, 12, 0, 12);
  until(700);
  drag("bulldoze", 14, 14, 14, 14);
  until(800);
  drag("bulldoze", 18, 3, 18, 3);
  until(1000);
  return JSON.stringify(toFiles(city));
}

test("the same seed and builds give the same city, however often it is saved and reopened", () => {
  const straight = story((city) => city);
  expect(story((city) => city)).toBe(straight);
  expect(story(reopen)).toBe(straight);
  expect(story((city) => (city.day % 97 === 5 ? reopen(city) : city))).toBe(straight);
  expect(JSON.parse(JSON.parse(straight)["buildings.kings"]).sizes.join("")).toMatch(/[123]/);
  expect(JSON.parse(JSON.parse(straight)["money.kings"]).funds).not.toBe(START_FUNDS);
});

test("another seed gives another city, of about the same size", () => {
  const cities = [1, 2, 3, 4].map((seed) => {
    const city = { ...powered(streets(32, "HHSW")), seed };
    years(city, 2);
    return city;
  });
  expect(new Set(cities.map((city) => city.sizes.join(""))).size).toBe(4);
  const counts = cities.map(people);
  expect(Math.max(...counts)).toBeLessThan(1.5 * Math.min(...counts));
});

test("the order lots are looked at makes no difference", () => {
  // The rules never read a lot that changed the same day, so a day must match one worked out lot by lot.
  const city = streets(16, "HHSW");
  // One plant is enough to grow, but not for everyone, so lots compete for what is left.
  expect(build(city, "coal", { left: 1, top: 1, right: 3, bottom: 3 })).not.toBe(null);
  run(city, 200);
  for (let day = 0; day < 100; day++) {
    const alone = city.sizes.map((size, at) => {
      const copy = { ...city, sizes: [...city.sizes] };
      tick(copy);
      return copy.sizes[at] === size ? size : copy.sizes[at];
    });
    tick(city);
    expect(city.sizes).toEqual(alone);
  }
});

test("a lot says why it isn't growing", () => {
  const say = (city: City, at: number) => {
    const land = city.tiles[at] as (typeof ZONES)[number];
    return outlook(city, at, land, demand(city)[land], landOf(city)(at), powerOf(city));
  };
  const lone = cityOf("H");
  expect(say(lone, 0)).toBe("Not growing: no road within 3 lots.");
  lone.sizes = [1];
  expect(say(lone, 0)).toBe("Shrinking: no road within 3 lots.");

  const city = powered(cityOf("HSW#."));
  expect(say(city, 0)).toBe("Wanted. It will grow soon.");
  expect(say(city, 1)).toBe("Not growing: not enough people. Add Homes.");
  city.sizes.splice(0, 3, 0, 3, 0);
  expect(say(city, 1)).toBe("Shrinking: not enough people. Add Homes.");
  city.sizes.splice(0, 3, 3, 0, 0);
  expect(say(city, 0)).toBe("As big as this land allows. Size 4 needs 70.");
  const homes = powered(cityOf("HHH..", "#####"));
  homes.sizes.splice(0, 3, 2, 3, 2);
  expect(say(homes, 0)).toBe("Not growing: not enough jobs. Add Shops or Works.");
});

test("a lot does what it says", () => {
  const city = streets(32, "HHHSW");
  years(city, 1);
  for (let day = 0; day < 400; day++) {
    const today = demand(city);
    const land = landOf(city);
    const power = powerOf(city);
    const before = [...city.sizes];
    const said = city.tiles.map((on, at) =>
      isZone(on) ? outlook(city, at, on, today[on], land(at), power) : "",
    );
    tick(city);
    city.sizes.forEach((size, at) => {
      if (size > before[at]!) expect(said[at]).toMatch(/^Wanted/);
      if (size < before[at]!) expect(said[at]).toMatch(/^(Shrinking|On fire)/);
    });
  }
});

test("dates count 30-day months", () => {
  expect(dateOf(0)).toEqual({ day: 0, month: 0, year: 0 });
  expect(dateOf(29)).toEqual({ day: 29, month: 0, year: 0 });
  expect(dateOf(30)).toEqual({ day: 0, month: 1, year: 0 });
  expect(dateOf(359)).toEqual({ day: 29, month: 11, year: 0 });
  expect(dateOf(720)).toEqual({ day: 0, month: 0, year: 2 });
});
