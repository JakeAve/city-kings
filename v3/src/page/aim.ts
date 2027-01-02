// What a tool is drawn over, and what the map shows for it. Shared by the flat map and the one in 3D.

import {
  type Action,
  type At,
  type BuildingType,
  type Quote,
  type Tool,
  withChanges,
  xOf,
  yOf,
} from "../sim";
import type { Circle, Mark } from "./draw";
import type { Shown } from "./host";

/** From where to where a tool works when it is dragged like this. */
export function reachOf(tool: Tool, from: At, at: At): [At, At] {
  if (tool.drag === "tile") return [at, at];
  if (tool.drag !== "line") return [from, at];
  const isAcross = Math.abs(at[0] - from[0]) >= Math.abs(at[1] - from[1]);
  return [from, isAcross ? [at[0], from[1]] : [from[0], at[1]]];
}

export function markOf(city: Shown, [a, b]: [At, At], action: Action, answer: Quote | null): Mark {
  const size = action.do === "build" ? withChanges(city.rules).buildings[action.type].size : 1;
  return {
    from: a,
    to: [b[0] + size - 1, b[1] + size - 1],
    ok: answer && (answer.ok || !!answer.asks),
  };
}

/** The area of a station before it is built, and of the one that is chosen. */
export function circlesOf(city: Shown, chosen: number | null, action: Action | null): Circle[] {
  const { buildings, cover } = withChanges(city.rules);
  const around = (type: BuildingType, x: number, y: number): Circle[] => {
    if (!(type in cover)) return [];
    const half = buildings[type].size / 2;
    return [{ x: x + half, y: y + half, reach: cover[type as keyof typeof cover].reach }];
  };
  const [a, b] = chosen === null ? [-1, -1] : [xOf(chosen), yOf(chosen)];
  const old = city.buildings.find(({ type, x, y }) => {
    const { size } = buildings[type];
    return a >= x && b >= y && a < x + size && b < y + size;
  });
  return [
    ...(old ? around(old.type, old.x, old.y) : []),
    ...(action?.do === "build" ? around(action.type, ...action.at) : []),
  ];
}
