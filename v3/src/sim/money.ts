import type { Rules } from "../balance";
import { type Business, type City, incomeOf, type Income, SIZE, Use } from "./city";
import { lineUpkeep } from "./power";
import { fieldOn, fieldUpkeep } from "./plan";
import { roadUpkeep } from "./roads";
import { busUpkeep, ferryUpkeep, trackUpkeep } from "./transit";
import { sizeOf } from "./trips";
import type { Layout, Life } from "./world";
import { isRoad } from "./roads";

/** Dollars a month. */
export interface Budget {
  brings: Record<
    Income | "shops" | "works" | "farms" | "fares" | Business | "businessJobs",
    number
  >;
  costs: Record<
    | ("roads" | "metro" | "buses" | "ferries" | "power" | "water")
    | ("policeAndFire" | "parks" | "businesses" | "farms"),
    number
  >;
  net: number;
}

/** The tax a lot pays, in dollars a year. */
export function taxFrom(city: City, rules: Rules, layout: Layout, life: Life, i: number): number {
  const { pays } = rules.money;
  const { taxes } = city;
  const { boost } = life.businesses;
  const door = layout.streets.door[i]!;
  if (door < 0) return 0;
  const thousands = sizeOf(city, rules, i) / 1000;
  const filled = thousands * life.traffic.staffed[door]!;
  const income = incomeOf(city, i);
  switch (city.use[i]) {
    case Use.Homes:
      return thousands * pays[income] * taxes[income];
    case Use.Shops:
      return filled * pays.shops * taxes.shops * (1 + boost.shops);
    case Use.Works:
      return filled * pays.works * taxes.works * (1 + boost.works);
    case Use.Farm:
      return filled * pays.farm * taxes.works * (1 + boost.works) * life.harvests.share[i]!;
    default:
      return 0;
  }
}
/** The tax on the jobs of a business, in dollars a year. */
export const jobTax = (
  city: City,
  rules: Rules,
  life: Life,
  { door, jobs }: { door: number; jobs: number },
) => (jobs / 1000) * life.traffic.staffed[door]! * rules.money.pays.business * city.taxes.shops;
/** What visitors pay for each one served, in dollars a year. */
export const ticket = (city: City, rules: Rules, business: Business) =>
  (rules.business[business].most * city.prices[business]) / 1000;

/** Upkeep of what is on this tile, without buildings and ferries, in dollars a year. */
export function tileUpkeep(city: City, rules: Rules, i: number): number {
  let cost = trackUpkeep(city, rules, i) + busUpkeep(city, rules, i) + lineUpkeep(city, rules, i);
  if (isRoad(city, i)) cost += roadUpkeep(city, rules, i);
  return cost + fieldUpkeep(city, rules, i);
}

const LINES = {
  farm: "farms",
  park: "parks",
  airport: "businesses",
  seaport: "businesses",
} as const;
function costOf(type: string): keyof Budget["costs"] {
  if (type === "pump" || type === "tower" || type === "treatment") return "water";
  if (type.startsWith("police") || type.startsWith("fire")) return "policeAndFire";
  if (type.startsWith("stadium")) return "businesses";
  return "power";
}

/** What the city earns and spends a month, as it is now. */
export function budgetOf(city: City, rules: Rules, layout: Layout, life: Life): Budget {
  const brings: Budget["brings"] = {
    low: 0,
    middle: 0,
    high: 0,
    shops: 0,
    works: 0,
    farms: 0,
    fares: (life.traffic.fares / 1000) * (city.fare ?? 0),
    stadium: 0,
    runway: 0,
    pier: 0,
    businessJobs: 0,
  };
  const costs: Budget["costs"] = {
    roads: 0,
    metro: 0,
    buses: 0,
    ferries: 0,
    power: 0,
    water: 0,
    policeAndFire: 0,
    parks: 0,
    businesses: 0,
    farms: 0,
  };
  for (const i of layout.streets.lots) {
    const tax = taxFrom(city, rules, layout, life, i);
    if (city.use[i] === Use.Homes) brings[incomeOf(city, i)] += tax;
    else if (city.use[i] === Use.Shops) brings.shops += tax;
    else if (city.use[i] === Use.Works) brings.works += tax;
    else brings.farms += tax;
  }
  for (const business of ["stadium", "runway", "pier"] as const)
    brings[business] = life.businesses.trade[business].served * ticket(city, rules, business);
  for (const firm of layout.firms)
    if (firm.business) brings.businessJobs += jobTax(city, rules, life, firm);

  for (let i = 0; i < SIZE; i++) {
    if (isRoad(city, i)) costs.roads += roadUpkeep(city, rules, i);
    const field = fieldOn(city, i);
    if (field) costs[LINES[field]] += fieldUpkeep(city, rules, i);
    costs.metro += trackUpkeep(city, rules, i);
    costs.buses += busUpkeep(city, rules, i);
    costs.power += lineUpkeep(city, rules, i);
  }
  for (const ferry of city.ferries) costs.ferries += ferryUpkeep(rules, ferry);
  for (const { type } of city.buildings) costs[costOf(type)] += rules.buildings[type].upkeep;

  const perMonth = (lines: Record<string, number>) => {
    let sum = 0;
    for (const key in lines) sum += lines[key]! /= 12;
    return sum;
  };
  const net = perMonth(brings) - perMonth(costs);
  return { brings, costs, net };
}
