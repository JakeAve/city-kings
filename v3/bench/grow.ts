import {
  act,
  type Action,
  type Business,
  type City,
  type Density,
  layers,
  pack,
  report,
  type RuleChanges,
  step,
  type Taxes,
  unpack,
  withChanges,
} from "../src/sim/index";
import { CITIES } from "./cities";
import { build } from "./pen";
import { QUICK } from "./quick";

/** Numbers of `RULES` to try, by their path: `{ "crime.base": 30 }`. */
export type Tries = Record<string, number | number[]>;
export interface Job {
  /** A kind of city from `CITIES`. With `text`, only a name for the table. */
  id: string;
  seed: number;
  tries: Tries;
  /** The same city with other choices: all homes, Shops and Works on this land, and these taxes. */
  density?: Density;
  taxes?: Taxes;
  /** Stops after so many blocks of weeks, settled or not, where that is enough to see. */
  blocks?: number;
  /** Gives the traffic too. */
  traffic?: boolean;
  /** A saved city to start from. */
  text?: string;
}
/** How one city turned out. */
export interface Row {
  id: string;
  name: string;
  seed: number;
  /** Its people hardly changed any more at the end. */
  settled: boolean;
  weeks: number;
  /** Every number of `report`, by its path, as the average of the last weeks. */
  numbers: Record<string, number>;
  /** Of the saved city at the end. The same number is the same city, to the last byte. */
  hash?: number;
  /** How full each tile of road is at the end, if the job asks for it. */
  traffic?: number[];
}

/** The rules of every test city, unless others are tried. The table in the plans was made with this tax. */
const TEST_RULES: RuleChanges = { ...QUICK, money: { tax: 9 } };
/**
 * A city is measured in blocks of weeks: so many that a lot with everything it needs grows `GROWS` times, because a
 * slow city would look calm in a short one. It has settled when its people change by less than `SHARE` or `FEW`, `CALM`
 * blocks in a row. Small cities look calm early and still creep on, so all grow for `LEAST` blocks.
 */
const GROWS = 3;
const LOOKS = 5;
const CALM = 2;
const SHARE = 0.005;
const FEW = 20;
const LEAST = 10;
const MOST = 30;

export function withTries(rules: RuleChanges, tries: Tries): RuleChanges {
  const all = structuredClone(rules) as Record<string, unknown>;
  for (const [path, value] of Object.entries(tries)) {
    const names = path.split(".");
    const last = names.pop()!;
    let at = all;
    for (const name of names) at = (at[name] ??= {}) as Record<string, unknown>;
    at[last] = value;
  }
  return all;
}

function open({ text, seed, tries }: Job): City {
  const saved = unpack(text!);
  // A new object, because the engine remembers the rules of the old one. Other dice give another future.
  const city: City = { ...saved, dice: seed, rules: withTries(saved.rules, tries) };
  const set = (action: Action) => {
    const { ok, why } = act(city, action);
    if (!ok) throw new Error(why ?? "The game doesn't allow this");
  };
  // These rules are only what a new city begins with.
  const { "money.tax": tax, "money.fare": fare, "business.price": share } = tries;
  if (typeof tax === "number")
    set({
      do: "taxes",
      rates: { low: tax, middle: tax, high: tax, shops: tax, offices: tax, works: tax },
    });
  if (typeof fare === "number") set({ do: "fare", dollars: fare });
  if (typeof share === "number")
    for (const business of Object.keys(city.prices) as Business[])
      set({ do: "price", business, share });
  return city;
}

function flatten(from: object, path = "", into: Record<string, number> = {}) {
  for (const [key, value] of Object.entries(from))
    if (typeof value === "number") into[path + key] = value;
    else if (value && typeof value === "object" && !Array.isArray(value))
      flatten(value, `${path}${key}.`, into);
  return into;
}

/** Grows a city until it settles. */
export function grow(job: Job): Row {
  const plan = CITIES.find((each) => each.id === job.id);
  if (!plan && !job.text) throw new Error(`There is no kind of city called ${job.id}`);
  const city = job.text
    ? open(job)
    : build(plan!.name, plan!.draw, job.seed, withTries(TEST_RULES, job.tries), job.density);
  if (job.taxes) act(city, { do: "taxes", rates: job.taxes });
  let numbers: Record<string, number> = {};
  // A whole number of weeks between two looks.
  const each = Math.ceil(GROWS / withChanges(city.rules).growth.grow / LOOKS);
  let [before, calm, blocks] = [0, 0, 0];
  while (
    blocks < (job.blocks ?? LEAST) ||
    (job.blocks === undefined && calm < CALM && blocks < MOST)
  ) {
    numbers = {};
    for (let week = 1; week <= each * LOOKS; week++) {
      step(city);
      if (week % each) continue;
      for (const [path, n] of Object.entries(flatten(report(city))))
        numbers[path] = (numbers[path] ?? 0) + n / LOOKS;
    }
    blocks++;
    if (plan?.later?.block === blocks) {
      const { ok, why } = act(city, plan.later.action);
      if (!ok) throw new Error(why ?? "The game doesn't allow this");
    }
    const change = Math.abs(numbers.people! - before);
    calm = blocks > 1 && change <= Math.max(FEW, before * SHARE) ? calm + 1 : 0;
    before = numbers.people!;
  }
  return {
    id: job.id,
    name: plan?.name ?? city.name,
    seed: job.seed,
    settled: calm >= CALM,
    weeks: blocks * each * LOOKS,
    numbers,
    hash: (JSON.parse(pack(city)) as { checksum: number }).checksum,
    // More digits would only make a saved result bigger.
    ...(job.traffic && {
      traffic: Array.from(layers(city).traffic!, (n) => Math.round(n * 1000) / 1000),
    }),
  };
}

/** It can live like this: it has settled, people live there, and it earns money. */
export const works = ({ settled, numbers }: Row) =>
  settled && numbers.people! > 0 && numbers["budget.net"]! > 0;
