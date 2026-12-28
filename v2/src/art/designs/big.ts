// What lots of the top size merge into: one building over 2x2 or 3x3 of them, grander than any on a single lot.

import {
  BRICK,
  COPPER,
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
  TINROOF,
} from "../lot";
import { balconies, block, H, hipped, tank, wing } from "./homes";
import { CREAM, crown, DECO, DECO2, GREEN, kit, RED, SLAB, STEEL } from "./shops";
import {
  BRIGHT,
  centred,
  COPPERLIT,
  copperCrown,
  floodlit,
  halo,
  pinnacles,
  ribs,
  roofLight,
  shaft,
  TOPLAMP,
} from "./stone";
import { EMBER, RUST, SOOT, yard } from "./works";

const WARM = "#ffd27a";
const STREET = "#ffb35c";
const WATER = "#46727c";

const lawn = ({ flat, model: { side } }: Kit) => flat(0, 0, side, side, "grass");
/** Light from the shop fronts on the pavement all round. */
const spill = ({ pool, model: { side } }: Kit, strength = 0.7) => {
  for (const u of [0.25, 0.75]) {
    pool(side * u, side * 0.96, side * 0.32, STREET, strength);
    pool(side * u, side * 0.04, side * 0.26, STREET, strength * 0.6);
    pool(side * 0.04, side * u, side * 0.26, STREET, strength * 0.6);
    pool(side * 0.96, side * u, side * 0.26, STREET, strength * 0.6);
  }
};
const cars = ({ car }: Kit, x: number, y: number, n: number) => {
  for (let i = 0; i < n; i++) car(x + i * 0.2, y);
};

const HOMES2: Designs = {
  // A closed brick ring around a garden, with stone corners standing higher.
  "Garden court": (k) => {
    const { add, flat, trees } = k;
    lawn(k);
    flat(0.94, 0.5, 0.12, 1.0, "gravel");
    flat(0.5, 0.94, 1.0, 0.12, "gravel");
    const [a, b, w] = [0.08, 1.5, 0.42];
    for (const x of [a, b])
      for (const y of [a, b])
        hipped(
          add,
          x,
          y,
          w,
          w,
          block(add, x, y, w, w, 11, LIMESTONE, 0, STONE),
          SLATE,
          0.24,
          -0.04,
        );
    for (const y of [a + 0.04, b + 0.04]) block(add, a + w, y, b - a - w, w - 0.08, 8, BRICK);
    for (const x of [a + 0.04, b + 0.04]) block(add, x, a + w, w - 0.08, b - a - w, 8, BRICK);
    trees([0.6, 0.6], [1.2, 0.62], [0.62, 1.22], [1.22, 1.2], [0.78, 0.75]);
  },
  // Two stepped stone shafts on one low base with a roof garden.
  "Twin towers": (k) => {
    const { add, flat, trees } = k;
    lawn(k);
    flat(0.85, 1.7, 0.3, 0.3, "walk");
    const base = block(add, 0.1, 0.15, 1.8, 1.55, 3, STONE);
    for (const x of [0.18, 1.12]) {
      const low = block(add, x, 0.3, 0.7, 0.8, 13, LIMESTONE, base, STONE);
      ribs(add, x, 0.3, 0.7, 0.8, base, low, { color: LIMESTONE, per: 6, rib: 0.022 });
      const z = block(floodlit(add), x + 0.1, 0.4, 0.5, 0.6, 5, LIMESTONE, low, STONE);
      const rib = { color: LIMESTONE, per: 6, rib: 0.022 };
      ribs(floodlit(add, BRIGHT), x + 0.1, 0.4, 0.5, 0.6, low, z, rib);
      copperCrown(add, x + 0.35, 0.7, 0.5, 0.6, z);
    }
    for (const [x, y] of [
      [0.3, 1.3],
      [0.65, 1.4],
      [1.15, 1.35],
      [1.55, 1.3],
    ] as const)
      add(x, y, 0.16, 0.16, base, base + 0.14, "#5b7a34", { round: true });
    trees([0.1, 1.8], [0.4, 1.82], [1.4, 1.82], [1.72, 1.8]);
  },
  // Stucco wings under orange roofs, open to the front, with two corner towers.
  "Tile palace": (k) => {
    const { add, flat, trees } = k;
    lawn(k);
    flat(0.65, 0.65, 0.7, 1.35, "walk");
    add(0.85, 1.1, 0.3, 0.3, 0, 0.08, STONE, { round: true });
    add(0.89, 1.14, 0.22, 0.22, 0.08, 0.1, WATER, { round: true });
    const [pale, deep] = ["#d6bd8f", "#c9a46c"];
    wing(add, 0.52, 0.08, 0.96, 0.5, 9, pale);
    for (const x of [0.08, 1.48]) {
      wing(add, x, 0.08, 0.44, 0.5, 13, deep);
      wing(add, x, 0.58, 0.44, 1.0, 7, pale);
      wing(add, x, 1.58, 0.44, 0.32, 5, deep);
    }
    trees([0.55, 1.7], [1.3, 1.7], [0.6, 0.7], [1.25, 0.7]);
  },
};

