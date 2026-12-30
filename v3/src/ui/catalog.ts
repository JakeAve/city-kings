// How the engine's tools are grouped on the screen, and what each costs.

import { type Rules, type Tool, TOOLS } from "../sim";
import type { IconName } from "./icons";

/** One thing to pick in a group. With three tools it comes in three sizes. */
export interface Kind {
  name: string;
  tools: string[];
  /** The size of the first tool. Light and small are 0, so ultralight is -1. */
  from: number;
}
export interface Group {
  id: IconName;
  name: string;
  how: string;
  kinds: Kind[];
}

const one = (name: string, tool: string): Kind => ({ name, tools: [tool], from: 0 });
const DENSITIES = ["light", "medium", "heavy"];
const zone = (name: string, use: string, densities = DENSITIES): Kind => ({
  name,
  tools: densities.map((density) => `${use}: ${density}`),
  from: -densities.indexOf("light") || 0,
});
const sized = (name: string, type: string): Kind => ({
  name,
  tools: [1, 2, 3].map((size) => `build: ${type}${size}`),
  from: 0,
});

export const GROUPS: Group[] = [
  {
    id: "roads",
    name: "Roads",
    how: "Drag to draw.",
    kinds: [
      one("Road", "road: road"),
      one("Dirt", "road: dirt"),
      one("Unpainted", "road: unpainted"),
      one("Avenue", "road: avenue"),
      one("Highway", "road: highway"),
    ],
  },
  {
    id: "zones",
    name: "Zones",
    how: "Drag a box to mark land. The price is for each tile.",
    kinds: [
      zone("Homes", "homes", ["ultralight", ...DENSITIES]),
      zone("Retail", "shops"),
      zone("Office", "offices"),
      zone("Works", "works"),
      one("Farm", "farm"),
    ],
  },
  {
    id: "transit",
    name: "Transit",
    how: "Draw track or a route first, then tap to add stations and stops.",
    kinds: [
      one("Rail", "track: rail"),
      one("Subway", "track: subway"),
      one("Station", "station"),
      one("Bus route", "bus route"),
      one("Bus stop", "bus stop"),
      one("Ferry", "ferry"),
    ],
  },
  {
    id: "utilities",
    name: "Utilities",
    how: "Tap where it goes. Roads carry power and water.",
    kinds: [
      one("Wind", "build: wind"),
      one("Biogas", "build: biogas"),
      one("Gas", "build: gas"),
      one("Waste", "build: waste"),
      one("Coal", "build: coal"),
      one("Solar", "build: solar"),
      one("Dam", "build: hydro"),
      one("Nuclear", "build: nuclear"),
      one("Power line", "power line"),
      one("Water pump", "build: pump"),
      one("Water tower", "build: tower"),
      one("Treatment", "build: treatment"),
    ],
  },
  {
    id: "civic",
    name: "Civic",
    how: "Tap where it goes. Drag a box for parks, airports and seaports.",
    kinds: [
      sized("Police", "police"),
      sized("Fire", "fire"),
      sized("Stadium", "stadium"),
      one("Park", "park"),
      one("Airport", "airport"),
      one("Seaport", "seaport"),
      one("Heritage", "heritage"),
      one("End heritage", "heritage: end"),
    ],
  },
  {
    id: "land",
    name: "Land",
    how: "Drag a box. Clearing gives no money back.",
    kinds: [
      one("Clear roads and lots", "clear: surface"),
      one("Clear track", "clear: track"),
      one("Clear power lines", "clear: powerLine"),
      one("Clear bus", "clear: bus"),
      one("Clear bus stops", "clear: busStop"),
      one("Clear ferry", "clear: ferry"),
      one("Dredge", "dredge"),
      one("Fill", "fill"),
    ],
  },
];

const STATIONS = ["small", "medium", "large"];

/** What the player calls a tool: "Road", "Homes, light" or "Police, small". */
export function labelOf({ name, tools }: Kind, size: number): string {
  if (tools.length === 1) return name;
  const tool = tools[size]!;
  return `${name}, ${tool.startsWith("build:") ? STATIONS[size] : tool.split(": ")[1]}`;
}
const LABELS: Record<string, string> = Object.fromEntries(
  GROUPS.flatMap(({ kinds }) =>
    kinds.flatMap((kind) => kind.tools.map((tool, size) => [tool, labelOf(kind, size)])),
  ),
);
export const toolLabel = (tool: string) => LABELS[tool] ?? tool;

export const toolNamed = (name: string): Tool => TOOLS.find((tool) => tool.name === name)!;

/** Dollars once, and dollars a month. Roads, zones and lines cost this for each tile. */
export function priceOf(rules: Rules, tool: string): { price: number; upkeep: number } {
  const { roads, land, transit, power, buildings } = rules;
  const cost = (price: number, yearly = 0) => ({ price, upkeep: yearly / 12 });
  const [kind, which] = tool.split(": ") as [string, string | undefined];
  switch (kind) {
    case "road": {
      const road = roads[which as "road"];
      return cost(road.price, road.upkeep);
    }
    case "build": {
      const building = buildings[which as "wind"];
      return cost(building.price, building.upkeep);
    }
    case "homes":
    case "shops":
    case "offices":
    case "works":
      return cost(land[which as "light"].price);
    case "track": {
      const track = transit[which as "rail"];
      return cost(track.price, track.upkeep);
    }
    case "farm":
    case "park":
      return cost(land[kind].price, land[kind].upkeep);
    case "airport":
    case "seaport":
      return cost(land[kind].price, land[kind].upkeep);
    case "heritage":
      return cost(0, which ? 0 : land.heritage.upkeep);
    case "power line":
      return cost(power.line.price, power.line.upkeep);
    case "station":
      return cost(transit.rail.station, transit.rail.stationUpkeep);
    case "bus route":
      return cost(0, transit.bus.upkeep);
    case "bus stop":
      return cost(transit.bus.stop, transit.bus.stopUpkeep);
    case "ferry":
      return cost(transit.ferry.dock, transit.ferry.dockUpkeep);
    case "dredge":
      return cost(land.dredge);
    case "fill":
      return cost(land.fill);
    default:
      return cost(0);
  }
}
