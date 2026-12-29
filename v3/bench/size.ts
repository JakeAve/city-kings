// How long a week takes on maps of several sizes, full of copies of the metro city, and how much memory it needs.
//   npx vpx v3/bench/size.ts [120x100,256x256,512x512,1024x1024] [weeks=60]

// @ts-expect-error The repo has no types for Node, which only scripts need.
import process from "node:process";
import {
  act,
  type Action,
  type City,
  MAP,
  type MapSize,
  newCity,
  pack,
  placesOf,
  report,
  RULES,
  step,
  streams,
  useMap,
} from "../src/sim/index";
import { CITIES } from "./cities";
import { Pen } from "./pen";
import { QUICK } from "./quick";

/** The metro city again and again, joined by four avenues for each copy. What crosses the edge of the map is cut off. */
export function wide(size: MapSize, seed = 1): City {
  const [across, down] = [114, 98];
  /** A smaller piece of a copy than this isn't worth starting. */
  const least = 20;
  const { draw } = CITIES.find(({ id }) => id === "metro")!;
  useMap(MAP);
  const plan = new Pen();
  draw(plan);
  const water = [...plan.nature.keys()].filter((i) => plan.nature[i]);
  const own = plan.actions();
  const { width, height } = size;
  const actions: Action[] = [];
  const wet: number[] = [];
  const isIn = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  for (let y = 0; y < height - least; y += down)
    for (let x = 0; x < width - least; x += across) {
      for (const i of water) {
        const [a, b] = [x + (i % MAP.width), y + Math.floor(i / MAP.width)];
        // The last rows are only below the copy.
        if (isIn(a, b) && i / MAP.width < down) wet.push(b * width + a);
      }
      for (const action of own) {
        if (!("from" in action || "at" in action)) continue;
        const move = ([a, b]: readonly [number, number]) => [a + x, b + y] as const;
        if ("at" in action) actions.push({ ...action, at: move(action.at) } as Action);
        else if ("to" in action) {
          const [from, to] = [move(action.from), move(action.to)];
          if (!isIn(...from)) continue;
          const last = [Math.min(to[0], width - 1), Math.min(to[1], height - 1)] as const;
          actions.push({ ...action, from, to: last } as Action);
        }
      }
      const road = (from: readonly [number, number], to: readonly [number, number]) => {
        if (isIn(...from) && isIn(...to)) actions.push({ do: "road", kind: "avenue", from, to });
      };
      for (const n of [15, 71]) road([x + 113, y + n], [x + across + 8, y + n]);
      for (const n of [22, 106]) road([x + n, y + 92], [x + n, y + down + 1]);
    }
  const rules = { ...QUICK, money: { tax: 9 } };
  const city = newCity({ name: "Wide", seed, map: wet, size, funds: 1e9, rules });
  act(city, { do: "fare", dollars: RULES.money.fare });
  // A building that the edge cuts off is refused, and so is what stood on it.
  let refused = 0;
  for (const action of actions) if (!act(city, action).ok) refused++;
  if (refused) console.log(`${refused} of ${actions.length} actions were refused`);
  return city;
}

/**
 * A map full of mirrored copies of a grown city, so that the streets of each meet at the edges. Setting the tiles takes
 * a second, where playing the actions of a full map takes most of an hour.
 */
