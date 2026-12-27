import { expect, test } from "vite-plus/test";
import { CLEARING_PRICE, HEIGHT, PRICES, WATER_PRICES, WIDTH } from "../balance";
import { build, planBuild, type Tool } from "./build";
import { at, type City, Ground, newCity, place, put, Tile } from "./city";

const make = () => ({ ...newCity("Test", 1), funds: 100_000 });
/** A river that runs down the map, from column 10 to 13. */
const river = (city = make()) => {
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 10; x <= 13; x++) city.ground[at(x, y)] = Ground.Water;
  return city;
};
type Spot = readonly [number, number];
const plan = (city: City, tool: Tool, from: Spot, to: Spot = from) =>
  planBuild(city, tool, at(...from), at(...to));
const drag = (city: City, tool: Tool, from: Spot, to: Spot = from) =>
  build(city, plan(city, tool, from, to));
const tile = (city: City, ...spot: Spot) => city.tiles[at(...spot)];

test("a road is an L, costs each new tile once, and planning changes nothing", () => {
  const city = make();
  const before = structuredClone(city);
  const road = plan(city, "road", [2, 2], [6, 4]);
  expect(road).toMatchObject({ cost: 7 * PRICES.road, problem: null });
  expect(city).toEqual(before);
  expect(build(city, road)).toBe(true);
  expect(city.funds).toBe(before.funds - road.cost);
  expect([tile(city, 6, 2), tile(city, 2, 4)]).toEqual([Tile.Road, Tile.Empty]);
  expect(plan(city, "road", [2, 2], [7, 2]).cost).toBe(PRICES.road);
  expect(plan(city, "road", [2, 2], [6, 4]).problem).toMatch(/already/);
});

test("lines cross straight, and not at a corner or along each other", () => {
  const city = make();
  drag(city, "road", [5, 0], [5, 10]);
  expect(drag(city, "rail", [3, 5], [7, 5])).toBe(true);
  expect(drag(city, "wire", [3, 7], [7, 7])).toBe(true);
  expect([tile(city, 5, 5), tile(city, 5, 7)]).toEqual([Tile.RoadRail, Tile.RoadWire]);
  expect(drag(city, "wire", [3, 5], [6, 5])).toBe(false);
  expect(drag(city, "rail", [5, 1], [5, 3])).toBe(false);
  expect(drag(city, "wire", [3, 5], [3, 5])).toBe(true);
  expect(drag(city, "wire", [5, 4], [5, 6])).toBe(false);
  expect(tile(city, 5, 4)).toBe(Tile.Road);
});

test("a bridge goes straight from land to land, in one drag or two", () => {
  const city = river();
  expect(plan(city, "road", [9, 5], [14, 5]).cost).toBe(2 * PRICES.road + 4 * WATER_PRICES.road);
  for (const [from, to] of [
    [
      [9, 5],
      [12, 5],
    ],
    [
      [11, 5],
      [11, 5],
    ],
    [
      [11, 0],
      [11, HEIGHT - 1],
    ],
  ] as const)
    expect(plan(city, "road", from, to).problem).toMatch(/reach land/);
  expect(drag(city, "road", [9, 5], [14, 5])).toBe(true);
  city.ground[at(11, 8)] = Ground.Land;
  expect(plan(city, "road", [11, 5], [11, 8]).problem).toMatch(/touch each other/);
  expect(drag(city, "road", [9, 6], [14, 6])).toBe(false);
  expect(drag(city, "rail", [11, 4], [11, 6])).toBe(false);
  expect(drag(city, "rail", [9, 6], [14, 6])).toBe(true);
  expect(drag(city, "bulldoze", [11, 5])).toBe(true);
  expect([tile(city, 11, 5), city.ground[at(11, 5)]]).toEqual([Tile.Empty, Ground.Water]);
  expect(drag(city, "road", [11, 5])).toBe(true);
});

test("a corner that would be on water goes the other way round", () => {
  const city = river();
  expect(drag(city, "road", [8, 2], [12, 2])).toBe(false);
  for (let y = 0; y < 6; y++) city.ground[at(14, y)] = Ground.Water;
  expect(drag(city, "road", [5, 8], [14, 6])).toBe(true);
  const other = river();
  for (let x = 10; x <= 13; x++) other.ground[at(x, 20)] = Ground.Land;
  expect(drag(other, "road", [5, 14], [12, 20])).toBe(true);
  expect(tile(other, 5, 20)).toBe(Tile.Road);
});

