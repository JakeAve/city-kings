import { expect, test } from "vite-plus/test";
import {
  DAYS_IN_YEAR,
  FIRE_COVERED_DAYS,
  FIRE_DAYS,
  FIRE_MOST,
  FIRE_RISK,
  FIRES_FROM,
  UNCOVERED_SIZE,
} from "./balance";
import { undo } from "./build";
import { isZone, type City } from "./city";
import { burn, burning } from "./fire";
import { Game } from "./game.svelte";
import { fromFiles, toFiles } from "./kings";
import { landOf } from "./land";
import { powerOf } from "./power";
import { demand, outlook, tick } from "./simulate";
import { cityOf, guarded, powered, streets } from "./test-city";
import { drag, people } from "./test-player";

/** Rows of buildings, all of this size. */
function built(rows: string[], size = 2): City {
  const city = cityOf(...rows);
  city.sizes = city.tiles.map((land) => (isZone(land) ? size : 0));
  city.money.funds = 1e6;
  return city;
}
const lit = (city: City, at: number, left = FIRE_DAYS) => {
  city.fire = { left, lots: [at] };
  return city;
};
/** Only the fire, as if nothing else happened in the city. Nothing new starts, because nobody is counted. */
const pass = (city: City, days: number) => {
  for (let day = 0; day < days; day++) {
    burn(city, 0);
    city.day++;
  }
};
/** The days on which a fire starts in the next so many years. */
const starts = (city: City, years: number, population = FIRES_FROM) => {
  const days: number[] = [];
  for (let day = 0; day < years * DAYS_IN_YEAR; day++) {
    burn(city, population);
    if (city.fire) days.push(city.fire.lots[0]!);
    city.fire = null;
    city.day++;
  }
  return days;
};

test("fires start only in a city of some size, about as often as its buildings say, and Works twice as often", () => {
  const rows = [
    ...Array<string>(20).fill("H".repeat(20)),
    ...Array<string>(20).fill("W".repeat(20)),
  ];
  expect(starts(built(rows), 20, FIRES_FROM - 1)).toEqual([]);
  const found = starts(built(rows), 120);
  const due = 120 * 400 * 2 * (FIRE_RISK.homes + FIRE_RISK.works);
  expect(found.length).toBeGreaterThan(0.85 * due);
  expect(found.length).toBeLessThan(1.15 * due);
  const inWorks = found.filter((at) => at >= 400).length / found.length;
  expect(inWorks).toBeGreaterThan(0.6);
  expect(inWorks).toBeLessThan(0.73);
  expect(starts(built(rows), 120)).toEqual(found);
  expect(starts({ ...built(rows), seed: 8 }, 120)).not.toEqual(found);
});

test("a fire no station reaches takes one more building at a time, 12 at most, and leaves the zone", () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const city = { ...lit(built(Array<string>(15).fill("H".repeat(15))), 112), seed };
    let had = 1;
    for (let day = 1; day < FIRE_DAYS; day++) {
      pass(city, 1);
      const { lots } = city.fire!;
      expect(lots.length - had).toBeLessThanOrEqual(1);
      // Each one is beside another that was burning before it.
      const beside = lots.slice(0, -1).some((at) => [1, 15].includes(Math.abs(at - lots.at(-1)!)));
      if (lots.length > 1) expect(beside).toBe(true);
      had = lots.length;
      expect(burning(city)).toEqual(lots);
    }
    expect(had).toBe(FIRE_MOST);
    pass(city, 1);
    expect(city.fire).toBe(null);
    expect(city.sizes.filter((size) => size === 0)).toHaveLength(FIRE_MOST);
    expect(new Set(city.tiles)).toEqual(new Set(["homes"]));
  }
});

test("roads, parks, empty land, plants, stations and the map's edge stop a fire", () => {
  const city = lit(
    built(["CCCGGHH", "CCCGGHH", "CCC.HHH", "HHPHHH.", "H.H###H", "HHHHHHH"]),
    3 * 7,
  );
  // In the corner under the plant: the park is beside it, and it goes around below.
  const reach = [21, 22, 28, 35, 36, 37, 38, 39, 40, 41, 30, 34];
  pass(city, FIRE_DAYS - 1);
  for (const at of city.fire!.lots) expect(reach).toContain(at);
  expect(city.fire!.lots.length).toBeGreaterThan(6);
  pass(city, 1);
  expect(city.tiles.filter((land) => land === "coal")).toHaveLength(9);
  expect(city.tiles.filter((land) => land === "police")).toHaveLength(4);

  // The end of one row and the start of the next aren't neighbors.
  const edge = lit(built(["..H", "H..", "..."]), 2);
  pass(edge, FIRE_DAYS);
  expect(edge.sizes).toEqual([0, 0, 0, 2, 0, 0, 0, 0, 0]);
});

