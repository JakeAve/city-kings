import type { Rules } from "../balance";
import {
  around,
  type At,
  type Building,
  type BuildingType,
  type City,
  DENSITIES,
  type Density,
  type LotUse,
  isWater,
  Stop,
  Track,
  Use,
  xOf,
  yOf,
} from "./city";
import { lineUpkeep } from "./power";
import { area, type Field, fieldUpkeep, heritageIn, type Plan, refuse, wipe } from "./plan";
import { brokenBridge, isRoad, roadUpkeep } from "./roads";
import { floodFrom, whatFits } from "./sites";
import { giveAt } from "./water";
import { busUpkeep, ferryTiles, ferryUpkeep, trackUpkeep } from "./transit";

const LOT = {
  homes: Use.Homes,
  shops: Use.Shops,
  offices: Use.Shops,
  works: Use.Works,
  farm: Use.Farm,
  park: Use.Park,
  airport: Use.Airport,
  seaport: Use.Seaport,
} as const;

/** Nothing stands here: open land, or a lot that is still empty. A subway below it doesn't matter. */
const isFree = (city: City, i: number) =>
  !isWater(city, i) &&
  !city.heritage[i] &&
  city.track[i] !== Track.Rail &&
  (city.use[i] === Use.Empty ||
    (city.level[i] === 0 && city.use[i]! >= Use.Homes && city.use[i]! <= Use.Farm));

/** Marks land. Tiles where it can't be are left out. Land with a building of the same use only changes its density. */
export function planLots(
  city: City,
  rules: Rules,
  use: LotUse | Field,
  level: Density | null,
  from: At,
  to: At,
): Plan {
  const all = area(from, to);
  if (!all) return refuse("That is off the map");
  if (level === "ultralight" && use !== "homes") return refuse("Ultralight land is only for homes");
  const becomes = LOT[use];
  const office = use === "offices" ? 1 : 0;
  const isSame = (i: number) => city.use[i] === becomes && city.office[i] === office;
  const kind = level ? DENSITIES.indexOf(level) + 1 : 0;
  // A building too big for a lower density stays as it is.
  const top = level ? rules.land[level].top : Infinity;
  const tiles = all.filter((i) =>
    isSame(i)
      ? city.kind[i] !== kind && city.level[i]! <= top && !city.heritage[i]
      : isFree(city, i),
  );
  if (!tiles.length) return refuse(heritageIn(city, all) ?? "There is no free land here");
  const price = level ? rules.land[level].price : rules.land[use as Field].price;
  const upkeep = level ? 0 : rules.land[use as Field].upkeep;
  return {
    price: price * tiles.length,
    upkeep: tiles.reduce((sum, i) => sum + upkeep - fieldUpkeep(city, rules, i), 0),
    why: null,
    fits:
      use === "park" || use === "airport" || use === "seaport" || use === "farm"
        ? whatFits(city, rules, use, tiles)
        : undefined,
    apply: () => {
      for (const i of tiles) {
        if (!isSame(i)) wipe(city, i);
        city.use[i] = becomes;
        city.office[i] = office;
        city.kind[i] = kind;
      }
    },
  };
}

/** The tiles of a building. It may stick out of the map, so check first. */
export function plotOf(rules: Rules, { type, x, y }: Building): number[] {
  const { size } = rules.buildings[type];
  return area([x, y], [x + size - 1, y + size - 1]) ?? [];
}
export const buildingAt = (city: City, rules: Rules, i: number) =>
  city.use[i] === Use.Building
    ? city.buildings.find((each) => plotOf(rules, each).includes(i))
    : undefined;

/** A pump by enough water, or a dam in it. True for a building that needs none. */
export function hasWater(city: City, rules: Rules, building: Building): boolean {
  if (building.type !== "pump" && building.type !== "hydro") return true;
  const { reach, least } = rules.shore;
  const near = new Set<number>();
  for (const i of plotOf(rules, building))
    around(i, building.type === "pump" ? reach : 0, (tile) => void near.add(tile));
  const isWet = (i: number) => isWater(city, i);
  return [...near].some((i) => isWet(i) && floodFrom([i], isWet, least).length >= least);
}