const HOMES3: Designs = {
  // Brick and stone towers at the corners of a green with a pond.
  "Four towers": (k) => {
    const { add, flat, trees } = k;
    lawn(k);
    flat(1.4, 0, 0.2, 3, "gravel");
    flat(0, 1.4, 3, 0.2, "gravel");
    add(1.1, 1.1, 0.8, 0.8, 0, 0.05, STONE, { round: true });
    add(1.16, 1.16, 0.68, 0.68, 0.05, 0.06, WATER, { round: true });
    for (const [x, y, floors, color] of [
      [0.15, 0.15, 21, "#a2654c"],
      [1.95, 0.15, 17, LIMESTONE],
      [0.15, 1.95, 17, LIMESTONE],
      [1.95, 1.95, 21, "#a2654c"],
    ] as const) {
      const base = block(add, x, y, 0.9, 0.9, 3, STONE);
      const top = block(add, x + 0.08, y + 0.08, 0.74, 0.74, floors, color, base);
      const high = block(add, x + 0.2, y + 0.2, 0.5, 0.5, 2, color, top);
      tank(add, x + 0.33, y + 0.33, high);
    }
    trees([1.15, 0.3], [1.7, 0.5], [1.15, 0.8], [0.3, 1.15], [0.8, 1.7], [2.3, 1.15], [2.6, 1.7]);
    trees([1.15, 2.3], [1.7, 2.6], [1.7, 2.1], [0.5, 1.7], [2.05, 1.2]);
  },
  // A limestone palace of flats, its tallest part over the back.
  "Great court": (k) => {
    const { add, flat, trees } = k;
    lawn(k);
    flat(1.3, 0.8, 0.4, 2.2, "walk");
    flat(0.8, 1.3, 1.4, 0.3, "walk");
    const [a, w] = [0.12, 0.6];
    const stone = { color: LIMESTONE, per: 6, rib: 0.022 };
    const dark = { ...stone, color: DECO2 };
    const bar = block(add, a, a, 2.76, w, 10, LIMESTONE, 0, STONE);
    ribs(add, a, a, 2.76, w, H, bar, { ...stone, faces: "nwe" });
    ribs(add, a + w + 0.04, a, 2.68 - 2 * w, w, H, bar, { ...stone, faces: "s" });
    for (const x of [a, 3 - a - w]) {
      const side = block(add, x, a + w, w, 1.55, 8, LIMESTONE, 0, STONE);
      ribs(add, x, a, w, w, side, bar, { ...stone, faces: "s" });
      ribs(add, x, a + w, w, 1.55, H, side, { ...stone, faces: "we" });
      const top = block(add, x, a + w + 1.55, w, w, 12, DECO2, 0, STONE);
      ribs(add, x, a + w + 1.55, w, w, H, top, { ...dark, faces: "swe" });
      ribs(add, x, a + w + 1.55, w, w, side, top, { ...dark, faces: "n" });
      hipped(add, x, a + w + 1.55, w, w, top, COPPERDARK, 0.35, -0.05);
    }
    const low = block(add, 1.05, 0.2, 0.9, 0.44, 8, DECO2, bar, STONE);
    ribs(add, 1.05, 0.2, 0.9, 0.44, bar, low, dark);
    const z = block(floodlit(add), 1.2, 0.26, 0.6, 0.32, 4, DECO2, low, STONE);
    ribs(floodlit(add, BRIGHT), 1.2, 0.26, 0.6, 0.32, low, z, dark);
    copperCrown(add, 1.5, 0.42, 0.6, 0.32, z);
    trees([0.85, 0.85], [0.9, 1.75], [0.85, 2.2], [1.05, 2.6], [1.95, 0.85], [1.95, 1.75]);
    trees([2.0, 2.2], [1.8, 2.6], [1.1, 1.1], [1.75, 1.1]);
  },
  // Long striped slabs one behind the other, with lawns and a pool between.
  "Three slabs": (k) => {
    const { add, flat, trees } = k;
    lawn(k);
    flat(2.55, 0, 0.2, 3, "walk");
    flat(0.9, 1.95, 0.9, 0.34, "concrete");
    flat(0.96, 2.0, 0.78, 0.24, WATER);
    for (const [y, floors, color] of [
      [0.12, 22, "#7b6f68"],
      [1.15, 17, "#66777a"],
      [2.48, 9, "#9a6c58"],
    ] as const) {
      balconies(add, 0.12, y, 2.3, 0.4, floors, color);
      add(1.0, y + 0.08, 0.5, 0.24, floors * H, floors * H + 0.16, color);
    }
    trees([0.2, 0.7], [0.7, 0.75], [1.3, 0.7], [2.0, 0.78], [0.2, 1.7], [0.5, 2.0], [2.0, 1.7]);
    trees([2.78, 0.4], [2.78, 1.2], [2.78, 2.0], [2.1, 2.15]);
  },
};

