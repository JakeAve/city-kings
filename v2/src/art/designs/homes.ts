import {
  BRICK,
  COPPERDARK,
  DARKBRICK,
  type Designs,
  IRON,
  type Kit,
  LIMESTONE,
  SLATE,
  STONE,
  TAR,
  TIN,
} from "../lot";
import type { Solid } from "../model";
import { ribs, spire } from "./stone";

type Add = Kit["add"];
type Extra = Partial<Solid>;

/** One storey. */
export const H = 0.14;
const HEDGE = "#46592e";
const GLASS = "#5f7f8c",
  TRIM = "#d9d3c4",
  ROOFRED = "#80453a",
  MOSSROOF = "#4d5a4c";
const PAINT = ["#d9d3c4", "#8fa4ad", "#c4a265", "#93a186", "#a8695a"] as const;
const ROOFS = ["#80453a", SLATE, "#4d5a4c"] as const;
const PANEL = "#7b6f68";
const TILE = "#a9563a";

/** A walled block with a window here and there lit. Returns its top. */
export const body = (
  add: Add,
  x: number,
  y: number,
  w: number,
  d: number,
  z: number,
  floors: number,
  color: string,
  extra?: Extra,
) => (
  add(x, y, w, d, z, z + floors * H, color, { floors, style: "home", ...extra }),
  z + floors * H
);
export const gable = (
  add: Add,
  x: number,
  y: number,
  w: number,
  d: number,
  z: number,
  color: string,
  rise: number,
  turned = false,
  o = 0.02,
) => add(x - o, y - o, w + 2 * o, d + 2 * o, z, z + rise, color, { ridge: z + rise, turned });
export const hipped = (
  add: Add,
  x: number,
  y: number,
  w: number,
  d: number,
  z: number,
  color: string,
  rise: number,
  o = 0.02,
) => add(x - o, y - o, w + 2 * o, d + 2 * o, z, z + rise, color, { hip: true });
/** A flat tar roof with a rim. */
export const cap = (
  add: Add,
  x: number,
  y: number,
  w: number,
  d: number,
  z: number,
  rim = LIMESTONE,
) => {
  add(x, y, w, d, z, z + 0.035, rim);
  add(x + 0.035, y + 0.035, w - 0.07, d - 0.07, z + 0.035, z + 0.045, TAR);
};
/** A walled block with a flat roof. Returns its top. */
export const block = (
  add: Add,
  x: number,
  y: number,
  w: number,
  d: number,
  floors: number,
  color: string,
  z = 0,
  rim = LIMESTONE,
) => {
  const top = body(add, x, y, w, d, z, floors, color, { door: z === 0 });
  cap(add, x, y, w, d, top, rim);
  return top + 0.045;
};
/** Storeys with a pale slab sticking out of each. */
export const balconies = (
  add: Add,
  x: number,
  y: number,
  w: number,
  d: number,
  floors: number,
  color: string,
) => {
  for (let i = 0; i < floors; i++) {
    add(x, y, w, d, i * H, i * H + 0.11, color, { floors: 1, style: "home", busy: 2 });
    add(x - 0.014, y - 0.014, w + 0.028, d + 0.028, i * H + 0.11, (i + 1) * H, "#cbc7bb");
  }
};
/** Stucco under an orange hip roof. */
export const wing = (
  add: Add,
  x: number,
  y: number,
  w: number,
  d: number,
  floors: number,
  color: string,
) =>
  hipped(add, x, y, w, d, body(add, x, y, w, d, 0, floors, color, { door: true }), TILE, 0.14, 0);
