// How a city changes as time passes. No DOM, no canvas, no Svelte, no clock and no `Math.random`: the same city
// always has the same next day.

import {
  CATCH_UP,
  CUT_OFF_SIZE,
  DAYS_IN_MONTH,
  DAYS_IN_YEAR,
  FASTEST,
  HOLDS,
  LAND_GRADES,
  LAND_SLACK,
  NEGLECT_PACE,
  OUTSIDE_JOBS,
  PEOPLE_PER_JOB,
  POWER_USE,
  ROAD_REACH,
  SETTLERS,
  SHOP_JOBS_PER_PERSON,
  SHRINK_PACE,
  SOON,
  SPARE,
  SPARE_ROOM,
  TAX_PUTS_OFF,
  TAX_TAKES_ROOM,
  USUAL_TAX,
  WORKS_JOBS_PER_PERSON,
} from "./balance";
import { isRoad, isZone, ZONES, type City, type Zone } from "./city";
import { chance } from "./chance";
import { burn } from "./fire";
import { biggest, landOf, type LandValue } from "./land";
import { passDay } from "./money";
import { NOT_JOINED, POWERED, powerOf, type Power } from "./power";
import { NO_ROAD, trafficOf, type Traffic } from "./traffic";

export type Demand = {
  /** People in Homes, jobs in Shops and Works. */
  has: number;
  /** How many the city would like. */
  wants: number;
  /** Lots shrink above this. Between `wants` and here nothing changes, so they don't flicker. */
  most: number;
};

/** Worked out from the buildings each time and never kept, so it can't disagree with them. */
export function demand({ tiles, sizes, money }: City, tax = money.tax): Record<Zone, Demand> {
  const has = { homes: 0, shops: 0, works: 0 };
  for (let at = 0; at < tiles.length; at++) {
    const land = tiles[at]!;
    if (isZone(land)) has[land] += HOLDS[land][sizes[at]!]!;
  }
  const over = tax - USUAL_TAX;
  const pull = 1 - over * TAX_PUTS_OFF;
  const room = Math.max(0, 1 - Math.max(0, over) * TAX_TAKES_ROOM);
  const wants = {
    homes: (has.shops + has.works) * PEOPLE_PER_JOB + SETTLERS,
    shops: has.homes * SHOP_JOBS_PER_PERSON,
    works: has.homes * WORKS_JOBS_PER_PERSON + OUTSIDE_JOBS,
  };
  const of = (zone: Zone): Demand => {
    const wanted = wants[zone] * pull;
    const most = wanted * (1 + (SPARE - 1) * room) + SPARE_ROOM[zone] * room;
    return { has: has[zone], wants: wanted, most };
  };
  return { homes: of("homes"), shops: of("shops"), works: of("works") };
}

/** Whether a road is close enough for a lot to grow. */
export function nearRoad({ width, height, tiles }: City, at: number): boolean {
  const col = at % width;
  const row = (at - col) / width;
  const [left, right] = [Math.max(0, col - ROAD_REACH), Math.min(width - 1, col + ROAD_REACH)];
  const bottom = Math.min(height - 1, row + ROAD_REACH);
  for (let r = Math.max(0, row - ROAD_REACH); r <= bottom; r++)
    for (let c = left; c <= right; c++) if (isRoad(tiles[r * width + c]!)) return true;
  return false;
}

/** How likely one lot is to change today, so that together they close part of the gap. */
const pace = (gap: number, zone: Zone, lots: number) =>
  Math.min(FASTEST, (Math.max(0, gap) * CATCH_UP) / (lots * HOLDS[zone][1]));

/** How many lots of a zone have a road close enough. The rest don't count, or zoning a lot of land early would slow down the others. */
const lotsNear = (city: City, zone: Zone) =>
  city.tiles.reduce((lots, land, at) => (land === zone && nearRoad(city, at) ? lots + 1 : lots), 0);

