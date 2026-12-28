import type { Rules } from "../balance";
import { type Building, type City, HEIGHT, SIZE, tileAt, Use, WIDTH } from "./city";
import { sizeOf } from "./trips";
import type { Layout } from "./world";

export interface Station {
  building: Building;
  reach: number;
  serves: number;
  /** Who lives in its reach. With more than it serves, its cover thins. */
  people: number;
}
/** From 0 to 1 on each tile. */
export interface Cover {
  police: Float32Array;
  fire: Float32Array;
  stations: Station[];
}

export function coverOf(city: City, rules: Rules, layout: Layout): Cover {
  const cover: Cover = {
    police: new Float32Array(SIZE),
    fire: new Float32Array(SIZE),
    stations: [],
  };
  const people = new Float32Array(SIZE);
  for (const i of layout.streets.inRows)
    if (city.use[i] === Use.Homes) people[i] = sizeOf(city, rules, i);

  for (const building of city.buildings) {
    if (!(building.type in rules.cover)) continue;
    const type = building.type as keyof Rules["cover"];
    const { reach, serves } = rules.cover[type];
    const half = (rules.buildings[type].size - 1) / 2;
    const [x, y] = [building.x + half, building.y + half];
    const tiles: number[] = [];
    let living = 0;
    for (let b = Math.max(0, Math.ceil(y - reach)); b <= Math.min(HEIGHT - 1, y + reach); b++)
      for (let a = Math.max(0, Math.ceil(x - reach)); a <= Math.min(WIDTH - 1, x + reach); a++)
        if ((a - x) ** 2 + (b - y) ** 2 <= reach ** 2) {
          tiles.push(tileAt(a, b));
          living += people[tileAt(a, b)]!;
        }
    const field = type.startsWith("police") ? cover.police : cover.fire;
    const share = Math.min(1, serves / Math.max(1, living));
    for (const i of tiles) field[i] = Math.min(1, field[i]! + share);
    cover.stations.push({ building, reach, serves, people: living });
  }
  return cover;
}
