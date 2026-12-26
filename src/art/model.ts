// What a building looks like, as data. Drawing it is src/draw's job.
// Places are in tiles from the top left of its plot. z is height, in tiles.

/** A block. It is a plain box unless one of the shapes below is set. */
export type Solid = {
  x: number;
  y: number;
  w: number;
  d: number;
  z0: number;
  z1: number;
  color: string;
  /** Height of the middle line of a gable roof that sits on z1. */
  ridge?: number;
  /** Height of the point or short ridge of a hip roof on z1. */
  hip?: number;
  /** Height of the top of a rounded roof on z1. */
  arch?: number;
  /** The ridge or arch runs along y and not x. */
  turned?: boolean;
  /** Eight sides. */
  round?: boolean;
  /** With `round`, the top's width as a part of the bottom's. 0 is a cone. */
  taper?: number;
  /** A top that slopes from z0 at the west edge to z1 at the east edge. */
  saw?: boolean;
  /** Rows of windows. 0 or absent is a blank wall. */
  floors?: number;
  /** How likely each window is to be lit at night, where 1 is usual. */
  busy?: number;
  /** Light whole floors at once, like offices. */
  strips?: boolean;
  /** Color of a lit shop front on the ground floor. */
  shop?: string;
  /** A flat roof sunk inside a low wall. */
  roof?: boolean;
  /** Glows this color at night. */
  glow?: string;
  /** Small things, only drawn close up. */
  detail?: boolean;
  /** Drawn as a flat disc until close up. */
  tree?: boolean;
};
/** A flat patch on the ground. */
export type Flat = { x: number; y: number; w: number; d: number; color: string; round?: boolean };
/** Light lying on the ground at night. `r` is how far it reaches, in tiles. */
export type Pool = { x: number; y: number; r: number; color: string };

export type Model = { side: number; solids: Solid[]; flats: Flat[]; pools: Pool[] };
