// The page art.html: every design from any side, in any light, for looking them over while drawing. Not part of the game.
// Its choices are kept in the address, as in art.html#set=homes&band=near&time=night&yaw=-0.55

import { ACTORS, Tile } from "../sim/city";
import { actorModel, designsFor, modelFor } from ".";
import { GROUND } from "./lot";
import type { Model } from "./model";
import {
  type Band,
  bounds,
  LIGHT,
  lit,
  type Look,
  paint,
  type Part,
  project,
  type Time,
} from "./paint";
import { order } from "./shapes";

const SCALE: Record<Band, number> = { near: 130, mid: 64, far: 20 };
const choices = {
  set: ["homes", "shops", "works", "big", "civic", "empty", "actors", "town"],
  band: ["near", "mid", "far", "all"],
  time: ["day", "dusk", "night", "all"],
};
const picked: Record<string, string> = {
  set: "civic",
  band: "mid",
  time: "day",
  yaw: "-0.55",
  pitch: "0.62",
  level: "0",
  scale: "0",
  ...Object.fromEntries(new URLSearchParams(location.hash.slice(1))),
};

type Entry = { name: string; model: Model };
const wear = (tile: Tile, side: number, level: number): Entry[] => {
  const names = Object.keys(designsFor(tile, side, level));
  return names.map((name, i) => {
    const look = tile === Tile.Seaport ? i : Math.ceil((i * 256) / names.length);
    return { name, model: modelFor(tile, side, level, look) };
  });
};
const levels = (tile: Tile) =>
  [1, 2, 3, 4]
    .filter((n) => !+picked.level! || n === +picked.level!)
    .flatMap((n) => wear(tile, 1, n));
const ZONES = [Tile.Homes, Tile.Shops, Tile.Works];
const SETS: Record<string, () => Entry[]> = {
  homes: () => levels(Tile.Homes),
  shops: () => levels(Tile.Shops),
  works: () => levels(Tile.Works),
  big: () => ZONES.flatMap((t) => [2, 3].flatMap((side) => wear(t, side, 4))),
  civic: () =>
    Object.values(Tile)
      .filter((t) => t >= Tile.Park)
      .flatMap((t) => wear(t, 1, 0)),
  empty: () => ZONES.flatMap((t) => [1, 2, 3].flatMap((side) => wear(t, side, 0))),
  actors: () =>
    ACTORS.flatMap((kind) =>
      (kind === "explosion" ? [1, 8, 18, 30] : [0, 2, 4, 6]).map((frame) => ({
        name: `${kind} ${frame}`,
        model: actorModel(kind, frame),
      })),
    ),
};

const spare = document.createElement("canvas");
type Placed = { model: Model; x: number; y: number };
/** Paints some plots together, in the order the map does. `ox` and `oy` are where the map's 0, 0 lands. */
function scene(canvas: HTMLCanvasElement, plots: Placed[], look: Look, ox: number, oy: number) {
  const pen = canvas.getContext("2d")!;
  const light = LIGHT[look.time];
  const each = (part: Part, on: CanvasRenderingContext2D, list = plots) => {
    for (const p of list) {
      const [x, y] = project(look, p.x, p.y);
      on.setTransform(1, 0, 0, 1, ox + x, oy + y);
      paint(on, p.model, look, part);
    }
    on.resetTransform();
  };
  each("ground", pen);
  spare.width = canvas.width;
  spare.height = canvas.height;
  const shade = spare.getContext("2d")!;
  each("shadow", shade);
  shade.globalCompositeOperation = "source-in";
  shade.fillStyle = light.shadow;
  shade.fillRect(0, 0, spare.width, spare.height);
  pen.globalAlpha = light.shadowStrength;
  pen.drawImage(spare, 0, 0);
  pen.globalAlpha = 1;
  each("pools", pen);
  const boxes = plots.map((p) => ({ ...p, w: p.model.side, d: p.model.side, z0: 0, z1: 4 }));
  each("body", pen, order(boxes, look.yaw, look.pitch));
  each("halos", pen);
}