/** A design on paving, with all the parts of a shop. */
const paved = (make: (k: Kit & ReturnType<typeof kit>) => void) => (k: Kit) => {
  k.flat(0, 0, k.model.side, k.model.side, "concrete");
  make({ ...k, ...kit(k) });
};

/** A stone shop front with offices over it, about cx, cy. Returns the roof. */
const podium = (
  { add, base }: Kit & ReturnType<typeof kit>,
  cx: number,
  cy: number,
  w: number,
  d: number,
  floors: number,
) => {
  base(cx - w / 2, cy - d / 2, w, d, 0.36, DECO2);
  centred(add, cx, cy, w + 0.08, d + 0.08, 0.36, 0.42, STONE);
  const top = shaft(add, cx - w / 2, cy - d / 2, w, d, 0.42, floors, { rise: 0 });
  centred(add, cx, cy, w + 0.06, d + 0.06, top, top + 0.05, STONE);
  return top + 0.05;
};

const SHOPS2: Designs = {
  // Broad floors of brick over a stone shop front, and a glass room on the roof.
  "Grand store": paved((k) => {
    const { add, base, upper, awn, cornice } = k;
    base(0.12, 0.14, 1.76, 1.68, 0.32, LIMESTONE);
    add(0.09, 0.11, 1.82, 1.74, 0.32, 0.37, STONE);
    upper(0.12, 0.14, 1.76, 1.68, 0.37, 1.3, 4, BRICK);
    upper(0.12, 0.14, 1.76, 1.68, 1.3, 1.56, 1, LIMESTONE, crown);
    cornice(0.12, 0.14, 1.76, 1.68, 1.56, STONE);
    add(0.2, 0.22, 1.6, 1.52, 1.6, 1.61, TAR);
    add(0.55, 0.55, 0.9, 0.86, 1.61, 1.86, "#4a6272", { ring: true, lantern: WARM });
    add(0.5, 0.5, 1.0, 0.96, 1.86, 2.12, COPPERDARK, { hip: true });
    for (const x of [0.2, 0.62, 1.04, 1.46]) awn(x, 1.85, 0.34, 0.12, 0.23, RED);
    for (const y of [0.24, 0.66, 1.08, 1.5]) {
      awn(0.0, y, 0.09, 0.3, 0.23, RED);
      awn(1.91, y, 0.09, 0.3, 0.23, RED);
    }
    spill(k, 0.9);
  }),
  // A tall stone slab with lower wings stepping down to either side.
  "Winged tower": paved((k) => {
    const { add, awn } = k;
    const z = podium(k, 1, 0.97, 1.8, 1.55, 2);
    const wing = (x: number, w: number, d: number, floors: number, faces: string) => {
      const top = shaft(add, x, 0.97 - d / 2, w, d, z, floors, { faces });
      add(x + 0.04, 1.01 - d / 2, w - 0.08, d - 0.08, top, top + 0.04, STONE);
      return top;
    };
    const low = wing(0.18, 0.26, 0.8, 7, "nsw");
    wing(1.56, 0.26, 0.8, 7, "nse");
    const high = wing(0.44, 0.28, 0.98, 12, "ns");
    wing(1.28, 0.28, 0.98, 12, "ns");
    const top = wing(0.72, 0.56, 1.18, 19, "ns");
    for (const [x, w, d, z0, z1, face] of [
      [0.44, 0.28, 0.98, low, high, "w"],
      [1.28, 0.28, 0.98, low, high, "e"],
      [0.72, 0.56, 1.18, high, top, "we"],
    ] as const)
      ribs(add, x, 0.97 - d / 2, w, d, z0 + 0.05, z1 + 0.05, { faces: face });
    centred(add, 1, 0.97, 0.36, 0.74, top + 0.04, top + 0.24, DECO);
    centred(add, 1, 0.97, 0.42, 0.8, top + 0.24, top + 0.28, STONE);
    for (const x of [0.2, 0.76, 1.32]) awn(x, 1.745, 0.48, 0.12, 0.21, GREEN);
    spill(k, 0.9);
  }),
  // One broad glass shaft banded in white, over a flat canopy.
  "Glass tower": paved((k) => {
    const { add, base, upper, flat } = k;
    flat(0.2, 1.68, 1.6, 0.22, "gravel");
    base(0.3, 0.26, 1.4, 1.2, 0.32, STEEL);
    add(0.14, 0.12, 1.72, 1.5, 0.32, 0.4, SLAB);
    let z = 0.4;
    for (let i = 0; i < 6; i++) {
      upper(0.38, 0.34, 1.24, 1.0, z, z + 0.48, 3, STEEL, i === 5 ? crown : { busy: 1.2 });
      add(0.35, 0.31, 1.3, 1.06, z + 0.48, z + 0.54, SLAB);
      z += 0.54;
    }
    add(0.65, 0.55, 0.7, 0.5, z, z + 0.2, TIN);
    add(0.6, 0.5, 0.8, 0.6, z + 0.2, z + 0.24, SLAB);
    spill(k, 0.8);
  }),
};

