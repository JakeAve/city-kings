import {
  BRICK,
  COPPER,
  DARKBRICK,
  type Designs,
  IRON,
  type Kit,
  LIMESTONE,
  SLATE,
  STONE,
  TAR,
  TIMBER,
  TIN,
  TINROOF,
} from "../lot";
import type { Place, Solid } from "../model";

type Extra = Partial<Solid>;
export const RUST = "#8a5a44";
export const SOOT = "#5e5852";
/** Furnaces and big factory windows. */
export const EMBER = "#ff8a45";
const SILO = "#cfc8b6";
const HAZE = "#c98a55";
const CEMENT = "#b9b5a8";
const CEMENT2 = "#a5a196";
const TANK = "#c9c6bd";
const TANKLID = "#b5b2a8";
const FLARE = "#ffe2b0";

/** What factories are made of. */
export const plant = ({ add, pool }: Kit) => {
  const smokestack = (x: number, y: number, w: number, h: number, color = BRICK) => {
    add(x - 0.02, y - 0.02, w + 0.04, w + 0.04, 0, 0.12, STONE);
    add(x, y, w, w, 0.12, h - 0.1, color, { round: true, r0: w / 2, r1: w * 0.38 });
    add(x + w * 0.08, y + w * 0.08, w * 0.84, w * 0.84, h - 0.1, h, IRON, {
      round: true,
      ...(h > 1 && { glow: "#ff4a3d" }),
    });
  };
  /** A round bin with a shallow cone for a lid. */
  const silo = (x: number, y: number, w: number, h: number, color = SILO, lid = TIN) => {
    add(x, y, w, w, 0, h, color, { round: true });
    add(x, y, w, w, h, h + w * 0.2, lid, { round: true, r0: w / 2, r1: w * 0.08 });
  };
  /** Rows of glass that face east and glow at night. */
  const teeth = (x: number, y: number, w: number, d: number, z: number, n: number, rise = 0.11) => {
    for (let i = 0; i < n; i++)
      add(x + (i * w) / n, y, w / n, d, z, z + rise, SLATE, {
        saw: true,
        side: "#7d8c92",
        ring: true,
        lantern: HAZE,
      });
  };
  /** Walls under a gable. */
  const shed = (
    [x, y, w, d]: readonly [number, number, number, number],
    h: number,
    rise: number,
    wall: string,
    roof: string,
    extra?: Extra,
  ) => {
    const { turned, ...walls } = extra ?? {};
    add(x, y, w, d, 0, h, wall, { floors: 1, busy: 0.6, style: "tall", ...walls });
    add(x - 0.02, y - 0.02, w + 0.04, d + 0.04, h, h + rise, roof, { ridge: h + rise, turned });
  };
  /** Walls under a flat roof. */
  const hall = (
    [x, y, w, d]: readonly [number, number, number, number],
    h: number,
    wall: string,
    extra?: Extra,
  ) => {
    add(x, y, w, d, 0, h, wall, { floors: 1, busy: 0.6, ...extra });
    add(x - 0.015, y - 0.015, w + 0.03, d + 0.03, h, h + 0.035, STONE);
    add(x + 0.03, y + 0.03, w - 0.06, d - 0.06, h + 0.035, h + 0.045, TAR);
  };
  /** A straight conveyor between two places, along x or along y. */
  const beam = (from: Place, to: Place, w: number, thick: number, color: string) => {
    const alongX = Math.abs(to[0] - from[0]) > Math.abs(to[1] - from[1]);
    const end = ([x, y, z]: Place): Place[] =>
      (
        [
          [-w / 2, 0],
          [w / 2, 0],
          [w / 2, thick],
          [-w / 2, thick],
        ] as const
      ).map(([u, v]) => (alongX ? [x, y + u, z + v] : [x + u, y, z + v]));
    const loft: [Place[], Place[]] = [end(from), end(to)];
    const all = loft.flat();
    const low = (k: 0 | 1 | 2) => Math.min(...all.map((q) => q[k]));
    const high = (k: 0 | 1 | 2) => Math.max(...all.map((q) => q[k]));
    add(low(0), low(1), high(0) - low(0), high(1) - low(1), low(2), high(2), color, { loft });
  };
  /** A wooden tank on legs. */
  const waterTower = (x: number, y: number, h: number, w = 0.24) => {
    for (const dx of [0.02, w - 0.05])
      for (const dy of [0.02, w - 0.05]) add(x + dx, y + dy, 0.03, 0.03, 0, h, IRON);
    add(x, y, w, w, h, h + w * 0.8, "#8a6a4e", { round: true });
    add(x, y, w, w, h + w * 0.8, h + w * 1.1, RUST, { round: true, r0: w / 2, r1: 0.01 });
  };
  /** A refinery's tall column, with lit walkways around it. */
  const column = (x: number, y: number, w: number, h: number) => {
    add(x - 0.025, y - 0.025, w + 0.05, w + 0.05, 0, 0.2, STONE);
    let z = 0.2;
    for (const part of [0.45, 0.75, 1]) {
      const top = part === 1;
      add(x, y, w, w, z, h * part, TIN, { round: true });
      z = h * part + 0.04;
      add(x - 0.025, y - 0.025, w + 0.05, w + 0.05, h * part, z, IRON, {
        round: true,
        ring: true,
        lantern: FLARE,
        ...(top && { glow: FLARE }),
      });
    }
  };
  /** Waste gas burning at the top of a mast. */
  const flare = (x: number, y: number, w: number, h: number) => {
    add(x + w * 0.25, y + w * 0.25, w / 2, w / 2, 0, h, IRON);
    add(x, y, w, w, h, h + w * 1.8, EMBER, {
      round: true,
      r0: w / 2,
      r1: 0.01,
      ring: true,
      lantern: "#ffb066",
      glow: EMBER,
    });
  };
  const heap = (x: number, y: number, w: number, d: number, h: number, color: string) =>
    add(x, y, w, d, 0, h, color, { hip: true });
  const crates = (x: number, y: number, n: number, color = "#8d7350") => {
    for (let i = 0; i < n; i++)
      add(x + i * 0.11, y, 0.09, 0.09, 0, 0.07 + (i % 2) * 0.05, color, { kind: "clutter" });
  };
  const furnace = (x: number, y: number, r = 0.5) => pool(x, y, r, EMBER, 0.6);
  const yardLight = (x: number, y: number, r = 0.6) => pool(x, y, r, "#ffb35c", 0.4);
  return {
    smokestack,
    silo,
    teeth,
    shed,
    hall,
    beam,
    waterTower,
    column,
    flare,
    heap,
    crates,
    furnace,
    yardLight,
  };
};

