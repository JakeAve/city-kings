// How long a week takes on maps of several sizes, full of copies of the metro city, and how much memory it needs.
//   npx vpx v3/bench/size.ts [120x100,256x256,384x384] [weeks=60]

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
  report,
  RULES,
  step,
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

const node = process as {
  argv: string[];
  memoryUsage: () => { heapUsed: number; arrayBuffers: number };
};
if (node.argv[1]?.endsWith("size.ts")) {
  const [sizes = "120x100,256x256,384x384", weeks = "weeks=60"] = node.argv.slice(2);
  for (const text of sizes.split(",")) {
    const [width, height] = text.split("x").map(Number) as [number, number];
    const city = wide({ width, height });
    const [grown, measured] = [Number(weeks.split("=")[1]), 20];
    for (let week = 0; week < grown; week++) step(city);
    // The bench grows three times as fast as a game, and a week costs more while much changes.
    act(city, { do: "rules", changes: {} });
    for (let week = 0; week < 8; week++) step(city);
    const start = performance.now();
    for (let week = 0; week < measured; week++) step(city);
    const ms = (performance.now() - start) / measured;
    const { people } = report(city);
    const { heapUsed, arrayBuffers } = node.memoryUsage();
    const file = pack(city).length / 1e6;
    const mb = (heapUsed + arrayBuffers) / 1e6;
    console.log(
      `${text}: ${people.toLocaleString("en-US")} people, ${ms.toFixed(0)} ms a week, ${mb.toFixed(0)} MB, file ${file.toFixed(1)} MB`,
    );
  }
}
