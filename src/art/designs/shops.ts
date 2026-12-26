import { BRICK, DARKBRICK, type Designs, IRON, type Kit, LIMESTONE, STONE, TAR, TIN } from "../lot";
import type { Solid } from "../model";

type Extra = Partial<Solid>;
/** Cloth by day and lit from below at night. */
type Cloth = readonly [day: string, night: string];

const WARM = "#ffd27a",
  BUFF = "#c9a878",
  CLAY = "#a9664a";
export const RED: Cloth = ["#9c3b30", "#b9624c"],
  GREEN: Cloth = ["#2f6f5e", "#5a8b74"],
  GOLD: Cloth = ["#c89634", "#d6a957"],
  CREAM: Cloth = ["#e6dcc3", "#e3c995"];
export const DECO = "#d3c7a9",
  DECO2 = "#beb197",
  BRONZE = "#5a4c3a";
export const SLAB = "#e4e1d6",
  STEEL = "#3f5666";
/** A top floor that is always lit. */
export const crown = { busy: 3 };

export const kit = ({ add, pool }: Kit) => ({
  /** A lit shop floor: the glass is on every side. */
  base: (x: number, y: number, w: number, d: number, h: number, color: string, extra?: Extra) =>
    add(x, y, w, d, 0, h, color, { floors: 1, style: "tall", shop: WARM, ...extra }),
  /** Upper floors. Whole floors stay lit at night, never single windows, which are for homes. */
  upper: (
    x: number,
    y: number,
    w: number,
    d: number,
    z0: number,
    z1: number,
    n: number,
    color: string,
    extra?: Extra,
  ) =>
    add(x, y, w, d, z0, z1, color, { floors: n, style: "tall", office: true, busy: 1.3, ...extra }),
  awn: (x: number, y: number, w: number, d: number, z: number, [day, night]: Cloth) =>
    add(x, y, w, d, z, z + 0.035, day, { awn: night }),
  /** Light on the ground in front and on the open side. */
  glow: (r: number, s = 0.55) => {
    pool(0.5, 0.93, r, "#ffb35c", s);
    pool(0.07, 0.6, r * 0.7, "#ffb35c", s * 0.7);
  },
});

/** A design on a paved lot. */
const on = (make: (k: Kit & ReturnType<typeof kit>) => void) => (k: Kit) => {
  k.flat(0, 0, 1, 1, "concrete");
  make({ ...k, ...kit(k) });
};

