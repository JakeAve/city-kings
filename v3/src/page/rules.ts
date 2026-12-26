import { type RuleChanges, RULES, type Rules, withChanges } from "../sim";

export interface Leaf {
  /** Such as ["roads", "avenue", "price"]. */
  path: string[];
  value: number;
  base: number;
}

/** Every single number of the rules, now and before any change. */
export function leaves(changes: RuleChanges): Leaf[] {
  const found: Leaf[] = [];
  const visit = (now: unknown, base: unknown, path: string[]) => {
    if (typeof now === "number") found.push({ path, value: now, base: base as number });
    else
      for (const [key, next] of Object.entries(now as object))
        visit(next, (base as Record<string, unknown>)[key], [...path, key]);
  };
  visit(withChanges(changes), RULES, []);
  return found;
}

/** The changes a city needs so that one more number is different. A number that is as it was isn't a change. */
export function withNumber(changes: RuleChanges, path: string[], value: number): RuleChanges {
  const rules = structuredClone(withChanges(changes)) as Rules;
  let at = rules as unknown as Record<string, unknown>;
  for (const key of path.slice(0, -1)) at = at[key] as Record<string, unknown>;
  at[path.at(-1)!] = value;
  return (differences(RULES, rules) ?? {}) as RuleChanges;
}

function differences(from: unknown, to: unknown): unknown {
  if (typeof to === "number") return to === from ? undefined : to;
  const base = from as Record<string, unknown>;
  const changed = Object.entries(to as object)
    .map(([key, next]) => [key, differences(base[key], next)] as const)
    .filter(([, next]) => next !== undefined);
  if (!changed.length) return undefined;
  // A list is always replaced whole.
  return Array.isArray(to) ? to : Object.fromEntries(changed);
}
