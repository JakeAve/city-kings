import { expect, test } from "vite-plus/test";
import { project } from "../art/paint";
import { HEIGHT, WIDTH } from "../balance";
import { at, newCity, place, put, SIZE, Tile } from "../sim/city";
import { lookOf, originOf, placeAt, tileAt, unproject } from "./camera";
import { Traffic } from "./cars";
import { EAST_WEST, NORTH_SOUTH, railJoins, roadJoins, wireJoins } from "./net";
import { orderPlots, quarterOf } from "./order";
import { LAMPS } from "./props";
import { Sprites } from "./sprites";
import { isHidden, pickAt, type Stage } from "./stage";
import { Town } from "./town";

const size = { width: 1440, height: 900, density: 2 };

test("the pointer finds the place that is drawn there, from any side", () => {
  for (const yaw of [0, 0.7, Math.PI / 2, 2.4, Math.PI, -1.1])
    for (const pitch of [0.35, 0.8, Math.PI / 2]) {
      const view = { x: 40.3, y: 61.8, zoom: 37, yaw, pitch };
      const look = lookOf(view, size.density, "day");
      const [px, py] = project(look, 44.2, 58.9);
      expect(unproject(look, px, py)[0]).toBeCloseTo(44.2);
      const [left, top] = originOf(look, view, size);
      const spot = [(px + left) / size.density, (py + top) / size.density] as const;
      expect(placeAt(view, size, ...spot).y).toBeCloseTo(58.9);
      expect(tileAt(view, size, ...spot)).toBe(at(44, 58));
    }
  expect(tileAt({ x: 0, y: 0, zoom: 20, yaw: 0, pitch: 1 }, size, 0, 0)).toBeNull();
});

test("the order of mixed plots is right from every side", () => {
  const city = newCity("Test", 1);
  let seed = 5;
  const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  for (let tries = 0; tries < 900; tries++) {
    const side = 1 + random(6);
    const [x, y] = [random(WIDTH - side + 1), random(HEIGHT - side + 1)];
    let free = true;
    for (let dy = 0; dy < side; dy++)
      for (let dx = 0; dx < side; dx++) free &&= !city.tiles[at(x + dx, y + dy)];
    if (free) place(city, at(x, y), Tile.Homes, side);
  }
  for (const yaw of [0.6, 2.2, -0.6, -2.2]) {
    const order = orderPlots(city.plot, city.side, quarterOf(yaw));
    expect(order.length).toBe(new Set(city.plot).size);
    const [towardX, towardY] = [Math.sign(Math.sin(yaw)), Math.sign(Math.cos(yaw))];
    // Compared with every pair: one is behind if it is nowhere further toward the viewer.
    const boxes = Array.from(order, (p) => {
      const [x, y, n] = [(p % WIDTH) * towardX, Math.floor(p / WIDTH) * towardY, city.side[p]!];
      return [Math.min(x, x + n * towardX), Math.min(y, y + n * towardY), n] as const;
    });
    let wrong = 0;
    for (let a = 0; a < boxes.length; a++)
      for (let b = a + 1; b < boxes.length; b++) {
        const [first, next] = [boxes[a]!, boxes[b]!];
        // `next` is drawn later, so it must not be behind `first`: left of or above it, and overlapping the other way or both.
        const x = next[0] + next[2] <= first[0];
        const y = next[1] + next[2] <= first[1];
        const besideX = next[0] < first[0] + first[2];
        const besideY = next[1] < first[1] + first[2];
        if ((x && besideY) || (y && besideX)) {
          // Only a real line of sight counts, so check the ones that could hide each other.
          if (sees(next, first, Math.abs(Math.tan(yaw)))) wrong++;
        }
      }
    expect(wrong).toBe(0);
  }
});

/** Whether a line toward the viewer (1 across for each 1 / slope down) can go from one square into the other. */
function sees(
  [ax, ay, an]: readonly [number, number, number],
  [bx, by, bn]: readonly [number, number, number],
  slope: number,
): boolean {
  // Slide both along the line of sight onto one axis, and see whether they overlap.
  const span = (x: number, y: number, n: number) =>
    [x - (y + n) * slope, x + n - y * slope] as const;
  const [a, b] = [span(ax, ay, an), span(bx, by, bn)];
  return a[0] < b[1] - 1e-9 && b[0] < a[1] - 1e-9;
}

test("crossings carry each line straight over the other", () => {
  const city = newCity("Test", 1);
  for (let x = 2; x < 12; x++) put(city, at(x, 5), Tile.Rail);
  // Two roads side by side over the same rail, and a wire over one of them.
  for (const x of [6, 7])
    for (let y = 2; y < 10; y++) put(city, at(x, y), y === 5 ? Tile.RoadRail : Tile.Road);
  for (let x = 2; x < 12; x++) if (x !== 6 && x !== 7) put(city, at(x, 8), Tile.Wire);
  put(city, at(6, 8), Tile.RoadWire);
  for (const x of [6, 7]) {
    expect(roadJoins(city, at(x, 5))).toBe(NORTH_SOUTH);
    expect(railJoins(city, at(x, 5))).toBe(EAST_WEST);
  }
  expect(railJoins(city, at(5, 5))).toBe(EAST_WEST);
  expect(roadJoins(city, at(6, 2))).toBe(0b0110);
  expect(wireJoins(city, at(6, 8))).toBe(EAST_WEST);
  expect(wireJoins(city, at(5, 8))).toBe(EAST_WEST);
  expect(city.plot.length).toBe(SIZE);
});