const SIZE1: Designs = {
  "Brick 1": on(({ add, base, awn, cornice, pick, rnd, glow }) => {
    // 1: corner shop
    const wall = pick([BRICK, DARKBRICK, LIMESTONE, BUFF]),
      c = pick([RED, GREEN, GOLD]),
      w = 0.56 + rnd() * 0.12,
      x = rnd() < 0.5 ? 0.14 : 0.86 - w,
      h = 0.27 + rnd() * 0.05;
    base(x, 0.26, w, 0.54, h, wall);
    cornice(x, 0.26, w, 0.54, h, wall === LIMESTONE ? STONE : LIMESTONE);
    add(x + 0.07, 0.33, w - 0.14, 0.4, h + 0.04, h + 0.05, TAR);
    awn(x + 0.02, 0.8, w - 0.04, 0.13, h * 0.66, c);
    add(0.06, 0.06, 0.12, 0.14, 0, 0.09, IRON, { kind: "clutter" });
    glow(0.45);
  }),
  "Brick 2": on(({ add, base, awn, glow }) => {
    // stepped front parapet
    base(0.16, 0.24, 0.68, 0.58, 0.27, DARKBRICK);
    add(0.14, 0.74, 0.72, 0.1, 0.27, 0.34, DARKBRICK);
    add(0.3, 0.74, 0.4, 0.1, 0.34, 0.42, DARKBRICK);
    add(0.28, 0.73, 0.44, 0.12, 0.42, 0.45, LIMESTONE);
    add(0.16, 0.24, 0.68, 0.49, 0.27, 0.29, TAR);
    awn(0.2, 0.84, 0.6, 0.11, 0.18, RED);
    glow(0.45);
  }),
  "Brick 3": on(({ add, base, awn, cornice, glow }) => {
    // wide front with a back room
    base(0.08, 0.46, 0.84, 0.38, 0.25, BRICK);
    cornice(0.08, 0.46, 0.84, 0.38, 0.25);
    base(0.5, 0.1, 0.4, 0.32, 0.34, BUFF);
    add(0.49, 0.09, 0.42, 0.34, 0.34, 0.37, STONE);
    awn(0.11, 0.86, 0.36, 0.1, 0.17, GREEN);
    awn(0.53, 0.86, 0.36, 0.1, 0.17, GOLD);
    glow(0.5);
  }),
  "Limestone 1": on(({ add, base, awn, glow }) => {
    // crest over the door
    base(0.16, 0.26, 0.68, 0.56, 0.27, DECO);
    add(0.14, 0.24, 0.72, 0.6, 0.27, 0.3, STONE);
    add(0.34, 0.66, 0.32, 0.14, 0.3, 0.42, DECO);
    add(0.43, 0.69, 0.14, 0.1, 0.42, 0.49, BRONZE);
    awn(0.24, 0.85, 0.52, 0.09, 0.19, GREEN);
    glow(0.45);
  }),
  "Limestone 2": on(({ add, base, awn, glow }) => {
    // tall corner pier
    base(0.1, 0.24, 0.24, 0.6, 0.42, DECO2);
    add(0.12, 0.26, 0.2, 0.56, 0.42, 0.48, STONE);
    add(0.17, 0.5, 0.1, 0.1, 0.48, 0.56, BRONZE);
    base(0.36, 0.3, 0.54, 0.52, 0.25, DECO);
    add(0.36, 0.28, 0.56, 0.56, 0.25, 0.28, STONE);
    awn(0.4, 0.85, 0.46, 0.09, 0.17, CREAM);
    glow(0.45);
  }),
  "Limestone 3": on(({ add, base, glow }) => {
    // flat stone canopy, two tiers
    base(0.2, 0.22, 0.6, 0.54, 0.24, DECO);
    add(0.1, 0.16, 0.8, 0.72, 0.24, 0.28, STONE);
    add(0.28, 0.3, 0.44, 0.38, 0.28, 0.36, DECO2);
    add(0.26, 0.28, 0.48, 0.42, 0.36, 0.39, STONE);
    glow(0.45);
  }),
  "Glass 1": on(({ add, base, pick, rnd, glow }) => {
    const w = 0.5 + rnd() * 0.12,
      x = 0.5 - w / 2 + (rnd() - 0.5) * 0.14,
      edge = pick([SLAB, "#c2553f", "#d8a840"]);
    base(x, 0.26, w, 0.46, 0.26, STEEL);
    add(x - 0.07, 0.2, w + 0.14, 0.72, 0.26, 0.31, SLAB);
    add(x - 0.07, 0.9, w + 0.14, 0.03, 0.31, 0.34, edge);
    add(x + 0.02, 0.86, 0.02, 0.02, 0, 0.26, IRON);
    add(x + w - 0.04, 0.86, 0.02, 0.02, 0, 0.26, IRON);
    glow(0.45, 0.65);
  }),
  "Glass 2": on(({ add, base, glow }) => {
    // white blade beside a glass box
    base(0.3, 0.28, 0.56, 0.48, 0.26, STEEL);
    add(0.28, 0.26, 0.62, 0.62, 0.26, 0.3, SLAB);
    add(0.18, 0.3, 0.09, 0.5, 0, 0.5, SLAB);
    add(0.18, 0.3, 0.09, 0.5, 0.5, 0.53, "#c2553f");
    glow(0.45, 0.65);
  }),
};