/** Glass with a pale slab every `every` storeys. Returns its top. */
export const glazed = (
  add: Add,
  x: number,
  y: number,
  w: number,
  d: number,
  floors: number,
  every = 1,
  z = 0,
  color = GLASS,
) => {
  for (let f = 0; f < floors; f += every) {
    const n = Math.min(every, floors - f);
    z = body(add, x, y, w, d, z, n, color, { busy: 1.5 });
    add(x - 0.015, y - 0.015, w + 0.03, d + 0.03, z, z + 0.025, "#cbc7bb");
    z += 0.025;
  }
  return z;
};
/** A wooden water tank. */
export const tank = (add: Add, x: number, y: number, z: number) => {
  add(x + 0.05, y + 0.05, 0.14, 0.14, z, z + 0.08, IRON);
  add(x, y, 0.24, 0.24, z + 0.08, z + 0.26, "#8a6a4e", { round: true });
  add(x - 0.01, y - 0.01, 0.26, 0.26, z + 0.26, z + 0.29, TAR, { round: true });
};
const lawn = (flat: Kit["flat"]) => flat(0, 0, 1, 1, "grass");
const flatRoof = (
  add: Add,
  x: number,
  y: number,
  w: number,
  d: number,
  z: number,
  rim = TRIM,
  o = 0.03,
) => add(x - o, y - o, w + 2 * o, d + 2 * o, z, z + 0.035, rim);
/** Posts under a flat lid, against the front wall. */
const porch = (
  add: Add,
  x: number,
  y: number,
  w: number,
  d: number,
  z: number,
  lid = TRIM,
  posts = 3,
) => {
  for (let i = 0; i < posts; i++)
    add(x + 0.01 + (i * (w - 0.045)) / (posts - 1), y + d - 0.035, 0.025, 0.025, 0, z, TRIM);
  add(x, y, w, d, z, z + 0.03, lid);
};
const chimney = (add: Add, x: number, y: number, top: number, color = DARKBRICK) =>
  add(x, y, 0.06, 0.1, 0, top, color);

