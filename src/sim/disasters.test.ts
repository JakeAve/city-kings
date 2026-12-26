import { expect, test } from "vite-plus/test";
import { DISASTER_ODDS, DISASTER_PEOPLE, SIDES, TICKS_IN_STEP } from "../balance";
import { moveActors } from "./actors";
import {
  type ActorKind,
  at,
  burns,
  chance,
  type City,
  CIVIC_TILES,
  type Civic,
  dice,
  Ground,
  newCity,
  place,
  put,
  SIZE,
  Tile,
  xOf,
  yOf,
} from "./city";
import { DISASTERS, stepDisasters, strike } from "./disasters";

/** A full city on both sides of a river, with one of everything. */
function builtCity(seed: number): City {
  const city = newCity("Test", seed);
  const bend = (y: number) => 52 + Math.round(6 * Math.sin(y / 14));
  for (let i = 0; i < SIZE; i++)
    if (xOf(i) >= bend(yOf(i)) && xOf(i) < bend(yOf(i)) + 9) city.ground[i] = Ground.Water;
  const free = (x: number, y: number, side: number) => {
    for (let i = 0; i < side * side; i++) {
      const each = at(x + (i % side), y + Math.floor(i / side));
      if (city.tiles[each] !== Tile.Empty || city.ground[each] === Ground.Water) return false;
    }
    return true;
  };
  for (let i = 0; i < SIZE; i++) {
    const [x, y] = [xOf(i), yOf(i)];
    const water = city.ground[i] === Ground.Water;
    if (y % 14 === 0 && y !== 42) put(city, i, water && y % 28 ? Tile.Empty : Tile.Road);
    else if (y === 90) put(city, i, x % 14 === 0 ? Tile.RoadRail : Tile.Rail);
    else if (!water && x % 14 === 0) put(city, i, y % 5 === 2 ? Tile.RoadWire : Tile.Road);
    if (y > 90 && !water && x % 30 === 15) put(city, i, Tile.Rail);
  }
  for (const [n, civic] of (Object.keys(CIVIC_TILES) as Civic[]).entries()) {
    const at0 =
      civic === "seaport" ? at(bend(45) - 4, 43) : at((n % 3) * 14 + 1, (n >> 2) * 14 + 1);
    place(city, at0, CIVIC_TILES[civic], SIDES[civic]);
  }
  for (let y = 0; y < 97; y++)
    for (let x = 0; x < 117; x++) {
      const side = 1 + dice(city, 3);
      if (!free(x, y, side)) continue;
      if (chance(city, 0.1)) put(city, at(x, y), Tile.Trees);
      else place(city, at(x, y), (Tile.Homes + dice(city, 3)) as Tile, side, 0, 1 + dice(city, 4));
    }
  city.powered.fill(1);
  city.fields.pollution.data.fill(80, 1000, 1010);
  city.fields.traffic.data.fill(200, 400, 410);
  return city;
}

function run(city: City, ticks: number, each = () => {}) {
  for (let n = 0; n < ticks; n++) {
    city.tick++;
    moveActors(city);
    if (city.tick % TICKS_IN_STEP === 0) stepDisasters(city);
    each();
  }
}

/** Every tile belongs to one whole square plot of one kind of thing. */
function checkPlots(city: City) {
  for (let i = 0; i < SIZE; i++) {
    const first = city.plot[i]!;
    const [dx, dy] = [xOf(i) - xOf(first), yOf(i) - yOf(first)];
    const side = city.side[first]!;
    const whole =
      city.plot[first] === first &&
      dx >= 0 &&
      dy >= 0 &&
      dx < side &&
      dy < side &&
      city.tiles[i] === city.tiles[first];
    if (!whole) throw new Error(`Broken plot at ${xOf(i)}, ${yOf(i)}`);
    const wet = [Tile.Rubble, Tile.Fire, Tile.Flood, Tile.Radiation, Tile.Trees] as number[];
    if (city.ground[i] === Ground.Water && wet.includes(city.tiles[i]!))
      throw new Error(`${city.tiles[i]} on water at ${xOf(i)}, ${yOf(i)}`);
  }
}
const tilesOf = (city: City, tile: number) => city.tiles.filter((t) => t === tile).length;

test.for([...DISASTERS])("%s does harm, and leaves every plot whole", (disaster) => {
  for (let seed = 1; seed <= 2; seed++) {
    const city = builtCity(seed);
    city.disasters = false;
    checkPlots(city);
    const before = city.tiles.filter(burns).length;
    expect(strike(city, disaster)).toBe(true);
    expect(city.news[0]?.severity).toBe("danger");
    expect(city.news[0]?.at).toBeGreaterThanOrEqual(0);
    for (let n = 0; n < 60; n++) {
      run(city, 40);
      checkPlots(city);
    }
    expect(city.tiles.filter(burns).length).toBeLessThan(before);
    expect(city.actors.some((a) => a.kind === "monster")).toBe(false);
  }
});

test("a run repeats exactly", () => {
  const story = () => {
    const city = builtCity(5);
    city.difficulty = 2;
    for (const disaster of DISASTERS) {
      strike(city, disaster);
      run(city, 300);
    }
    return JSON.stringify([[...city.tiles], city.actors, city.dice, city.news]);
  };
  expect(story()).toBe(story());
});