/** A design on a yard of `ground`. */
export const yard =
  (ground: string, make: (k: Kit & ReturnType<typeof plant>) => void) =>
  (k: Kit): void => {
    const { side } = k.model;
    k.flat(0, 0, side, side, "lot");
    k.flat(0.03, 0.03, side - 0.06, side - 0.06, ground);
    make({ ...k, ...plant(k) });
  };
const glowingDoor = { bays: 1, bayColor: "#54483f", bayLight: EMBER };

const SIZE1: Designs = {
  "Lumber yard": yard("dirt", ({ add, shed, yardLight }) => {
    shed([0.1, 0.12, 0.52, 0.4], 0.2, 0.14, "#8f7a5c", TIN);
    for (const [x, y, h] of [
      [0.72, 0.12, 0.14],
      [0.72, 0.5, 0.09],
      [0.12, 0.7, 0.1],
      [0.42, 0.7, 0.16],
    ] as const)
      add(x, y, 0.2, 0.26, 0, h, "#b08d58");
    yardLight(0.4, 0.65);
  }),
  Forge: yard("lot", ({ add, shed, smokestack, furnace, crates }) => {
    shed([0.26, 0.22, 0.6, 0.44], 0.24, 0.2, DARKBRICK, SLATE, glowingDoor);
    smokestack(0.08, 0.3, 0.13, 0.72);
    add(0.28, 0.76, 0.14, 0.1, 0, 0.07, IRON);
    crates(0.6, 0.8, 3, SOOT);
    furnace(0.54, 0.76);
  }),
  "Grain bins": yard("dirt", ({ silo, shed, yardLight }) => {
    silo(0.08, 0.1, 0.3, 0.42);
    silo(0.42, 0.1, 0.3, 0.42);
    silo(0.08, 0.46, 0.3, 0.34);
    shed([0.5, 0.52, 0.38, 0.3], 0.17, 0.1, RUST, TIN);
    yardLight(0.5, 0.85);
  }),
  "Round-roofed hut": yard("concrete", ({ add, crates, yardLight }) => {
    add(0.14, 0.1, 0.5, 0.7, 0, 0.32, TINROOF, { arch: true });
    add(0.24, 0.8, 0.3, 0.02, 0, 0.2, "#6d5a48", { ring: true, lantern: HAZE });
    add(0.74, 0.16, 0.18, 0.3, 0, 0.14, "#5f7180");
    crates(0.7, 0.6, 2);
    yardLight(0.4, 0.88);
  }),
  "Boat shed": yard("gravel", ({ add, shed, yardLight }) => {
    shed([0.08, 0.1, 0.44, 0.62], 0.24, 0.16, "#7d8f93", RUST, { turned: true });
    // A river boat, keel up, on two trestles.
    for (const y of [0.24, 0.6]) add(0.63, y, 0.26, 0.04, 0, 0.08, TIMBER);
    const slice = (y: number, w: number): Place[] => [
      [0.76 - w, y, 0.08],
      [0.76 + w, y, 0.08],
      [0.76 + w * 0.45, y, 0.23],
      [0.76 - w * 0.45, y, 0.23],
    ];
    const hull = "#4d6b5f";
    add(0.63, 0.14, 0.26, 0.16, 0.08, 0.23, hull, { loft: [slice(0.14, 0.08), slice(0.3, 0.13)] });
    add(0.63, 0.3, 0.26, 0.5, 0.08, 0.23, hull, { loft: [slice(0.3, 0.13), slice(0.8, 0.03)] });
    yardLight(0.6, 0.85);
  }),
  "Scrap yard": yard("dirt", ({ add, heap, beam, yardLight }) => {
    heap(0.08, 0.08, 0.46, 0.4, 0.26, RUST);
    heap(0.1, 0.56, 0.34, 0.32, 0.16, "#76736c");
    add(0.66, 0.5, 0.24, 0.2, 0, 0.1, IRON);
    add(0.68, 0.52, 0.18, 0.16, 0.1, 0.24, "#b08a3a");
    beam([0.78, 0.52, 0.24], [0.78, 0.1, 0.56], 0.05, 0.04, IRON);
    yardLight(0.55, 0.6);
  }),
  "Oil depot": yard("concrete", ({ add, silo, hall, yardLight }) => {
    silo(0.1, 0.12, 0.38, 0.22, TANK, TANKLID);
    silo(0.54, 0.12, 0.38, 0.22, TANK, TANKLID);
    add(0.27, 0.54, 0.46, 0.03, 0.03, 0.06, RUST);
    hall([0.12, 0.64, 0.3, 0.22], 0.17, BRICK);
    add(0.6, 0.68, 0.3, 0.12, 0, 0.12, "#8c3b32", { kind: "car" });
    yardLight(0.5, 0.75);
  }),
};

