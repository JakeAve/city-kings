// The colors of a map layer, for its legend.

import { type Layer, layerColor } from "../draw";

const STOPS = 12;
/** A CSS gradient from the lowest value to the highest. */
export function gradientOf(layer: Exclude<Layer, "power">): string {
  const colors = Array.from({ length: STOPS + 1 }, (_, n) => {
    const [r, g, b, a] = layerColor(layer, Math.round((n / STOPS) * 255));
    return `rgb(${r} ${g} ${b} / ${a.toFixed(2)})`;
  });
  return `linear-gradient(to right, ${colors.join(", ")})`;
}
