// Crop fields run into their neighbors. The designs of `designs.json` are fields with a margin and an edge of
// their own, so here their soil and rows are taken to the edge of the lot, a whole number of rows to a tile, and the
// tractor is left out. Fields then line up with any neighbor that grows the same and faces the same way.

export interface Solid {
  /** A row of `tones`. */
  color: number;
  /** x to the right, y away and z up, one after the other, in tiles from the lot's near left corner. */
  points: number[];
  /** Places in `points`, three for each. */
  triangles: number[];
  /** No line is drawn where it meets the same color of a field that faces the same way. */
  isShared?: boolean;
}

/** Every field design, in tiles. */
const [ACROSS, DOWN] = [3, 2];

const middle = ({ points }: Solid, axis: number) => {
  const all = points.filter((_, i) => i % 3 === axis);
  return (Math.min(...all) + Math.max(...all)) / 2;
};
const moved = (solid: Solid, dx: number, dy: number): Solid => ({
  ...solid,
  points: solid.points.map((n, i) => n + (i % 3 === 0 ? dx : i % 3 === 1 ? dy : 0)),
});
/** From one side of the lot to the other. */
const across = (solid: Solid): Solid => ({
  ...solid,
  points: solid.points.map((n, i) => (i % 3 ? n : n < ACROSS / 2 ? 0 : ACROSS)),
  isShared: true,
});

/** So many rows, evenly spaced. Each is a strip and what grows on it, taken from `rows` in turn. */
const spread = (rows: Solid[][], count: number, plant: (i: number) => number) =>
  Array.from({ length: count }, (_, k) => {
    const [strip, ...rest] = rows[k % rows.length]!;
    const dy = ((k + 0.5) * DOWN) / count - middle(strip!, 1);
    return [moved(across(strip!), 0, dy), ...rest.map((solid, i) => moved(solid, plant(i), dy))];
  }).flat();

const chunks = (all: Solid[], size: number) =>
  Array.from({ length: all.length / size }, (_, i) => all.slice(i * size, (i + 1) * size));

const soiled = (soil: Solid): Solid => ({
  ...soil,
  points: [0, 0, 0.002, ACROSS, 0, 0.002, ACROSS, DOWN, 0.002, 0, DOWN, 0.002],
  isShared: true,
});

/** The ground is the lawn, then the soil. Three rows to a tile. */
function furrows([lawn, soil, ...rest]: Solid[]) {
  // The last three of the rows' color are a whole row and its ends: the ones before may stop short for the tractor.
  const row = rest.filter(({ color }) => color === rest[0]!.color).slice(-3);
  const ends = row.slice(1).map(across);
  return [lawn!, soiled(soil!), ...spread([[row[0]!, ...ends]], 3 * DOWN, () => 0)];
}

const JOINED: Record<string, (solids: Solid[]) => Solid[]> = {
  wide_wheat: furrows,
  wide_lavender: furrows,
  // A strip with its two ends, then eleven plants 0.246 apart. Now 3/11 apart, so they go on across the edge.
  wide_vegetables: ([lawn, soil, ...rest]) => {
    const beds = chunks(rest, 14).map(([strip, , , ...plants]) => [strip!, ...plants]);
    const plant = (i: number) => (i + 0.5) * (ACROSS / 11) - (0.27 + i * 0.246);
    return [lawn!, soiled(soil!), ...spread(beds.slice(0, 3), 3 * DOWN, plant)];
  },
  // A strip, then five trees of eight solids, 0.58 apart. Two rows to a tile.
  wide_orchard: ([lawn, ...rest]) => {
    const tree = (i: number) =>
      (Math.floor(i / 8) + 0.5) * (ACROSS / 5) - (0.34 + Math.floor(i / 8) * 0.58);
    return [lawn!, ...spread(chunks(rest, 41).slice(0, 2), 2 * DOWN, tree)];
  },
};

/** The solids of a design as the map shows them. */
export const joined = (name: string, solids: Solid[]): Solid[] => JOINED[name]?.(solids) ?? solids;