test("a plot that only changes its size is drawn again", () => {
  const city = newCity("Test", 1);
  const i = at(5, 5);
  put(city, i, Tile.Homes);
  city.level[i] = 4;
  const town = new Town();
  town.sync(city);
  expect(town.sync(city)).toEqual([]);
  city.side[i] = 3;
  town.sync(city);
  expect(town.pieces[i]!.model.side).toBe(3);
});

test("a big plot that fills up gets higher on all of its tiles", () => {
  const city = newCity("Test", 1);
  const [first, last] = [at(5, 5), at(7, 7)];
  place(city, first, Tile.Homes, 3);
  const town = new Town();
  town.sync(city);
  city.level[first] = 4;
  town.sync(city);
  expect(town.heights[first]).toBeGreaterThan(1);
  expect(town.heights[last]).toBe(town.heights[first]);
});

test("a building goes dark when its power does", () => {
  const city = newCity("Test", 1);
  const i = at(5, 5);
  put(city, i, Tile.Police);
  city.powered[i] = 1;
  const town = new Town();
  town.sync(city);
  expect(town.glowing).toEqual([i]);
  city.powered[i] = 0;
  town.sync(city);
  expect(town.glowing).toEqual([]);
  expect(town.pieces[i]!.model.pools).toEqual([]);
});

test("looking at things finds what is seen there: a roof, a lawn, or the road behind a lawn", () => {
  const city = newCity("Test", 1);
  const [hospital, tower] = [at(50, 50), at(56, 51)];
  place(city, hospital, Tile.Hospital, 3);
  place(city, tower, Tile.Homes, 1, 40, 4);
  const roads: number[] = [];
  for (let y = 46; y < 58; y++)
    for (let x = 46; x < 60; x++) {
      if (city.tiles[at(x, y)]) continue;
      put(city, at(x, y), Tile.Road);
      roads.push(at(x, y));
    }
  const town = new Town();
  town.sync(city);

  // The roof of the tower is drawn over tiles behind it.
  const high = town.heightAt(56.6875, 51.6875);
  expect(high).toBeGreaterThan(1);
  // Some of a hospital's plot is lawn.
  const spots = Array.from({ length: 144 }, (_, n) => [
    50 + (n % 12) / 4 + 0.1,
    50.1 + Math.floor(n / 12) / 4,
  ]);
  const heights = spots.map(([x, y]) => town.heightAt(x!, y!));
  expect(Math.min(...heights)).toBeLessThan(0.1);
  expect(Math.max(...heights)).toBeCloseTo(town.heights[hospital]!, 1);

  let clear = 0;
  let wrong = 0;
  for (let yaw = 0.2; yaw < 6.4; yaw += 0.5) {
    const view = { x: 53, y: 52, zoom: 60, yaw, pitch: 0.62 };
    const look = lookOf(view, size.density, "day");
    const [left, top] = originOf(look, view, size);
    const pick = (x: number, y: number, z: number) => {
      const [px, py] = project(look, x, y, z);
      return pickAt(town, view, size, (px + left) / size.density, (py + top) / size.density);
    };
    expect(pick(56.6875, 51.6875, high - 0.01)).toBe(tower);
    for (const i of roads) {
      const [x, y] = [(i % WIDTH) + 0.5, Math.floor(i / WIDTH) + 0.5];
      if (isHidden({ town, look } as Stage, x, y, 0)) continue;
      clear++;
      if (pick(x, y, 0) !== i) wrong++;
    }
  }
  expect(clear).toBeGreaterThan(1500);
  expect(wrong / clear).toBeLessThan(0.02);

  // The city can change after the last picture of it.
  for (let y = 50; y < 53; y++) for (let x = 50; x < 53; x++) city.plot[at(x, y)] = at(x, y);
  const view = { x: 51.5, y: 51.5, zoom: 60, yaw: 0.785, pitch: 0.62 };
  for (let x = 600; x < 840; x += 8) expect(pickAt(town, view, size, x / 2, 225)).not.toBeNull();
});

test("cars go with their road, also while the city is paused", () => {
  const city = newCity("Test", 1);
  for (let x = 5; x < 9; x++) put(city, at(x, 5), Tile.Road);
  const traffic = new Traffic();
  traffic.cars = [6, 7].map((x) => ({ tile: at(x, 5), from: 3, to: 1, part: 0.5, paint: 0 }));
  put(city, at(6, 5), Tile.Empty);
  traffic.trim(city);
  expect(traffic.cars.map((car) => car.tile)).toEqual([at(7, 5)]);
});

test("a big park has only some of its lanterns on, and always the first", () => {
  const city = newCity("Test", 1);
  for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) place(city, at(x, y), Tile.Park, 1);
  city.powered.fill(1);
  const town = new Town();
  town.sync(city);
  expect(town.glowing[0]).toBe(at(5, 5));
  expect(town.glowing.length).toBeLessThan(35);
  // What is left behind is a park of its own.
  const dark = at(7, 5);
  expect(town.glowing).not.toContain(dark);
  put(city, at(6, 5), Tile.Empty);
  town.sync(city);
  expect(town.glowing).toContain(dark);
});

test("a lamp too small to see from further away turns up when the view comes near", () => {
  const sprites = new Sprites(1e6);
  const look = { yaw: 0.7, pitch: 0.6, scale: 99, time: "day" } as const;
  sprites.aim({ ...look, band: "mid" });
  expect(sprites.find(LAMPS[0]!, "body").width).toBe(0);
  sprites.aim({ ...look, scale: 101, band: "near" });
  const sprite = sprites.find(LAMPS[0]!, "body");
  expect(sprite.width).toBeGreaterThan(0);
  expect(sprites.isFresh(sprite)).toBe(false);
});
