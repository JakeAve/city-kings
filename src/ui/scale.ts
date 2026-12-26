// The colors of a map layer, for its legend.

import type { Layer } from "../draw";

/** The color of a value from 0 to 255. Alpha is 0 to 1. */
// ponytail: stands in for `layerColor` of src/draw, with the same shape. Use that one once it is there.
function layerColor(layer: Exclude<Layer, "power">, value: number) {
  if (layer !== "growth") return [40, 110, 230, (value / 255) * 0.86] as const;
  const off = (value - 128) / 127;
  return off > 0 ? ([38, 178, 96, off * 0.86] as const) : ([226, 60, 52, -off * 0.86] as const);
}

const STOPS = 12;
/** A CSS gradient from the lowest value to the highest. */
export function gradientOf(layer: Exclude<Layer, "power">): string {
  const colors = Array.from({ length: STOPS + 1 }, (_, n) => {
    const [r, g, b, a] = layerColor(layer, Math.round((n / STOPS) * 255));
    return `rgb(${r} ${g} ${b} / ${a.toFixed(2)})`;
  });
  return `linear-gradient(to right, ${colors.join(", ")})`;
}