const TIER1: Designs = {
  // Low and wide, broad slate roof, deep porch across the front.
  "Brick bungalow": ({ add, flat, trees }) => {
    lawn(flat);
    flat(0.44, 0.78, 0.12, 0.22, "walk");
    const z = body(add, 0.18, 0.18, 0.64, 0.42, 0, 1, BRICK, { door: true });
    gable(add, 0.18, 0.18, 0.64, 0.42, z, SLATE, 0.2, false, 0.035);
    porch(add, 0.2, 0.64, 0.6, 0.14, z - 0.03, SLATE);
    chimney(add, 0.075, 0.3, 0.42);
    trees([0.04, 0.8], [0.84, -0.01]);
  },
  // A tall plain cube, hip roof, full-width porch.
  Foursquare: ({ add, flat, trees }) => {
    lawn(flat);
    flat(0.44, 0.82, 0.12, 0.18, "walk");
    const z = body(add, 0.25, 0.18, 0.5, 0.46, 0, 2, "#c4a265", { door: true });
    hipped(add, 0.25, 0.18, 0.5, 0.46, z, ROOFRED, 0.2, 0.04);
    porch(add, 0.24, 0.69, 0.52, 0.13, 0.12);
    trees([0.02, 0.08], [0.81, 0.5], [0.04, 0.82]);
  },
  // Narrow and very deep, one steep gable to the street.
  "Shotgun house": ({ add, flat, trees }) => {
    lawn(flat);
    flat(0.4, 0.86, 0.12, 0.14, "walk");
    const z = body(add, 0.32, 0.08, 0.28, 0.66, 0, 1, "#8fa4ad", { door: true });
    gable(add, 0.32, 0.08, 0.28, 0.66, z, TIN, 0.18, true, 0.025);
    porch(add, 0.32, 0.77, 0.28, 0.09, z - 0.03, TIN, 2);
    trees([0.07, 0.14], [0.08, 0.5], [0.75, 0.62], [0.74, 0.1]);
  },
  // White clapboard, two gables meeting in an L, porch in the corner.
  Farmhouse: ({ add, flat, trees }) => {
    lawn(flat);
    flat(0.62, 0.72, 0.12, 0.28, "walk");
    gable(
      add,
      0.14,
      0.16,
      0.34,
      0.66,
      body(add, 0.14, 0.16, 0.34, 0.66, 0, 2, TRIM),
      MOSSROOF,
      0.2,
      true,
      0,
    );
    gable(
      add,
      0.48,
      0.16,
      0.4,
      0.34,
      body(add, 0.48, 0.16, 0.4, 0.34, 0, 1, TRIM, { door: true }),
      MOSSROOF,
      0.17,
      false,
      0,
    );
    porch(add, 0.49, 0.52, 0.38, 0.18, 0.12);
    chimney(add, 0.89, 0.27, 0.4, BRICK);
    trees([0.78, 0.76], [0.02, 0.84]);
  },
  // Steep cross gable over the front door, tall side chimney.
  "Brick Tudor": ({ add, flat, trees }) => {
    lawn(flat);
    flat(0.4, 0.82, 0.12, 0.18, "walk");
    gable(
      add,
      0.18,
      0.18,
      0.64,
      0.38,
      body(add, 0.18, 0.18, 0.64, 0.38, 0, 1, DARKBRICK),
      "#3f4450",
      0.3,
      false,
      0,
    );
    gable(
      add,
      0.3,
      0.56,
      0.3,
      0.24,
      body(add, 0.3, 0.56, 0.3, 0.24, 0, 1, TRIM, { door: true }),
      "#3f4450",
      0.28,
      true,
      0,
    );
    chimney(add, 0.11, 0.28, 0.58, BRICK);
    trees([0.72, 0.72], [0.02, 0.0]);
  },
  // Pale stone, low hip roof, two chimneys, clipped hedges.
  "Limestone cottage": ({ add, flat, trees }) => {
    lawn(flat);
    flat(0.44, 0.66, 0.12, 0.34, "gravel");
    hipped(
      add,
      0.19,
      0.22,
      0.62,
      0.42,
      body(add, 0.19, 0.22, 0.62, 0.42, 0, 1, LIMESTONE, { door: true }),
      COPPERDARK,
      0.18,
    );
    chimney(add, 0.085, 0.38, 0.4, STONE);
    chimney(add, 0.855, 0.38, 0.4, STONE);
    for (const x of [0.08, 0.64]) add(x, 0.84, 0.28, 0.07, 0, 0.08, HEDGE);
    trees([0.1, 0.01], [0.74, 0.01]);
  },
  // One long low storey with a garage and a drive, very wide eaves.
  Ranch: ({ add, flat, trees, car }) => {
    lawn(flat);
    flat(0.66, 0.6, 0.24, 0.4, "concrete");
    hipped(
      add,
      0.08,
      0.2,
      0.54,
      0.36,
      body(add, 0.08, 0.2, 0.54, 0.36, 0, 1, "#a2654c", { door: true }),
      "#6b5a48",
      0.12,
      0.02,
    );
    add(0.64, 0.24, 0.28, 0.34, 0, 0.13, TRIM, { bays: 1 });
    hipped(add, 0.66, 0.24, 0.26, 0.34, 0.13, "#6b5a48", 0.08, 0);
    car(0.71, 0.68);
    trees([0.08, 0.72], [0.3, 0.01]);
  },
  // Flat white slabs, glass walls, an upper box set off to one side.
  "Glass house": ({ add, flat, trees }) => {
    lawn(flat);
    flat(0.1, 0.62, 0.4, 0.3, "concrete");
    const z = body(add, 0.14, 0.2, 0.68, 0.38, 0, 1, GLASS, { busy: 1.8, door: true });
    flatRoof(add, 0.14, 0.2, 0.68, 0.38, z);
    const top = body(add, 0.42, 0.18, 0.44, 0.36, z + 0.035, 1, GLASS, { busy: 1.8 });
    flatRoof(add, 0.42, 0.18, 0.44, 0.36, top);
    trees([0.66, 0.74], [0.02, 0.02]);
  },
};

