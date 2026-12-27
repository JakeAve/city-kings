// What the graphs show, and where their lines go. A place on a graph is 0 to 100 across and down.

import { GRADES, JOB_WEIGHT, MONTHS_IN_YEAR, PEOPLE_IN_UNIT } from "../balance";
import type { City, Reading } from "../sim/city";
import { count, dollars, gradeOf } from "./text";

/** Measurements over the map, and their averages, go up to about this. */
const FIELD_TOP = 255;

type Kind = "people" | "residents" | "jobs" | "money" | "grade";
export type Measure = { key: Exclude<keyof Reading, "step">; name: string; kind: Kind };
/** People are residents and jobs together, as everywhere in the game. */
export const MEASURES: Measure[] = [
  { key: "people", name: "People", kind: "people" },
  { key: "funds", name: "Funds", kind: "money" },
  { key: "landValue", name: "Land value", kind: "grade" },
  { key: "homes", name: "Homes", kind: "residents" },
  { key: "shops", name: "Shops", kind: "jobs" },
  { key: "works", name: "Works", kind: "jobs" },
  { key: "crime", name: "Crime", kind: "grade" },
  { key: "pollution", name: "Pollution", kind: "grade" },
  { key: "traffic", name: "Traffic", kind: "grade" },
];

export type Range = "recent" | "all";
const RECENT_YEARS = 10;

/** Oldest first. In a city too young to have years, "all" is every month. */
export function readingsOf(city: City, range: Range): Reading[] {
  const { months, years } = city;
  if (range === "recent" || years.length < 2) return months.slice(-RECENT_YEARS * MONTHS_IN_YEAR);
  const now = months.at(-1);
  return now && now.step > years.at(-1)!.step ? [...years, now] : [...years];
}

/** Homes, Shops and Works are kept in the simulation's own units. */
export function valueOf({ key }: Measure, reading: Reading): number {
  if (key === "homes") return reading.homes * PEOPLE_IN_UNIT;
  if (key === "shops" || key === "works") return reading[key] * PEOPLE_IN_UNIT * JOB_WEIGHT;
  return reading[key];
}

export function say({ kind }: Measure, value: number): string {
  if (kind === "money") return dollars(value);
  if (kind === "grade") return gradeOf(value);
  return `${count(value)} ${kind}`;
}

const short = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const tickText = (kind: Kind, value: number) =>
  `${value < 0 ? "−" : ""}${kind === "money" ? "$" : ""}${short.format(Math.abs(value))}`;

export type Scale = { low: number; high: number; ticks: { value: number; text: string }[] };

/** Round numbers from the lowest value to the highest, with 0 always in it. */
export function scaleOf(kind: Kind, values: number[]): Scale {
  if (kind === "grade") {
    const names = GRADES.slice(1).map((value) => ({ value, text: gradeOf(value) }));
    return {
      low: 0,
      high: Math.max(FIELD_TOP, ...values),
      ticks: [{ value: 0, text: "None" }, ...names],
    };
  }
  const [least, most] = [Math.min(0, ...values), Math.max(0, ...values)];
  const rough = Math.max(1, (most - least) / 3);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((n) => n * power >= rough)! * power;
  const [from, to] = [Math.floor(least / step), Math.max(1, Math.ceil(most / step))];
  const ticks = Array.from({ length: to - from + 1 }, (_, n) => {
    const value = (from + n) * step;
    return { value, text: tickText(kind, value) };
  });
  return { low: from * step, high: to * step, ticks };
}

export const down = ({ low, high }: Scale, value: number) =>
  100 - ((value - low) / (high - low)) * 100;
/** How far along the time the readings cover. */
export function across(readings: Reading[], step: number): number {
  const [first, last] = [readings[0]!.step, readings.at(-1)!.step];
  return last > first ? ((step - first) / (last - first)) * 100 : 100;
}

export const pathOf = (readings: Reading[], measure: Measure, scale: Scale) =>
  readings
    .map((each, n) => {
      const [x, y] = [across(readings, each.step), down(scale, valueOf(measure, each))];
      return `${n ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join("");
