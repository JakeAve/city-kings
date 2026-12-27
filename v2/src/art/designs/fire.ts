import { BRICK, type Design, TINROOF } from "../lot";

const RED = "#ff4a3d";
const ENGINE = "#a8362c";

/** Three tin gables side by side, each with a red window. */
export const fire: Design = ({ add, flat, pool, cornice, tree }) => {
  flat(0, 0, 3, 3, "lot");
  flat(0.05, 2.0, 2.9, 1.0, "concrete");
  for (const x of [0.0, 2.85]) tree(x, 2.8);
  add(0.1, 0.25, 2.8, 1.7, 0, 0.55, BRICK, {
    bays: 3,
    bayColor: "#6e2f28",
    bayLight: "#7d4038",
  });
  add(0.1, 0.25, 2.8, 1.7, 0.55, 0.8, BRICK, { floors: 1, busy: 1.2 });
  cornice(0.1, 0.25, 2.8, 1.7, 0.8);
  for (const x of [0.1, 1.07, 2.04]) {
    add(x, 0.22, 0.86, 1.76, 0.84, 1.35, TINROOF, { ridge: 1.35, turned: true });
    // The back has them too, or at night nobody could tell what it is from there.
    for (const y of [1.99, 0.16])
      add(x + 0.26, y, 0.34, 0.05, 0.9, 1.08, "#33414d", {
        glow: RED,
        ring: true,
        lantern: "#ff6a48",
      });
    pool(x + 0.43, 0.1, 0.6, RED, 0.35);
    pool(x + 0.43, 2.2, 0.8, RED, 0.6);
  }
  for (const [x, y] of [
    [0.43, 2.3],
    [2.37, 2.45],
  ] as const) {
    add(x, y, 0.19, 0.3, 0, 0.11, ENGINE, { kind: "car" });
    add(x, y + 0.31, 0.19, 0.13, 0, 0.14, ENGINE, { kind: "car" });
    add(x + 0.05, y + 0.02, 0.09, 0.27, 0.11, 0.135, "#c9c6bd", { kind: "car" });
  }
};
