// What a building looks like, as data. Places are in tiles from the top left of its plot, and so is z, the height.
// This is the format of the design sketches, so a design can be brought over as it is.

export type Point = [x: number, y: number];

export type Place = [x: number, y: number, z: number];

/** One block. A plain box from z0 to z1, unless it has one of the shapes. */
export type Solid = {
  x: number;
  y: number;
  w: number;
  d: number;
  z0: number;
  z1: number;
  color: string;

  /** A gable roof from z0 up to this height. `turned` runs its ridge along y. */
  ridge?: number;
  turned?: boolean;
  hip?: boolean;
  /** Rounded, along y, or along x if `turned`. */
  arch?: boolean;
  /** `r0` and `r1` are its radius at the bottom and top, if it tapers. */
  round?: boolean;
  r0?: number;
  r1?: number;
  ramp?: "x" | "-x" | "y";
  /** A hull pointed toward +x. */
  bow?: boolean;
  /** Raked seats between an outer and an inner line. Nothing else may stand in its box. */
  bowl?: { o: Point[]; i: Point[] };
  closed?: boolean;
  /** `crown` is lamp banks on poles around the top. */
  rim?: string;
  /** One raised side, for a sawtooth roof. */
  saw?: boolean;
  /** Any bulging shape: two outlines with as many points each, joined up. The box must be the space it fills. */
  loft?: [Place[], Place[]];

  floors?: number;
  /** The part of its windows that are lit at night. */
  busy?: number;
  style?: "tall" | "ribbon" | "home";
  office?: boolean;
  shop?: string;
  door?: boolean | number;
  bays?: number;
  bayColor?: string;
  bayLight?: string;
  side?: string;
  awn?: string;
  /** All sides glow at night, in the color of `lantern`. `whole` is its top too. */
  ring?: boolean;
  lantern?: string;
  /** How much of the lantern's color shows on a `ring`, from 0 to 1. All of it if not said. */
  shine?: number;
  whole?: boolean;
  glow?: string;

  /** What can be left out or simplified from far away. */
  kind?: "car" | "clutter" | "tree";
};
/** Something flat on the ground: a rectangle, or the shape in `pts`. */
export type Flat = {
  x: number;
  y: number;
  w: number;
  d: number;
  color: string;
  pts?: Point[];
  glow?: string;
  flood?: boolean;
  fine?: boolean;
};
/** Light lying on the ground at night. */
export type Pool = { x: number; y: number; r: number; color: string; strength: number };

export type Model = { side: number; solids: Solid[]; flats: Flat[]; pools: Pool[] };
