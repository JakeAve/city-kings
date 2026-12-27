import { expect, test } from "vite-plus/test";
import { SIZE, useMap, WIDTH } from "./city";
import { spread } from "./fields";

test("each source counts once for every step a tile is nearer than out of reach, also at the edge", () => {
  useMap({ width: 60, height: 44 });
  const sources = new Float32Array(SIZE);
  const [corner, middle] = [0, 20 * WIDTH + 30];
  sources[corner] = 2;
  sources[middle] = 0.1;
  const near = spread(sources, 5);
  const at = (x: number, y: number) => near[y * WIDTH + x];
  expect([at(0, 0), at(3, 1), at(5, 5), at(6, 0), at(59, 0)]).toEqual([12, 6, 2, 0, 0]);
  expect(at(30, 20)).toBeCloseTo(0.6, 6);
  expect(at(26, 23)).toBeCloseTo(0.2, 6);
  expect(at(24, 20)).toBe(0);
});
