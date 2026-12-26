import type { PRICES } from "../balance";
import type { City } from "./city";

export type Tool = keyof typeof PRICES;

/** What a drag from one tile to another would do, before it is done. */
export type Plan = {
  tool: Tool;
  /** Tiles it would change. */
  tiles: number[];
  cost: number;
  /** Why it can't be done, for the player. Null if it can. */
  problem: string | null;
};

/** Lines for roads, rail and wire. Rectangles for zones and the bulldozer. One building otherwise, centered on `to`. */
export function planBuild(_city: City, tool: Tool, _from: number, _to: number): Plan {
  return { tool, tiles: [], cost: 0, problem: "Not built yet." };
}

/** Does it and takes the money. False if it has a problem. */
export function build(_city: City, plan: Plan): boolean {
  return plan.problem === null;
}