const SIZE2: Designs = {
  "Brick 1": on(({ base, upper, awn, cornice, rnd, glow }) => {
    // 2: main street row
    const walls = [BRICK, LIMESTONE, DARKBRICK, BUFF, STONE],
      cloth = [RED, GREEN, GOLD];
    const start = (rnd() * 5) | 0,
      c0 = (rnd() * 3) | 0,
      mid = 0.34 + rnd() * 0.12;
    const widths = [mid - 0.04, 0.92 - mid - (0.92 - mid) / 2 + 0.04, (0.92 - mid) / 2];
    let x = 0.04;
    widths.forEach((w, i) => {
      const wall = walls[(start + i * 2) % 5],
        h = 0.68 + rnd() * 0.1;
      base(x, 0.16, w, 0.68, 0.2, wall);
      upper(x, 0.16, w, 0.68, 0.2, h, 3, wall);
      cornice(x + 0.03, 0.16, w - 0.06, 0.68, h, wall === LIMESTONE ? STONE : LIMESTONE);
      awn(x + 0.02, 0.84, w - 0.04, 0.11, 0.15, cloth[(c0 + i) % 3]);
      x += w;
    });
    glow(0.55);
  }),
  "Brick 2": on(({ base, upper, awn, cornice, glow }) => {
    // two shops, one taller
    base(0.05, 0.18, 0.44, 0.66, 0.22, BRICK);
    upper(0.05, 0.18, 0.44, 0.66, 0.22, 0.82, 3, BRICK);
    cornice(0.08, 0.18, 0.38, 0.66, 0.82);
    base(0.52, 0.18, 0.43, 0.66, 0.22, BUFF);
    upper(0.52, 0.18, 0.43, 0.66, 0.22, 0.62, 2, BUFF);
    cornice(0.55, 0.18, 0.37, 0.66, 0.62, STONE);
    awn(0.08, 0.85, 0.38, 0.11, 0.16, GREEN);
    awn(0.55, 0.85, 0.37, 0.11, 0.16, RED);
    glow(0.55);
  }),
  "Brick 3": on(({ add, base, upper, awn, cornice, glow }) => {
    // long block with a raised middle
    base(0.05, 0.2, 0.9, 0.64, 0.22, DARKBRICK);
    upper(0.05, 0.2, 0.9, 0.64, 0.22, 0.66, 2, DARKBRICK);
    cornice(0.08, 0.2, 0.84, 0.64, 0.66);
    add(0.32, 0.72, 0.36, 0.1, 0.7, 0.84, DARKBRICK);
    add(0.3, 0.71, 0.4, 0.12, 0.84, 0.87, LIMESTONE);
    awn(0.08, 0.85, 0.84, 0.11, 0.16, GOLD);
    glow(0.6);
  }),
  "Limestone 1": on(({ add, base, upper, awn, pick, rnd, glow }) => {
    const wall = pick([DECO, DECO2]),
      mid = 0.3 + rnd() * 0.08,
      top = 0.74 + rnd() * 0.08;
    base(0.05, 0.18, 0.9, 0.66, 0.2, wall);
    upper(0.05, 0.18, 0.9, 0.66, 0.2, 0.54, 2, wall);
    add(0.04, 0.17, 0.92, 0.68, 0.54, 0.57, STONE);
    upper(0.5 - mid / 2, 0.3, mid, 0.5, 0.57, top, 1, wall);
    add(0.5 - mid / 2 - 0.02, 0.28, mid + 0.04, 0.54, top, top + 0.04, STONE);
    add(0.43, 0.48, 0.14, 0.16, top + 0.04, top + 0.13, BRONZE);
    awn(0.08, 0.86, 0.84, 0.09, 0.15, pick([GREEN, CREAM]));
    glow(0.55);
  }),
  "Limestone 2": on(({ add, base, upper, awn, glow }) => {
    // raised ends
    for (const x of [0.05, 0.69]) {
      base(x, 0.18, 0.26, 0.66, 0.22, DECO);
      upper(x, 0.18, 0.26, 0.66, 0.22, 0.76, 3, DECO);
      add(x - 0.01, 0.17, 0.28, 0.68, 0.76, 0.8, STONE);
      add(x + 0.07, 0.4, 0.12, 0.2, 0.8, 0.87, DECO2);
    }
    base(0.33, 0.2, 0.34, 0.62, 0.22, DECO2);
    upper(0.33, 0.2, 0.34, 0.62, 0.22, 0.56, 2, DECO2);
    add(0.33, 0.19, 0.34, 0.64, 0.56, 0.6, STONE);
    awn(0.36, 0.85, 0.28, 0.1, 0.16, GREEN);
    glow(0.55);
  }),
  "Limestone 3": on(({ add, base, upper, awn, glow }) => {
    // stone piers up the front
    base(0.08, 0.2, 0.84, 0.6, 0.22, DECO2);
    upper(0.08, 0.2, 0.84, 0.6, 0.22, 0.66, 2, DECO2);
    add(0.07, 0.19, 0.86, 0.62, 0.66, 0.7, STONE);
    for (let i = 0; i < 4; i++) add(0.1 + i * 0.253, 0.81, 0.05, 0.07, 0.22, 0.8, DECO);
    awn(0.16, 0.89, 0.18, 0.07, 0.16, CREAM);
    awn(0.66, 0.89, 0.18, 0.07, 0.16, CREAM);
    glow(0.55);
  }),
  "Glass 1": on(({ add, base, upper, pick, rnd, glow }) => {
    const high = rnd() < 0.5 ? 0.05 : 0.51,
      c = pick([SLAB, "#c2553f", "#d8a840"]);
    base(0.05, 0.16, 0.9, 0.62, 0.22, STEEL);
    add(0.03, 0.1, 0.94, 0.84, 0.22, 0.27, SLAB);
    upper(0.05, 0.16, 0.9, 0.62, 0.27, 0.58, 2, STEEL);
    add(0.04, 0.14, 0.92, 0.66, 0.58, 0.62, SLAB);
    upper(high, 0.16, 0.44, 0.5, 0.62, 0.82, 1, STEEL);
    add(high - 0.02, 0.13, 0.48, 0.56, 0.82, 0.86, c);
    glow(0.6, 0.7);
  }),
  "Glass 2": on(({ add, base, upper, glow }) => {
    // long strip, a slab at each floor
    base(0.07, 0.2, 0.86, 0.6, 0.22, STEEL);
    add(0.04, 0.15, 0.92, 0.74, 0.22, 0.26, SLAB);
    upper(0.07, 0.2, 0.86, 0.6, 0.26, 0.46, 1, STEEL);
    add(0.04, 0.15, 0.92, 0.74, 0.46, 0.5, SLAB);
    upper(0.07, 0.2, 0.86, 0.6, 0.5, 0.7, 1, STEEL);
    add(0.04, 0.15, 0.92, 0.74, 0.7, 0.76, SLAB);
    glow(0.6, 0.7);
  }),
};