const TIER2: Designs = {
  // Four narrow fronts, uneven heights.
  "Brick row houses": ({ add, flat, trees }) => {
    lawn(flat);
    [BRICK, DARKBRICK, "#a2654c", BRICK].forEach((c, i) =>
      block(add, 0.06 + i * 0.22, 0.4, 0.22, 0.4, i % 2 ? 3 : 4, c),
    );
    trees([0.1, 0.1], [0.42, 0.08], [0.74, 0.12]);
  },
  // Four colors, each with its own roof.
  "Painted row houses": ({ add, flat, trees }) => {
    lawn(flat);
    for (let i = 0; i < 4; i++) {
      const [x, y, w, d] = [0.06 + i * 0.22, 0.36, 0.22, 0.44];
      const top = body(add, x, y, w, d, 0, i % 2 ? 4 : 3, PAINT[i + 1]!, { door: true });
      gable(add, x, y, w, d, top, ROOFS[i % 3]!, 0.18, false, 0);
    }
    trees([0.1, 0.08], [0.45, 0.1], [0.74, 0.08]);
  },
  // Two brick blocks side by side.
  "Twin walk-ups": ({ add, flat, tree }) => {
    lawn(flat);
    block(add, 0.07, 0.14, 0.38, 0.66, 4, BRICK);
    block(add, 0.55, 0.14, 0.38, 0.66, 4, "#a2654c");
    tree(0.425, 0.82);
  },
  // Pale walk-up with two projecting bays.
  "Limestone bays": ({ add, flat, trees }) => {
    lawn(flat);
    flat(0.43, 0.62, 0.14, 0.38, "walk");
    block(add, 0.1, 0.14, 0.8, 0.48, 4, LIMESTONE, 0, STONE);
    for (const x of [0.14, 0.62]) block(add, x, 0.62, 0.24, 0.16, 4, LIMESTONE, 0, STONE);
    trees([0.06, 0.82], [0.78, 0.82]);
  },
  // Stucco round a corner under orange hips.
  "Tile L": ({ add, flat, trees }) => {
    lawn(flat);
    wing(add, 0.06, 0.06, 0.88, 0.3, 4, "#d6bd8f");
    wing(add, 0.06, 0.36, 0.3, 0.56, 4, "#d6bd8f");
    trees([0.55, 0.55], [0.72, 0.74], [0.46, 0.78]);
  },
  // One long bar with a slab every storey.
  "Balcony walk-up": ({ add, flat, trees }) => {
    lawn(flat);
    balconies(add, 0.08, 0.36, 0.84, 0.34, 4, PANEL);
    trees([0.1, 0.08], [0.42, 0.1], [0.74, 0.08], [0.2, 0.8]);
  },
  // Two tall painted houses, gables to the street.
  "Twin gables": ({ add, flat, tree }) => {
    lawn(flat);
    for (const [x, color, roof] of [
      [0.08, PAINT[3], ROOFS[1]],
      [0.56, PAINT[0], ROOFS[0]],
    ] as const)
      gable(
        add,
        x,
        0.12,
        0.36,
        0.72,
        body(add, x, 0.12, 0.36, 0.72, 0, 4, color, { door: true }),
        roof,
        0.18,
        true,
        0,
      );
    tree(0.425, 0.845);
  },
  // A brick end against a glass wing.
  "Brick and glass": ({ add, flat, trees }) => {
    lawn(flat);
    block(add, 0.08, 0.14, 0.26, 0.64, 4, BRICK);
    glazed(add, 0.36, 0.2, 0.54, 0.4, 3);
    trees([0.45, 0.74], [0.72, 0.76]);
  },
};

