import { type City, SIZE, Stop, Use } from "./city";
import { isLot, type Need, missingFor, totalsOf } from "./growth";
import { putUpOf } from "./income";
import { moneyByTile } from "./money";
import { loadAt, roomAt } from "./network";
import { supplyLayer } from "./supply";
import { streetsNear } from "./transit";
import { layoutOf, lifeOf, rulesOf } from "./world";

/** What a map can be colored by, one value a tile. It is NaN where the layer has nothing to say. */
export function layers(city: City): Record<string, Float32Array> {
  const [rules, layout, life] = [rulesOf(city), layoutOf(city), lifeOf(city)];
  const { net, streets } = layout;
  const { crime, pollution, cover } = life.surroundings;
  const { power, water } = totalsOf(city, rules, layout, life);
  const stations = new Uint8Array(SIZE);
  for (let i = 0; i < SIZE; i++)
    if (city.stops[i]! & Stop.Station)
      for (const { tile } of streetsNear(city, i, rules.transit.station.reach)) stations[tile]!++;
  /** The part of the people of each home, in percent. */
  const ofHomes = (part: Float32Array) =>
    each((i) => {
      if (city.use[i] !== Use.Homes || !city.level[i]) return NaN;
      return streets.door[i]! < 0 ? 100 : part[i]! * 100;
    });
  const each = (value: (i: number) => number) =>
    Float32Array.from({ length: SIZE }, (_, i) => value(i));
  return {
    landValue: city.value.slice(),
    crime: crime.slice(),
    pollution: pollution.slice(),
    traffic: each((i) => (city.use[i] === Use.Road ? loadAt(net, i) / roomAt(net, i) : 0)),
    homesWithoutShop: ofHomes(life.traffic.shopless),
    homesWithoutWork: ofHomes(life.traffic.jobless),
    // 1, 2 and 3 for low, middle and high.
    income: each((i) => (city.use[i] === Use.Homes && city.level[i] ? city.income[i]! : 0)),
    power: each((i) => supplyLayer(layout.power, power, i)),
    water: each((i) => supplyLayer(layout.water, water, i)),
    heritage: each((i) => city.heritage[i]!),
    police: cover.police.slice(),
    fire: cover.fire.slice(),
    // How many stations are in reach on foot, of streets and of the lots at them.
    stations: each((i) => stations[city.use[i] === Use.Road ? i : streets.door[i]!] ?? 0),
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
    return (missingFor(city, rules, layout, life, totals, i, limit)[0] ?? "growing") === reason
      ? 1
      : 0;
  });
}
