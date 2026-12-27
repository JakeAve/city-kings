import { describe, expect, it } from "vite-plus/test";
import { SIDES } from "../balance";
import { ACTORS, CIVIC_TILES, type Civic, isBuilding, isZone, Tile } from "../sim/city";
import { actorModel, designsFor, modelFor } from ".";
import type { Model } from "./model";
import { type Band, bounds, type Look, paint, type Part, type Time } from "./paint";
import { order } from "./shapes";

const LOOKS = Array.from({ length: 256 }, (_, i) => i);
const PLOTS = Object.values(Tile)
  .filter(isBuilding)
  .flatMap((tile) =>
    (isZone(tile) ? [1, 2, 3] : [1]).flatMap((side) =>
      (isZone(tile) ? [0, 1, 2, 3, 4] : [0]).map((level) => ({ tile, side, level })),
    ),
  );
const every = PLOTS.map((p) => {
  const models = [...new Set(LOOKS.map((look) => modelFor(p.tile, p.side, p.level, look)))];
  return { ...p, name: `${p.tile} side ${p.side} level ${p.level}`, models };
});
const actors = ACTORS.flatMap((kind) => LOOKS.map((frame) => actorModel(kind, frame)));
const all = [...new Set([...every.flatMap((p) => p.models), ...actors])];

/** Notes every place that is painted, since there is no canvas here. */
function tracer() {
  const points: [number, number][] = [];
  const log: unknown[] = [];
  const note = (x: number, y: number) => {
    points.push([x, y]);
    log.push(x, y);
  };
  const none = () => {};
  const pen = {
    moveTo: note,
    lineTo: note,
    beginPath: none,
    closePath: none,
    stroke: none,
    fill: () => log.push(pen.fillStyle),
    fillStyle: "",
    drawImage: (_: unknown, x: number, y: number, w: number, h: number) => {
      note(x, y);
      note(x + w, y + h);
    },
  };
  return { pen: pen as unknown as CanvasRenderingContext2D, points, log };
}
const trace = (model: Model, look: Look, part: Part) => {
  const t = tracer();
  paint(t.pen, model, look, part);
  return t;
};
// Glows are painted from a small picture, which only a browser can make.
Object.assign(globalThis, {
  OffscreenCanvas: class {
    getContext() {
      return { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
    }
  },
});

describe("designs", () => {
  it.each(every)("$name has proper designs, the same object each time", (p) => {
    const designs = Object.keys(designsFor(p.tile, p.side, p.level));
    expect(p.models).toHaveLength(designs.length);
    const civic = (Object.keys(CIVIC_TILES) as Civic[]).find((c) => CIVIC_TILES[c] === p.tile);
    for (const m of p.models) {
      expect(m.side).toBe(civic ? SIDES[civic] : p.side);
      expect(m.flats.length).toBeGreaterThan(0);
      expect(m.solids.length).toBeGreaterThan(0);
      for (const s of m.solids) {
        expect(Math.min(s.x, s.y)).toBeGreaterThan(-0.05);
        expect(Math.max(s.x + s.w, s.y + s.d)).toBeLessThan(m.side + 0.05);
        expect(Math.min(s.w, s.d, s.z1 - s.z0)).toBeGreaterThan(0);
        expect(s.z0).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("have no solids that run into each other, which would paint in the wrong order", () => {
    const crossed: string[] = [];
    const over = (a0: number, a1: number, b0: number, b1: number) =>
      Math.min(a1, b1) - Math.max(a0, b0) > 0.002;
    for (const p of every)
      p.models.forEach((m, n) => {
        m.solids.forEach((a, i) =>
          m.solids.slice(i + 1).forEach((b) => {
            if (
              over(a.x, a.x + a.w, b.x, b.x + b.w) &&
              over(a.y, a.y + a.d, b.y, b.y + b.d) &&
              over(a.z0, a.z1, b.z0, b.z1)
            )
              crossed.push(
                `${Object.keys(designsFor(p.tile, p.side, p.level))[n]}: ` +
                  [a, b].map((s) => `${s.color} ${s.x},${s.y},${s.z0}`).join(" and "),
              );
          }),
        );
      });
    expect(crossed).toEqual([]);
  });

  it("shares looks out evenly", () => {
    const worn = LOOKS.map((look) => modelFor(Tile.Homes, 1, 1, look));
    for (const m of new Set(worn)) expect(worn.filter((w) => w === m)).toHaveLength(32);
  });

  it("turns a seaport's river to the side its look asks for", () => {
    const river = (look: number) => {
      const m = modelFor(Tile.Seaport, 4, 0, look);
      const { x, y, w, d } = m.flats[1]!;
      return [x + w / 2 - 2, y + d / 2 - 2].map((v) => Math.sign(Math.round(v)));
    };
    expect([4, 5, 6, 7].map(river)).toEqual([
      [0, 1],
      [-1, 0],
      [0, -1],
      [1, 0],
    ]);
  });
});

describe("the painter", () => {
  it("stays inside its bounds from every side, and paints the same thing twice", () => {
    const parts: Part[] = ["ground", "shadow", "pools", "body", "halos"];
    const times: Time[] = ["day", "dusk", "night"];
    const bands: Band[] = ["far", "mid", "near"];
    let n = 0;
    for (const model of all)
      for (const yaw of [0, -0.55, 1.2, 2.9, 4.4]) {
        n++;
        const band = bands[n % 3]!;
        const look: Look = {
          yaw,
          pitch: [0.35, 0.62, 1.1, Math.PI / 2][n % 4]!,
          scale: { far: 20, mid: 64, near: 130 }[band],
          time: times[Math.floor(n / 3) % 3]!,
          band,
          heading: n % 5,
        };
        for (const part of parts) {
          const { points, log } = trace(model, look, part);
          const b = bounds(model, look, part);
          const out = points.filter(
            ([x, y]) => x < b.left || x > b.right || y < b.top || y > b.bottom,
          );
          expect(out).toEqual([]);
          if (part === "body" && model.solids.some((s) => !s.kind))
            expect(points.length).toBeGreaterThan(0);
          if (n % 7 === 0) expect(trace(model, look, part).log).toEqual(log);
        }
      }
  });

  it("puts what is nearer in front, from any side", () => {
    const at = (x: number, y: number, z0 = 0) => ({ x, y, w: 1, d: 1, z0, z1: z0 + 1 });
    const [back, front, top] = [at(0, 0), at(0, 1), at(0, 0, 1)];
    expect(order([front, back], 0.3, 0.6)).toEqual([back, front]);
    expect(order([back, front], Math.PI, 0.6)).toEqual([front, back]);
    expect(order([top, back], 0.3, 0.6)).toEqual([back, top]);
  });
});
