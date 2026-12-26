// How a scenario stands, in the player's words.

import type { Goal, Measure } from "../balance";
import type { City } from "../sim/city";
import { progressOf } from "../sim/scenarios";
import { count, dollars } from "./text";

const MEASURES: Record<Measure, { name: string; average?: boolean }> = {
  people: { name: "People" },
  funds: { name: "Money" },
  score: { name: "Score" },
  crime: { name: "Crime", average: true },
  traffic: { name: "Traffic", average: true },
};

/** `part` is how much of the way there it is, 0 to 1. */
export type GoalNow = { name: string; now: string; want: string; met: boolean; part: number };

export function goalsOf(city: City): GoalNow[] {
  return progressOf(city).map(({ goal, now, met }) => {
    const { name, average } = MEASURES[goal.measure];
    const show = goal.measure === "funds" ? dollars : count;
    const up = "atLeast" in goal;
    const limit = limitOf(goal);
    // Rounded away from the goal, so that it never looks reached before it is.
    const shown = show(up ? Math.floor(now) : Math.ceil(now));
    return {
      name,
      now: goal.measure === "score" && !city.report ? "Not yet known" : shown,
      want: `${up ? "At least" : "At most"} ${show(limit)}${average ? ", on average over a year" : ""}`,
      met,
      part: met ? 1 : Math.max(0, up ? now / limit : limit / now),
    };
  });
}
const limitOf = (goal: Goal) => ("atLeast" in goal ? goal.atLeast : goal.atMost);

/** "4 years 3 months", from months. */
export function timeLeft(months: number): string {
  const [years, rest] = [Math.floor(months / 12), months % 12];
  const some = (n: number, what: string) => (n ? [`${n} ${what}${n > 1 ? "s" : ""}`] : []);
  return [...some(years, "year"), ...some(rest, "month")].join(" ");
}