/** How much more power a lot would use one size bigger. */
const moreFor = (zone: Zone, size: number) => POWER_USE[zone][size + 1]! - POWER_USE[zone][size]!;

/**
 * Moves the city on by one day. Says whether any building changed. If none did, and nothing was built since, the traffic is still
 * what it was, so whoever has it can pass it on.
 */
export function tick(city: City, traffic = trafficOf(city)): boolean {
  const { seed, day, tiles, sizes } = city;
  // Everything is decided from the city as the day began, so no lot can matter to a later one.
  const today = demand(city);
  const { near, reach } = traffic;
  const grow = { homes: 0, shops: 0, works: 0 };
  const shrink = { homes: 0, shops: 0, works: 0 };
  for (const zone of ZONES) {
    const { has, wants, most } = today[zone];
    grow[zone] = pace(wants - has, zone, near[zone]);
    shrink[zone] = pace(has - most, zone, near[zone]) * SHRINK_PACE;
  }

  const landAt = landOf(city, traffic);
  const power = powerOf(city);
  /** Lots that would grow today if there is enough power for them all. */
  const hopeful: { at: number; more: number; luck: number }[] = [];
  let changed = false;
  for (let at = 0; at < tiles.length; at++) {
    const land = tiles[at]!;
    if (!isZone(land)) continue;
    const luck = chance(seed, day, at);
    // Nothing else happens to a building on fire.
    if (luck >= FASTEST || city.fire?.lots.includes(at)) continue;
    const size = sizes[at]!;
    const { value, calm, covered, cutOff } = landAt(at);
    const fits = reach[at] !== NO_ROAD && size <= biggest(land, calm + LAND_SLACK, true);
    if (fits && size < biggest(land, value, covered, cutOff) && luck < grow[land] / (size + 1)) {
      const more = moreFor(land, size);
      if (!more || power.lots[at] === POWERED) {
        hopeful.push({ at, more, luck });
        continue;
      }
    }
    const powerless = POWER_USE[land][size]! > 0 && power.lots[at] !== POWERED;
    const neglected = powerless || size > biggest(land, value + LAND_SLACK, covered, cutOff);
    const pace = fits
      ? Math.max(shrink[land], neglected ? NEGLECT_PACE : 0)
      : FASTEST * SHRINK_PACE;
    if (!size || luck >= pace) continue;
    sizes[at] = size - 1;
    changed = true;
  }
  // The luckiest first, and never more than there is power for. So growing can't leave another lot without.
  let { spare } = power;
  for (const { at, more } of hopeful.sort((a, b) => a.luck - b.luck || a.at - b.at)) {
    if (more > spare) continue;
    spare -= more;
    sizes[at]!++;
    changed = true;
  }
  if (burn(city, today.homes.has)) changed = true;
  city.day++;
  passDay(city, today);
  return changed;
}

/** What a zone is short of: power to spare, or a road from its lots to a plant. */
export type Lack = "supply" | "road" | null;

/**
 * For each zone, whether power is what keeps it from growing: more is wanted, but most of the lots that could grow can't have
 * the power for it.
 */
