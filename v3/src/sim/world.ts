import { type Rules, withChanges } from "../balance";
import { type Businesses, type Firm, findFirms, runBusinesses } from "./business";
import { type City, useMap } from "./city";
import { type Area, builtPart } from "./fields";
import { type Surroundings, surroundingsOf } from "./surroundings";
import { buildNetwork, Links, type Network } from "./network";
import type { Grid } from "./grid";
import type { Budget } from "./money";
import type { Waiting } from "./nearby";
import { powerGridOf } from "./power";
import { linkRoads, type Streets, streetsOf } from "./roads";
import { type Harvests, harvestsOf } from "./farms";
import { farmsOf, type Site, sitesOf } from "./sites";
import { linkTransit } from "./transit";
import { type Areas, areasOf } from "./areas";
import { findLines } from "./lines";
import {
  countTrips,
  type Crowd,
  crowdOf,
  linkFeet,
  setLoads,
  settleTrips,
  type Traffic,
  type Trips,
} from "./trips";
import { stretchesOf } from "./stretches";
import type { Districts, Due } from "./turns";
import { type Scenery, sceneryOf } from "./value";
import type { Arrivals } from "./visitors";
import { waterGridOf } from "./water";

/** What the map alone decides. It is worked out again after an action changes the map. */
export interface Layout {
  /** Where the city is, and all land that anything in it is felt on. */
  built: Area[];
  streets: Streets;
  scenery: Scenery;
  sites: Site[];
  farms: Site<"farm">[];
  firms: Firm[];
  net: Network;
  areas: Areas;
  /** The nodes of each line, in the order of `Network.line`. */
  lines: number[][];
  changes: Links["changes"];
  power: Grid;
  water: Grid;
  /** Only where the city is counted in turns: see `turns.ts`. */
  districts?: Districts;
  arrivals?: Arrivals;
  /** Upkeep in dollars a month, once somebody asks: see `budgetOf`. */
  costs?: Budget["costs"];
  /** The trips of the city, without those that this map no longer allows. */
  trips: Trips;
  /** Who lives and works where. `lookForWork` leaves it for the week that follows. */
  crowd?: Crowd;
}
/** What the people and buildings decide. It is worked out again after each week. */
export interface Life {
  traffic: Traffic;
  businesses: Businesses;
  surroundings: Surroundings;
  harvests: Harvests;
  /** Who would move in for a job. Only made when a lot asks: see `growth.ts`. */
  waiting?: Waiting;
}

interface World {
  rules: Rules;
  layout?: Layout;
  life?: Life;
}
// Everything here follows from the city, so it is never saved, and losing it changes nothing.
const worlds = new WeakMap<City, World>();

function worldOf(city: City): World {
  useMap(city);
  let world = worlds.get(city);
  if (!world) worlds.set(city, (world = { rules: withChanges(city.rules) }));
  return world;
}
export const rulesOf = (city: City): Rules => worldOf(city).rules;

/** How far anything is felt. Parks and water only matter where something is built. */
function farthest({ value, business, cover, crime }: Rules) {
  const { crowd, shopsAround, pollution, neighbors } = value;
  const all = [
    { reach: crime.troubleReach },
    neighbors,
    crowd,
    shopsAround,
    pollution,
    business.visitors,
    ...Object.values(cover),
  ];
  return Math.ceil(Math.max(...all.map(({ reach }) => reach))) + 1;
}

export function layoutOf(city: City): Layout {
  const world = worldOf(city);
  if (world.layout) return world.layout;
  const { rules } = world;
  const built = builtPart(city, farthest(rules));
  const farms = farmsOf(city, rules);
  const streets = streetsOf(city, rules, farms);
  const links = new Links();
  linkRoads(city, rules, links);
  linkFeet(city, rules, links);
  linkTransit(city, rules, links);
  const lines = findLines(links.rides);
  const net = buildNetwork(links, rules.trips.jam, lines);
  const { stretch, onFoot } = rules.counting;
  const minutes = stretch[city.counting - 1]!;
  if (minutes) net.stretches = stretchesOf(net, minutes, onFoot[city.counting - 1]!);
  const sites = sitesOf(city, rules);
  const layout: Layout = {
    built,
    streets,
    net,
    areas: areasOf(net, rules),
    lines,
    changes: links.changes,
    power: powerGridOf(city, rules, streets),
    water: waterGridOf(city, rules, streets),
    scenery: sceneryOf(city, rules, built),
    sites,
    farms,
    firms: findFirms(city, rules, sites),
    trips: city.trips,
  };
  layout.trips = settleTrips(city.trips, net, rules, crowdOf(city, rules, layout));
  setLoads(net, layout.trips);
  return (world.layout = layout);
}

export function lifeOf(city: City): Life {
  const world = worldOf(city);
  if (world.life) return world.life;
  return (world.life = countLife(city, world.rules, layoutOf(city)));
}
/** The same for a week in which only some of the lots are counted. What isn't about them is 0. */
export function countLife(city: City, rules: Rules, layout: Layout, due?: Due): Life {
  const traffic = countTrips(city, rules, layout, due?.lots);
  const surroundings = surroundingsOf(city, rules, layout, traffic, due);
  const businesses = runBusinesses(city, rules, layout, traffic, surroundings, due);
  const around = { traffic, businesses, surroundings };
  return { ...around, harvests: harvestsOf(city, rules, layout, around, due) };
}

/** How many places the network of a city has, and over how many of them people stream. */
export function placesOf(city: City): { all: number; streamed: number } {
  const { nodeAt, stretches } = layoutOf(city).net;
  return { all: nodeAt.length, streamed: stretches?.tiles.length ?? nodeAt.length };
}

/** Say this after changing the map, or only the people. */
export function changed(city: City, what: "map" | "people") {
  const world = worldOf(city);
  world.life = undefined;
  if (world.layout) world.layout.crowd = undefined;
  if (what === "map") world.layout = undefined;
}
/** Forgets everything that can be worked out again, and the rules. */
export const forget = (city: City) => worlds.delete(city);