const SHOPS3: Designs = {
  // The tallest thing in town: a stone shaft in steps, its floodlit top under copper and a long needle.
  "Stepped skyscraper": paved((k) => {
    const { add, awn } = k;
    let z = podium(k, 1.5, 1.45, 2.6, 2.5, 3);
    for (const [w, d, floors, rise, lit] of [
      [1.7, 1.6, 6, 0.05, false],
      [1.25, 1.18, 15, 0.05, false],
    ] as const)
      z = shaft(add, 1.5 - w / 2, 1.45 - d / 2, w, d, z, floors, { rise, lit });
    // the floodlit top, under a copper roof and the needle
    for (const [w, d, floors] of [
      [1.0, 0.92, 4],
      [0.7, 0.64, 3],
    ] as const)
      z = shaft(floodlit(add), 1.5 - w / 2, 1.45 - d / 2, w, d, z, floors, { trim: BRIGHT });
    pinnacles(add, 1.5, 1.45, 0.68, 0.62, z, 0.06);
    add(1.26, 1.23, 0.48, 0.44, z, z + 0.42, COPPER, { hip: true, ...roofLight(COPPERLIT) });
    centred(floodlit(add, BRIGHT), 1.5, 1.45, 0.08, 0.08, z + 0.42, z + 0.95, IRON);
    centred(add, 1.5, 1.45, 0.034, 0.034, z + 0.95, z + 1.4, IRON, {
      ...roofLight(TOPLAMP),
      glow: halo(TOPLAMP),
    });
    for (let i = 0; i < 6; i++) awn(0.22 + i * 0.44, 2.74, 0.34, 0.12, 0.25, CREAM);
    spill(k, 1);
  }),
  // Brick shops in a square, cut through by two glass-roofed streets that glow.
  "Shopping arcade": paved((k) => {
    const { add, base, upper, awn, cornice } = k;
    for (const x of [0.12, 1.74])
      for (const y of [0.12, 1.7]) {
        base(x, y, 1.14, 1.12, 0.3, LIMESTONE);
        upper(x, y, 1.14, 1.12, 0.3, 1.0, 3, x > 1 === y > 1 ? BRICK : DARKBRICK);
        cornice(x + 0.03, y + 0.03, 1.08, 1.06, 1.0);
        add(x + 0.3, y + 0.3, 0.5, 0.5, 1.04, 1.16, SLATE);
      }
    const wall = { ring: true, lantern: WARM };
    const glass = { arch: true, ...wall, whole: true, lantern: "#e9c98a", side: "#6d8894" };
    for (const y of [0.14, 1.72]) {
      add(1.28, y, 0.44, 1.08, 0, 0.7, "#4a6272", wall);
      add(1.28, y, 0.44, 1.08, 0.7, 0.96, "#7f98a2", glass);
    }
    for (const x of [0.14, 1.74]) {
      add(x, 1.27, 1.12, 0.41, 0, 0.7, "#4a6272", wall);
      add(x, 1.27, 1.12, 0.41, 0.7, 0.96, "#7f98a2", { ...glass, turned: true });
    }
    add(1.27, 1.24, 0.46, 0.46, 0, 1.2, "#4a6272", { ...wall, glow: STREET });
    add(1.22, 1.19, 0.56, 0.56, 1.2, 1.55, COPPERDARK, { hip: true });
    for (const x of [0.18, 0.72, 1.8, 2.34]) awn(x, 2.83, 0.46, 0.12, 0.22, x < 1 ? GREEN : RED);
    spill(k, 1);
  }),
  // Three glass blocks of different heights around an open square with a fountain.
  "Office plaza": paved((k) => {
    const { add, base, upper, flat, trees, pool } = k;
    flat(1.2, 1.35, 1.7, 1.55, "gravel");
    const tower = (x: number, y: number, w: number, d: number, steps: number) => {
      base(x + 0.05, y + 0.05, w - 0.1, d - 0.1, 0.32, STEEL);
      add(x - 0.05, y - 0.05, w + 0.1, d + 0.1, 0.32, 0.39, SLAB);
      let z = 0.39;
      for (let i = 0; i < steps; i++) {
        upper(x, y, w, d, z, z + 0.5, 3, STEEL, i === steps - 1 ? crown : { busy: 1.2 });
        add(x - 0.02, y - 0.02, w + 0.04, d + 0.04, z + 0.5, z + 0.55, SLAB);
        z += 0.55;
      }
      add(x + w * 0.3, y + d * 0.3, w * 0.4, d * 0.4, z, z + 0.16, TIN);
    };
    tower(0.15, 0.15, 0.95, 0.95, 7);
    tower(1.35, 0.15, 1.45, 0.75, 4);
    tower(0.15, 1.35, 0.8, 1.45, 5);
    add(1.75, 1.8, 0.6, 0.6, 0, 0.08, STONE, { round: true });
    add(1.81, 1.86, 0.48, 0.48, 0.08, 0.09, WATER, { round: true });
    add(2.0, 2.05, 0.1, 0.1, 0.09, 0.3, STONE, { ring: true, whole: true, lantern: WARM });
    trees([1.3, 1.5], [1.6, 1.4], [2.6, 1.5], [2.65, 2.0], [1.3, 2.6], [1.9, 2.65], [2.6, 2.6]);
    pool(2.05, 2.1, 0.9, STREET, 0.7);
    spill(k, 0.8);
  }),
};