const SIZE2: Designs = {
  "Sawtooth shop": yard("lot", ({ add, hall, teeth, smokestack, crates, yardLight }) => {
    add(0.06, 0.12, 0.72, 0.56, 0, 0.3, BRICK, { floors: 1, busy: 0.8, style: "tall", bays: 2 });
    teeth(0.06, 0.12, 0.72, 0.56, 0.3, 4);
    smokestack(0.82, 0.2, 0.13, 0.95);
    hall([0.1, 0.74, 0.3, 0.16], 0.16, STONE);
    crates(0.5, 0.8, 4);
    yardLight(0.6, 0.86);
  }),
  Warehouse: yard("concrete", ({ add, hall, yardLight, cornice }) => {
    hall([0.07, 0.1, 0.86, 0.6], 0.42, BRICK, { floors: 2, busy: 0.4, style: "ribbon", bays: 4 });
    add(0.07, 0.72, 0.86, 0.09, 0, 0.05, STONE);
    add(0.62, 0.2, 0.2, 0.2, 0.465, 0.6, DARKBRICK);
    cornice(0.62, 0.2, 0.2, 0.2, 0.6);
    yardLight(0.3, 0.86);
    yardLight(0.75, 0.86);
  }),
  "Small elevator": yard("dirt", ({ add, silo, yardLight }) => {
    for (const y of [0.08, 0.36, 0.64]) silo(0.09, y, 0.27, 0.7);
    add(0.4, 0.2, 0.26, 0.5, 0, 0.92, TIN);
    add(0.38, 0.18, 0.3, 0.54, 0.92, 1.06, RUST, { ridge: 1.06, turned: true });
    add(0.67, 0.26, 0.24, 0.38, 0, 0.2, TIMBER, { bays: 1 });
    add(0.67, 0.24, 0.26, 0.42, 0.2, 0.3, RUST, { ridge: 0.3 });
    yardLight(0.75, 0.8);
  }),
  Cannery: yard("concrete", ({ add, shed, waterTower, yardLight }) => {
    shed([0.07, 0.1, 0.34, 0.76], 0.32, 0.16, "#a2654c", TIN, { turned: true });
    shed([0.47, 0.34, 0.34, 0.52], 0.32, 0.16, "#a2654c", TIN, { turned: true });
    waterTower(0.56, 0.05, 0.52);
    add(0.86, 0.4, 0.07, 0.36, 0, 0.08, "#8d7350");
    yardLight(0.45, 0.92);
  }),
  Sawmill: yard("dirt", ({ add, shed, beam, furnace }) => {
    shed([0.08, 0.1, 0.5, 0.36], 0.26, 0.14, "#8f7a5c", RUST);
    for (let i = 0; i < 4; i++) add(0.1 + i * 0.1, 0.56, 0.08, 0.34, 0, 0.08, "#a98452");
    for (let i = 0; i < 3; i++) add(0.15 + i * 0.1, 0.56, 0.08, 0.34, 0.08, 0.16, "#a98452");
    // The cone where sawdust burns.
    add(0.62, 0.52, 0.34, 0.34, 0, 0.5, RUST, { round: true, r0: 0.17, r1: 0.09 });
    add(0.7, 0.6, 0.18, 0.18, 0.5, 0.56, IRON, {
      round: true,
      ring: true,
      lantern: EMBER,
      glow: EMBER,
    });
    beam([0.79, 0.3, 0.12], [0.79, 0.51, 0.44], 0.07, 0.04, TIMBER);
    add(0.74, 0.18, 0.1, 0.1, 0, 0.12, IRON);
    furnace(0.79, 0.88, 0.4);
  }),
  "Tank farm": yard("gravel", ({ add, silo, yardLight }) => {
    for (const [x, y] of [
      [0.07, 0.07],
      [0.54, 0.07],
      [0.07, 0.54],
    ] as const)
      silo(x, y, 0.38, 0.4, TANK, TANKLID);
    for (const x of [0.6, 0.8]) add(x, 0.57, 0.04, 0.33, 0, 0.05, IRON);
    for (const y of [0.58, 0.76])
      add(0.54, y, 0.36, 0.13, 0.05, 0.2, TIN, { arch: true, turned: true });
    yardLight(0.5, 0.5);
  }),
  "Ice plant": yard("concrete", ({ add, hall, crates, yardLight }) => {
    hall([0.08, 0.1, 0.5, 0.72], 0.5, "#cfcabc", { floors: 0, bays: 2 });
    hall([0.64, 0.26, 0.28, 0.4], 0.26, BRICK);
    for (const y of [0.16, 0.46]) add(0.2, y, 0.26, 0.22, 0.55, 0.68, TIN, { side: "#6f7d83" });
    crates(0.64, 0.78, 3, "#b9c6ca");
    yardLight(0.4, 0.9);
  }),
};

