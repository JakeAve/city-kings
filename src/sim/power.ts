import { PLANT_POWER, WIDTH } from "../balance";
import type { City } from "./city";
import { conducts, isBuilding, plotTiles, SIZE, Tile } from "./city";

const queue = new Uint16Array(SIZE);

/** Spreads power out from the plants, nearest first, until it is used up. The rest stay dark. */
export function spreadPower(city: City) {
  const { tiles, powered, power } = city;
  powered.fill(0);
  let [made, used, end] = [0, 0, 0];
  const reach = (i: number) => {
    if (powered[i] || !conducts(tiles[i]!)) return;
    for (const each of city.side[city.plot[i]!] === 1 ? [i] : plotTiles(city, i)) {
      powered[each] = 1;
      queue[end++] = each;
      used++;
    }
  };
  for (let i = 0; i < SIZE; i++) {
    if (city.plot[i] !== i) continue;
    if (tiles[i] === Tile.Coal) made += PLANT_POWER.coal;
    else if (tiles[i] === Tile.Nuclear) made += PLANT_POWER.nuclear;
    else continue;
    reach(i);
  }
  for (let next = 0; next < end && used < made; next++) {
    const i = queue[next]!;
    const x = i % WIDTH;
    if (x > 0) reach(i - 1);
    if (x < WIDTH - 1) reach(i + 1);
    if (i >= WIDTH) reach(i - WIDTH);
    if (i < SIZE - WIDTH) reach(i + WIDTH);
  }
  let unpowered = 0;
  for (let i = 0; i < SIZE; i++) if (!powered[i] && isBuilding(tiles[i]!)) unpowered++;
  power.made = made;
  power.used = used;
  power.unpowered = unpowered;
}

/**
 * Where the power line is broken: the middle of the shortest gap between the power and the biggest group of buildings that it
 * doesn't reach. Undefined if there is no such place. Only right while the plants make enough.
 */
export function findBreak(city: City): number | undefined {
  const { tiles, powered } = city;
  // The dark tiles that hang together, by number, and how many of each group are buildings.
  const group = new Uint16Array(SIZE);
  const sizes = [0];
  const around = (i: number, visit: (next: number) => void) => {
    const x = i % WIDTH;
    if (x > 0) visit(i - 1);
    if (x < WIDTH - 1) visit(i + 1);
    if (i >= WIDTH) visit(i - WIDTH);
    if (i < SIZE - WIDTH) visit(i + WIDTH);
  };
  for (let first = 0; first < SIZE; first++) {
    if (group[first] || powered[first] || !conducts(tiles[first]!)) continue;
    const n = sizes.push(0) - 1;
    const found = [first];
    group[first] = n;
    for (const i of found) {
      if (isBuilding(tiles[i]!)) sizes[n]!++;
      around(i, (next) => {
        if (group[next] || powered[next] || !conducts(tiles[next]!)) return;
        group[next] = n;
        found.push(next);
      });
    }
  }
  const biggest = sizes.indexOf(Math.max(...sizes));
  if (!biggest) return;
  // Outward from the power, one tile at a time, until it gets there.
  const from = new Int32Array(SIZE).fill(-1);
  const reached: number[] = [];
  powered.forEach((on, i) => {
    if (!on) return;
    from[i] = i;
    reached.push(i);
  });
  for (const i of reached) {
    if (group[i] === biggest) {
      const gap: number[] = [];
      for (let back = from[i]!; !powered[back]; back = from[back]!) gap.push(back);
      return gap[gap.length >> 1];
    }
    around(i, (next) => {
      if (from[next] !== -1) return;
      from[next] = i;
      reached.push(next);
    });
  }
  return;
}
