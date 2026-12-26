import { expect, test } from "vite-plus/test";
import { project } from "../art/paint";
import { HEIGHT, WIDTH } from "../balance";
import { at, newCity, place, put, SIZE, Tile } from "../sim/city";
import { lookOf, originOf, placeAt, tileAt, unproject } from "./camera";
import { EAST_WEST, NORTH_SOUTH, railJoins, roadJoins, wireJoins } from "./net";
import { orderPlots, quarterOf } from "./order";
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
