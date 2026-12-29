import type { Rules } from "../balance";
import { type City, hash, type Income, incomeOf, INCOMES, Use } from "./city";
import type { Due } from "./turns";
import { greenOf, quietOf, valueOf, type ValueParts, valueParts } from "./value";
import type { Layout, Life } from "./world";

/** How much people or firms want to build on a lot: points that are added up, and the part that the tax leaves of them. */
export interface Desire {
  parts: Record<string, number>;
  /** From 0 to 1. */
  tax: number;
}
const between0And1 = (n: number) => Math.max(0, Math.min(1, n));
/** From 0 to 1. */
export const totalOf = ({ parts, tax }: Desire) => {
  let sum = 0;
  for (const name in parts) sum += parts[name]!;
  return between0And1(sum) * tax;
};

/** What is left of a desire with this tax. `gives` says how much the place gives, from 0 to 1. */
export function taxLeaves({ income }: Rules, who: Income | "firms", rate: number, gives: number) {
  const { fine, sharp, keeps, none } = income.tax[who];
  const felt = rate - income.tax.ease * gives;
  if (felt <= fine) return 1;
  if (felt < sharp) return 1 - ((1 - keeps) * (felt - fine)) / (sharp - fine);
  return Math.max(0, (keeps * (none - felt)) / (none - sharp));
}

/** How fast a lot fills beside others, around 1. People differ, and it is always the same for the same lot. */
export const tasteOf = (city: City, rules: Rules, i: number) =>
  1 + (hash(city.seed, i, 1) * 2 - 1) * rules.income.taste;

/** What a home gets, each from 0 to 1. Safety can be below 0. */
function comforts(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  i: number,
  parts: Pick<ValueParts, "parks" | "water">,
) {
  const { at, unknown } = rules.income;
  const { traffic, surroundings } = life;
  const isLivedIn = city.level[i]! > 0;
  return {
    safe: Math.max(-1, 1 - surroundings.crime[i]! / at.crime),
    green: between0And1((parts.parks + parts.water) / at.green),
    near: isLivedIn ? between0And1((at.far - traffic.minutes[i]!) / (at.far - at.near)) : unknown,
    shops: isLivedIn ? 1 - traffic.shopless[i]! : unknown,
    calm: quietOf(rules, layout, life, i),
  };
}
type Comforts = ReturnType<typeof comforts>;

function homeDesire(
  city: City,
  rules: Rules,
  life: Life,
  i: number,
  income: Income,
  gets: Comforts,
): Desire {
  const wants = rules.income.wants[income];
  const { safe, green, near, shops, calm } = gets;
  const gives = between0And1((Math.max(0, safe) + green + near + shops + calm) / 5);
  return {
    parts: {
      base: wants.base,
      safe: wants.safe * safe,
      green: wants.green * green,
      near: wants.near * near,
      shops: wants.shops * shops,
      calm: wants.calm * calm,
      fun: wants.fun * 100 * life.businesses.boost.homes,
      neighbors: rules.income.wants.neighbors * life.surroundings.neighbors[i]!,
    },
    tax: taxLeaves(rules, income, city.taxes[income], gives),
  };
}
/** An empty lot goes by the open ones on its street, or it would open and then find the tax too high. */
const isBusyKnown = (city: City, layout: Layout, life: Life, i: number) =>
  city.level[i]! > 0 ||
  life.traffic[city.use[i] === Use.Shops ? "countersAt" : "lotJobsAt"][layout.streets.door[i]!]! >
    0;
