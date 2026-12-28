import type { Rules } from "../balance";
import { type City, hash, type Income, incomeOf, INCOMES, Use, WEEKS_A_MONTH } from "./city";
import { takesTurns } from "./trips";
import { quietOf, valueOf, type ValueParts, valueParts } from "./value";
import type { Layout, Life } from "./world";

/** The highest tax rate the people of a lot put up with, as a sum. */
export type PutUp = Record<string, number>;
/** Written out, because every lot asks and a list for each would be slow. */
const sumOfHome = (p: ReturnType<typeof homePutsUp>) =>
  p.base + p.taste + p.safe + p.green + p.near + p.shops + p.calm + p.fun;
const sumOfFirm = (p: ReturnType<typeof firmPutsUp>) =>
  p.base + p.taste + p.safe + p.busy + p.trade;
const between0And1 = (n: number) => Math.max(0, Math.min(1, n));
/** People differ, so not all leave at once. */
const taste = (city: City, rules: Rules, i: number) =>
  (hash(city.seed, i, 1) * 2 - 1) * rules.income.putUp.spread;

/** What a home gets for its tax, each from 0 to 1. Safety can be below 0. */
function comforts(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  i: number,
  parts: ValueParts,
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
export type Comforts = ReturnType<typeof comforts>;

function homePutsUp(
  city: City,
  rules: Rules,
  life: Life,
  i: number,
  income: Income,
  gets: Comforts,
) {
  const { base, fun } = rules.income.putUp;
  const weight = rules.income.putUp[income];
  return {
    base,
    taste: taste(city, rules, i),
    safe: weight.safe * gets.safe,
    green: weight.green * gets.green,
    near: weight.near * gets.near,
    shops: weight.shops * gets.shops,
    calm: weight.calm * gets.calm,
    fun: fun * 100 * life.businesses.boost.homes,
  };
}
function firmPutsUp(city: City, rules: Rules, layout: Layout, life: Life, i: number) {
  const { base, safe, busy, trade } = rules.income.firmPutsUp;
  const door = layout.streets.door[i]!;
  const isShops = city.use[i] === Use.Shops;
  const staffed = life.traffic.staffed[door]!;
  const full =
    isShops && !city.office[i]
      ? Math.min(staffed, life.traffic.shoppers[door]! + life.businesses.visitors[i]!)
      : staffed;
  // An empty lot goes by the open ones on its street, or it would open and then find the tax too high.
  const isKnown = city.level[i] || life.traffic[isShops ? "countersAt" : "lotJobsAt"][door];
  return {
    base,
    taste: taste(city, rules, i),
    safe: safe * Math.max(-1, 1 - life.surroundings.crime[i]! / rules.income.at.crime),
    busy: busy * (isKnown ? Math.min(1, full) : rules.income.unknown),
    trade: trade * 100 * life.businesses.boost[isShops ? "shops" : "works"],
  };
}
type Lot = [city: City, rules: Rules, layout: Layout, life: Life, i: number];
function homeAt(...[city, rules, layout, life, i]: Lot) {
  const parts = valueParts(city, rules, layout, life, i);
  const gets = comforts(city, rules, layout, life, i, parts);
  return homePutsUp(city, rules, life, i, incomeOf(city, i), gets);
}
/** The sum for whoever is on this lot now. */
export const putUpOf = (...lot: Lot): PutUp =>
  lot[0].use[lot[4]] === Use.Homes ? homeAt(...lot) : firmPutsUp(...lot);
export const rateOf = (city: City, i: number) =>
  city.taxes[
    city.use[i] === Use.Homes ? incomeOf(city, i) : city.use[i] === Use.Shops ? "shops" : "works"
  ];

/** The income that fits this land value. People already there stay until it is well past a line. */
function fitting(rules: Rules, value: number, was: number): number {
  const { low, high, margin } = rules.income.lines;
  if (!was) return value < low ? 1 : value > high ? 3 : 2;
  if (was === 2) return value < low - margin ? 1 : value > high + margin ? 3 : 2;
  if (was === 1) return value > low + margin ? 2 : 1;
  return value < high - margin ? 2 : 3;
}

/** The highest tax rate that whoever is on this lot puts up with. */
export const limitOf = (...lot: Lot): number =>
  lot[0].use[lot[4]] === Use.Homes ? sumOfHome(homeAt(...lot)) : sumOfFirm(firmPutsUp(...lot));

/**
 * A week passes for land value and for who lives where. A city that `takesTurns` does a quarter of its lots each week, and
 * those then change as much as in a month.
 */
export function settle(city: City, rules: Rules, layout: Layout, life: Life) {
  const { lots } = layout.streets;
  const turns = takesTurns(rules, layout) ? WEEKS_A_MONTH : 1;
  const speed = 1 - (1 - rules.value.speed) ** turns;
  for (let n = city.week % turns; n < lots.length; n += turns) {
    const i = lots[n]!;
    const parts = valueParts(city, rules, layout, life, i);
    city.value[i]! += (valueOf(rules, parts) - city.value[i]!) * speed;
    if (city.use[i] !== Use.Homes) continue;
    const gets = comforts(city, rules, layout, life, i, parts);
    const limit = (income: number) =>
      sumOfHome(homePutsUp(city, rules, life, i, INCOMES[income - 1]!, gets));
    const rate = (income: number) => city.taxes[INCOMES[income - 1]!];
    let income = (city.natural[i] = fitting(rules, city.value[i]!, city.natural[i]!));
    // Where the tax is too high for them, people of the income below move in if theirs isn't.
    while (income > 1 && rate(income) > limit(income) && rate(income - 1) <= limit(income - 1))
      income--;
    city.income[i] = income;
  }
}