const WORKS2: Designs = {
  // Three tall brick ranges around a yard, with a stair tower and one great stack.
  "Textile mill": yard("concrete", (k) => {
    const { add, hall, smokestack, cornice, yardLight } = k;
    const mill = { busy: 0.9, style: "tall" } as const;
    hall([0.08, 0.1, 1.84, 0.5], 1.4, BRICK, { ...mill, floors: 7 });
    for (const x of [0.08, 1.42])
      hall([x, 0.64, 0.5, 1.2], 1.05, BRICK, { ...mill, floors: 5, bays: 1 });
    add(0.84, 0.63, 0.32, 0.26, 0, 1.7, DARKBRICK, { floors: 8, busy: 0.5, style: "ribbon" });
    cornice(0.86, 0.65, 0.28, 0.22, 1.7);
    add(0.83, 0.62, 0.34, 0.28, 1.74, 2.0, COPPERDARK, { hip: true });
    smokestack(0.88, 1.15, 0.24, 2.6);
    cars(k, 0.68, 1.65, 3);
    yardLight(1, 1.4, 1);
  }),
  // Lit columns behind a row of pipes, and round tanks before it.
  "Oil refinery": yard("concrete", (k) => {
    const { add, silo, smokestack, yardLight, hall, column, flare } = k;
    column(0.12, 0.14, 0.22, 2.2);
    column(0.46, 0.12, 0.28, 1.7);
    column(0.88, 0.16, 0.2, 2.5);
    column(1.2, 0.12, 0.26, 1.9);
    for (const x of [0.2, 0.7, 1.2, 1.64]) add(x, 0.54, 0.05, 0.28, 0, 0.3, IRON);
    for (const y of [0.56, 0.66, 0.76])
      add(0.08, y, 1.84, 0.045, 0.3, 0.35, y === 0.66 ? RUST : TIN);
    for (const x of [0.08, 0.66])
      for (const y of [0.92, 1.46]) silo(x, y, 0.48, 0.42, "#c9c6bd", "#b5b2a8");
    hall([1.3, 0.96, 0.6, 0.4], 0.4, BRICK, { floors: 2 });
    smokestack(1.6, 0.14, 0.2, 1.9, SOOT);
    for (const x of [1.36, 1.74]) add(x, 1.47, 0.05, 0.42, 0, 0.06, IRON);
    for (const y of [1.48, 1.7])
      add(1.28, y, 0.62, 0.18, 0.06, 0.26, TIN, { arch: true, turned: true });
    flare(1.84, 0.36, 0.11, 1.4);
    yardLight(0.6, 0.6, 1);
    yardLight(1.2, 1.5, 1);
  }),
  // Two ranks of tall silos with a gallery along the top and a tower at one end.
  "Grain terminal": yard("dirt", (k) => {
    const { add, flat, silo, shed, yardLight } = k;
    flat(0, 1.68, 2, 0.24, "lot");
    for (const y of [0.14, 0.52])
      for (let i = 0; i < 4; i++)
        add(0.56 + i * 0.34, y, 0.33, 0.37, 0, 1.75, "#cfc8b6", { round: true });
    add(0.56, 0.32, 1.35, 0.4, 1.75, 2.0, TIN, { floors: 1, busy: 0.8, style: "ribbon" });
    add(0.56, 0.3, 1.37, 0.44, 2.0, 2.12, RUST, { ridge: 2.12 });
    add(0.08, 0.22, 0.44, 0.6, 0, 2.5, "#bfb8a6", { floors: 9, busy: 0.4, style: "ribbon" });
    add(0.05, 0.19, 0.5, 0.66, 2.5, 2.75, RUST, { ridge: 2.75, turned: true });
    shed([0.12, 1.1, 1.0, 0.34], 0.36, 0.16, RUST, TIN, { bays: 3 });
    silo(1.3, 1.1, 0.5, 0.6);
    for (let i = 0; i < 4; i++)
      add(0.12 + i * 0.42, 1.72, 0.38, 0.16, 0.03, 0.17, i % 2 ? RUST : "#6f6a60");
    yardLight(0.7, 1.6, 1);
    yardLight(1.5, 1.2, 0.9);
  }),
};