const SIZE3: Designs = {
  "Brick 1": on(({ add, base, upper, awn, cornice, junk, glow }) => {
    // 3: department store
    base(0.11, 0.11, 0.8, 0.74, 0.25, LIMESTONE);
    upper(0.11, 0.11, 0.8, 0.74, 0.25, 0.85, 3, BRICK);
    upper(0.11, 0.11, 0.8, 0.74, 0.85, 1.05, 1, BRICK, { busy: 3 });
    cornice(0.11, 0.11, 0.8, 0.74, 1.05);
    add(0.3, 0.26, 0.42, 0.42, 1.09, 1.2, DARKBRICK);
    awn(0.13, 0.85, 0.76, 0.11, 0.18, RED);
    awn(0.04, 0.13, 0.07, 0.7, 0.18, RED);
    junk(0.15, 0.13, 0.7, 0.14, 1.09, 3);
    glow(0.8, 0.75);
  }),
  "Brick 2": on(({ add, base, upper, awn, cornice, glow }) => {
    // two wings round a light court
    for (const x of [0.07, 0.6]) {
      base(x, 0.12, 0.33, 0.72, 0.24, BRICK);
      upper(x, 0.12, 0.33, 0.72, 0.24, 0.98, 4, BRICK);
      upper(x, 0.12, 0.33, 0.72, 0.98, 1.18, 1, BRICK, crown);
      cornice(x + 0.02, 0.12, 0.29, 0.72, 1.18);
    }
    base(0.4, 0.12, 0.2, 0.44, 0.24, LIMESTONE);
    upper(0.4, 0.12, 0.2, 0.44, 0.24, 0.62, 2, LIMESTONE);
    add(0.4, 0.12, 0.2, 0.44, 0.62, 0.66, STONE);
    awn(0.1, 0.85, 0.27, 0.11, 0.17, RED);
    awn(0.63, 0.85, 0.27, 0.11, 0.17, RED);
    glow(0.8, 0.75);
  }),
  "Brick 3": on(({ add, base, upper, awn, glow }) => {
    // stone band at every other floor
    base(0.12, 0.14, 0.76, 0.7, 0.26, STONE);
    let z = 0.26;
    for (let i = 0; i < 3; i++) {
      upper(0.12, 0.14, 0.76, 0.7, z, z + 0.3, 2, DARKBRICK, i === 2 ? crown : {});
      add(0.09, 0.11, 0.82, 0.76, z + 0.3, z + 0.34, LIMESTONE);
      z += 0.34;
    }
    add(0.3, 0.32, 0.24, 0.24, z, z + 0.1, IRON);
    awn(0.16, 0.88, 0.68, 0.09, 0.19, GREEN);
    glow(0.8, 0.75);
  }),
  "Limestone 1": on(({ add, base, upper, awn, glow }) => {
    base(0.08, 0.1, 0.84, 0.76, 0.24, DECO2);
    upper(0.08, 0.1, 0.84, 0.76, 0.24, 0.62, 2, DECO);
    add(0.06, 0.08, 0.88, 0.8, 0.62, 0.65, STONE);
    upper(0.18, 0.2, 0.64, 0.56, 0.65, 0.97, 2, DECO);
    add(0.16, 0.18, 0.68, 0.6, 0.97, 1.0, STONE);
    upper(0.3, 0.3, 0.4, 0.36, 1.0, 1.24, 1, DECO, { busy: 3 });
    add(0.28, 0.28, 0.44, 0.4, 1.24, 1.28, STONE);
    awn(0.1, 0.86, 0.8, 0.1, 0.17, GREEN);
    glow(0.8, 0.75);
  }),
  "Limestone 2": on(({ add, base, upper, awn, glow }) => {
    // centre block over a wide base
    base(0.06, 0.1, 0.88, 0.76, 0.24, DECO2);
    upper(0.06, 0.1, 0.88, 0.76, 0.24, 0.56, 2, DECO2);
    add(0.05, 0.09, 0.9, 0.78, 0.56, 0.59, STONE);
    upper(0.27, 0.18, 0.46, 0.66, 0.59, 1.08, 3, DECO);
    upper(0.27, 0.18, 0.46, 0.66, 1.08, 1.28, 1, DECO, crown);
    add(0.25, 0.16, 0.5, 0.7, 1.28, 1.32, STONE);
    add(0.43, 0.44, 0.14, 0.14, 1.32, 1.42, BRONZE);
    awn(0.12, 0.87, 0.76, 0.1, 0.17, GREEN);
    glow(0.8, 0.75);
  }),
  "Limestone 3": on(({ add, base, upper, glow }) => {
    // two stepped slabs
    base(0.07, 0.1, 0.86, 0.76, 0.24, DECO2);
    add(0.05, 0.08, 0.9, 0.8, 0.24, 0.27, STONE);
    for (const [x, h] of [
      [0.1, 1.2],
      [0.56, 0.94],
    ]) {
      upper(x, 0.14, 0.34, 0.68, 0.27, h - 0.2, 3, DECO);
      upper(x, 0.14, 0.34, 0.68, h - 0.2, h, 1, DECO, crown);
      add(x - 0.01, 0.13, 0.36, 0.7, h, h + 0.04, STONE);
      add(x + 0.08, 0.34, 0.18, 0.28, h + 0.04, h + 0.12, DECO2);
    }
    glow(0.8, 0.75);
  }),
  "Glass 1": on(({ add, base, upper, glow }) => {
    base(0.1, 0.14, 0.8, 0.66, 0.24, STEEL);
    add(0.04, 0.08, 0.92, 0.86, 0.24, 0.3, SLAB);
    let z = 0.3;
    for (let i = 0; i < 4; i++) {
      upper(0.1, 0.22, 0.8, 0.5, z, z + 0.17, 1, STEEL, { busy: i === 3 ? 3 : 1.2 });
      add(0.08, 0.2, 0.84, 0.54, z + 0.17, z + 0.23, SLAB);
      z += 0.23;
    }
    add(0.3, 0.32, 0.4, 0.3, z, z + 0.08, TIN);
    glow(0.8, 0.8);
  }),
  "Glass 2": on(({ add, base, upper, glow }) => {
    // floors pushed left and right
    base(0.1, 0.16, 0.8, 0.64, 0.26, STEEL);
    add(0.06, 0.12, 0.88, 0.76, 0.26, 0.31, SLAB);
    let z = 0.31;
    for (let i = 0; i < 4; i++) {
      const x = i % 2 ? 0.26 : 0.08;
      upper(x, 0.2, 0.66, 0.56, z, z + 0.19, 1, STEEL, i === 3 ? crown : {});
      add(x - 0.02, 0.18, 0.7, 0.6, z + 0.19, z + 0.24, SLAB);
      z += 0.24;
    }
    glow(0.8, 0.8);
  }),
};