function one({ model }: Entry, look: Look): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const all = (["ground", "body"] as const).map((part) => bounds(model, look, part));
  const pad = look.scale * 0.35 + 4;
  const left = Math.min(...all.map((b) => b.left)) - pad;
  const top = Math.min(...all.map((b) => b.top)) - pad;
  canvas.width = Math.max(...all.map((b) => b.right)) + pad - left;
  canvas.height = Math.max(...all.map((b) => b.bottom)) + pad - top;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = lit(GROUND.walk, look.time);
  pen.fillRect(0, 0, canvas.width, canvas.height);
  scene(canvas, [{ model, x: 0, y: 0 }], look, -left, -top);
  return canvas;
}

/** A made-up town, for how things look side by side. */
function town(look: Look): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = innerWidth;
  canvas.height = 1000;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = lit(GROUND.road, look.time);
  pen.fillRect(0, 0, canvas.width, canvas.height);
  const plots: Placed[] = [];
  const civics = SETS.civic!();
  const big = SETS.big!();
  let seed = 3;
  const roll = (n: number) => ((seed = (seed * 48271) % 2147483647) >> 8) % n;
  // Blocks of 6 by 6 with a road between them.
  for (let row = 0; row < 7; row++)
    for (let col = 0; col < 7; col++) {
      const [x0, y0] = [col * 7, row * 7];
      const far = Math.hypot(row - 3, col - 3);
      const zone = ZONES[(row * 2 + col) % 3]!;
      const grid = new Set<number>();
      const put = (model: Model, x: number, y: number) => {
        plots.push({ model, x: x0 + x, y: y0 + y });
        for (let i = 0; i < model.side ** 2; i++)
          grid.add((y + Math.floor(i / model.side)) * 6 + x + (i % model.side));
      };
      if ((row + col) % 2) {
        const { model } = civics[(row * 7 + col) % civics.length]!;
        put(model, 6 - model.side, 6 - model.side);
      } else put(big[(row * 7 + col) % big.length]!.model, 0, 0);
      for (let i = 0; i < 36; i++) {
        if (grid.has(i)) continue;
        const level = Math.max(1, Math.min(4, 5 - Math.round(far) - roll(2)));
        put(modelFor(zone, 1, roll(12) ? level : 0, roll(256)), i % 6, Math.floor(i / 6));
      }
    }
  const [mx, my] = project(look, 24, 24);
  scene(canvas, plots, look, canvas.width / 2 - mx, canvas.height / 2 - my);
  return canvas;
}

const main = document.querySelector("main")!;
function show() {
  location.replace(`#${new URLSearchParams(picked)}`);
  const some = (key: "band" | "time") =>
    picked[key] === "all" ? choices[key].slice(0, 3) : [picked[key]!];
  const looks = (some("band") as Band[]).flatMap((band) =>
    (some("time") as Time[]).map((time) => ({
      band,
      time,
      yaw: +picked.yaw!,
      pitch: +picked.pitch!,
      scale: +picked.scale! || SCALE[band],
    })),
  );
  if (picked.set === "town") return main.replaceChildren(...looks.map(town));
  const started = performance.now();
  main.replaceChildren(
    ...looks.flatMap((look) =>
      SETS[picked.set!]!().map((entry) => {
        const figure = document.createElement("figure");
        const label = look.band === "far" ? "" : entry.name;
        figure.append(one(entry, look), label);
        figure.title = entry.name;
        return figure;
      }),
    ),
  );
  document.title = `${Math.round(performance.now() - started)} ms`;
}

const form = document.querySelector("form")!;
for (const [key, list] of Object.entries(choices)) {
  const select = document.createElement("select");
  for (const value of list) select.append(new Option(value));
  select.value = picked[key]!;
  select.oninput = () => {
    picked[key] = select.value;
    show();
  };
  form.append(select);
}
for (const [key, min, max] of [
  ["yaw", -Math.PI, Math.PI],
  ["pitch", 0.35, Math.PI / 2],
] as const) {
  const slider = Object.assign(document.createElement("input"), {
    type: "range",
    min: `${min}`,
    max: `${max}`,
    step: "0.01",
    value: picked[key]!,
  });
  slider.oninput = () => {
    picked[key] = slider.value;
    show();
  };
  const label = document.createElement("label");
  label.append(`${key} `, slider);
  form.append(label);
}
show();
