import { type Designs, IRON, type Kit, STONE, TIMBER } from "../lot";

// Lots with nothing on them yet. Each kind is marked out its own way, so they differ without zone colors.

/** The outline of a square on the ground, `w` wide. */
function frame({ flat, model: { side } }: Kit, inset: number, w: number, color: string) {
  const long = side - inset * 2;
  flat(inset, inset, long, w, color);
  flat(inset, side - inset - w, long, w, color);
  flat(inset, inset + w, w, long - w * 2, color);
  flat(side - inset - w, inset + w, w, long - w * 2, color);
}
const inCorners = (side: number, inset: number, size: number) =>
  [inset, side - inset - size].flatMap((x) =>
    [inset, side - inset - size].map((y) => [x, y] as const),
  );

/** Grass, with a cellar dug and four white pegs. */
export const EMPTY_HOMES: Designs = {
  "Pegged lot": (k) => {
    const { side } = k.model;
    k.flat(0, 0, side, side, "grass");
    k.flat(side * 0.3, side * 0.28, side * 0.4, side * 0.36, "dirt");
    k.flat(side / 2 - 0.05, side * 0.64, 0.1, side * 0.36, "gravel");
    for (const [x, y] of inCorners(side, 0.08, 0.05)) k.add(x, y, 0.05, 0.05, 0, 0.13, TIMBER);
  },
};
/** Bare paving with a chalk outline. */
export const EMPTY_SHOPS: Designs = {
  "Chalked slab": (k) => {
    const { side } = k.model;
    k.flat(0, 0, side, side, "concrete");
    k.flat(0.05, 0.05, side - 0.1, side - 0.1, "#9f9b8f");
    frame(k, 0.16, 0.035, "white");
    k.flat(side / 2 - 0.0175, 0.16, 0.035, side - 0.32, "white");
    k.add(side - 0.42, 0.24, 0.16, 0.12, 0, 0.07, "#93584a");
  },
};
/** Raked dirt with footings and a stack of pipes. */
export const EMPTY_WORKS: Designs = {
  "Dug footings": (k) => {
    const { side } = k.model;
    k.flat(0, 0, side, side, "dirt");
    frame(k, 0.1, 0.07, "lot");
    for (const x of [0.36, 0.56]) k.flat(side * x, 0.17, 0.05, side - 0.17, "#8c6c4a");
    for (const [x, y] of inCorners(side, 0.09, 0.09)) k.add(x, y, 0.09, 0.09, 0, 0.06, STONE);
    for (let i = 0; i < 3; i++)
      k.add(side - 0.36 + i * 0.05, side * 0.35, 0.045, 0.3, 0, 0.05, IRON, { kind: "clutter" });
  },
};
