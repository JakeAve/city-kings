import { type Design, type Designs, IRON, quarterTurn } from "../lot";
import type { Place } from "../model";

const CYAN = "#2ff2e4";
const CRANE = "#b4ab93";
const BOXES = ["#8a5345", "#5f7180", "#a39a7c", "#6f7a62", "#77716b"];

/** Rows of freight boxes with cyan lanes, two small cranes and a barge. */
const seaport: Design = ({ add, flat, pool, pick, rnd }) => {
  flat(0, 0, 4, 4, "concrete");
  flat(0, 2.95, 4, 1.05, "water");
  add(0, 2.85, 4, 0.1, 0, 0.09, "#b9b5a8");
  const neon = (x: number, y: number, w: number, d: number, z0: number, z1: number) =>
    add(x, y, w, d, z0, z1, "#4d6b70", { ring: true, whole: true, lantern: CYAN });

  for (let row = 0; row < 3; row++) {
    const y = 0.2 + row * 0.62;
    for (let i = 0; i < 4; i++) {
      const high = 1 + ((rnd() * 3) | 0);
      for (let z = 0; z < high; z++)
        add(0.2 + i * 0.92, y, 0.78, 0.34, z * 0.2, z * 0.2 + 0.19, pick(BOXES));
    }
    neon(0.2, y + 0.41, 3.54, 0.16, 0, 0.03);
    pool(1.0, y + 0.48, 0.8, CYAN, 0.35);
    pool(3.0, y + 0.48, 0.8, CYAN, 0.35);
  }

  for (const x of [0.75, 2.55]) {
    const [y, h, reach] = [2.3, 0.75, 0.9];
    for (const dx of [0, 0.34])
      for (const dy of [0, 0.34]) add(x + dx, y + dy, 0.12, 0.12, 0, h, IRON);
    add(x, y, 0.46, 0.46, h, h + 0.1, IRON);
    add(x + 0.05, y + 0.05, 0.36, 0.41, h + 0.1, h + 0.5, CRANE, {
      floors: 1,
      busy: 2,
      glow: CYAN,
      lantern: CYAN,
    });
    add(x + 0.14, y + 0.46, 0.18, reach, h + 0.3, h + 0.42, CRANE);
    neon(x + 0.17, y + 0.46, 0.12, reach, h + 0.42, h + 0.46);
    neon(x + 0.14, y + 0.46 + reach, 0.18, 0.18, h + 0.26, h + 0.46);
    add(x + 0.19, y + 0.32 + reach, 0.08, 0.08, h - 0.05, h + 0.3, IRON, { kind: "clutter" });
    pool(x + 0.22, 3.6, 0.9, CYAN, 0.6);
  }

  const hull = (z: number): Place[] => [
    [0.5, 3.3, z],
    [3, 3.3, z],
    [3.4, 3.55, z],
    [3, 3.8, z],
    [0.5, 3.8, z],
  ];
  add(0.5, 3.3, 2.9, 0.5, 0, 0.14, "#7a463c", { loft: [hull(0), hull(0.14)] });
  add(0.6, 3.38, 2.4, 0.34, 0.14, 0.25, "#77716b", { hip: true });
};

/** `look % 4` says which side its river is on, so these stay in this order. */
export const SEAPORTS: Designs = {
  "River to the south": seaport,
  "River to the west": quarterTurn(seaport, 1),
  "River to the north": quarterTurn(seaport, 2),
  "River to the east": quarterTurn(seaport, 3),
};
