import {
  DEMAND_PHASE,
  DEMAND_STEPS,
  GROWTH_FADE_STEPS,
  MONTHS_KEPT,
  STEPS_IN_MONTH,
  STEPS_IN_YEAR,
  TICKS_IN_STEP,
} from "../balance";
import { moveActors } from "./actors";
import { advise } from "./advice";
import { census } from "./census";
import type { City } from "./city";
import { stepOf, tell } from "./city";
import { updateDemand, updateNeeds } from "./demand";
import { stepDisasters } from "./disasters";
import {
  fadeGrowth,
  measureCover,
  measureCrime,
  measureDensity,
  measureLandValue,
  measurePollution,
} from "./fields";
import { sendAid, settleYear } from "./money";
import { spreadPower } from "./power";
import { judge, newClass, readingOf, recordCount } from "./report";
import { stepScenario } from "./scenarios";
import { fadeTraffic, wearRoads } from "./traffic";
import { closeCivics, stepZones } from "./zones";

/** Ticks 1 to this of every step are for the zones. */
const ZONE_TICKS = 8;

/** Moves the city on by one tick. The only way time passes. */
export function tick(city: City): void {
  city.tick++;
  const phase = city.tick % TICKS_IN_STEP;
  const step = stepOf(city);
  if (phase === 0 && step % STEPS_IN_MONTH === 0) startMonth(city);
  else if (phase >= 1 && phase <= ZONE_TICKS) stepZones(city, phase - 1, ZONE_TICKS);
  else if (phase === DEMAND_PHASE) {
    recordCount(city, census(city));
    if (step % DEMAND_STEPS === 0) {
      updateDemand(city);
      // The year's tax uses the very rates that people have felt, so there is nothing to win by changing it back and forth.
      city.taxSum += city.taxRate;
    }
  } else if (phase === 10) {
    fadeTraffic(city);
    wearRoads(city);
    if (step % GROWTH_FADE_STEPS === 0) fadeGrowth(city);
  } else if (phase === 11) spreadPower(city);
  else if (phase === 12) measurePollution(city);
  else if (phase === 13) measureLandValue(city);
  else if (phase === 14) {
    measureCover(city, "police");
    measureCover(city, "fire");
    measureDensity(city);
    measureCrime(city);
  } else if (phase === 15) {
    stepDisasters(city);
    stepScenario(city);
  }
  moveActors(city);
}

function startMonth(city: City) {
  const counted = census(city);
  recordCount(city, counted);
  if (stepOf(city) % STEPS_IN_YEAR === 0) {
    settleYear(city, counted);
    judge(city, counted);
    city.years.push(readingOf(city));
  }
  updateNeeds(city);
  closeCivics(city, counted);
  sendAid(city, counted);
  const reached = newClass(city);
  if (reached) tell(city, `${city.name} is now a ${reached.toLowerCase()}!`, "good");
  city.months.push(readingOf(city));
  if (city.months.length > MONTHS_KEPT) city.months.shift();
  advise(city, counted);
}

/** Measures a new city for the first time. Never call it for an opened one: all of this is saved, and measuring again changes its future. */
export function wake(city: City): void {
  recordCount(city, census(city));
  spreadPower(city);
  measurePollution(city);
  measureCover(city, "police");
  measureCover(city, "fire");
  measureDensity(city);
  measureLandValue(city);
  measureCrime(city);
  updateNeeds(city);
  updateDemand(city);
}