export function planBuilding(city: City, rules: Rules, type: BuildingType, at: At): Plan {
  const [x, y] = at;
  const building: Building = { type, x, y };
  const { price, upkeep, size } = rules.buildings[type];
  const tiles = plotOf(rules, building);
  if (!tiles.length) return refuse("That is off the map");
  if (type === "hydro") {
    if (
      !tiles.every(
        (i) => isWater(city, i) && city.use[i] === Use.Empty && city.track[i] !== Track.Rail,
      )
    )
      return refuse(`A dam needs ${size} by ${size} tiles of open water`);
    if (city.ferries.some((ferry) => ferryTiles(ferry).some((i) => tiles.includes(i))))
      return refuse("A ferry sails here");
    if (!hasWater(city, rules, building))
      return refuse(`A dam needs at least ${rules.shore.least} tiles of water together`);
  } else if (!tiles.every((i) => isFree(city, i)))
    return refuse(heritageIn(city, tiles) ?? `It needs ${size} by ${size} tiles of free land`);
  if (type === "pump") {
    const { reach, least } = rules.shore;
    if (!hasWater(city, rules, building))
      return refuse(`It needs water within ${reach} tiles, at least ${least} tiles of it together`);
  }
  return {
    price,
    upkeep: tiles.reduce((sum, i) => sum - fieldUpkeep(city, rules, i), upkeep),
    why: null,
    fits: type === "pump" ? giveAt(city, rules, building) : undefined,
    apply: () => {
      for (const i of tiles) {
        wipe(city, i);
        city.use[i] = Use.Building;
      }
      city.buildings.push(building);
    },
  };
}

export type ClearWhat = "surface" | "track" | "powerLine" | "bus" | "busStop" | "ferry";

export function planClear(city: City, rules: Rules, what: ClearWhat, from: At, to: At): Plan {
  const all = area(from, to);
  if (!all) return refuse("That is off the map");
  const inIt = new Set(all);
  let upkeep = 0;
  let tiles: number[] = [];
  let apply = () => {};
  const clearBus = (i: number) => {
    city.bus[i] = 0;
    city.stops[i]! &= ~Stop.Bus;
  };
  if (what === "ferry") {
    const gone = city.ferries.filter((ferry) => inIt.has(ferry.from) || inIt.has(ferry.to));
    tiles = gone.map((ferry) => ferry.from);
    for (const ferry of gone) upkeep -= ferryUpkeep(rules, ferry);
    apply = () => {
      city.ferries = city.ferries.filter((ferry) => !gone.includes(ferry));
    };
  } else if (what === "track") {
    tiles = all.filter((i) => city.track[i] !== Track.None);
    for (const i of tiles) upkeep -= trackUpkeep(city, rules, i);
    apply = () => {
      for (const i of tiles) {
        city.track[i] = Track.None;
        city.stops[i]! &= ~Stop.Station;
      }
    };
  } else if (what === "powerLine") {
    tiles = all.filter((i) => city.powerLine[i]);
    for (const i of tiles) upkeep -= lineUpkeep(city, rules, i);
    apply = () => {
      for (const i of tiles) city.powerLine[i] = 0;
    };
  } else if (what === "busStop") {
    tiles = all.filter((i) => city.stops[i]! & Stop.Bus);
    upkeep -= tiles.length * rules.transit.bus.stopUpkeep;
    apply = () => tiles.forEach((i) => (city.stops[i]! &= ~Stop.Bus));
  } else if (what === "bus") {
    tiles = all.filter((i) => city.bus[i] || city.stops[i]! & Stop.Bus);
    for (const i of tiles) upkeep -= busUpkeep(city, rules, i);
    apply = () => tiles.forEach(clearBus);
  } else {
    const gone = city.buildings.filter((each) => plotOf(rules, each).some((i) => inIt.has(i)));
    const plots = gone.flatMap((each) => plotOf(rules, each));
    tiles = [...new Set([...all.filter((i) => city.use[i] !== Use.Empty), ...plots])];
    const why = heritageIn(city, tiles);
    if (why) return refuse(why);
    const after: City = { ...city, use: city.use.slice() };
    for (const i of tiles) after.use[i] = Use.Empty;
    const cut = brokenBridge(city, rules, after);
    if (cut !== undefined)
      return refuse(`Clear the bridge at ${xOf(cut)}, ${yOf(cut)} from bank to bank`);
    for (const each of gone) upkeep -= rules.buildings[each.type].upkeep;
    for (const i of tiles) {
      if (isRoad(city, i)) upkeep -= roadUpkeep(city, rules, i) + busUpkeep(city, rules, i);
      upkeep -= fieldUpkeep(city, rules, i);
    }
    apply = () => {
      for (const i of tiles) {
        wipe(city, i);
        clearBus(i);
      }
      city.buildings = city.buildings.filter((each) => !gone.includes(each));
    };
  }
  if (!tiles.length) return refuse("There is nothing to clear here");
  return { price: rules.land.clear * tiles.length, upkeep, why: null, apply };
}
