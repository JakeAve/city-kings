import { type Designs, type Kit, STONE } from "../lot";

const PINK = "#ff86bd";
const PAPER = "#dcc3bd";
const HEDGE = "#46592e";
const ROSE = "#b98790";

/** Crossing walks and a tall stone lantern with a soft pink light. */
const garden = ({ add, flat, pool }: Kit) => {
  flat(0, 0, 1, 1, "grass");
  flat(0.4, 0, 0.2, 1, "gravel");
  flat(0, 0.4, 1, 0.2, "gravel");
  add(0.39, 0.39, 0.22, 0.22, 0, 0.07, STONE);
  add(0.46, 0.46, 0.08, 0.08, 0.07, 0.34, STONE);
  add(0.38, 0.38, 0.24, 0.24, 0.34, 0.5, PAPER, { ring: true, glow: PINK, lantern: "#ffb0d2" });
  add(0.34, 0.34, 0.32, 0.32, 0.5, 0.63, STONE, { hip: true });
  pool(0.5, 0.5, 0.75, PINK, 1);
};
const CORNERS = [
  [0.07, 0.07],
  [0.71, 0.07],
  [0.07, 0.71],
  [0.71, 0.71],
] as const;

export const PARKS: Designs = {
  "Clipped hedges": (k) => {
    garden(k);
    for (const [x, y] of CORNERS) k.add(x, y, 0.22, 0.22, 0, 0.1, HEDGE);
  },
  "Rose beds": (k) => {
    garden(k);
    for (const [x, y] of CORNERS) {
      k.add(x, y, 0.22, 0.22, 0, 0.09, ROSE, { round: true });
      k.add(x + 0.04, y + 0.04, 0.14, 0.14, 0.09, 0.15, "#d0a5aa", { round: true });
    }
  },
  "Shade trees": (k) => {
    garden(k);
    for (const [x, y] of CORNERS) {
      k.tree(x - 0.04, y - 0.04);
      k.tree(x + 0.12, y + 0.12);
    }
  },
  "Hedges and trees": (k) => {
    garden(k);
    CORNERS.forEach(([x, y], i) => {
      if (i === 0 || i === 3) k.add(x, y, 0.22, 0.22, 0, 0.1, HEDGE);
      else k.trees([x - 0.04, y - 0.04], [x + 0.12, y + 0.12]);
    });
  },
};