export function lacking(
  city: City,
  wanted: Record<Zone, Demand>,
  { lots, spare }: Power,
  traffic = trafficOf(city),
): Record<Zone, Lack> {
  const { tiles, sizes } = city;
  /** Lots of each zone by what power does for them, if nothing else stops them. */
  const sort = () => ({ free: [] as number[], supply: [] as number[], road: [] as number[] });
  const could = { homes: sort(), shops: sort(), works: sort() };
  for (let at = 0; at < tiles.length; at++) {
    const zone = tiles[at]!;
    if (!isZone(zone) || wanted[zone].has >= wanted[zone].wants) continue;
    const size = sizes[at]!;
    if (size === HOLDS[zone].length - 1) continue;
    const joined = lots[at] !== NOT_JOINED;
    const more = moreFor(zone, size);
    could[zone][!more || (joined && more <= spare) ? "free" : joined ? "supply" : "road"].push(at);
  }
  // Roads and land take far longer to look at, and most of the time no lot is short of power.
  if (ZONES.every((zone) => !could[zone].supply.length && !could[zone].road.length))
    return { homes: null, shops: null, works: null };
  const landAt = landOf(city, traffic);
  const most = (zone: Zone): Lack => {
    const fits = (at: number) => {
      const { value, covered, cutOff } = landAt(at);
      return nearRoad(city, at) && sizes[at]! < biggest(zone, value, covered, cutOff);
    };
    const count = (some: number[]) => some.filter(fits).length;
    const [supply, road] = [count(could[zone].supply), count(could[zone].road)];
    if (!supply && !road) return null;
    if (supply + road <= count(could[zone].free)) return null;
    return supply >= road ? "supply" : "road";
  };
  return { homes: most("homes"), shops: most("shops"), works: most("works") };
}

/**
 * What keeps a building of this size on this land from getting bigger, or null if it is neither of these. Crime and traffic can
 * both be there, and then it is the one that costs the land more.
 */
export function heldBy(
  zone: Zone,
  size: number,
  { value, calm, crime, traffic, covered, cutOff }: LandValue,
): "crime" | "traffic" | null {
  // Then nothing else would help it.
  if (cutOff) return null;
  if (size < biggest(zone, value, covered) || size >= biggest(zone, calm, covered)) return null;
  return traffic > crime ? "traffic" : "crime";
}

/** Homes and Shops with crime that a police station could do something about. */
export type Crime = {
  /** Those with any crime at all. */
  some: number;
  /** Those that would be bigger, or could get bigger, without it. */
  held: number;
};

export function crimeIn({ tiles, sizes }: City, landAt: (at: number) => LandValue): Crime {
  const crime = { some: 0, held: 0 };
  for (let at = 0; at < tiles.length; at++) {
    const zone = tiles[at]!;
    if ((zone !== "homes" && zone !== "shops") || !sizes[at]) continue;
    const land = landAt(at);
    if (!land.crime || land.policed) continue;
    crime.some++;
    if (heldBy(zone, sizes[at]!, land) === "crime") crime.held++;
  }
  return crime;
}

/** What traffic does to a city. */
export type Jams = {
  /** Homes and Shops that would be bigger, or could get bigger, if trips were shorter, and how many of them full roads slow down. */
  held: number;
  jammed: number;
  /** Buildings whose roads lead to no jobs, or to no people. */
  cutOff: number[];
  /** The lot of road that is fullest, and what part of it is in use. */
  fullest: number;
  full: number;
};

export function jamsIn(
  { tiles, sizes }: City,
  landAt: (at: number) => LandValue,
  { full }: Traffic,
): Jams {
  const jams: Jams = { held: 0, jammed: 0, cutOff: [], fullest: 0, full: 0 };
  for (let at = 0; at < tiles.length; at++) {
    if (full[at]! > jams.full) [jams.fullest, jams.full] = [at, full[at]!];
    const zone = tiles[at]!;
    if (!isZone(zone) || !sizes[at]) continue;
    const land = landAt(at);
    if (land.cutOff) jams.cutOff.push(at);
    else if (heldBy(zone, sizes[at]!, land) === "traffic") {
      jams.held++;
      if (land.jammed) jams.jammed++;
    }
  }
  return jams;
}

/** Everything here counts from 0. */
export const dateOf = (day: number) => ({
  day: day % DAYS_IN_MONTH,
  month: Math.floor((day % DAYS_IN_YEAR) / DAYS_IN_MONTH),
  year: Math.floor(day / DAYS_IN_YEAR),
});

const LACKING: Record<Zone, string> = {
  homes: "not enough jobs. Add Shops or Works.",
  shops: "not enough people. Add Homes.",
  works: "not enough people. Add Homes.",
};