const SIZE3: Designs = {
  Foundry: yard("lot", ({ add, shed, smokestack, furnace, heap }) => {
    shed([0.06, 0.2, 0.68, 0.54], 0.5, 0.2, DARKBRICK, SOOT, { ...glowingDoor, bays: 2, busy: 1 });
    add(0.16, 0.41, 0.5, 0.12, 0.7, 0.8, SLATE, { ring: true, lantern: EMBER });
    add(0.14, 0.39, 0.54, 0.16, 0.8, 0.84, SOOT);
    smokestack(0.79, 0.22, 0.16, 1.45);
    heap(0.78, 0.6, 0.18, 0.28, 0.12, "#26252a");
    furnace(0.4, 0.86, 0.6);
  }),
  "Double sawtooth": yard("lot", ({ add, teeth, smokestack, yardLight }) => {
    for (const y of [0.06, 0.48]) {
      add(0.05, y, 0.74, 0.38, 0, 0.46, BRICK, { floors: 2, busy: 0.9, style: "ribbon", bays: 2 });
      teeth(0.05, y, 0.74, 0.38, 0.46, 5, 0.14);
    }
    smokestack(0.83, 0.38, 0.13, 1.3);
    yardLight(0.4, 0.93, 0.7);
  }),
  "Grain elevator": yard("dirt", ({ add, silo, shed, yardLight }) => {
    for (const y of [0.05, 0.35, 0.65]) silo(0.04, y, 0.29, 1.15);
    add(0.37, 0.16, 0.27, 0.66, 0, 1.38, "#bfb8a6");
    add(0.35, 0.14, 0.31, 0.7, 1.38, 1.56, TIN, { ridge: 1.56, turned: true });
    shed([0.69, 0.3, 0.25, 0.42], 0.3, 0.12, RUST, TIN);
    yardLight(0.8, 0.85);
  }),
  Brewery: yard("concrete", ({ add, hall, smokestack, yardLight }) => {
    hall([0.05, 0.08, 0.48, 0.62], 0.86, BRICK, { floors: 4, busy: 0.7, style: "tall", bays: 1 });
    hall([0.58, 0.3, 0.36, 0.52], 0.36, BRICK, { busy: 1.4 });
    for (const y of [0.34, 0.58]) {
      add(0.65, y, 0.2, 0.2, 0.41, 0.52, COPPER, { round: true });
      add(0.65, y, 0.2, 0.2, 0.52, 0.64, COPPER, { round: true, r0: 0.1, r1: 0.02 });
    }
    smokestack(0.68, 0.08, 0.14, 1.35);
    for (let i = 0; i < 4; i++)
      add(0.1 + i * 0.1, 0.8, 0.08, 0.08, 0, 0.1, "#7a5a40", { round: true, kind: "clutter" });
    yardLight(0.4, 0.88, 0.7);
  }),
  "Cement works": yard("gravel", ({ add, silo, beam, heap, hall, yardLight }) => {
    silo(0.06, 0.06, 0.26, 1.1, CEMENT, CEMENT2);
    silo(0.35, 0.06, 0.26, 1.1, CEMENT, CEMENT2);
    add(0.66, 0.08, 0.26, 0.28, 0, 1.25, CEMENT2, { floors: 5, busy: 0.5, style: "tall" });
    add(0.64, 0.06, 0.3, 0.32, 1.25, 1.3, TIN);
    beam([0.79, 0.94, 0.06], [0.79, 0.37, 0.95], 0.08, 0.06, TIN);
    heap(0.34, 0.56, 0.34, 0.34, 0.2, "#c2bba9");
    hall([0.06, 0.5, 0.2, 0.36], 0.22, TIN);
    yardLight(0.5, 0.9, 0.7);
  }),
  "Paper mill": yard("concrete", ({ add, smokestack, yardLight }) => {
    for (const x of [0.05, 0.36, 0.67]) {
      add(x, 0.3, 0.28, 0.56, 0, 0.42, "#a2654c", { floors: 2, busy: 0.8, style: "tall" });
      add(x, 0.3, 0.28, 0.56, 0.42, 0.56, TINROOF, { arch: true });
    }
    add(0.05, 0.06, 0.6, 0.2, 0, 0.7, LIMESTONE, { floors: 3, busy: 0.7, style: "ribbon" });
    add(0.04, 0.05, 0.62, 0.22, 0.7, 0.74, TAR);
    smokestack(0.74, 0.07, 0.16, 1.4, LIMESTONE);
    yardLight(0.5, 0.93, 0.7);
  }),
};

