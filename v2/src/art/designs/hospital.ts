import { type Design, STONE, TAR } from "../lot";

const LEMON = "#e8ff5a";
const WALL = "#e2ddd0";
const lemon = { ring: true, lantern: LEMON };

/** A pale block with four wings around a taller middle. Lemon light rings every roof, and a landing pad beside it. */
export const hospital: Design = ({ add, flat, pool, car, lamp, trees }) => {
  flat(0, 0, 3, 3, "grass");
  flat(0, 2.3, 3, 0.7, "lot");
  flat(1.2, 2.05, 0.6, 0.25, "concrete");

  const wards = { floors: 5, busy: 1.7, style: "ribbon" } as const;
  for (const [x, y, w, d] of [
    [1.15, 0.2, 0.7, 0.65],
    [0.25, 0.85, 0.9, 0.7],
    [1.85, 0.85, 0.9, 0.7],
    [1.15, 1.55, 0.7, 0.5],
  ] as const) {
    add(x, y, w, d, 0, 0.16, STONE);
    add(x, y, w, d, 0.16, 1.02, WALL, wards);
    add(x, y, w, d, 1.02, 1.1, "#a9ad86", lemon);
    add(x + 0.05, y + 0.05, w - 0.1, d - 0.1, 1.1, 1.12, TAR);
  }
  add(1.15, 0.85, 0.7, 0.7, 0, 1.55, WALL);
  add(1.2, 0.9, 0.6, 0.6, 1.55, 1.8, "#a9ad86", { ...lemon, glow: LEMON });
  add(1.13, 0.83, 0.74, 0.74, 1.8, 1.88, "#f0ece0");
  add(1.35, 1.05, 0.3, 0.3, 1.88, 2.02, WALL);

  add(1.25, 2.07, 0.5, 0.33, 0.3, 0.35, "#f0ece0");
  for (const x of [1.27, 1.69]) add(x, 2.34, 0.04, 0.04, 0, 0.3, STONE);

  add(2.12, 1.82, 0.7, 0.7, 0, 0.16, STONE, { round: true });
  add(2.12, 1.82, 0.7, 0.7, 0.16, 0.2, "#a9ad86", { round: true, ring: true, lantern: "#b9c95a" });
  add(2.17, 1.87, 0.6, 0.6, 0.2, 0.22, "#77746f", { round: true });
  for (const x of [0.3, 0.55]) {
    add(x, 2.55, 0.15, 0.3, 0, 0.13, "#ece9e0", { kind: "car" });
    add(x + 0.03, 2.6, 0.09, 0.04, 0.13, 0.15, LEMON, { kind: "car" });
  }
  car(2.3, 2.65);
  car(2.55, 2.65);
  lamp(1.05, 2.45);
  lamp(1.95, 2.75);
  trees([0.2, 0.2], [0.55, 0.45], [2.6, 0.2], [2.3, 0.5], [0.2, 1.75], [0.6, 1.9], [0.9, 0.1]);
  pool(1.5, 1.2, 1.9, LEMON, 0.5);
  pool(2.47, 2.17, 0.7, LEMON, 0.5);
};
