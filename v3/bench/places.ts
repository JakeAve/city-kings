/** Eight places, each made for one kind of power plant. `plants.ts` tries every plant in all of them. */

import { type BuildingType, report, step } from "../src/sim/index";
import { type Tries, withTries } from "./grow";
import { BLOCK, build, type LotKind, type Pen } from "./pen";

export const PLANTS = [
  "wind",
  "biogas",
  "solar",
  "gas",
  "coal",
  "hydro",
  "waste",
  "nuclear",
] as const satisfies readonly BuildingType[];
export type Plant = (typeof PLANTS)[number];

export interface Place {
  id: string;
  /** The plant that should be the best one here. */
  best: Plant;
  /** Draws the town, without the plant in question. */
  draw: (pen: Pen) => void;
  /** Where the plants go. */
  at: readonly [x: number, y: number];
  /** About how much more power the grown town wants. */
  wants: number;
}

const homes = (density: "light" | "medium" | "heavy"): LotKind => ["homes", density];
/** Water everywhere but in the town, so that a plant takes the place of homes. */
function onIsland(p: Pen, x0: number, y0: number, cols: number, rows: number) {
  const [x1, y1] = [x0 + cols * BLOCK, y0 + rows * BLOCK];
  p.water(0, 0, 119, y0 - 1);
  p.water(0, y1 + 1, 119, 99);
  p.water(0, y0, x0 - 1, y1);
  p.water(x1 + 1, y0, 119, y1);
}
/** Homes with Shops and Works between them. */
const mixed = (density: "medium" | "heavy") => (c: number, r: number) => {
  const n = (c * 2 + r * 3) % 7;
  if (n === 1 || n === 4) return ["shops", density] as const;
  return n === 6 ? (["works", "medium"] as const) : homes(density);
};

export const PLACES: readonly Place[] = [
  {
    id: "hamlet",
    best: "wind",
    at: [30, 50],
    wants: 18,
    draw(p) {
      p.road(40, 50, 52, 50);
      p.zone(40, 49, 47, 51, "homes", "medium");
      p.zone(48, 49, 52, 49, "shops", "light");
      p.zone(48, 51, 52, 51, "works", "light");
      p.powerLine(20, 50, 39, 50);
    },
  },
  {
    id: "farm town",
    best: "biogas",
    at: [30, 52],
    wants: 105,
    draw(p) {
      p.grid(40, 45, 2, 2, (c, r) => {
        if (c === 1 && r === 0) return ["shops", "light"];
        return c === 1 ? ["works", "light"] : homes("light");
      });
      for (const y of [38, 66]) {
        p.road(20, y, 90, y, "dirt");
        p.zone(20, y - 3, 90, y + 3, "farm");
      }
      p.road(54, 38, 54, 66, "dirt");
      p.powerLine(20, 52, 39, 52);
    },
  },
  {
    id: "clean suburb",
    best: "solar",
    at: [58, 46],
    wants: 250,
    draw(p) {
      onIsland(p, 40, 36, 4, 4);
      p.put("pump", 41, 37);
      p.grid(40, 36, 4, 4, (c, r) => {
        const n = (c + r * 2) % 8;
        if (n === 1 || n === 4) return ["park"];
        if (n === 6) return ["works", "light"];
        return n === 3 ? ["shops", "light"] : homes("light");
      });
    },
  },
  {
    id: "young town",
    best: "gas",
    at: [30, 50],
    wants: 380,
    draw(p) {
      p.water(69, 0, 75, 99);
      p.grid(40, 36, 4, 4, mixed("medium"));
      for (const y of [40, 50]) p.put("pump", 66, y);
      p.powerLine(20, 50, 39, 50);
    },
  },
  {
    id: "works town",
    best: "coal",
    at: [28, 50],
    wants: 650,
    draw(p) {
      p.water(69, 0, 75, 99);
      p.grid(40, 22, 4, 8, mixed("medium"));
      for (const y of [35, 45, 55]) p.put("pump", 66, y);
      p.powerLine(20, 50, 39, 50);
    },
  },
  {
    id: "river town",
    best: "hydro",
    at: [30, 38],
    wants: 880,
    draw(p) {
      p.water(0, 20, 119, 27);
      // Without it the town would need a bit more than one dam gives.
      p.zone(86, 66, 91, 71, "park");
      p.grid(36, 30, 8, 6, mixed("medium"));
      for (const x of [58, 65, 72]) p.put("pump", x, 31);
      p.powerLine(16, 37, 35, 37);
    },
  },
  {
    id: "crowded city",
    best: "waste",
    at: [55, 50],
    wants: 320,
    draw(p) {
      onIsland(p, 36, 30, 8, 6);
      p.put("coal", 80, 60);
      for (const y of [32, 39, 46, 53]) p.put("pump", 37, y);
      p.grid(36, 30, 8, 6, mixed("heavy"));
    },
  },
  {
    id: "metropolis",
    best: "nuclear",
    at: [55, 50],
    wants: 1950,
    draw(p) {
      onIsland(p, 30, 20, 9, 10);
      for (const y of [22, 29, 36, 43, 50, 57]) p.put("pump", 31, y);
      p.grid(30, 20, 9, 10, mixed("heavy"));
    },
  },
];

export interface Job {
  place: string;
  plant: Plant;
  count: number;
  seed: number;
  tries: Tries;
}
export interface Result {
  /** After ten years, with the price of everything. Null if there is no room for the plants. */
  money: number;
  people: number;
  uses: number;
  makes: number;
  waiting: number;
}
const YEARS = 10;

export function play({ place, plant, count, seed, tries }: Job, years = YEARS): Result | null {
  const { draw, at } = PLACES.find((each) => each.id === place)!;
  const withPlants = (pen: Pen) => {
    draw(pen);
    for (let n = 0; n < count; n++) pen.put(plant, ...at);
  };
  let city;
  try {
    city = build(place, withPlants, seed, withTries({}, tries));
  } catch {
    return null;
  }
  for (let week = 0; week < years * 48; week++) step(city);
  const { power, people } = report(city);
  const { makes, uses, waiting } = power;
  return { money: city.funds - 1e9, people, uses, makes, waiting };
}

/** More plants than this are no choice. */
const MOST = 16;
/** Enough of a plant for the place, and one fewer. */
export function counts({ wants }: Place, plant: Plant, makes: Record<Plant, number>): number[] {
  const enough = Math.max(1, Math.ceil(wants / makes[plant]));
  return [enough, enough - 1].filter((n) => n > 0 && n <= MOST);
}
