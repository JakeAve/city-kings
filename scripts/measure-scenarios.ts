// Plays every scenario twice: once with nobody at the desk, and once with a plausible player.
// Run with `npx vpx scripts/measure-scenarios.ts`. Takes about half a minute.

import { STEPS_IN_YEAR } from "../src/balance";
import { type City, stepOf } from "../src/sim/city";
import { averages } from "../src/sim/fields";
import { play, PLAYERS } from "../src/sim/scenarios/players";
import { progressOf, SCENARIOS } from "../src/sim/scenarios";

for (const { id, name, goal } of SCENARIOS) {
  console.log(`\n${name}. ${goal}`);
  for (const who of ["nobody", "player"] as const) {
    const years: Record<string, unknown>[] = [];
    const watch = (city: City, month: number) => {
      if (month % 12) return;
      const { crime, traffic, pollution, landValue } = averages(city);
      const { homes, shops, works } = city.count;
      years.push({
        year: stepOf(city) / STEPS_IN_YEAR,
        people: city.people,
        "R/C/I": [homes, shops, works].map(Math.round).join("/"),
        funds: city.funds,
        tax: city.lastBudget?.tax,
        score: city.report?.score,
        crime: Math.round(crime),
        traffic: Math.round(traffic),
        smoke: Math.round(pollution),
        value: Math.round(landValue),
        dark: city.power.unpowered,
        needs: Object.keys(city.needs)
          .filter((n) => city.needs[n as keyof City["needs"]])
          .join(),
        goals: progressOf(city)
          .map(({ now, met }) => `${Math.round(now)}${met ? " yes" : ""}`)
          .join(),
      });
    };
    const city = play(id, who === "nobody" ? undefined : PLAYERS[id](), watch);
    console.log(`${who}: ${city.outcome}`);
    console.table(years.filter((_, n) => years.length <= 12 || n % 3 === 2));
  }
}