export function mirrored(from: City, size: MapSize): City {
  const rules = { money: { tax: 9 } };
  const city = newCity({ name: "Wide", seed: 1, map: "empty", size, funds: 1e9, rules });
  city.fare = from.fare;
  const [across, down] = [from.width, from.height];
  const flip = (n: number, side: number) =>
    Math.floor(n / side) % 2 ? side - 1 - (n % side) : n % side;
  const names = Object.keys(from).filter((name) => ArrayBuffer.isView(from[name as keyof City]));
  for (let y = 0; y < size.height; y++)
    for (let x = 0; x < size.width; x++) {
      const at = flip(y, down) * across + flip(x, across);
      for (const name of names as ("use" | "value")[])
        city[name][y * size.width + x] = from[name][at]!;
    }
  // What stands on part of a building that the edge cuts off is left as it is.
  for (let top = 0; top < size.height; top += down)
    for (let left = 0; left < size.width; left += across)
      for (const building of from.buildings) {
        const { size: wide } = RULES.buildings[building.type];
        const place = (n: number, start: number, side: number) =>
          start + ((start / side) % 2 ? side - n - wide : n);
        const [x, y] = [place(building.x, left, across), place(building.y, top, down)];
        if (x + wide <= size.width && y + wide <= size.height)
          city.buildings.push({ ...building, x, y });
      }
  return city;
}

const node = process as {
  argv: string[];
  memoryUsage: () => { heapUsed: number; arrayBuffers: number };
};
if (node.argv[1]?.endsWith("size.ts")) {
  const [sizes = "120x100,256x256,512x512,1024x1024", weeks = "weeks=60"] = node.argv.slice(2);
  /** The largest map that is played, action by action. Larger ones are copies of it. */
  const played = 256;
  for (const text of sizes.split(",")) {
    const [width, height] = text.split("x").map(Number) as [number, number];
    const city = wide({ width: Math.min(width, played), height: Math.min(height, played) });
    const isCopied = width > played || height > played;
    // In a map of copies the roads of most of them don't leave the map, so they have to live without jobs from beyond it.
    const none = { dirt: 0, unpainted: 0, road: 0, avenue: 0, highway: 0 };
    if (isCopied)
      act(city, { do: "rules", changes: { ...city.rules, roads: { jobsBeyond: none } } });
    // A big city does in 8 weeks what a small one does in each.
    const [grown, measured] = [Number(weeks.split("=")[1]), 24];
    for (let week = 0; week < grown; week++) step(city);
    const full = isCopied ? mirrored(city, { width, height }) : city;
    measure(text, full, measured);
  }
}
function measure(text: string, city: City, measured: number) {
  {
    // The bench grows three times as fast as a game, and a week costs more while much changes.
    act(city, { do: "rules", changes: {} });
    for (let week = 0; week < measured; week++) step(city);
    const before = { ...streams };
    const times = Array.from({ length: measured }, () => {
      const start = performance.now();
      step(city);
      return performance.now() - start;
    });
    const ms = times.reduce((a, b) => a + b) / measured;
    const [calls, rounds] = (["calls", "rounds"] as const).map((name) =>
      ((streams[name] - before[name]) / measured).toFixed(1),
    );
    const { all, streamed } = placesOf(city);
    const from = performance.now();
    const at = freeTile(city);
    act(city, { do: "road", kind: "road", from: at, to: at });
    step(city);
    const road = performance.now() - from - times[0]!;
    const { people } = report(city);
    const { heapUsed, arrayBuffers } = node.memoryUsage();
    const file = pack(city).length / 1e6;
    const mb = (heapUsed + arrayBuffers) / 1e6;
    console.log(
      `${text}: ${people.toLocaleString("en-US")} people, ${ms.toFixed(0)} ms a week and ${Math.max(...times).toFixed(0)} at most, ${road.toFixed(0)} ms more after a road, ${mb.toFixed(0)} MB, file ${file.toFixed(1)} MB`,
    );
    console.log(
      `  level ${city.counting}: ${all} places, people stream over ${streamed}, ${calls} times a week in ${rounds} rounds`,
    );
  }
}
/** An empty tile near the middle, to build a road on. */
function freeTile(city: City): [number, number] {
  const [x, y] = [city.width >> 1, city.height >> 1];
  for (let far = 0; ; far++)
    for (let i = 0; i < city.width; i++)
      if (
        !city.use[(y + far) * city.width + i] &&
        !city.ground[(y + far) * city.width + i] &&
        i >= x
      )
        return [i, y + far];
}