test("fire cover puts fires out sooner", () => {
  const lost = (cover: number) => {
    let total = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const city = builtCity(seed);
      city.disasters = false;
      city.fields.fireCover.data.fill(cover);
      const before = city.tiles.filter(burns).length;
      strike(city, "fire");
      run(city, 16 * 150);
      total += before - city.tiles.filter(burns).length;
    }
    return total;
  };
  expect(lost(150)).toBeLessThan(lost(0) / 2);
});

test("fires start where no station covers, and not where one does", () => {
  const fires = (cover: number) => {
    const city = builtCity(4);
    city.people = DISASTER_PEOPLE;
    city.fields.fireCover.data.fill(cover);
    for (let n = 0; n < 150; n++) stepDisasters(city);
    return city.news.filter((n) => n.text.startsWith("Fire")).length;
  };
  expect(fires(0)).toBeGreaterThan(3);
  expect(fires(255)).toBeLessThan(3);
});

test("a flood dries, and radiation stays", () => {
  const city = builtCity(3);
  city.disasters = false;
  strike(city, "flood");
  strike(city, "meltdown");
  run(city, 16 * 30);
  expect(tilesOf(city, Tile.Flood)).toBeGreaterThan(5);
  const radiation = tilesOf(city, Tile.Radiation);
  run(city, 16 * 170);
  expect(tilesOf(city, Tile.Flood)).toBe(0);
  expect(tilesOf(city, Tile.Radiation)).toBeGreaterThan(radiation * 0.8);
});

test("disasters come about as often as they should, and never when they are off", () => {
  const city = builtCity(9);
  city.difficulty = 2;
  city.tiles.fill(Tile.Empty);
  city.plot.forEach((_, i) => put(city, i, Tile.Empty));
  let struck = 0;
  city.people = DISASTER_PEOPLE;
  // A fire station for the home, or it would burn more often.
  city.fields.fireCover.data.fill(255);
  const steps = 40 / DISASTER_ODDS[2];
  const once = () => {
    city.news = [];
    city.actors = [];
    // One home, always there to be hit.
    place(city, at(20, 20), Tile.Homes, 1, 0, 1);
    stepDisasters(city);
    if (city.news.length) struck++;
  };
  for (let n = 0; n < steps; n++) once();
  // 40 are due, but the monster (2 in 9) stays away from a clean city.
  expect(struck).toBeGreaterThan(18);
  expect(struck).toBeLessThan(45);
  const none = () => {
    struck = 0;
    for (let n = 0; n < steps / 4; n++) once();
    expect(struck).toBe(0);
  };
  city.people = DISASTER_PEOPLE - 1;
  none();
  city.people = DISASTER_PEOPLE;
  city.disasters = false;
  none();
});

test("vehicles come, move smoothly, stay where they belong, and go with their base", () => {
  const city = builtCity(2);
  city.disasters = false;
  const seen = new Set<ActorKind>();
  const fastest = 0.25;
  run(city, 6000, () => {
    for (const a of city.actors) {
      seen.add(a.kind);
      expect(Math.hypot(a.x - a.fromX, a.y - a.fromY)).toBeLessThan(fastest);
      const i = at(Math.floor(a.x), Math.floor(a.y));
      if (a.kind === "train") expect([Tile.Rail, Tile.RoadRail]).toContain(city.tiles[a.memo[0]!]);
      if (a.kind === "ship") expect(city.ground[i]).toBe(Ground.Water);
    }
  });
  expect([...seen].sort()).toEqual(["helicopter", "plane", "ship", "train"]);
  expect(city.news.some((n) => n.text.includes("jam"))).toBe(true);
  for (let i = 0; i < SIZE; i++)
    if (
      city.tiles[i]! >= Tile.Seaport ||
      city.tiles[i] === Tile.Rail ||
      city.tiles[i] === Tile.RoadRail
    )
      put(city, i, Tile.Empty);
  run(city, 1);
  expect(city.actors).toEqual([]);
});

test("a ship turns back at a bridge built since it set out", () => {
  const start = builtCity(2);
  start.disasters = false;
  const shipIn = (city: City) => city.actors.find((a) => a.kind === "ship");
  for (let t = 0; t < 6000 && !shipIn(start); t++) run(start, 1);
  // Its route is x, y pairs from the fifth number on.
  const { id, memo } = shipIn(start)!;
  for (const ahead of [1, 2, 3, 4, 9]) {
    const city = structuredClone(start);
    const bridge = at(Math.floor(memo[4 + 2 * ahead]!), Math.floor(memo[5 + 2 * ahead]!));
    put(city, bridge, Tile.Road);
    let longest = 0;
    run(city, 1500, () => {
      const ship = city.actors.find((a) => a.id === id);
      if (!ship) return;
      longest = city.tick;
      expect(Number.isFinite(ship.heading)).toBe(true);
      expect(at(Math.floor(ship.x), Math.floor(ship.y))).not.toBe(bridge);
    });
    expect(longest === city.tick).toBe(ahead > 2);
  }
});
