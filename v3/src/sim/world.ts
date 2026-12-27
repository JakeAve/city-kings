import { type Rules, withChanges } from "../balance";
import { type Businesses, type Firm, findFirms, runBusinesses } from "./business";
import { type City, useMap } from "./city";
import { type Surroundings, surroundingsOf } from "./surroundings";
import { buildNetwork, Links, type Network } from "./network";
import type { Grid } from "./grid";
import { powerGridOf } from "./power";
import { linkRoads, type Streets, streetsOf } from "./roads";
import { type Harvests, harvestsOf } from "./farms";
import { farmsOf, type Site, sitesOf } from "./sites";
import { linkTransit } from "./transit";
import { countTrips, keepOpenRoutes, linkFeet, type Traffic } from "./trips";
import { type Scenery, sceneryOf } from "./value";
import { waterGridOf } from "./water";

/** What the map alone decides. It is worked out again after an action changes the map. */
export interface Layout {
  streets: Streets;
  scenery: Scenery;
  sites: Site[];
  farms: Site<"farm">[];
  firms: Firm[];
  net: Network;
  rides: Links["rides"];
  changes: Links["changes"];
  power: Grid;
  water: Grid;
}
/** What the people and buildings decide. It is worked out again after each week. */
export interface Life {
  traffic: Traffic;
  businesses: Businesses;
  surroundings: Surroundings;
  harvests: Harvests;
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

export function layoutOf(city: City): Layout {
  const world = worldOf(city);
  if (world.layout) return world.layout;
  const { rules } = world;
  const farms = farmsOf(city, rules);
  const streets = streetsOf(city, rules, farms);
  const links = new Links();
  linkRoads(city, rules, links);
  linkFeet(city, rules, links);
  linkTransit(city, rules, links);
  const net = buildNetwork(links, rules.trips.jam);
  const sites = sitesOf(city, rules);
  world.layout = {
    streets,
    net,
    rides: links.rides,
    changes: links.changes,
    power: powerGridOf(city, rules, streets),
    water: waterGridOf(city, rules, streets),
    scenery: sceneryOf(city, rules),
    sites,
    farms,
    firms: findFirms(city, rules, sites),
  };
  keepOpenRoutes(city, world.layout);
  return world.layout;
}

export function lifeOf(city: City): Life {
  const world = worldOf(city);
  if (world.life) return world.life;
  const layout = layoutOf(city);
  const traffic = countTrips(city, world.rules, layout);
  const surroundings = surroundingsOf(city, world.rules, layout, traffic);
  const businesses = runBusinesses(city, world.rules, layout, traffic, surroundings);
  const around = { traffic, businesses, surroundings };
  return (world.life = { ...around, harvests: harvestsOf(city, world.rules, layout, around) });
}

/** Say this after changing the map, or only the people. */
export function changed(city: City, what: "map" | "people") {
  const world = worldOf(city);
  world.life = undefined;
  if (what === "map") world.layout = undefined;
}
/** Forgets everything that can be worked out again, and the rules. */
export const forget = (city: City) => worlds.delete(city);