const SIZE4: Designs = {
  "Great elevator": yard("dirt", ({ add, silo, shed, yardLight }) => {
    for (const x of [0.04, 0.67]) for (const y of [0.05, 0.35, 0.65]) silo(x, y, 0.29, 1.65);
    add(0.37, 0.12, 0.26, 0.6, 0, 2.0, "#bfb8a6");
    add(0.35, 0.1, 0.3, 0.64, 2.0, 2.2, TIN, { ridge: 2.2, turned: true });
    shed([0.39, 0.76, 0.22, 0.18], 0.3, 0.1, RUST, TIN, { turned: true });
    yardLight(0.5, 0.95, 0.7);
  }),
  "Blast furnace": yard("lot", ({ add, beam, hall, smokestack, furnace }) => {
    const [x, y] = [0.08, 0.28];
    add(x, y, 0.42, 0.42, 0, 0.24, SOOT, { round: true, ring: true, lantern: EMBER });
    add(x, y, 0.42, 0.42, 0.24, 0.95, RUST, { round: true, r0: 0.21, r1: 0.15 });
    add(x + 0.05, y + 0.05, 0.32, 0.32, 0.95, 1.25, SOOT, { round: true, r0: 0.15, r1: 0.1 });
    add(x + 0.1, y + 0.1, 0.22, 0.22, 1.25, 1.42, IRON, {
      round: true,
      ring: true,
      lantern: EMBER,
      glow: EMBER,
    });
    beam([x + 0.21, 0.97, 0.04], [x + 0.21, 0.71, 1.1], 0.09, 0.05, IRON);
    for (const dx of [0.04, 0.27]) add(dx, 0.05, 0.2, 0.2, 0, 0.9, TINROOF, { round: true });
    const works = { floors: 2, busy: 1.2, style: "tall", ...glowingDoor } as const;
    hall([0.56, 0.32, 0.38, 0.6], 0.6, DARKBRICK, works);
    smokestack(0.68, 0.07, 0.18, 1.8);
    furnace(0.4, 0.85, 0.8);
  }),
  Refinery: yard("concrete", ({ add, silo, column, flare, yardLight }) => {
    column(0.08, 0.1, 0.15, 1.7);
    column(0.3, 0.08, 0.19, 1.35);
    column(0.58, 0.12, 0.13, 1.95);
    for (const x of [0.12, 0.5, 0.86]) add(x, 0.39, 0.035, 0.13, 0, 0.26, IRON);
    for (const y of [0.4, 0.47]) add(0.06, y, 0.88, 0.035, 0.26, 0.3, y > 0.45 ? RUST : TIN);
    silo(0.08, 0.57, 0.36, 0.36, TANK, TANKLID);
    silo(0.52, 0.57, 0.36, 0.36, TANK, TANKLID);
    flare(0.82, 0.1, 0.09, 1.5);
    yardLight(0.4, 0.3, 0.7);
    yardLight(0.6, 0.93, 0.7);
  }),
  "Brick mill": yard("concrete", ({ add, hall, smokestack, cornice, yardLight }) => {
    hall([0.05, 0.1, 0.7, 0.56], 1.1, BRICK, { floors: 6, busy: 0.8, style: "tall" });
    add(0.3, 0.68, 0.22, 0.2, 0, 1.36, DARKBRICK, { floors: 7, busy: 0.5, style: "ribbon" });
    cornice(0.32, 0.7, 0.18, 0.16, 1.36);
    add(0.31, 0.69, 0.2, 0.18, 1.4, 1.58, COPPER, { hip: true });
    smokestack(0.8, 0.3, 0.16, 1.9);
    hall([0.58, 0.7, 0.36, 0.22], 0.26, BRICK, { bays: 2 });
    yardLight(0.2, 0.88, 0.7);
  }),
  "Cement tower": yard("gravel", ({ add, silo, beam, heap, yardLight }) => {
    let z = 0;
    for (const [w, h] of [
      [0.42, 0.7],
      [0.36, 0.6],
      [0.28, 0.5],
    ] as const) {
      const [x, y] = [0.29 - w / 2, 0.29 - w / 2];
      const top = z + h - 0.05;
      add(x, y, w, w, z, top, CEMENT2, { floors: 2, busy: 0.7, style: "ribbon" });
      add(x - 0.02, y - 0.02, w + 0.04, w + 0.04, top, top + 0.05, TIN);
      z += h;
    }
    for (const x of [0.06, 0.36, 0.66]) silo(x, 0.62, 0.27, 0.95, CEMENT, CEMENT2);
    beam([0.95, 0.35, 0.08], [0.53, 0.35, 1.05], 0.09, 0.06, TIN);
    heap(0.6, 0.06, 0.3, 0.16, 0.14, "#c2bba9");
    yardLight(0.7, 0.45, 0.7);
  }),
  "Machine hall": yard("lot", ({ add, teeth, smokestack, yardLight }) => {
    add(0.05, 0.36, 0.72, 0.56, 0, 0.72, TIN, {
      floors: 2,
      busy: 1.1,
      style: "ribbon",
      bays: 2,
      bayColor: "#54483f",
      bayLight: HAZE,
    });
    teeth(0.05, 0.36, 0.72, 0.56, 0.72, 4, 0.2);
    add(0.05, 0.06, 0.72, 0.26, 0, 1.15, BRICK, { floors: 6, busy: 0.7, style: "ribbon" });
    add(0.04, 0.05, 0.74, 0.28, 1.15, 1.2, TAR);
    for (const y of [0.12, 0.44]) smokestack(0.82, y, 0.13, 1.7, SOOT);
    yardLight(0.4, 0.95, 0.8);
  }),
};

/** From yards and sheds to heavy industry. */
export const WORKS = [SIZE1, SIZE2, SIZE3, SIZE4];
