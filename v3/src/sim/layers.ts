import { type City, SIZE, Use } from "./city";
import { isLot, type Need, reasonOf, totalsOf } from "./growth";
import { putUpOf } from "./income";
import { moneyByTile } from "./money";
import { layoutOf, lifeOf, rulesOf } from "./world";

/** What a map can be colored by, one value a tile. */
export function layers(city: City): Record<string, Float32Array> {
  const [rules, layout, life] = [rulesOf(city), layoutOf(city), lifeOf(city)];
  const { net, streets } = layout;
  const { crime, pollution, cover } = life.surroundings;
  const { power, water } = totalsOf(city, rules, layout, life);
  const each = (value: (i: number) => number) =>
    Float32Array.from({ length: SIZE }, (_, i) => value(i));
  // 1 for a lot by a paved road, while there is enough for everyone.
  const served = ({ makes, uses }: typeof power) =>
    each((i) => (makes > 0 && makes >= uses ? streets.paved[i]! : 0));
  return {
    landValue: city.value.slice(),
    crime: crime.slice(),
    pollution: pollution.slice(),
    traffic: each((i) => (city.use[i] === Use.Road ? net.load[i]! / net.room[i]! : 0)),
    // 1, 2 and 3 for low, middle and high.
    income: each((i) => (city.use[i] === Use.Homes && city.level[i] ? city.income[i]! : 0)),
    power: served(power),
    water: served(water),
    police: cover.police.slice(),
    fire: cover.fire.slice(),
    // Dollars a month. A building's are shared out over its tiles.
    ...moneyByTile(city),
  };
}

/** The lots that wait for one thing first: 1 for each of them. `growing` and `noStreet` as in the report. */
export function heldBack(city: City, reason: Need | "growing" | "noStreet"): Float32Array {
  const [rules, layout, life] = [rulesOf(city), layoutOf(city), lifeOf(city)];
  const totals = totalsOf(city, rules, layout, life);
  const { door } = layout.streets;
  return Float32Array.from(city.use, (use, i) => {
    if (!isLot(use)) return 0;
    if (door[i]! < 0) return reason === "noStreet" ? 1 : 0;
    const limit = Object.values(putUpOf(city, rules, layout, life, i)).reduce((a, b) => a + b, 0);
    return reasonOf(city, rules, layout, life, totals, i, limit) === reason ? 1 : 0;
  });
}