/** What a zone needs a way to. */
const AWAY: Record<Zone, string> = { homes: "jobs", shops: "Homes", works: "Homes" };

/** Why a zoned lot on this land is or isn't growing, for the player. */
export function outlook(
  city: City,
  at: number,
  zone: Zone,
  { has, wants, most }: Demand,
  land: LandValue,
  power: Power,
): string {
  const { value, calm, crime, traffic, minutes, jammed, policed, covered, cutOff } = land;
  const size = city.sizes[at]!;
  if (city.fire?.lots.includes(at)) {
    if (!size) return "Not growing: wait until the fire is out.";
    return `On fire. ${covered ? "It will lose only one size." : "A fire station nearby would save it."}`;
  }
  if (!nearRoad(city, at))
    return `${size ? "Shrinking" : "Not growing"}: no road within ${ROAD_REACH} lots.`;
  if (size > biggest(zone, calm + LAND_SLACK, true))
    return `Shrinking: this size needs a land value of ${LAND_GRADES[size - 1]!.from - LAND_SLACK}.`;
  // Police can't do more than they do already, but a park still lifts the land.
  const calmer = policed ? "Add parks nearby." : "Build a police station nearby.";
  const nearer = `Put ${zone === "homes" ? "Shops and Works" : "Homes"} nearer.`;
  if (size > biggest(zone, value + LAND_SLACK, true))
    return traffic > crime
      ? jammed
        ? `Shrinking: full roads make its trips take ${minutes} minutes.`
        : `Shrinking: its trips take ${minutes} minutes. ${nearer}`
      : `Shrinking: too much crime. ${calmer}`;
  if (cutOff && size > CUT_OFF_SIZE) return `Shrinking: no way by road to ${AWAY[zone]}.`;
  if (size > biggest(zone, value + LAND_SLACK, covered))
    return "Shrinking: this size needs a fire station nearby.";
  const joined = power.lots[at] !== NOT_JOINED;
  const connect = power.makes ? "Join it by road to a plant." : "Build a plant beside a road.";
  if (POWER_USE[zone][size]! > 0 && power.lots[at] !== POWERED)
    return `Shrinking: ${joined ? "not enough power. Build another plant." : `no power. ${connect}`}`;
  // Taxes are the reason if the same lot would do better at the usual rate.
  const usual = city.money.tax > USUAL_TAX && demand(city, USUAL_TAX)[zone];
  const taxed = "taxes are too high. Lower them in the budget.";
  if (size && has > most) return `Shrinking: ${usual && has <= usual.most ? taxed : LACKING[zone]}`;
  if (size === HOLDS[zone].length - 1) return "As big as it gets.";
  if (cutOff && size) return `Not growing: no way by road to ${AWAY[zone]}.`;
  const held = heldBy(zone, size, { ...land, covered: true });
  if (held === "crime") return `Held back by crime. ${calmer}`;
  if (held)
    return jammed
      ? `Held back by full roads: its trips take ${minutes} minutes.`
      : `Held back by long trips: ${minutes} minutes. ${nearer}`;
  if (size >= biggest(zone, value, true))
    return `As big as this land allows. Size ${size + 1} needs ${LAND_GRADES[size]!.from}.`;
  if (size >= biggest(zone, value, covered))
    return "As big as it gets without a fire station nearby.";
  if (has < wants) {
    const more = moreFor(zone, size);
    if (more && !joined) return `Not growing: bigger ones need power. ${connect}`;
    if (more > power.spare) return "Not growing: no power to spare. Build another plant.";
    // The few that are still wanted are shared out over every lot of the zone, so one of them can wait for years.
    const chance = pace(wants - has, zone, lotsNear(city, zone)) / (size + 1);
    if (chance * SOON >= 1) return "Wanted. It will grow soon.";
    return "Wanted, but only a little. It could take years.";
  }
  return `Not growing: ${usual && has < usual.wants ? taxed : LACKING[zone]}`;
}
