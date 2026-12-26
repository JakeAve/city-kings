// Cars, for show: how many follows the traffic, and they go wherever the road takes them. The city knows nothing of them.

import { WIDTH } from "../balance";
import { type City, readField } from "../sim/city";
import type { Rect } from "./camera";
import { beside, joined, roadJoins, WAYS } from "./net";
import { CARS } from "./props";
import type { Town } from "./town";

export type Car = {
  tile: number;
  /** The side of the tile it came in by, and the side it leaves by. */
  from: number;
  to: number;
  /** How far through the tile it is, 0 to 1. */
  part: number;
  paint: number;
};

const LANE = 0.17;
const MOST = 1100;
/** Cars on a tile with the heaviest traffic. */
const CROWD = 1.7;
/** Tiles a second on an empty road, and how much of that is lost in the heaviest traffic. */
const SPEED = 1.15;
const JAM = 0.75;
/** Places looked at for new cars each frame. */
const TRIES = 80;

/** Where a car is in its tile and which way it faces, driving on the right. */
export function along(
  from: number,
  to: number,
  t: number,
): [x: number, y: number, heading: number] {
  const [fx, fy] = WAYS[from]!;
  const [tx, ty] = WAYS[to]!;
  // It drives in away from the side it came by, and its right hand is a quarter turn clockwise of that.
  const [rightX, rightY] = [fy * LANE, -fx * LANE];
  if (from === to) {
    const [a, b] = [Math.sin(Math.PI * t), Math.cos(Math.PI * t)];
    const x = 0.5 + fx * (0.5 - 0.45 * a) + rightX * b;
    const y = 0.5 + fy * (0.5 - 0.45 * a) + rightY * b;
    const [dx, dy] = [-fx * 0.45 * b - rightX * a, -fy * 0.45 * b - rightY * a];
    return [x, y, Math.atan2(dy, dx)];
  }
  const [outX, outY] = [-ty * LANE, tx * LANE];
  const [ax, ay] = [0.5 + fx / 2 + rightX, 0.5 + fy / 2 + rightY];
  const [bx, by] = [0.5 + tx / 2 + outX, 0.5 + ty / 2 + outY];
  if ((from + 2) % 4 === to) return [ax + (bx - ax) * t, ay + (by - ay) * t, Math.atan2(ty, tx)];
  const [mx, my] = [0.5 + rightX + outX, 0.5 + rightY + outY];
  const s = 1 - t;
  return [
    s * s * ax + 2 * s * t * mx + t * t * bx,
    s * s * ay + 2 * s * t * my + t * t * by,
    Math.atan2(s * (my - ay) + t * (by - my), s * (mx - ax) + t * (bx - mx)),
  ];
}

export class Traffic {
  cars: Car[] = [];
  private readonly count = new Uint8Array(1 << 14);

  reset() {
    this.cars = [];
    this.count.fill(0);
  }

  /** Takes away the cars whose road is gone. */
  trim(city: City) {
    this.cars = this.cars.filter((car) => roadJoins(city, car.tile) > 0);
  }

  /** Moves everything on by `seconds`, and keeps the part of the map in `area` as busy as it should be. */
  move(town: Town, area: Rect, seconds: number) {
    const city = town.city!;
    const { count } = this;
    const busy = (i: number) =>
      readField(city.fields.traffic, i % WIDTH, Math.floor(i / WIDTH)) / 255;
    const inView = (i: number) => {
      const [x, y] = [i % WIDTH, Math.floor(i / WIDTH)];
      return x >= area.x0 - 2 && x <= area.x1 + 1 && y >= area.y0 - 2 && y <= area.y1 + 1;
    };
    const exit = (tile: number, from: number) => {
      const mask = roadJoins(city, tile);
      const ways = [0, 1, 2, 3].filter((way) => way !== from && joined(mask, way));
      const ahead = (from + 2) % 4;
      if (ways.includes(ahead) && Math.random() < 0.65) return ahead;
      return ways[Math.floor(Math.random() * ways.length)] ?? from;
    };

    count.fill(0);
    for (const car of this.cars) count[car.tile]!++;
    this.cars = this.cars.filter((car) => {
      const load = busy(car.tile);
      car.part += seconds * SPEED * (1 - JAM * load);
      if (car.part < 1) return true;
      const next = beside(car.tile, car.to);
      if (next < 0 || !joined(roadJoins(city, next), (car.to + 2) % 4) || !inView(next))
        return false;
      // Where there are too many for the traffic, some have arrived.
      if (count[next]! > busy(next) * CROWD + 0.6 && Math.random() < 0.5) return false;
      const from = (car.to + 2) % 4;
      Object.assign(car, { tile: next, from, to: exit(next, from), part: car.part - 1 });
      return true;
    });

    const { roads } = town;
    const tries = this.cars.length ? TRIES : roads.length;
    for (let n = 0; n < tries && roads.length && this.cars.length < MOST; n++) {
      const tile = roads[Math.floor(Math.random() * roads.length)]!;
      const want = busy(tile) * CROWD;
      if (!inView(tile) || Math.random() > want - count[tile]!) continue;
      const ways = [0, 1, 2, 3].filter((way) => joined(roadJoins(city, tile), way));
      if (!ways.length) continue;
      const from = ways[Math.floor(Math.random() * ways.length)]!;
      this.cars.push({
        tile,
        from,
        to: exit(tile, from),
        part: Math.random(),
        paint: Math.floor(Math.random() * CARS.length),
      });
      count[tile]!++;
    }
  }
}
