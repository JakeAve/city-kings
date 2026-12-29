import { type City, SIZE, Stop, Use } from "./city";
import { isLot, type Need, missingFor, totalsOf } from "./growth";
import { desireAt } from "./income";
import { moneyByTile } from "./money";
import { loadAt, roomAt } from "./network";
import { supplyLayer } from "./supply";
import { streetsNear } from "./transit";
import { layoutOf, lifeOf, rulesOf } from "./world";

const each = (value: (i: number) => number) => {
  const all = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) all[i] = value(i);
  return all;
};
/** The part of the people of each home, in percent. */
const ofHomes = (city: City, part: Float32Array) => {
  const { door } = layoutOf(city).streets;
  return each((i) => {
    if (city.use[i] !== Use.Homes || !city.level[i]) return NaN;
    return door[i]! < 0 ? 100 : part[i]! * 100;
  });
};
const totals = (city: City) => totalsOf(city, rulesOf(city), layoutOf(city), lifeOf(city));

/** Each is only worked out when somebody asks for it. */
const LAYERS_OF = {
  landValue: (city) => city.value.slice(),
  crime: (city) => lifeOf(city).surroundings.crime.slice(),
  pollution: (city) => lifeOf(city).surroundings.pollution.slice(),
  traffic: (city) => {
    const { net } = layoutOf(city);
    return each((i) => (city.use[i] === Use.Road ? loadAt(net, i) / roomAt(net, i) : 0));
  },
  homesWithoutShop: (city) => ofHomes(city, lifeOf(city).traffic.shopless),
  homesWithoutWork: (city) => ofHomes(city, lifeOf(city).traffic.jobless),
  // 1, 2 and 3 for low, middle and high.
  income: (city) => each((i) => (city.use[i] === Use.Homes && city.level[i] ? city.income[i]! : 0)),
  power: (city) => {
    const [grid, { power }] = [layoutOf(city).power, totals(city)];
    return each((i) => supplyLayer(grid, power, i));
  },
  water: (city) => {
    const [grid, { water }] = [layoutOf(city).water, totals(city)];
    return each((i) => supplyLayer(grid, water, i));
  },
  heritage: (city) => each((i) => city.heritage[i]!),
  police: (city) => lifeOf(city).surroundings.cover.police.slice(),
  fire: (city) => lifeOf(city).surroundings.cover.fire.slice(),
  // How many stations are in reach on foot, of streets and of the lots at them.
  stations: (city) => {
    const { reach } = rulesOf(city).transit.station;
    const { door } = layoutOf(city).streets;
    const stations = new Uint8Array(SIZE);
    for (let i = 0; i < SIZE; i++)
      if (city.stops[i]! & Stop.Station)
        for (const { tile } of streetsNear(city, i, reach)) stations[tile]!++;
    return each((i) => stations[city.use[i] === Use.Road ? i : door[i]!] ?? 0);
  },
  // Dollars a month. A building's are shared out over its tiles.
  brings: (city) => moneyByTile(city).brings,
  costs: (city) => moneyByTile(city).costs,
} satisfies Record<string, (city: City) => Float32Array>;
export type LayerName = keyof typeof LAYERS_OF;
export const LAYER_NAMES = Object.keys(LAYERS_OF) as LayerName[];

/** What a map can be colored by, one value a tile. It is NaN where the layer has nothing to say. */
export function layer(city: City, name: LayerName): Float32Array {
  // This also switches to the size of this city's map.
  rulesOf(city);
  return LAYERS_OF[name](city);
}
export const layers = (city: City) =>
  Object.fromEntries(LAYER_NAMES.map((name) => [name, layer(city, name)])) as Record<
    LayerName,
    Float32Array
  >;

/** The lots that wait for one thing first: 1 for each of them. `growing` and `noStreet` as in the report. */
export function heldBack(city: City, reason: Need | "growing" | "noStreet"): Float32Array {
  const [rules, layout, life] = [rulesOf(city), layoutOf(city), lifeOf(city)];
  const totals = totalsOf(city, rules, layout, life);
  const { door } = layout.streets;
  return Float32Array.from(city.use, (use, i) => {
    if (!isLot(use)) return 0;
    if (door[i]! < 0) return reason === "noStreet" ? 1 : 0;
    const limit = desireAt(city, rules, layout, life, i);
    return (missingFor(city, rules, layout, life, totals, i, limit)[0] ?? "growing") === reason
      ? 1
      : 0;
  });
}
