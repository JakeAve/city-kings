import { expect, test } from "vite-plus/test";
import { HEIGHT, LAND, WIDTH } from "../balance";
import { at, Ground, newCity, SIZE, Tile } from "./city";
import { makeLand } from "./terrain";

test("the same seed gives the same land, whatever was there or rolled before", () => {
  const [a, b, other] = [newCity("A", 5), newCity("B", 5), newCity("C", 6)];
  makeLand(a);
  b.ground.fill(Ground.Water);
  b.tiles.fill(Tile.Road);
  b.dice = 99;
  for (const city of [b, other]) makeLand(city);
  expect([b.ground, b.tiles, b.look]).toEqual([a.ground, a.tiles, a.look]);
  expect(other.ground).not.toEqual(a.ground);
  expect(b.dice).toBe(99);
});

test("every map has water and trees, and enough land in one piece", () => {
  for (let seed = 0; seed < 60; seed++) {
    const city = newCity("Test", seed * 7919);
    makeLand(city);
    const seen = new Set<number>();
    let biggest = 0;
    for (let i = 0; i < SIZE; i++) {
      if (city.ground[i] === Ground.Water && city.tiles[i] !== Tile.Empty)
        throw new Error(`${city.tiles[i]} on water`);
      if (seen.has(i) || city.ground[i] === Ground.Water) continue;
      const patch = [i];
      seen.add(i);
      for (const each of patch)
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const [x, y] = [(each % WIDTH) + dx, Math.floor(each / WIDTH) + dy];
          const next = at(x, y);
          if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT || seen.has(next)) continue;
          if (city.ground[next] === Ground.Water) continue;
          seen.add(next);
          patch.push(next);
        }
      biggest = Math.max(biggest, patch.length);
    }
    expect(biggest).toBeGreaterThanOrEqual(LAND.leastPiece * SIZE);
    expect(seen.size).toBeLessThan(SIZE);
    expect(city.tiles.includes(Tile.Trees)).toBe(true);
  }
});
