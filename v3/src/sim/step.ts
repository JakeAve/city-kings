import type { City } from "./city";
import { grow } from "./growth";
import { settle } from "./income";
import { budgetOf } from "./money";
import { hiring, leaveEmptyHomes, lookForWork } from "./trips";
import { changed, layoutOf, lifeOf, rulesOf } from "./world";

export const WEEKS_A_MONTH = 4;

/** One week passes. After every fourth, the money of those weeks is paid. */
export function step(city: City): void {
  const [rules, layout] = [rulesOf(city), layoutOf(city)];
  const room = lookForWork(city, rules, layout);
  changed(city, "people");
  const life = lifeOf(city);
  // Week by week, so that changing a tax just before the month ends doesn't pay.
  city.monthSoFar += budgetOf(city, rules, layout, life).net / WEEKS_A_MONTH;
  const putsUp = settle(city, rules, layout, life);
  grow(city, rules, layout, life, putsUp, hiring(city, rules, layout, room, life.traffic));
  leaveEmptyHomes(city, layout);
  changed(city, "people");
  city.week++;
  if (city.week % WEEKS_A_MONTH) return;
  city.funds += city.monthSoFar;
  city.lastMonth = city.monthSoFar;
  city.monthSoFar = 0;
}