const STATION = ["FF......", "FF......", "########", "HHHHHHHH", "HHHHHHHH"];

test("a fire a station reaches is short, stays in one building and takes one size", () => {
  const city = built(STATION, 3);
  const [first] = starts(structuredClone(city), 50);
  while (!burn(city, FIRES_FROM)) city.day++;
  city.day++;
  expect(city.fire).toEqual({ left: FIRE_COVERED_DAYS, lots: [first] });
  pass(city, FIRE_COVERED_DAYS - 1);
  expect(city.fire?.lots).toEqual([first]);
  pass(city, 1);
  expect(city.fire).toBe(null);
  expect(city.sizes[first!]).toBe(2);
  expect(city.sizes.filter((size) => size === 3)).toHaveLength(15);
});

test("a station built during a fire saves what still burns, and clearing it lets the fire go on", () => {
  const city = lit(
    built(
      ["..", "..", "##", "HH", "HH", "HH"].map((row) => row.repeat(5)),
      3,
    ),
    45,
  );
  pass(city, 21);
  const lots = city.fire!.lots.length;
  expect(lots).toBeGreaterThan(2);
  const station = drag(city, "fire", [0, 0, 1, 1])!;
  pass(city, 1);
  expect(city.fire).toMatchObject({ left: FIRE_COVERED_DAYS - 1 });
  undo(city, station);
  pass(city, 5);
  expect(city.fire!.lots).toHaveLength(lots + 1);
  drag(city, "fire", [0, 0, 1, 1]);
  pass(city, FIRE_COVERED_DAYS);
  expect(city.fire).toBe(null);
  expect(Math.min(...city.sizes.slice(30))).toBe(2);
});

test("a cleared building burns no more and spreads nothing, and undoing it doesn't put the fire out", () => {
  const city = lit(built(["HHH", "HHH", "###"]), 1);
  const cleared = drag(city, "bulldoze", [1, 0, 1, 0])!;
  pass(city, 20);
  expect([city.fire!.lots, burning(city)]).toEqual([[1], []]);
  undo(city, cleared);
  expect(burning(city)).toEqual([1]);
  pass(city, 5);
  expect(city.fire!.lots).toHaveLength(2);
});

test("a building on fire neither grows nor shrinks, and says so", () => {
  const city = powered(streets(22, "HHSW"));
  for (let day = 0; day < 200; day++) tick(city);
  const at = city.sizes.findIndex((size, lot) => size === 1 && city.tiles[lot] === "homes");
  lit(city, at);
  const say = () => {
    const [today, land] = [demand(city).homes, landOf(city)(at)];
    return outlook(city, at, "homes", today, land, powerOf(city));
  };
  expect(say()).toBe("On fire. A fire station nearby would save it.");
  for (let day = 1; day < FIRE_DAYS; day++) {
    tick(city);
    expect(city.sizes[at]).toBe(1);
  }
  city.sizes[at] = 0;
  expect(say()).toBe("Not growing: wait until the fire is out.");
});

test("the biggest Homes and Shops need a fire station nearby, and Works don't", () => {
  // Parks all over, so the land allows any size.
  const green = (city: City) => {
    city.tiles = city.tiles.map((land, at) => (land === "homes" && at % 3 === 0 ? "park" : land));
    return powered(city);
  };
  const city = green(streets(22, "HHSW", true));
  const at = city.tiles.findIndex((land) => land === "homes");
  city.sizes[at] = UNCOVERED_SIZE;
  const say = (from: City) => {
    const [today, land] = [{ has: 0, wants: 1000, most: 2000 }, landOf(from)(at)];
    return outlook(from, at, "homes", today, land, powerOf(from));
  };
  expect(landOf(city)(at)).toMatchObject({ covered: false });
  expect(say(city)).toBe("As big as it gets without a fire station nearby.");
  city.sizes[at] = UNCOVERED_SIZE + 1;
  expect(say(city)).toBe("Shrinking: this size needs a fire station nearby.");

  const safe = green(guarded(streets(22, "HHSW", true)));
  safe.sizes[at] = UNCOVERED_SIZE;
  expect(landOf(safe)(at)).toMatchObject({ covered: true });
  expect(say(safe)).toBe("Wanted. It will grow soon.");
});

