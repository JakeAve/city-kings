import type { Tool } from "../sim/build";

/** The tools in the order of the rail, in groups. */
export const TOOL_GROUPS: Tool[][] = [
  ["bulldoze"],
  ["road", "rail", "wire"],
  ["homes", "shops", "works"],
  ["park", "police", "fire"],
  ["coal", "nuclear"],
  ["stadium", "seaport", "airport"],
];
export const TOOLS = TOOL_GROUPS.flat();
