import type { Rules } from "../balance";
import { type City, WEEKS_A_MONTH } from "./city";
import { grow } from "./growth";
import { settle } from "./income";
import { budgetOf } from "./money";
import { lookForWork } from "./trips";
import { changed, layoutOf, lifeOf, rulesOf } from "./world";

/** One week passes. After every fourth, the money of those weeks is paid. */
export function step(city: City): void {
  const [rules, layout, life] = [rulesOf(city), layoutOf(city), lifeOf(city)];
  // Week by week, so that changing a tax just before the month ends doesn't pay.
  city.monthSoFar += budgetOf(city, rules, layout, life).net / WEEKS_A_MONTH;
  settle(city, rules, layout, life);
  grow(city, rules, layout, life);
  // Last, so that a report shows the jobs that are left for new people, and not those a neighbor is about to take.
  changed(city, "people");
  lookForWork(city, rules, layout);
  city.week++;
  if (city.week % WEEKS_A_MONTH) return;
  city.funds += city.monthSoFar;
  city.lastMonth = city.monthSoFar;
  city.monthSoFar = 0;
  const level = countingFor(rules, layout.net.nodeAt.length, city.counting);
  if (level === city.counting) return;
  city.counting = level;
  changed(city, "map");
}

/** The level at which a network of so many places is counted. It goes down later than up, so that one road doesn't change it to and fro. */
export function countingFor({ counting }: Rules, places: number, now: number): number {
  const { from, down } = counting;
  let level = now;
  while (level < from.length && places > from[level]!) level++;
  while (level > 1 && places < from[level - 1]! * down) level--;
  return level;
}