test("zones fill the clear land in a rectangle", () => {
  const city = river();
  drag(city, "road", [8, 0], [8, 9]);
  put(city, at(7, 1), Tile.Trees);
  put(city, at(7, 2), Tile.Radiation);
  const homes = plan(city, "homes", [11, 3], [7, 0]);
  expect(homes.tiles).toHaveLength(7);
  expect(homes.cost).toBe(7 * PRICES.homes + CLEARING_PRICE);
  city.autoBulldoze = false;
  expect(plan(city, "homes", [7, 0], [11, 3]).tiles).toHaveLength(6);
  city.autoBulldoze = true;
  expect(build(city, homes)).toBe(true);
  expect([tile(city, 7, 1), tile(city, 7, 2), tile(city, 8, 1)]).toEqual([
    Tile.Homes,
    Tile.Radiation,
    Tile.Road,
  ]);
  expect(drag(city, "shops", [7, 0])).toBe(false);
});

test("buildings need dry, clear land, and a seaport needs a shore", () => {
  const city = river();
  put(city, at(5, 5), Tile.Trees);
  const police = plan(city, "police", [6, 6]);
  expect(police).toMatchObject({ cost: PRICES.police + CLEARING_PRICE, problem: null });
  expect(police.tiles[0]).toBe(at(5, 5));
  expect(build(city, police)).toBe(true);
  expect(drag(city, "fire", [7, 8])).toBe(false);
  expect(drag(city, "fire", [9, 20])).toBe(false);
  expect(plan(city, "seaport", [40, 20]).problem).toMatch(/touch water/);
  expect(drag(city, "seaport", [7, 20])).toBe(true);
  expect(city.look[at(6, 19)]! % 4).toBe(3);
  expect(drag(city, "seaport", [15, 20])).toBe(true);
  expect(city.look[at(14, 19)]! % 4).toBe(1);
  expect(plan(city, "airport", [WIDTH - 1, HEIGHT - 1])).toMatchObject({ problem: null });
  city.autoBulldoze = false;
  put(city, at(40, 40), Tile.Trees);
  expect(plan(city, "park", [40, 40]).problem).toMatch(/Trees/);
});

test("the bulldozer takes whole plots to rubble, and rubble, lots and roads to bare land", () => {
  const city = make();
  drag(city, "police", [5, 5]);
  place(city, at(8, 4), Tile.Homes, 2, 0, 4);
  drag(city, "homes", [8, 6]);
  drag(city, "road", [8, 7]);
  const clear = plan(city, "bulldoze", [6, 5], [8, 7]);
  expect(clear.tiles).toHaveLength(9 + 4 + 2);
  expect(clear.cost).toBe(4 * PRICES.bulldoze);
  expect(build(city, clear)).toBe(true);
  expect([tile(city, 4, 4), tile(city, 9, 4)]).toEqual([Tile.Rubble, Tile.Rubble]);
  expect([tile(city, 8, 6), tile(city, 8, 7)]).toEqual([Tile.Empty, Tile.Empty]);
  drag(city, "bulldoze", [4, 4]);
  expect(tile(city, 4, 4)).toBe(Tile.Empty);
  put(city, at(4, 4), Tile.Radiation);
  expect(plan(city, "bulldoze", [4, 4]).problem).toMatch(/Radiation/);
});

test("nothing is built for more than the city has, or from a plan that no longer holds", () => {
  const city = make();
  const road = plan(city, "road", [0, 0], [9, 0]);
  city.funds = road.cost - 1;
  expect(build(city, road)).toBe(false);
  expect(plan(city, "road", [0, 0], [9, 0]).problem).toBe("This costs $100, and the city has $99.");
  city.funds = road.cost;
  put(city, at(4, 0), Tile.Radiation);
  expect(build(city, road)).toBe(false);
  put(city, at(4, 0), Tile.Empty);
  expect(build(city, road)).toBe(true);
  expect(city.funds).toBe(0);
});