const SIZE4: Designs = {
  "Brick 1": on(({ add, base, upper, awn, cornice, glow }) => {
    // 4: brick office tower
    base(0.11, 0.11, 0.8, 0.74, 0.25, STONE);
    upper(0.11, 0.11, 0.8, 0.74, 0.25, 0.5, 1, LIMESTONE);
    awn(0.13, 0.85, 0.76, 0.11, 0.18, GREEN);
    upper(0.17, 0.18, 0.68, 0.6, 0.5, 1.9, 8, BRICK);
    cornice(0.17, 0.18, 0.68, 0.6, 1.9);
    upper(0.27, 0.27, 0.48, 0.42, 1.94, 2.25, 2, BRICK, { busy: 3 });
    cornice(0.27, 0.27, 0.48, 0.42, 2.25);
    add(0.39, 0.36, 0.24, 0.24, 2.29, 2.33, IRON);
    add(0.38, 0.35, 0.26, 0.26, 2.33, 2.5, "#7a5a40", { round: true });
    glow(1.0, 0.9);
  }),
  "Brick 2": on(({ add, base, upper, awn, cornice, glow }) => {
    // two slim shafts of unequal height
    base(0.07, 0.1, 0.86, 0.76, 0.26, STONE);
    add(0.05, 0.08, 0.9, 0.8, 0.26, 0.3, LIMESTONE);
    for (const [x, h] of [
      [0.1, 2.35],
      [0.56, 1.9],
    ]) {
      upper(x, 0.18, 0.34, 0.6, 0.3, h - 0.22, 7, BRICK);
      upper(x, 0.18, 0.34, 0.6, h - 0.22, h, 1, BRICK, crown);
      cornice(x + 0.02, 0.18, 0.3, 0.6, h);
      add(x + 0.09, 0.36, 0.16, 0.22, h + 0.04, h + 0.14, DARKBRICK);
    }
    awn(0.13, 0.87, 0.74, 0.1, 0.18, RED);
    glow(1.0, 0.9);
  }),
  "Brick 3": on(({ add, base, upper, awn, glow }) => {
    // broad slab, stone belts, roof house
    base(0.07, 0.2, 0.86, 0.6, 0.28, STONE);
    let z = 0.28;
    for (let i = 0; i < 3; i++) {
      upper(0.11, 0.24, 0.78, 0.52, z, z + 0.54, 3, CLAY, i === 2 ? crown : {});
      add(0.08, 0.21, 0.84, 0.58, z + 0.54, z + 0.59, LIMESTONE);
      z += 0.59;
    }
    add(0.26, 0.32, 0.48, 0.36, z, z + 0.18, CLAY);
    add(0.24, 0.3, 0.52, 0.4, z + 0.18, z + 0.22, LIMESTONE);
    awn(0.13, 0.82, 0.74, 0.11, 0.2, GREEN);
    glow(1.0, 0.9);
  }),
  "Limestone 1": on(({ add, base, upper, awn, glow }) => {
    base(0.07, 0.09, 0.86, 0.78, 0.26, DECO2);
    upper(0.07, 0.09, 0.86, 0.78, 0.26, 0.6, 2, DECO);
    add(0.05, 0.07, 0.9, 0.82, 0.6, 0.63, STONE);
    upper(0.17, 0.18, 0.66, 0.6, 0.63, 1.45, 5, DECO);
    add(0.15, 0.16, 0.7, 0.64, 1.45, 1.48, STONE);
    upper(0.25, 0.25, 0.5, 0.46, 1.48, 2.05, 3, DECO);
    add(0.23, 0.23, 0.54, 0.5, 2.05, 2.08, STONE);
    upper(0.34, 0.33, 0.32, 0.3, 2.08, 2.4, 2, DECO, { busy: 3 });
    add(0.32, 0.31, 0.36, 0.34, 2.4, 2.44, STONE);
    add(0.45, 0.43, 0.1, 0.1, 2.44, 2.62, BRONZE);
    awn(0.1, 0.87, 0.8, 0.1, 0.18, GREEN);
    glow(1.0, 0.9);
  }),
  "Limestone 2": on(({ add, base, upper, glow }) => {
    // shoulders step down both sides
    base(0.06, 0.14, 0.88, 0.7, 0.28, DECO2);
    add(0.05, 0.13, 0.9, 0.72, 0.28, 0.31, STONE);
    for (const x of [0.09, 0.69]) {
      upper(x, 0.22, 0.22, 0.54, 0.31, 1.3, 5, DECO2);
      add(x, 0.21, 0.22, 0.56, 1.3, 1.34, STONE);
    }
    upper(0.31, 0.2, 0.38, 0.58, 0.31, 2.1, 9, DECO);
    upper(0.31, 0.2, 0.38, 0.58, 2.1, 2.34, 1, DECO, crown);
    add(0.29, 0.18, 0.42, 0.62, 2.34, 2.39, STONE);
    add(0.38, 0.34, 0.24, 0.3, 2.39, 2.52, DECO2);
    add(0.46, 0.45, 0.08, 0.08, 2.52, 2.72, BRONZE);
    glow(1.0, 0.9);
  }),
  "Limestone 3": on(({ add, base, upper, glow }) => {
    // pale shaft with a crown of four piers
    base(0.08, 0.1, 0.84, 0.76, 0.3, DECO2);
    add(0.06, 0.08, 0.88, 0.8, 0.3, 0.34, STONE);
    upper(0.19, 0.2, 0.62, 0.56, 0.34, 1.96, 8, DECO);
    upper(0.19, 0.2, 0.62, 0.56, 1.96, 2.2, 1, DECO, crown);
    add(0.17, 0.18, 0.66, 0.6, 2.2, 2.24, STONE);
    for (const x of [0.2, 0.68])
      for (const y of [0.21, 0.63]) add(x, y, 0.12, 0.12, 2.24, 2.46, DECO);
    add(0.38, 0.36, 0.24, 0.24, 2.24, 2.34, BRONZE);
    glow(1.0, 0.9);
  }),
  "Glass 1": on(({ add, base, upper, glow }) => {
    base(0.1, 0.14, 0.8, 0.66, 0.26, STEEL);
    add(0.04, 0.06, 0.92, 0.88, 0.26, 0.33, SLAB);
    let z = 0.33;
    for (let i = 0; i < 4; i++) {
      upper(0.2, 0.22, 0.6, 0.5, z, z + 0.46, 3, STEEL, { busy: i === 3 ? 3 : 1.2 });
      add(0.18, 0.2, 0.64, 0.54, z + 0.46, z + 0.52, SLAB);
      z += 0.52;
    }
    add(0.34, 0.32, 0.32, 0.3, z, z + 0.14, TIN);
    add(0.3, 0.28, 0.4, 0.38, z + 0.14, z + 0.17, SLAB);
    glow(1.0, 0.95);
  }),
  "Glass 2": on(({ add, base, upper, glow }) => {
    // two glass volumes side by side
    base(0.08, 0.12, 0.84, 0.72, 0.26, STEEL);
    add(0.04, 0.07, 0.92, 0.86, 0.26, 0.33, SLAB);
    for (const [x, h] of [
      [0.12, 2.4],
      [0.54, 1.7],
    ]) {
      upper(x, 0.22, 0.34, 0.5, 0.33, h - 0.24, 7, STEEL, { busy: 1.2 });
      upper(x, 0.22, 0.34, 0.5, h - 0.24, h, 1, STEEL, crown);
      add(x - 0.02, 0.2, 0.38, 0.54, h, h + 0.07, SLAB);
    }
    glow(1.0, 0.95);
  }),
};

/** Eight for each size, from corner shops to office towers. */
export const SHOPS = [SIZE1, SIZE2, SIZE3, SIZE4];
