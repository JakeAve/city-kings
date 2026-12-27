import { type City, SIZE, Stop, Use } from "./city";
import { totalsOf } from "./growth";
import { streetsNear } from "./transit";
import { layoutOf, lifeOf, rulesOf } from "./world";

/** What a map can be colored by, one value a tile. */
export function layers(city: City): Record<string, Float32Array> {
  const [rules, layout, life] = [rulesOf(city), layoutOf(city), lifeOf(city)];
  const { net, streets } = layout;
  const { crime, pollution, cover } = life.surroundings;
  const { power, water } = totalsOf(city, rules, layout, life);
  const stations = new Uint8Array(SIZE);
  for (let i = 0; i < SIZE; i++)
    if (city.stops[i]! & Stop.Station)
      for (const { tile } of streetsNear(city, i, rules.transit.station.reach)) stations[tile]!++;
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
    // How many stations are in reach on foot, of streets and of the lots at them.
    stations: each((i) => stations[city.use[i] === Use.Road ? i : streets.door[i]!] ?? 0),
  };
}
