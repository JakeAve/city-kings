import { COPPER, type Design, SLATE, STONE } from "../lot";

const WALL = "#e4dfd1";
const CANDLE = "#fff0b8";
const STAINED = ["#ff5470", "#5a8bff", "#ffcf5a", "#3fe08a"];

/** A white church with a needle of a spire. At night its windows are all colors, like no other building's. */
export const church: Design = ({ add, flat, pool, trees }) => {
  flat(0, 0, 3, 3, "grass");
  flat(1.38, 2.6, 0.24, 0.4, "gravel");
  flat(0.3, 2.7, 2.4, 0.12, "gravel");

  add(0.95, 0.3, 1.1, 1.7, 0, 0.12, STONE);
  add(0.97, 0.32, 1.06, 1.68, 0.12, 0.72, WALL);
  add(0.9, 0.25, 1.2, 1.75, 0.72, 1.5, SLATE, { ridge: 1.5, turned: true });
  for (const [x, roof] of [
    [0.42, 0.4],
    [2.05, 2.1],
  ] as const) {
    add(x, 0.75, 0.53, 0.6, 0, 0.6, WALL);
    add(roof, 0.71, 0.5, 0.68, 0.6, 1.02, SLATE, { ridge: 1.02 });
  }
  let color = 0;
  const pane = (x: number, y: number, w: number, d: number, z0 = 0.22, z1 = 0.6) => {
    const lantern = STAINED[color++ % STAINED.length]!;
    add(x, y, w, d, z0, z1, "#4a4654", { ring: true, lantern });
  };
  for (const y of [0.4, 0.58, 1.42, 1.6, 1.78]) {
    pane(0.92, y, 0.03, 0.12);
    pane(2.05, y, 0.03, 0.12);
  }
  for (const y of [0.83, 1.0, 1.17]) {
    pane(0.39, y, 0.03, 0.1, 0.15, 0.5);
    pane(2.58, y, 0.03, 0.1, 0.15, 0.5);
  }
  for (const x of [1.15, 1.44, 1.73]) pane(x, 0.27, 0.12, 0.03, 0.24, 0.66);

  const [x, y] = [1.2, 2.02];
  add(x, y, 0.6, 0.6, 0, 0.18, STONE, { door: true });
  add(x + 0.03, y + 0.03, 0.54, 0.54, 0.18, 1.62, WALL);
  pane(x + 0.22, y + 0.57, 0.16, 0.03, 0.55, 1.0);
  add(x, y, 0.6, 0.6, 1.62, 1.68, STONE);
  add(x + 0.08, y + 0.08, 0.44, 0.44, 1.68, 1.98, "#8d8a80", {
    ring: true,
    glow: CANDLE,
    lantern: CANDLE,
  });
  add(x, y, 0.6, 0.6, 1.98, 2.05, STONE);
  add(x + 0.05, y + 0.05, 0.5, 0.5, 2.05, 3.7, COPPER, { hip: true });

  for (let i = 0; i < 9; i++)
    add(0.3 + (i % 3) * 0.2, 1.75 + Math.floor(i / 3) * 0.24, 0.07, 0.03, 0, 0.09, "#a9a698", {
      kind: "clutter",
    });
  trees([0.15, 0.2], [0.5, 0.3], [2.6, 0.2], [2.3, 0.45], [2.5, 1.7], [2.25, 2.1], [2.6, 2.35]);
  trees([0.1, 2.45], [0.15, 1.2]);
  pool(0.7, 1.5, 0.7, "#ff5470", 0.4);
  pool(2.3, 1.5, 0.7, "#5a8bff", 0.45);
  pool(1.5, 2.7, 0.7, "#ffcf5a", 0.5);
  pool(1.5, 0.2, 0.6, "#3fe08a", 0.3);
};
