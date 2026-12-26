import {
  BIRTHS,
  CAPS,
  DEMAND_RANGE,
  DEMAND_SPEED,
  EMPTY_HOMES_RATIO,
  JOB_WEIGHT,
  MARKET_SHARE,
  MAX_LABOR,
  MAX_RATIO,
  MIN_WORKS_TARGET,
  OUTSIDE_MARKET,
  TAX_EFFECT,
} from "../balance";
import type { City, Zone } from "./city";
import { Tile } from "./city";

export const ZONES = ["homes", "shops", "works"] as const satisfies Zone[];
/** The building each zone needs once the city has outgrown its cap. */
export const CAP_LIFTS = { homes: "stadium", shops: "airport", works: "seaport" } as const;

/** Demand in the original's scale, as scores use it. */
export const wanted = (city: City, zone: Zone) => city.demand[zone] * DEMAND_RANGE[zone];

/** What the tax rate adds to all demand, or takes away. */
export const taxEffect = (city: City) =>
  TAX_EFFECT[Math.min(TAX_EFFECT.length - 1, city.taxRate + city.difficulty)]!;

/** Nudges demand toward the balance of people, jobs and trade. */
export function updateDemand(city: City) {
  const { homes, shops, works } = city.count;
  // People hear about jobs a month or two late.
  const then = city.months.at(-2) ?? { homes: 0, shops: 0, works: 0 };
  const jobsThen = then.shops + then.works;
  const residents = Math.floor(homes / JOB_WEIGHT);
  const labor = jobsThen ? Math.min(MAX_LABOR, then.homes / JOB_WEIGHT / jobsThen) : 1;
  const market = (residents + shops + works) / MARKET_SHARE;
  const worksTarget = Math.max(MIN_WORKS_TARGET, works * labor * OUTSIDE_MARKET[city.difficulty]);

  const ratios = {
    // Everyone who has a job here, plus births.
    homes: residents ? jobsThen / residents + BIRTHS : EMPTY_HOMES_RATIO,
    shops: shops ? (market * labor) / shops : market * labor,
    works: works ? worksTarget / works : worksTarget,
  };
  for (const zone of ZONES) {
    const range = DEMAND_RANGE[zone];
    const change = (Math.min(MAX_RATIO, ratios[zone]) - 1) * DEMAND_SPEED + taxEffect(city);
    const next = Math.max(-range, Math.min(range, wanted(city, zone) + change)) / range;
    city.demand[zone] = city.needs[CAP_LIFTS[zone]] ? Math.min(0, next) : next;
  }
}

/** Checks what the city has outgrown. */
export function updateNeeds(city: City) {
  for (const zone of ZONES) {
    const need = CAP_LIFTS[zone];
    const tile = { stadium: Tile.Stadium, airport: Tile.Airport, seaport: Tile.Seaport }[need];
    city.needs[need] = city.count[zone] > CAPS[zone] && !city.tiles.includes(tile);
  }
}
