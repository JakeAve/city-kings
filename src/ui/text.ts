// The words and number formats that more than one part of the screen uses.

import { START_FUNDS } from "../balance";
import type { Layer, Time } from "../draw";
import type { Tool } from "../sim/build";
import { Tile, type City, type Difficulty, type FieldName, type Problem } from "../sim/city";
import type { Disaster } from "../sim/disasters";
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

export const LAYERS: Record<Layer, { name: string; low: string; high: string }> = {
  power: { name: "Power", low: "Without power", high: "Powered" },
  traffic: { name: "Traffic", low: "Quiet", high: "Jammed" },
  density: { name: "Crowding", low: "Empty", high: "Crowded" },
  pollution: { name: "Pollution", low: "Clean", high: "Filthy" },
  landValue: { name: "Land value", low: "Cheap", high: "Prized" },
  crime: { name: "Crime", low: "Safe", high: "Dangerous" },
  policeCover: { name: "Police cover", low: "None", high: "Full" },
  fireCover: { name: "Fire cover", low: "None", high: "Full" },
  growth: { name: "Growth", low: "Shrinking", high: "Growing" },
};
export const LAYER_ORDER = Object.keys(LAYERS) as Layer[];

/** A field's value as one of four words, for the selected tile. */
export const GRADES: Partial<Record<FieldName, [string, string, string, string]>> = {
  landValue: ["Low", "Fair", "Good", "High"],
  pollution: ["None", "Some", "Bad", "Awful"],
  crime: ["Low", "Some", "High", "Out of hand"],
  traffic: ["Light", "Steady", "Heavy", "Jammed"],
};
export const grade = (value: number, words: readonly string[]) =>
  words[Math.min(words.length - 1, Math.floor((value / 256) * words.length))]!;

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

export const PROBLEMS: Record<Problem, string> = {
  crime: "crime",
  pollution: "pollution",
  housing: "the price of housing",
  taxes: "taxes",
  traffic: "traffic",
  unemployment: "too few jobs",
  fire: "fires",
};

export const DIFFICULTIES: { value: Difficulty; name: string; funds: number }[] = (
  ["Easy", "Medium", "Hard"] as const
).map((name, i) => ({ value: i as Difficulty, name, funds: START_FUNDS[i]! }));

/** How the demand for a zone reads to someone who can't see its bar. */
export const wanted = (demand: number) =>
  demand > 0.05 ? "more wanted" : demand < -0.05 ? "too many" : "enough";

export const peopleIn = (city: City) =>
  `${count(city.people)} ${city.people === 1 ? "person" : "people"}`;
