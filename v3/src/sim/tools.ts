import { RULES } from "../balance";
import type { Action } from "./act";
import { type At, type BuildingType, BY_DENSITY, ROAD_KINDS } from "./city";

/** Something a player can do on the map, one for each button. */
export interface Tool {
  name: string;
  /** What it is drawn over: one tile (`from`), a straight line, a rectangle, or from one tile to another. */
  drag: "tile" | "line" | "area" | "ends";
  action: (from: At, to: At) => Action;
}

const ZONES = ["homes", "shops", "offices", "works"] as const;
const BUILDINGS = Object.keys(RULES.buildings) as BuildingType[];

export const TOOLS: Tool[] = [
  ...ROAD_KINDS.map((kind): Tool => ({
    name: `road: ${kind}`,
    drag: "line",
    action: (from, to) => ({ do: "road", kind, from, to }),
  })),
  ...ZONES.flatMap((use) =>
    BY_DENSITY.filter((density) => use === "homes" || density !== "ultralight").map(
      (density): Tool => ({
        name: `${use}: ${density}`,
        drag: "area",
        action: (from, to) => ({ do: "zone", use, density, from, to }),
      }),
    ),
  ),
  ...(["farm", "park", "airport", "seaport"] as const).map((name): Tool => ({
    name,
    drag: "area",
    action: (from, to) => ({ do: name, from, to }),
  })),
  ...BUILDINGS.map((type): Tool => ({
    name: `build: ${type}`,
    drag: "tile",
    action: (at) => ({ do: "build", type, at }),
  })),
  { name: "power line", drag: "line", action: (from, to) => ({ do: "powerLine", from, to }) },
  ...(["rail", "subway"] as const).map((kind): Tool => ({
    name: `track: ${kind}`,
    drag: "line",
    action: (from, to) => ({ do: "track", kind, from, to }),
  })),
  { name: "station", drag: "tile", action: (at) => ({ do: "station", at }) },
  { name: "bus route", drag: "line", action: (from, to) => ({ do: "bus", from, to }) },
  { name: "bus stop", drag: "tile", action: (at) => ({ do: "busStop", at }) },
  { name: "ferry", drag: "ends", action: (from, to) => ({ do: "ferry", from, to }) },
  ...[true, false].map((on): Tool => ({
    name: on ? "heritage" : "heritage: end",
    drag: "area",
    action: (from, to) => ({ do: "heritage", on, from, to }),
  })),
  ...(["surface", "track", "powerLine", "bus", "busStop", "ferry"] as const).map((what): Tool => ({
    name: `clear: ${what}`,
    drag: "area",
    action: (from, to) => ({ do: "clear", what, from, to }),
  })),
  ...(["dredge", "fill"] as const).map((name): Tool => ({
    name,
    drag: "area",
    action: (from, to) => ({ do: name, from, to }),
  })),
];

/** The tool that does this, if one does. */
export function toolOf(action: Action): Tool | undefined {
  const [from, to] = endsOf(action) ?? [];
  if (!from || !to) return undefined;
  const text = JSON.stringify(action);
  return TOOLS.find((tool) => JSON.stringify(tool.action(from, to)) === text);
}
/** Where an action is on the map. */
export function endsOf(action: Action): [At, At] | null {
  if ("at" in action) return [action.at, action.at];
  return "from" in action ? [action.from, action.to] : null;
}
