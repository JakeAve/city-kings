import {
  AID_DARK,
  AID_FUNDS,
  AID_GAP,
  DEMAND_PHASE,
  DEMAND_STEPS,
  HOMES_PER_TAXABLE,
  ROAD_UNITS,
  ROAD_UPKEEP,
  STATION_UPKEEP,
  STEPS_IN_MONTH,
  STEPS_IN_YEAR,
  TAX_VALUE,
  TICKS_IN_STEP,
} from "../balance";
import { type Census, census } from "./census";
import type { City, Service } from "./city";
import { stepOf, tell, Tile } from "./city";
import { averages } from "./fields";

/** Who gets paid first when there isn't enough. */
export const SERVICES = ["roads", "fire", "police"] as const satisfies Service[];

export const taxable = (city: City) =>
  city.count.homes / HOMES_PER_TAXABLE + city.count.shops + city.count.works;

function taxAt(city: City, rate: number) {
  const base = Math.floor((taxable(city) * averages(city).landValue) / TAX_VALUE);
  return Math.floor(base * rate);
}

/** What each service needs for a year to work fully. */
function fullCosts(city: City, counted: Census): Record<Service, number> {
  const roads = (counted.roads + counted.rails * ROAD_UNITS.rail) * ROAD_UPKEEP[city.difficulty];
  return {
    roads: Math.floor(roads),
    police: counted.buildings[Tile.Police]! * STATION_UPKEEP,
    fire: counted.buildings[Tile.FireStation]! * STATION_UPKEEP,
  };
}

export type Forecast = {
  /** Tax due next January, if the city stays as it is. */
  tax: number;
  /** What each service needs to work fully. */
  full: Record<Service, number>;
  /** What each will get at the player's percents, as long as there is money. */
  asked: Record<Service, number>;
  /** Money in hand after it all. Below 0, services will get less than asked. */
  after: number;
};

/** The rate is noted at every update of demand. */
const RATES_IN_YEAR = STEPS_IN_YEAR / DEMAND_STEPS;
/** How many are in `taxSum` so far this year. */
const ratesTaken = (city: City) =>
  Math.floor(
    ((city.tick % (STEPS_IN_YEAR * TICKS_IN_STEP)) - DEMAND_PHASE) / (DEMAND_STEPS * TICKS_IN_STEP),
  ) + 1;

/** Next January's budget. */
export function forecast(city: City): Forecast {
  const left = RATES_IN_YEAR - ratesTaken(city);
  const tax = taxAt(city, (city.taxSum + city.taxRate * left) / RATES_IN_YEAR);
  return plan(city, tax, census(city));
}

function plan(city: City, tax: number, counted: Census): Forecast {
  const full = fullCosts(city, counted);
  const asked = { roads: 0, police: 0, fire: 0 };
  let after = city.funds + tax;
  for (const service of SERVICES) {
    asked[service] = Math.floor((full[service] * city.funding[service]) / 100);
    after -= asked[service];
  }
  return { tax, full, asked, after };
}

/** Every January: takes the tax, then pays the services. Funds never go below 0. */
export function settleYear(city: City, counted: Census) {
  const rate = city.taxSum / RATES_IN_YEAR;
  city.taxSum = 0;
  if (!taxable(city)) {
    // Nobody lives here yet, so nothing is taken and nothing is charged.
    city.effect = { roads: 1, police: 1, fire: 1 };
    city.lastBudget = { tax: 0, roads: 0, police: 0, fire: 0 };
    return;
  }
  const { tax, full, asked, after } = plan(city, taxAt(city, rate), counted);
  const paid = { ...asked };
  let left = city.funds + tax;
  for (const service of SERVICES) {
    paid[service] = Math.min(left, asked[service]);
    left -= paid[service];
    city.effect[service] = full[service] ? paid[service] / full[service] : 1;
    if (paid[service] < asked[service])
      city.funding[service] = Math.floor((paid[service] / full[service]) * 100);
  }
  city.funds = left;
  city.lastBudget = { tax, ...paid };
  if (after < 0) {
    city.autoBudget = false;
    tell(
      city,
      "There wasn't enough money for roads, fire and police. Look at the budget.",
      "danger",
    );
  }
}

/** Once a month: help for a poor city that has lost its power, or everyone who lived there. */
export function sendAid(city: City, { allLots, dark }: Census) {
  const last = city.advised.aid;
  const isDue = last === undefined || stepOf(city) - last >= AID_GAP * STEPS_IN_MONTH;
  if (!isDue || city.funds >= AID_FUNDS) return;
  // With nobody left there is no tax, so without help it would be over. A city that never had anyone gets a year first.
  const isDead = !taxable(city) && city.years.length > 0;
  if (!isDead && dark <= allLots * AID_DARK) return;
  city.advised.aid = stepOf(city);
  city.funds = AID_FUNDS;
  tell(
    city,
    isDead
      ? "Nobody lives here anymore. The state has sent money for a new start."
      : "The state has sent money to bring the power back.",
    "good",
  );
}
