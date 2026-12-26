import { type Design, IRON, type Kit, LIMESTONE, SLATE, TIN } from "../lot";
import type { Solid } from "../model";

const VIOLET = "#a866ff";
const VIOLETHOT = "#c08cff";
const RUNWAY = "#414247";
const CONCRETE = "#c4c0b4";
const HULL = "#dedbd2";

/** An airliner around `cx`, `cy`. Its parts only touch, so they paint in the right order. */
export function plane(
  add: Kit["add"],
  cx: number,
  cy: number,
  { dir, size = 1, tail = "#5c6f86" }: { dir: "x" | "-y"; size?: number; tail?: string },
) {
  const s = size * 1.18;
  // `u` runs from wing to wing, and `v` toward the nose.
  const part = ([u0, u1]: number[], [v0, v1]: number[], z0: number, z1: number, color = HULL) => {
    const [across, along] = [(u1! - u0!) * s, (v1! - v0!) * s];
    if (dir === "x") add(cx + v0! * s, cy + u0! * s, along, across, z0 * s, z1 * s, color);
    else add(cx + u0! * s, cy - v1! * s, across, along, z0 * s, z1 * s, color);
  };
  part([-0.08, 0.08], [-0.5, 0.4], 0.07, 0.23);
  part([-0.05, 0.05], [0.4, 0.55], 0.08, 0.2);
  for (const side of [-1, 1]) {
    const out = (a: number, b: number) => (side > 0 ? [a, b] : [-b, -a]);
    part(out(0.08, 0.32), [-0.08, 0.17], 0.11, 0.15);
    part(out(0.32, 0.55), [-0.18, 0.06], 0.11, 0.15);
    part(out(0.08, 0.24), [-0.49, -0.35], 0.14, 0.17);
  }
  part([-0.02, 0.02], [-0.5, -0.32], 0.23, 0.5, tail);
}

/** One runway, a violet terminal and a round glass cab on a short shaft. */
export const airport: Design = ({ add, flat, pool }) => {
  flat(0, 0, 6, 6, "grass");
  flat(0.15, 0.15, 5.7, 3.9, "concrete");
  flat(0.1, 4.6, 5.8, 1, RUNWAY);
  for (let x = 0.85; x < 5; x += 0.5) flat(x, 5.075, 0.28, 0.05, "white");
  for (const x of [0.25, 5.45])
    for (let i = 0; i < 4; i++) flat(x, 4.72 + i * 0.2333, 0.3, 0.06, "white");

  add(0.35, 0.35, 3.5, 1.1, 0, 0.6, LIMESTONE, {
    floors: 1,
    busy: 3,
    style: "tall",
    glow: VIOLET,
    lantern: VIOLETHOT,
  });
  add(0.32, 0.32, 3.56, 1.16, 0.6, 0.68, SLATE);

  const [h, k] = [1.35, 0.68];
  const disc = (w: number, z0: number, z1: number, color = CONCRETE, extra?: Partial<Solid>) =>
    add(4.95 - (w * k) / 2, 1 - (w * k) / 2, w * k, w * k, z0, z1, color, {
      round: true,
      ...extra,
    });
  const mid = 0.3 + (h - 0.46) * 0.47;
  disc(1.1, 0, 0.3);
  disc(0.58, 0.3, mid);
  disc(0.44, mid, h - 0.16);
  disc(0.8, h - 0.16, h);
  disc(1.3, h, h + 0.44 * k, "#33414d", { ring: true, glow: VIOLET, lantern: VIOLETHOT });
  disc(1.14, h + 0.44 * k, h + 0.54 * k, TIN);
  add(4.93, 0.98, 0.04, 0.04, h + 0.54 * k, h + 0.94 * k, IRON);

  // Where the helicopter lands: `HELICOPTER.pad` in src/balance/disasters.ts. Planes use the runway's middle line.
  add(3.98, 2.58, 0.84, 0.84, 0, 0.04, "#8d8a80", { round: true, ring: true, lantern: VIOLETHOT });
  add(4.03, 2.63, 0.74, 0.74, 0.04, 0.05, RUNWAY, { round: true });

  plane(add, 1.1, 2.3, { dir: "-y" });
  plane(add, 2.9, 2.3, { dir: "-y", tail: "#8a4b42" });
  plane(add, 3.9, 5.1, { dir: "x", size: 1.1 });
  pool(4.95, 1, 2.2 * k, VIOLET, 0.7);
  for (const x of [1.1, 2.9]) pool(x, 1.75, 0.9, VIOLET, 0.65);
};
