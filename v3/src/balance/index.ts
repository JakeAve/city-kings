import { buildings, cityJobs, shore } from "./buildings";
import { business } from "./business";
import { counting } from "./counting";
import { cover } from "./cover";
import { crime } from "./crime";
import { farms } from "./farms";
import { growth } from "./growth";
import { income } from "./income";
import { land } from "./land";
import { money } from "./money";
import { power } from "./power";
import { roads } from "./roads";
import { ships, sites } from "./sites";
import { transit } from "./transit";
import { trips } from "./trips";
import { undo } from "./undo";
import { value } from "./value";
import { water } from "./water";

export { LAND, MAP, MAPS } from "./terrain";

/** Every number of the game. A city can carry changes to it: see `RuleChanges`. */
export const RULES = {
  roads,
  transit,
  trips,
  counting,
  land,
  buildings,
  cityJobs,
  shore,
  power,
  water,
  cover,
  value,
  crime,
  income,
  growth,
  money,
  business,
  sites,
  farms,
  ships,
  undo,
};
export type Rules = typeof RULES;

type Changes<T> = { [K in keyof T]?: T[K] extends number | number[] ? T[K] : Changes<T[K]> };
/** Some of the rules with other numbers, such as `{ crime: { base: 30 } }`. A list is replaced whole. */
export type RuleChanges = Changes<Rules>;

function merge(rules: object, changes: object, path: string): object {
  const out: Record<string, unknown> = { ...rules };
  for (const [key, next] of Object.entries<unknown>(changes as Record<string, unknown>)) {
    const old = Object.hasOwn(rules, key) ? (out[key] as object | number) : undefined;
    const name = `${path}${key}`;
    if (old === undefined) throw new Error(`There is no rule ${name}`);
    const isList = Array.isArray(old);
    if (
      typeof old === "number" ? !Number.isFinite(next) : typeof next !== "object" || next === null
    )
      throw new Error(`Rule ${name} has the wrong kind of value`);
    if (isList) {
      if (!Array.isArray(next) || next.length !== old.length || !next.every(Number.isFinite))
        throw new Error(`Rule ${name} needs ${old.length} numbers`);
      if (Math.min(...(next as number[])) < 0) throw new Error(`Rule ${name} can't be below 0`);
      out[key] = [...next];
    } else if (typeof old === "number" && old >= 0 && (next as number) < 0)
      throw new Error(`Rule ${name} can't be below 0`);
    else out[key] = typeof old === "number" ? next : merge(old, next as object, `${name}.`);
  }
  return out;
}

/** The rules with some changes. Throws if a change names a rule that doesn't exist. */
export const withChanges = (changes: RuleChanges): Rules => merge(RULES, changes, "") as Rules;