const WORKS3: Designs = {
  // Two furnaces behind a long glowing hall.
  Steelworks: yard("lot", (k) => {
    const { add, beam, smokestack, heap, furnace } = k;
    const ember = { ring: true, lantern: EMBER };
    for (const x of [0.15, 1.0]) {
      const y = 0.45;
      add(x, y, 0.6, 0.6, 0, 0.3, SOOT, { round: true, ...ember });
      add(x, y, 0.6, 0.6, 0.3, 1.3, RUST, { round: true, r0: 0.3, r1: 0.21 });
      add(x + 0.08, y + 0.08, 0.44, 0.44, 1.3, 1.75, SOOT, { round: true, r0: 0.21, r1: 0.14 });
      add(x + 0.15, y + 0.15, 0.3, 0.3, 1.75, 2.0, IRON, { round: true, ...ember, glow: EMBER });
      beam([x + 0.3, 0.04, 0.05], [x + 0.3, 0.44, 1.5], 0.12, 0.07, IRON);
      furnace(x + 0.3, 1.1, 0.8);
    }
    for (let i = 0; i < 3; i++) {
      add(1.75 + i * 0.36, 0.14, 0.3, 0.3, 0, 1.35, TINROOF, { round: true });
      smokestack(1.8 + i * 0.36, 0.6, 0.2, 2.3 - i * 0.2, SOOT);
    }
    const hot = { floors: 1, busy: 2.4, style: "tall", lantern: EMBER, glow: EMBER } as const;
    add(0.12, 1.4, 2.76, 0.75, 0, 0.8, DARKBRICK, hot);
    add(0.09, 1.37, 2.82, 0.81, 0.8, 1.15, SOOT, { ridge: 1.15 });
    add(0.4, 1.68, 2.2, 0.2, 1.15, 1.28, SLATE, ember);
    add(0.36, 1.64, 2.28, 0.28, 1.28, 1.36, SOOT, { ridge: 1.36 });
    heap(0.2, 2.3, 0.8, 0.5, 0.3, "#26252a");
    heap(1.15, 2.35, 0.7, 0.45, 0.24, RUST);
    heap(2.0, 2.32, 0.75, 0.5, 0.26, "#6f6a60");
    for (const x of [0.6, 1.5, 2.4]) furnace(x, 2.25, 0.9);
  }),
  // Rows and rows of glass teeth, an office front, and new cars parked outside.
  "Car plant": yard("lot", (k) => {
    const { add, teeth, hall, smokestack, yardLight, waterTower } = k;
    for (const y of [0.12, 0.76]) {
      add(0.12, y, 2.1, 0.62, 0, 0.55, BRICK, { floors: 2, busy: 1, style: "ribbon", bays: 4 });
      teeth(0.12, y, 2.1, 0.62, 0.55, 9, 0.18);
    }
    hall([0.12, 1.42, 2.1, 0.3], 0.8, LIMESTONE, { floors: 4, busy: 1.1, style: "ribbon" });
    for (const y of [0.2, 0.62, 1.04]) smokestack(2.4, y, 0.2, 2.0);
    waterTower(2.35, 1.45, 1.1, 0.4);
    for (const y of [1.92, 2.27, 2.62]) cars(k, 0.2, y, 13);
    for (const x of [0.6, 1.5, 2.4]) yardLight(x, 2.3, 0.8);
  }),
  // A forest of columns, round tanks and a flare. Gas is kept in the balls.
  "River refinery": yard("concrete", (k) => {
    const { add, silo, smokestack, column, flare, hall, yardLight } = k;
    [2.4, 1.6, 2.9, 1.9, 2.6, 1.5].forEach((h, i) =>
      column(0.18 + (i % 3) * 0.42, 0.16 + Math.floor(i / 3) * 0.48, 0.2 + (i % 3) * 0.05, h),
    );
    for (let i = 0; i < 6; i++) add(0.2 + i * 0.5, 1.14, 0.05, 0.3, 0, 0.36, IRON);
    for (const y of [1.16, 1.26, 1.36]) add(0.1, y, 2.8, 0.05, 0.36, 0.42, y === 1.26 ? RUST : TIN);
    for (const x of [0.12, 0.84])
      for (const y of [1.56, 2.26]) silo(x, y, 0.62, 0.5, "#c9c6bd", "#b5b2a8");
    for (const x of [1.62, 2.26])
      for (const y of [1.6, 2.26]) {
        add(x + 0.12, y + 0.12, 0.3, 0.3, 0, 0.12, IRON);
        for (const [z0, z1, r0, r1] of [
          [0.12, 0.26, 0.17, 0.27],
          [0.26, 0.42, 0.27, 0.27],
          [0.42, 0.56, 0.27, 0.17],
          [0.56, 0.61, 0.17, 0.04],
        ] as const)
          add(x, y, 0.54, 0.54, z0, z1, "#d9d5c9", { round: true, r0, r1 });
      }
    for (const x of [1.55, 1.95]) smokestack(x, 0.2, 0.24, 2.2, SOOT);
    flare(2.56, 0.36, 0.15, 2.3);
    hall([1.5, 0.66, 0.9, 0.36], 0.5, BRICK, { floors: 2, busy: 1, style: "ribbon" });
    yardLight(0.7, 1.2, 1.1);
    yardLight(2.2, 1.3, 1.1);
    yardLight(1.5, 2.4, 1.2);
  }),
};

/** By how many lots wide they are. */
export const BIG_HOMES: Record<number, Designs> = { 2: HOMES2, 3: HOMES3 };
export const BIG_SHOPS: Record<number, Designs> = { 2: SHOPS2, 3: SHOPS3 };
export const BIG_WORKS: Record<number, Designs> = { 2: WORKS2, 3: WORKS3 };