const TIER3: Designs = {
  // A U of brick round a green court.
  "Brick court": ({ add, flat, trees }) => {
    lawn(flat);
    flat(0.42, 0.37, 0.16, 0.63, "walk");
    block(add, 0.05, 0.05, 0.9, 0.32, 7, BRICK);
    for (const x of [0.05, 0.67]) block(add, x, 0.37, 0.28, 0.56, 7, BRICK);
    trees([0.34, 0.45], [0.51, 0.62], [0.34, 0.78]);
  },
  // Three painted wings under steep roofs.
  "Gabled block": ({ add, flat, trees }) => {
    lawn(flat);
    gable(
      add,
      0.06,
      0.06,
      0.88,
      0.36,
      body(add, 0.06, 0.06, 0.88, 0.36, 0, 7, PAINT[0]),
      ROOFRED,
      0.24,
      false,
      0,
    );
    for (const x of [0.06, 0.62])
      gable(
        add,
        x,
        0.42,
        0.32,
        0.5,
        body(add, x, 0.42, 0.32, 0.5, 0, 6, PAINT[3], { door: true }),
        ROOFRED,
        0.22,
        true,
        0,
      );
    trees([0.42, 0.52], [0.42, 0.76]);
  },
  // Pale stone, top floor set back.
  "Limestone block": ({ add, flat, trees }) => {
    lawn(flat);
    const z = block(add, 0.08, 0.1, 0.84, 0.68, 6, LIMESTONE, 0, STONE);
    block(add, 0.18, 0.2, 0.64, 0.48, 1, LIMESTONE, z, STONE);
    trees([0.1, 0.82], [0.72, 0.82]);
  },
  // Two striped bars with a gap between.
  "Balcony pair": ({ add, flat, trees }) => {
    lawn(flat);
    balconies(add, 0.08, 0.06, 0.84, 0.34, 7, PANEL);
    balconies(add, 0.08, 0.63, 0.84, 0.32, 7, PANEL);
    trees([0.16, 0.44], [0.62, 0.44]);
  },
  // A closed ring under orange roofs.
  "Tile court": ({ add, flat, trees }) => {
    lawn(flat);
    wing(add, 0.05, 0.05, 0.9, 0.24, 7, "#c9a46c");
    wing(add, 0.05, 0.71, 0.9, 0.24, 6, "#c9a46c");
    for (const x of [0.05, 0.71]) wing(add, x, 0.29, 0.24, 0.42, 6, "#c9a46c");
    trees([0.34, 0.34], [0.5, 0.5]);
  },
  // Dark glass between white slabs.
  "Glass block": ({ add, flat, trees }) => {
    lawn(flat);
    glazed(add, 0.1, 0.14, 0.8, 0.56, 7);
    trees([0.08, 0.8], [0.76, 0.8]);
  },
  // One big old warehouse with a water tank.
  "Brick lofts": ({ add, flat, trees }) => {
    lawn(flat);
    const z = block(add, 0.07, 0.1, 0.86, 0.72, 5, "#a2654c");
    tank(add, 0.18, 0.2, z);
    tank(add, 0.56, 0.46, z);
    trees([0.02, 0.84], [0.82, 0.84]);
  },
  // Brick wings joined by a stone middle.
  "H block": ({ add, flat, trees }) => {
    lawn(flat);
    for (const x of [0.06, 0.66]) block(add, x, 0.06, 0.28, 0.86, 7, DARKBRICK);
    block(add, 0.34, 0.34, 0.32, 0.28, 6, LIMESTONE, 0, STONE);
    trees([0.42, 0.08], [0.42, 0.78]);
  },
};

