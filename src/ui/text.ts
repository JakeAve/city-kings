// The words and number formats that more than one part of the screen uses.

import { GRADES, START_FUNDS, STEPS_IN_MONTH, STEPS_IN_YEAR } from "../balance";
import type { Layer, Time } from "../draw";
import type { Tool } from "../sim/build";
import { Tile, type Difficulty } from "../sim/city";
import type { Disaster } from "../sim/disasters";
import type { Scenario } from "../sim/scenarios";
import { COMMANDS } from "./commands";

/** "$1,250", or "−$250" with a real minus sign. */
export const dollars = (amount: number) =>
  `${amount < 0 ? "−" : ""}$${Math.abs(Math.round(amount)).toLocaleString("en-US")}`;
/** "+$1,250", "−$250" or "$0". */
export const change = (amount: number) => (amount > 0 ? "+" : "") + dollars(amount);
export const count = (many: number) => Math.round(many).toLocaleString("en-US");

export const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** "Mar 1912", for a step of a city that began in `startYear`. */
export const monthOf = (startYear: number, step: number) =>
  `${MONTHS[Math.floor((step % STEPS_IN_YEAR) / STEPS_IN_MONTH)]} ${startYear + Math.floor(step / STEPS_IN_YEAR)}`;

/** Something measured from 0 to 255, in the words that a selected place uses. */
export const gradeOf = (value: number) =>
  ["None", "Low", "Medium", "High", "Very high"][GRADES.filter((from) => value >= from).length]!;

export const toolName = (tool: Tool) => COMMANDS[`tool-${tool}`].label;

export const TILE_NAMES: Record<Tile, string> = {
  [Tile.Empty]: "Open land",
  [Tile.Trees]: "Trees",
  [Tile.Rubble]: "Rubble",
  [Tile.Radiation]: "Radiation",
  [Tile.Flood]: "Flood",
  [Tile.Fire]: "Fire",
  [Tile.Road]: "Road",
  [Tile.Rail]: "Rail",
  [Tile.Wire]: "Power line",
  [Tile.RoadRail]: "Rail crossing",
  [Tile.RoadWire]: "Road and power line",
  [Tile.RailWire]: "Rail and power line",
  [Tile.Homes]: "Homes",
  [Tile.Shops]: "Shops",
  [Tile.Works]: "Works",
  [Tile.Park]: "Park",
  [Tile.Police]: "Police station",
  [Tile.FireStation]: "Fire station",
  [Tile.Hospital]: "Hospital",
  [Tile.Church]: "Church",
  [Tile.Coal]: "Coal plant",
  [Tile.Nuclear]: "Nuclear plant",
  [Tile.Stadium]: "Stadium",
  [Tile.Seaport]: "Seaport",
  [Tile.Airport]: "Airport",
};

export const LAYERS: Record<Layer, { name: string; low: string; middle?: string; high: string }> = {
  power: { name: "Power", low: "Without power", high: "Powered" },
  traffic: { name: "Traffic", low: "Quiet", high: "Jammed" },
  density: { name: "Crowding", low: "Empty", high: "Crowded" },
  pollution: { name: "Pollution", low: "Clean", high: "Filthy" },
  landValue: { name: "Land value", low: "Cheap", high: "Prized" },
  crime: { name: "Crime", low: "Safe", high: "Dangerous" },
  policeCover: { name: "Police cover", low: "None", high: "Full" },
  fireCover: { name: "Fire cover", low: "None", high: "Full" },
  growth: { name: "Growth", low: "Shrinking", middle: "Steady", high: "Growing" },
};
export const LAYER_ORDER = Object.keys(LAYERS) as Layer[];

export const TIMES: { time: Time; name: string }[] = [
  { time: "day", name: "Day" },
  { time: "dusk", name: "Dusk" },
  { time: "night", name: "Night" },
];

export const DISASTER_NAMES: Record<Disaster, string> = {
  fire: "Fire",
  flood: "Flood",
  tornado: "Tornado",
  earthquake: "Earthquake",
  monster: "Monster",
  crash: "Plane crash",
  meltdown: "Meltdown",
};

export const TROUBLES: Record<Scenario["trouble"], string> = {
  ...DISASTER_NAMES,
  boredom: "Boredom",
  traffic: "Traffic",
  crime: "Crime",
  debt: "Debt",
};

export const DIFFICULTIES: { value: Difficulty; name: string; funds: number }[] = (
  ["Easy", "Medium", "Hard"] as const
).map((name, i) => ({ value: i as Difficulty, name, funds: START_FUNDS[i]! }));

/** How the demand for a zone reads to someone who can't see its bar. */
export const wanted = (demand: number) =>
  demand > 0.05 ? "more wanted" : demand < -0.05 ? "too many" : "enough";
