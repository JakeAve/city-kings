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
