import { type Design, TAR } from "../lot";
import type { Solid } from "../model";

const CONCRETE = "#c6c1b3";
const PALE = "#d6d1c4";
const DARK = "#2f3236";
const GREEN = "#4dff7c";

/** Two cooling towers with a green ring at each mouth, a low turbine hall and a small dome. */
export const nuclear: Design = ({ add, flat, pool, car }) => {
  flat(0, 0, 4, 4, "lot");
  flat(0.08, 0.08, 3.84, 3.84, "concrete");
  flat(0.16, 0.16, 3.68, 3.68, "grass");
  flat(0.16, 2.3, 3.68, 1.54, "concrete");

  /** A ring around `cx`, `cy`. `r0` and `r1` are parts of `r`. */
  const ring =
    (cx: number, cy: number, r: number) =>
    (z0: number, z1: number, r0: number, r1: number, color: string, extra?: Partial<Solid>) => {
      const w = r * Math.max(r0, r1);
      add(cx - w, cy - w, w * 2, w * 2, z0, z1, color, {
        round: true,
        r0: r * r0,
        r1: r * r1,
        ...extra,
      });
    };
  const h = 2.5;
  for (const x of [1.05, 2.95]) {
    const part = ring(x, 1.05, 0.88);
    part(0, 0.14, 1.03, 1.0, DARK);
    part(0.14, h * 0.45, 1.0, 0.68, CONCRETE);
    part(h * 0.45, h * 0.72, 0.68, 0.6, CONCRETE);
    part(h * 0.72, h - 0.14, 0.6, 0.69, CONCRETE);
    part(h - 0.14, h, 0.69, 0.72, "#4a5c52", { ring: true, glow: GREEN, lantern: GREEN });
    part(h, h + 0.005, 0.58, 0.58, DARK, { ring: true, lantern: "#1f7a3c", glow: GREEN });
    pool(x, 1.05, 1.5, GREEN, 0.55);
  }

  add(0.3, 2.3, 2.2, 0.9, 0, 0.5, CONCRETE, { floors: 2, busy: 0.6, style: "ribbon" });
  add(0.27, 2.27, 2.26, 0.96, 0.5, 0.56, PALE);
  add(0.38, 2.38, 2.04, 0.74, 0.565, 0.57, TAR);

  const dome = ring(3.2, 2.85, 0.5);
  dome(0, 0.45, 1, 1, CONCRETE);
  dome(0.45, 0.57, 1.05, 1.05, PALE);
  const turn = (i: number) => (i * Math.PI) / 10;
  const z = (i: number) => 0.57 + Math.sin(turn(i)) * 0.5 * 0.85;
  for (let i = 0; i < 4; i++) dome(z(i), z(i + 1), Math.cos(turn(i)), Math.cos(turn(i + 1)), PALE);
  dome(z(4), z(4) + 0.08, Math.cos(turn(4)), 0.12, PALE);

  flat(0.3, 3.25, 2.02, 0.7, "lot");
  for (let i = 0; i < 6; i++)
    for (const dy of [0, 0.3])
      add(0.4 + i * 0.32, 3.35 + dy, 0.1, 0.14, 0, 0.16, "#7d8286", { kind: "car" });
  for (let i = 0; i < 3; i++) car(2.7 + i * 0.3, 3.5);
};