const TIER4: Designs = {
  // Brick on a stone base, water tank.
  "Brick forked tower": ({ add, flat, trees }) => {
    lawn(flat);
    flat(0.4, 0.72, 0.2, 0.28, "walk");
    const base = block(add, 0.07, 0.07, 0.86, 0.66, 2, STONE);
    const top = block(add, 0.1, 0.1, 0.8, 0.26, 13, BRICK, base);
    for (const x of [0.1, 0.66]) block(add, x, 0.36, 0.24, 0.34, 10, BRICK, base);
    tank(add, 0.38, 0.11, top);
    trees([0.14, 0.78], [0.71, 0.78]);
  },
  // Two thin painted shafts.
  "Twin gabled towers": ({ add, flat, trees }) => {
    lawn(flat);
    gable(
      add,
      0.1,
      0.1,
      0.38,
      0.42,
      body(add, 0.1, 0.1, 0.38, 0.42, 0, 16, PAINT[1], { door: true }),
      SLATE,
      0.24,
      true,
    );
    gable(
      add,
      0.52,
      0.46,
      0.38,
      0.42,
      body(add, 0.52, 0.46, 0.38, 0.42, 0, 12, PAINT[0], { door: true }),
      ROOFRED,
      0.24,
      true,
    );
    trees([0.64, 0.12], [0.8, 0.2], [0.14, 0.64], [0.3, 0.8]);
  },
  // Pale ribbed stone stepping in three times, to a needle.
  "Limestone setbacks": ({ add, flat, trees }) => {
    lawn(flat);
    let z = 0;
    for (const [x, y, w, d, floors] of [
      [0.1, 0.1, 0.8, 0.72, 4],
      [0.2, 0.18, 0.6, 0.54, 7],
      [0.3, 0.26, 0.4, 0.38, 4],
    ] as const) {
      const top = block(add, x, y, w, d, floors, LIMESTONE, z, STONE);
      ribs(add, x, y, w, d, z || H, top, { color: LIMESTONE, per: 6, rib: 0.022 });
      z = top;
    }
    spire(add, 0.5, 0.45, z, 0.26, true);
    trees([0.08, 0.86], [0.74, 0.86]);
  },
  // Wide, thin and striped.
  "Balcony slab": ({ add, flat, trees }) => {
    lawn(flat);
    flat(0.4, 0.62, 0.2, 0.38, "walk");
    balconies(add, 0.09, 0.3, 0.82, 0.3, 16, PANEL);
    add(0.4, 0.34, 0.2, 0.22, 16 * H, 16 * H + 0.14, PANEL);
    trees([0.1, 0.06], [0.45, 0.08], [0.74, 0.05], [0.14, 0.74], [0.7, 0.74]);
  },
  // Cross-shaped stucco tower.
  "Tile cross": ({ add, flat, trees }) => {
    lawn(flat);
    const c = "#c9a46c";
    wing(add, 0.35, 0.35, 0.3, 0.3, 17, c);
    for (const [x, y, w, d] of [
      [0.35, 0.13, 0.3, 0.22],
      [0.35, 0.65, 0.3, 0.22],
      [0.13, 0.35, 0.22, 0.3],
      [0.65, 0.35, 0.22, 0.3],
    ] as const)
      wing(add, x, y, w, d, 14, c);
    trees([0.08, 0.08], [0.77, 0.08], [0.08, 0.77], [0.77, 0.77]);
  },
  // Dark glass, a white line every two floors.
  "Glass tower": ({ add, flat, trees }) => {
    lawn(flat);
    flat(0.14, 0.7, 0.72, 0.24, "concrete");
    const z = glazed(add, 0.2, 0.18, 0.6, 0.48, 16, 2);
    add(0.32, 0.28, 0.36, 0.28, z, z + 0.1, "#cbc7bb");
    trees([0.02, 0.06], [0.82, 0.3]);
  },
  // Two shafts of different height, back to back.
  "Split tower": ({ add, flat, trees }) => {
    lawn(flat);
    block(add, 0.14, 0.14, 0.36, 0.6, 16, "#a2654c");
    block(add, 0.5, 0.22, 0.36, 0.6, 12, LIMESTONE, 0, STONE);
    trees([0.6, 0.02], [0.2, 0.82]);
  },
  // A stone spine with a lower glass wing.
  "Stone and glass L": ({ add, flat, trees }) => {
    lawn(flat);
    block(add, 0.1, 0.1, 0.8, 0.28, 15, STONE);
    glazed(add, 0.12, 0.4, 0.3, 0.46, 9, 1, 0, "#66777a");
    trees([0.55, 0.55], [0.72, 0.74], [0.52, 0.8]);
  },
};

/** Eight for each size, from single houses to towers. */
export const HOMES = [TIER1, TIER2, TIER3, TIER4];