/** A town big enough for fires, already grown. */
function town(): City {
  const city = powered(streets(43, "HHSW", true));
  city.sizes = city.tiles.map((land) => (isZone(land) ? 2 : 0));
  return city;
}

test("a city saved during a fire goes on exactly as it would have", () => {
  const [straight, saved] = [town(), town()];
  while (!straight.fire || straight.fire.lots.length < 4) tick(straight);
  while (saved.day < straight.day) tick(saved);
  let again = fromFiles(toFiles(saved), "Test");
  expect(again.fire).toEqual(straight.fire);
  for (let day = 0; day < 400; day++) {
    tick(straight);
    tick(again);
    if (day % 7 === 0) again = fromFiles(toFiles(again), "Test");
  }
  expect(toFiles(again)).toEqual(toFiles(straight));
});

test("a fire that can't be is refused", () => {
  const city = lit(built(["HHHH", "HHHH"]), 1);
  const open = (fire: unknown, format = 7) => {
    const files = toFiles(city);
    const { fire: _, ...rest } = JSON.parse(files["buildings.kings"]!);
    const fields = { ...rest, format, ...(fire !== undefined && { fire }) };
    return fromFiles({ ...files, "buildings.kings": JSON.stringify(fields) }, "Test").fire;
  };
  expect(open({ left: 60, lots: [7, 0] })).toEqual({ left: 60, lots: [7, 0] });
  expect(open(null)).toBe(null);
  // From before there were fires.
  expect(open(undefined, 6)).toBe(null);
  for (const wrong of [
    undefined,
    {},
    [],
    "fire",
    { left: 0, lots: [1] },
    { left: 61, lots: [1] },
    { left: 1.5, lots: [1] },
    { left: 5, lots: [] },
    { left: 5, lots: [1, 1] },
    { left: 5, lots: [8] },
    { left: 5, lots: [-1] },
    { left: 5, lots: ["1"] },
    { left: 5, lots: Array.from({ length: 13 }, (_, at) => at) },
  ])
    expect(() => open(wrong)).toThrow("buildings.kings can't be read.");
});

test("the first fire no station reaches pauses the city, later ones don't, and the end is told", () => {
  const quiet = { changed: () => {}, aged: () => {} };
  const game = new Game(town(), quiet);
  game.setSpeed(3);
  const until = (done: () => boolean) => {
    for (let frame = 0; frame < 40_000 && !done(); frame++) game.pass(50);
    expect(done()).toBe(true);
  };
  until(() => !game.speed);
  expect(game.fire).toMatchObject({ bare: 1 });
  expect(game.city.fire?.left).toBe(FIRE_DAYS);
  game.pause();
  until(() => game.burned !== null);
  expect(game.burned).toBeGreaterThan(3);
  expect(game.fire).toBe(null);
  until(() => !!game.fire);
  expect(game.speed).toBe(3);
  // Opened again during a fire, it waits for the player.
  expect(new Game(fromFiles(toFiles(game.city), "Test"), quiet).speed).toBe(0);
});

test("a city that opens short of power during a fire pauses once for both", () => {
  const city = built(["HHH", "###"]);
  const game = new Game(lit(city, 1), { changed: () => {}, aged: () => {} });
  expect(game.power.short).toBe(true);
  expect(game.speed).toBe(0);
  game.pause();
  for (let frame = 0; frame < 10; frame++) game.pass(250);
  expect(game.day).toBeGreaterThan(0);
  expect(game.speed).toBe(1);
});

test("in a city that stations cover, fires hardly matter", () => {
  const city = guarded(town());
  let fires = 0;
  const had = people(city);
  for (let day = 0; day < 6 * DAYS_IN_YEAR; day++) {
    const before = city.fire;
    tick(city);
    if (city.fire && !before) fires++;
    expect(city.fire?.lots.length ?? 1).toBe(1);
  }
  expect(fires).toBeGreaterThan(5);
  expect(people(city)).toBeGreaterThan(had);
});
