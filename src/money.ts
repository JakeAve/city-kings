// What a city earns, pays and owes. No DOM, no canvas, no Svelte and no clock: money moves only when a day passes
// or the player builds, so the speed of play can't change it.

import {
  DAYS_IN_MONTH,
  FULL_TAX,
  GRANT,
  MAIN_ROAD,
  MONTHS_TO_ADJUST,
  MOST_OWED,
  PARK_UPKEEP,
  PLANTS,
  PRICES,
  ROAD_UPKEEP,
  STATION_UPKEEP,
} from "./balance";
import {
  bigBuildings,
  isPlant,
  newMoney,
  ZONES,
  type Bill,
  type City,
  type Counts,
  type Land,
  type Money,
  type Zone,
} from "./city";

/** People in Homes, jobs in Shops and Works. */
type Has = Record<Zone, { has: number }>;

const lotsOf = (land: Land, { tiles }: City) =>
  tiles.reduce((lots, each) => (each === land ? lots + 1 : lots), 0);

/** Counts one day. A total of whole numbers, so nothing is lost to rounding before the month ends. */
function count(into: Counts, city: City, has: Has, days = 1) {
  for (const zone of ZONES) into[zone] += has[zone].has * city.money.tax * days;
  into.roads += (lotsOf("road", city) + lotsOf("main", city) * MAIN_ROAD) * days;
  into.parks += lotsOf("park", city) * days;
  for (const { kind } of bigBuildings(city)!)
    if (isPlant(kind)) into.power += PLANTS[kind].upkeep * days;
    else into.stations += STATION_UPKEEP[kind] * days;
}

/** Turns counts into dollars, for a city with these funds. What the city pays is below 0. */
function billFor(
  { homes, shops, works, roads, parks, power, stations, building }: Counts,
  funds: number,
): Bill {
  const tax = (counted: number) => Math.round((counted * FULL_TAX) / 100 / DAYS_IN_MONTH);
  // Taken from 0, because a minus sign would make -0 when there is nothing to keep up.
  const upkeep = (counted: number, each: number) =>
    0 - Math.round((counted * each) / DAYS_IN_MONTH);
  const bill = {
    homes: tax(homes),
    shops: tax(shops),
    works: tax(works),
    grant: GRANT,
    roads: upkeep(roads, ROAD_UPKEEP),
    parks: upkeep(parks, PARK_UPKEEP),
    power: upkeep(power, 1),
    stations: upkeep(stations, 1),
    building: 0 - building,
    letOff: 0,
  };
  bill.letOff = Math.max(0, -MOST_OWED - funds - toPay(bill));
  return bill;
}

/** How much a bill changes the funds by. */
export const total = (bill: Bill) => Object.values(bill).reduce((sum, line) => sum + line, 0);

/** The same, without what was built, because that was paid for at the time. */
const toPay = (bill: Bill) => total(bill) - bill.building;

/** Counts a day that has just gone by, from what the city had as it began. The last day of a month pays it all. */
export function passDay(city: City, has: Has) {
  const { money } = city;
  count(money.month, city, has);
  if (city.day % DAYS_IN_MONTH) return;
  money.last = billFor(money.month, money.funds);
  money.funds += toPay(money.last);
  money.month = newMoney().month;
}

/** What a whole month would bring if nothing changed from now on. */
export function expected(city: City, has: Has): Bill {
  const { month } = newMoney();
  count(month, city, has, DAYS_IN_MONTH);
  return billFor(month, city.money.funds);
}

/** More for a city from before there was money, if it would lose some, so that the player has time to act. */
export const helpFor = (city: City, has: Has) =>
  Math.max(0, -total(expected(city, has))) * MONTHS_TO_ADJUST;

/** What a tool costs this city now, for each lot or for the whole building. */
export const priceOf = (
  { freePlant }: Pick<Money, "freePlant">,
  tool: keyof typeof PRICES,
): number => (tool === "coal" && freePlant ? 0 : PRICES[tool]);

/** Whether a build can be paid for. A free one always can, even in debt. */
export const canPay = ({ money }: City, cost: number) => cost === 0 || cost <= money.funds;

/** Pays for a build, or gives its cost back if `cost` is below 0. */
export function pay({ money }: City, cost: number) {
  money.funds -= cost;
  money.month.building += cost;
}

/** "$1,250", or "−$250" with a real minus sign. */
export const dollars = (amount: number) =>
  `${amount < 0 ? "−" : ""}$${Math.abs(amount).toLocaleString()}`;
/** "+$1,250", "−$250" or "$0". */
export const change = (amount: number) => (amount > 0 ? "+" : "") + dollars(amount);
