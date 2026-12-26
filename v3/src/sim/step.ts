import type { City } from "./city";
import { grow } from "./growth";
import { settle } from "./income";
import { budgetOf } from "./money";
import { hiring, leaveEmptyHomes, lookForWork } from "./trips";
import { changed, layoutOf, lifeOf, rulesOf } from "./world";

export const WEEKS_A_MONTH = 4;

/** One week passes. After every fourth, the month's money is settled. */
export function step(city: City): void {
  const [rules, layout] = [rulesOf(city), layoutOf(city)];
  const places = lookForWork(city, rules, layout);
  changed(city, "people");
  const life = lifeOf(city);
  const putsUp = settle(city, rules, layout, life);
  grow(city, rules, layout, life, putsUp, hiring(city, rules, layout, places));
  leaveEmptyHomes(city, layout);
  changed(city, "people");
  city.week++;
  if (city.week % WEEKS_A_MONTH) return;
  const { net } = budgetOf(city, rules, layout, lifeOf(city));
  city.funds += net;
  city.lastMonth = net;
}
