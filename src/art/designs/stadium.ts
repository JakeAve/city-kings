import { BRICK, type Design } from "../lot";
import type { Point } from "../model";

const WHITE = "#e8f3ff";

const oval = (rx: number, ry: number): Point[] =>
  Array.from({ length: 32 }, (_, i) => {
    const turn = ((i + 1) * Math.PI) / 16;
    return [2 + Math.cos(turn) * rx, 2 + Math.sin(turn) * ry];
  });

/** A brick oval with a crown of lamp banks and a floodlit field. */
export const stadium: Design = ({ add, flat, pool }) => {
  const [rx, ry] = [1.92, 1.68];
  const [ix, iy] = [rx - 0.77, ry - 0.78];
  flat(0, 0, 4, 4, "lot");
  flat(2 - ix, 2 - iy, ix * 2, iy * 2, "turf", { flood: true, pts: oval(ix, iy) });
  flat(1.988, 2.05 - iy, 0.024, iy * 2 - 0.1, "white", { flood: true, fine: true });
  add(2 - rx, 2 - ry, rx * 2, ry * 2, 0, 0.95, BRICK, {
    bowl: { o: oval(rx, ry), i: oval(ix, iy) },
    closed: true,
    rim: "crown",
    lantern: WHITE,
    glow: WHITE,
  });
  pool(2, 2, 1.4, WHITE, 0.35);
};
