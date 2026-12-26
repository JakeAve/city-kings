import {
  ADVICE,
  ADVICE_GAP,
  ADVICE_REPEAT,
  ADVICE_REPEAT_DANGER,
  LOTS_IN_ZONE,
  STEPS_IN_MONTH,
} from "../balance";
import type { Census } from "./census";
import type { City, Severity } from "./city";
import { stepOf, tell, Tile } from "./city";
import { averages } from "./fields";
import { taxable } from "./money";
import { findBreak } from "./power";

type Advice = { key: string; text: string; severity: Severity };

/** Everything worth saying about the city now, the most urgent first. */
export function adviceFor(city: City, counted: Census): Advice[] {
  const { lots, allLots, buildings, roads, rails, dark } = counted;
  const zones = allLots / LOTS_IN_ZONE;
  const average = averages(city);
  const [tax, big] = [taxable(city), zones > ADVICE.zones];
  const all: [key: string, when: boolean, text: string, severity: Severity][] = [
    [
      "plant",
      big && !buildings[Tile.Coal] && !buildings[Tile.Nuclear],
      "The city needs a power plant. Nothing grows without power.",
      "warn",
    ],
    [
      "roads",
      big && roads < zones * ADVICE.roadsPerZone,
      "Zones need more roads near them.",
      "warn",
    ],
    [
      "blackout",
      city.power.made > 0 && dark > allLots * (1 - ADVICE.powered),
      city.power.used >= city.power.made
        ? "The power plants can't make enough. Build another one."
        : "Many zones have no power. Connect them with power lines.",
      "danger",
    ],
    [
      "roadDecay",
      city.effect.roads < ADVICE.roadEffect && roads > ADVICE.roads,
      "Roads are falling apart. They need more money.",
      "danger",
    ],
    [
      "stadium",
      city.needs.stadium,
      "People want a stadium. No new homes will be built without one.",
      "warn",
    ],
    [
      "seaport",
      city.needs.seaport,
      "Works need a seaport to sell more. They can't grow without one.",
      "warn",
    ],
    ["airport", city.needs.airport, "Shops need an airport. They can't grow without one.", "warn"],
    [
      "taxes",
      city.taxRate > ADVICE.tax,
      "Taxes are so high that people and businesses stay away.",
      "warn",
    ],
    [
      "fire",
      tax > ADVICE.stations && !buildings[Tile.FireStation],
      "The city needs a fire station.",
      "warn",
    ],
    [
      "police",
      tax > ADVICE.stations && !buildings[Tile.Police],
      "The city needs a police station.",
      "warn",
    ],
    [
      "firePay",
      tax > ADVICE.servicePay && city.effect.fire < ADVICE.serviceEffect,
      "Fire stations don't get enough money to do their job.",
      "warn",
    ],
    [
      "policePay",
      tax > ADVICE.servicePay && city.effect.police < ADVICE.serviceEffect,
      "Police stations don't get enough money to do their job.",
      "warn",
    ],
    [
      "crime",
      average.crime > ADVICE.crime,
      "Crime is high. More police stations would help.",
      "warn",
    ],
    [
      "pollution",
      average.pollution > ADVICE.pollution,
      "Pollution is high. Keep works away from homes, and build parks.",
      "warn",
    ],
    [
      "traffic",
      average.traffic > ADVICE.traffic,
      rails
        ? "Traffic is heavy. More roads or rail would spread it out."
        : "Traffic is heavy. Rail would take cars off the roads.",
      "warn",
    ],
    [
      "homes",
      big && lots.homes <= allLots * ADVICE.homesShare,
      "The city needs more land for Homes.",
      "info",
    ],
    [
      "shops",
      big && lots.shops <= allLots * ADVICE.jobsShare,
      "The city needs more land for Shops.",
      "info",
    ],
    [
      "works",
      big && lots.works <= allLots * ADVICE.jobsShare,
      "The city needs more land for Works.",
      "info",
    ],
  ];
  return all.filter((a) => a[1]).map(([key, , text, severity]) => ({ key, text, severity }));
}

/** Once a month: gives the most urgent advice not given lately, and never two pieces close together. */
export function advise(city: City, counted: Census) {
  const now = stepOf(city);
  const since = (step: number) => (now - step) / STEPS_IN_MONTH;
  if (Object.values(city.advised).some((step) => since(step) < ADVICE_GAP)) return;
  const next = adviceFor(city, counted).find(
    ({ key, severity }) =>
      city.advised[key] === undefined ||
      since(city.advised[key]) >= (severity === "danger" ? ADVICE_REPEAT_DANGER : ADVICE_REPEAT),
  );
  if (!next) return;
  city.advised[next.key] = now;
  const isBroken = next.key === "blackout" && city.power.used < city.power.made;
  tell(city, next.text, next.severity, isBroken ? findBreak(city) : undefined);
}