function firmDesire(city: City, rules: Rules, layout: Layout, life: Life, i: number): Desire {
  const { base, safe, busy, trade } = rules.income.firmWants;
  const door = layout.streets.door[i]!;
  const isShops = city.use[i] === Use.Shops;
  const staffed = life.traffic.staffed[door]!;
  const full =
    isShops && !city.office[i]
      ? Math.min(staffed, life.traffic.shoppers[door]! + life.businesses.visitors[i]!)
      : staffed;
  const isSafe = Math.max(-1, 1 - life.surroundings.crime[i]! / rules.income.at.crime);
  const isBusy = isBusyKnown(city, layout, life, i) ? Math.min(1, full) : rules.income.unknown;
  const gives = between0And1((Math.max(0, isSafe) + isBusy) / 2);
  return {
    parts: {
      base,
      safe: safe * isSafe,
      busy: busy * isBusy,
      trade: trade * 100 * life.businesses.boost[isShops ? "shops" : "works"],
      neighbors: rules.income.wants.neighbors * life.surroundings.neighbors[i]!,
    },
    tax: taxLeaves(rules, "firms", city.taxes[isShops ? "shops" : "works"], gives),
  };
}
type Lot = [city: City, rules: Rules, layout: Layout, life: Life, i: number];
/** The desire of whoever is on this lot now, or would come. */
export function desireOf(...[city, rules, layout, life, i]: Lot): Desire {
  if (city.use[i] !== Use.Homes) return firmDesire(city, rules, layout, life, i);
  const gets = comforts(city, rules, layout, life, i, greenOf(rules, layout, i));
  return homeDesire(city, rules, life, i, incomeOf(city, i), gets);
}
/** The same as one number from 0 to 1. */
export const desireAt = (...lot: Lot): number => totalOf(desireOf(...lot));

/**
 * How much each part of the desire can still rise for whoever is on this lot now, the most first. Without what an empty
 * lot can't know yet.
 */
export function risesOf(...lot: Lot): { part: string; by: number }[] {
  const [city, rules, layout, life, i] = lot;
  const { wants, firmWants: firm } = rules.income;
  const { stadium, runway, pier } = rules.business;
  const most = (use: "homes" | "shops" | "works") =>
    100 * (stadium.boost[use] + runway.boost[use] + pier.boost[use]);
  const now = desireOf(...lot);
  let best: Record<string, number>;
  if (city.use[i] === Use.Homes) {
    const { safe, green, near, shops, calm, fun } = wants[incomeOf(city, i)];
    best = { safe, green, calm, fun: fun * most("homes") };
    if (city.level[i]) Object.assign(best, { near, shops });
  } else {
    best = {
      safe: firm.safe,
      trade: firm.trade * most(city.use[i] === Use.Shops ? "shops" : "works"),
    };
    if (isBusyKnown(city, layout, life, i)) best.busy = firm.busy;
  }
  best.neighbors = wants.neighbors;
  const sum = totalOf({ parts: now.parts, tax: 1 });
  return [
    { part: "tax", by: sum * (1 - now.tax) },
    ...Object.entries(best).map(([part, points]) => ({
      part,
      by: (points - now.parts[part]!) * now.tax,
    })),
  ].sort((a, b) => b.by - a.by);
}

/** The income that fits this land value. People already there stay until it is well past a line. */
function fitting(rules: Rules, value: number, was: number): number {
  const { low, high, margin } = rules.income.lines;
  if (!was) return value < low ? 1 : value > high ? 3 : 2;
  if (was === 2) return value < low - margin ? 1 : value > high + margin ? 3 : 2;
  if (was === 1) return value > low + margin ? 2 : 1;
  return value < high - margin ? 2 : 3;
}

/**
 * A week passes for land value and for who lives where. Lots that had to wait for their turn change as much as in all the
 * weeks since the last one.
 */
export function settle(city: City, rules: Rules, layout: Layout, life: Life, due?: Due) {
  const { accepts, hardship } = rules.income;
  for (const i of due?.lots ?? layout.streets.inRows) {
    const weeks = due ? due.weeks[due.districts.of[i]!]! : 1;
    const speed = 1 - (1 - rules.value.speed) ** weeks;
    const parts = valueParts(city, rules, layout, life, i);
    city.value[i]! += (valueOf(rules, parts) - city.value[i]!) * speed;
    if (city.use[i] !== Use.Homes) continue;
    let income = (city.natural[i] = fitting(rules, city.value[i]!, city.natural[i]!));
    const lacking = city.hardship[i]!;
    income = Math.min(
      income,
      lacking >= hardship.falls[1]! ? 1 : lacking >= hardship.falls[0]! ? 2 : 3,
    );
    // Where a place gives people too little, or the tax is too high for them, those of the income below come instead.
    if (income > 1) {
      const gets = comforts(city, rules, layout, life, i, parts);
      const isWanted = (level: number) => {
        const line = accepts.from - (level === city.income[i] ? accepts.margin : 0);
        return totalOf(homeDesire(city, rules, life, i, INCOMES[level - 1]!, gets)) >= line;
      };
      while (income > 1 && !isWanted(income)) income--;
    }
    city.income[i] = income;
  }
}
