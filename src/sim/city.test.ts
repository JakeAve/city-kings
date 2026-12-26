import { expect, test } from "vite-plus/test";
import { at, Ground, newCity, place, plotTiles, roll, Tile, wreck } from "./city";

test("a building is one plot, and wrecking any of it takes it all", () => {
  const city = newCity("Test", 1);
  city.ground[at(5, 5)] = Ground.Water;
  place(city, at(4, 4), Tile.Police, 3);
  expect(plotTiles(city, at(6, 6))).toHaveLength(9);
  wreck(city, at(6, 6));
  expect(city.tiles[at(4, 4)]).toBe(Tile.Rubble);
  expect(city.tiles[at(5, 5)]).toBe(Tile.Empty);
  expect(plotTiles(city, at(6, 6))).toEqual([at(6, 6)]);
});

test("the same seed rolls the same dice", () => {
  const [a, b] = [newCity("A", 7), newCity("B", 7)];
  const rolls = (city: typeof a) => Array.from({ length: 50 }, () => roll(city));
  expect(rolls(a)).toEqual(rolls(b));
  expect(rolls(a).every((n) => n >= 0 && n < 1)).toBe(true);
});
