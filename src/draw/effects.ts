// Everything that moves over the still city: cars, actors, flames, smoke, glints on the water and marks that blink.

import { actorModel } from "../art";
import type { Model, Place } from "../art/model";
import { LIGHT, paintHalos, project } from "../art/paint";
import { WIDTH } from "../balance";
import {
  type Actor,
  type ActorKind,
  at,
  type City,
  inside,
  isBuilding,
  isZone,
  Tile,
} from "../sim/city";
import { meet, type Rect } from "./camera";
import { along, type Car } from "./cars";
import { hash, type Pen, shine } from "./light";
import { CAR_NOSE, CARS, type Piece, pieceOf } from "./props";
import { cover, isHidden, type Stage } from "./stage";
import { boxOf, HEADINGS, stamp } from "./sprites";

/** One frame of the moving parts. The map's 0, 0 is at x, y, and `box` is the screen in projected pixels. */
export type Frame = {
  pen: Pen;
  stage: Stage;
  box: Rect;
  x: number;
  y: number;
  density: number;
  /** Milliseconds, for anything that only sways or flickers. */
  now: number;
};

const isIn = ([px, py]: readonly [number, number], box: Rect, by: number) =>
  px > box.x0 - by && px < box.x1 + by && py > box.y0 - by && py < box.y1 + by;

const around = ([px, py]: readonly [number, number], r: number): Rect => ({
  x0: px - r,
  y0: py - r,
  x1: px + r,
  y1: py + r,
});

const headingStep = (heading: number) =>
  ((Math.round((heading / (2 * Math.PI)) * HEADINGS) % HEADINGS) + HEADINGS) % HEADINGS;

/** Draws a moving piece in its place among the buildings. */
function put(frame: Frame, piece: Piece, place: Place, heading: number, hides = true) {
  const { pen, stage, box, x, y } = frame;
  const [px, py] = project(stage.look, ...place);
  const s = stage.sprites.get(piece, "body", headingStep(heading));
  const area = boxOf(s, px, py, stage.look.scale);
  if (!s.width || !meet(area, box)) return;
  stamp(pen, s, x + px, y + py, stage.look.scale);
  const [col, row] = [Math.floor(place[0]), Math.floor(place[1])];
  if (hides && inside(col, row)) cover(pen, stage, at(col, row), area, x, y);
}

const HEAD = "#fff1cf";
const TAIL = "#ff3b30";
/** CSS pixels a tile under which a car is no more than a light. */
const CAR_FROM = 22;

/** Something that moves or flickers among the buildings, and how far down the screen the spot it stands on is. */
type Mover = { deep: number; draw: () => void };

function carMovers(frame: Frame, cars: Car[], zoom: number): Mover[] {
  const { pen, stage, box, x, y, density } = frame;
  const { look } = stage;
  const { lamps } = LIGHT[look.time];
  const up = Math.sin(look.pitch);
  const shown = cars
    .map((car) => {
      const [dx, dy, heading] = along(car.from, car.to, car.part);
      const place: Place = [(car.tile % WIDTH) + dx, Math.floor(car.tile / WIDTH) + dy, 0];
      return { car, place, heading, spot: project(look, ...place) };
    })
    .filter(({ spot }) => isIn(spot, box, look.scale));
  const reach = CAR_NOSE;
  const ends = (place: Place, heading: number) => {
    const [dx, dy] = [Math.cos(heading), Math.sin(heading)];
    return {
      nose: project(look, place[0] + dx * reach, place[1] + dy * reach, 0.03),
      tail: project(look, place[0] - dx * reach, place[1] - dy * reach, 0.03),
      ahead: project(look, place[0] + dx * 0.36, place[1] + dy * 0.36, 0),
    };
  };
  if (zoom < CAR_FROM) {
    // From far away by night, a road is a string of white and red lights.
    if (!lamps) return [];
    pen.globalCompositeOperation = "lighter";
    const size = density * 1.1;
    for (const { place, heading, spot } of shown) {
      if (isHidden(stage, ...place)) continue;
      // White if it comes toward the viewer.
      const toward =
        Math.cos(heading) * Math.sin(look.yaw) + Math.sin(heading) * Math.cos(look.yaw);
      pen.globalAlpha = 0.85 * lamps;
      pen.fillStyle = toward > 0 ? HEAD : TAIL;
      pen.fillRect(x + spot[0] - size / 2, y + spot[1] - size / 2, size, size);
      shine(pen, toward > 0 ? HEAD : TAIL, x + spot[0], y + spot[1], size * 3, 0.35 * lamps);
    }
    pen.globalAlpha = 1;
    pen.globalCompositeOperation = "source-over";
    return [];
  }
  const draw = ({ car, place, heading }: (typeof shown)[number]) => {
    const { nose, tail, ahead } = ends(place, heading);
    const hidden = lamps > 0 && isHidden(stage, ...place);
    if (lamps && !hidden) {
      pen.globalCompositeOperation = "lighter";
      shine(pen, HEAD, x + ahead[0], y + ahead[1], look.scale * 0.24, 0.4 * lamps, up);
      pen.globalAlpha = 1;
      pen.globalCompositeOperation = "source-over";
    }
    if (look.band === "far") {
      const [px, py] = project(look, ...place);
      if (isHidden(stage, ...place)) return;
      const r = look.scale * 0.07;
      pen.fillStyle = CARS[car.paint]!.model.solids[0]!.color;
      pen.globalAlpha = lamps ? 0.4 : 1;
      pen.fillRect(x + px - r, y + py - r, r * 2, r * 1.6);
      pen.globalAlpha = 1;
    } else put(frame, CARS[car.paint]!, place, heading);
    if (!lamps || hidden) return;
    pen.globalCompositeOperation = "lighter";
    const r = Math.max(look.scale * 0.06, 2 * density);
    // Lights only show from the side they are on.
    const toward = Math.cos(heading) * Math.sin(look.yaw) + Math.sin(heading) * Math.cos(look.yaw);
    if (toward > -0.35) shine(pen, HEAD, x + nose[0], y + nose[1], r, lamps);
    if (toward < 0.35) shine(pen, TAIL, x + tail[0], y + tail[1], r, lamps);
    pen.globalAlpha = 1;
    pen.globalCompositeOperation = "source-over";
  };
  return shown.map((car) => ({ deep: car.spot[1], draw: () => draw(car) }));
}

const BLINKS: readonly ActorKind[] = ["plane", "helicopter", "ship"];
function actorMovers(frame: Frame, actors: Actor[], between: number): Mover[] {
  const { pen, stage, x, y } = frame;
  const { look } = stage;
  const { lamps } = LIGHT[look.time];
  const draw = (actor: Actor, place: Place, deep: number) => {
    const [px, py] = project(look, ...place);
    if (place[2] > 0.1 && inside(Math.floor(place[0]), Math.floor(place[1]))) {
      // Its shadow, straight below. Fainter the higher it flies.
      shine(
        pen,
        "#0a0c14",
        x + px,
        y + deep,
        look.scale * 0.6,
        0.45 / (1 + place[2] * 0.3),
        Math.sin(look.pitch),
      );
      pen.globalAlpha = 1;
    }
    const piece = pieceOf(actorModel(actor.kind, actor.age));
    put(frame, piece, place, actor.heading);
    if (!lamps || isHidden(stage, ...place)) return;
    pen.globalCompositeOperation = "lighter";
    const halo = stage.sprites.get(piece, "halos", headingStep(actor.heading));
    if (halo.width) stamp(pen, halo, x + px, y + py, stage.look.scale);
    if (actor.kind === "train") {
      const [hx, hy] = [Math.cos(actor.heading), Math.sin(actor.heading)];
      const [lx, ly] = project(look, place[0] + hx * 0.8, place[1] + hy * 0.8);
      shine(pen, HEAD, x + lx, y + ly, look.scale * 0.6, 0.6 * lamps, Math.sin(look.pitch));
    } else if (BLINKS.includes(actor.kind)) {
      // Something in the air or on the river blinks.
      const on = Math.floor(frame.now / 500 + actor.id * 0.5) % 2;
      shine(pen, on ? "#ff4a3d" : "#ffffff", x + px, y + py, look.scale * 0.14, lamps);
    }
    pen.globalAlpha = 1;
    pen.globalCompositeOperation = "source-over";
  };
  return actors.map((actor) => {
    const place: Place = [
      actor.fromX + (actor.x - actor.fromX) * between,
      actor.fromY + (actor.y - actor.fromY) * between,
      actor.z,
    ];
    const deep = project(look, place[0], place[1])[1];
    return { deep, draw: () => draw(actor, place, deep) };
  });
}

/** Puffs that rise from a place on the canvas, swell, lean with the wind and thin out. */
function smoke(
  { pen, stage, now }: Frame,
  px: number,
  py: number,
  {
    color,
    seed,
    rise,
    wide,
    strength,
    puffs = 6,
  }: { color: string; seed: number; rise: number; wide: number; strength: number; puffs?: number },
) {
  const { scale } = stage.look;
  for (let n = 0; n < puffs; n++) {
    const t = (now / 5200 + n / puffs + hash(seed, 5)) % 1;
    const sway = Math.sin(now / 1700 + n * 2.1 + seed) * 0.08;
    const cx = px + (t ** 1.4 * rise * 0.55 + sway * t) * scale;
    const cy = py - t * rise * scale * Math.max(0.35, Math.cos(stage.look.pitch));
    shine(
      pen,
      color,
      cx,
      cy,
      scale * wide * (0.35 + t * 1.1),
      strength * Math.min(1, t * 7) * (1 - t),
      1,
      "smoke",
    );
  }
  pen.globalAlpha = 1;
}

const FLAMES = ["#e8501a", "#ff9a2e", "#ffe08a"];
/** Everything that has its place among the buildings, back to front, because whatever comes later may cover it. */
export function drawMovers(frame: Frame, city: City, cars: Car[], between: number, zoom: number) {
  const { pen, stage, box, x, y, now } = frame;
  const { look } = stage;
  const { scale } = look;
  const burning: { i: number; spot: [number, number] }[] = [];
  city.tiles.forEach((tile, i) => {
    if (tile !== Tile.Fire) return;
    const spot = project(look, (i % WIDTH) + 0.5, Math.floor(i / WIDTH) + 0.5);
    if (isIn(spot, box, scale * 2)) burning.push({ i, spot });
  });
  const { lamps } = LIGHT[look.time];
  for (const { spot, i } of burning) {
    const beat = 0.75 + 0.25 * Math.sin(now / 90 + i) * Math.sin(now / 57 + i * 2);
    pen.globalCompositeOperation = "lighter";
    shine(
      pen,
      "#ff6a1e",
      x + spot[0],
      y + spot[1],
      scale * 1.5,
      (0.28 + 0.4 * lamps) * beat,
      Math.sin(look.pitch),
    );
    pen.globalAlpha = 1;
    pen.globalCompositeOperation = "source-over";
  }
  const flames = ({ i, spot }: (typeof burning)[number]) => {
    for (let n = 0; n < 5; n++) {
      // Each tongue stands in its own place in the tile, the back ones first.
      const [dx, dy] = [hash(i, n) - 0.5, (n / 5 - 0.4) * 0.8];
      const [ox, oy] = project(look, dx * 0.75, 0);
      const px = x + spot[0] + ox;
      const py = y + spot[1] + oy + dy * scale * Math.sin(look.pitch) * 0.8;
      const beat =
        Math.sin(now / 110 + n * 1.9 + i) * 0.5 + Math.sin(now / 63 + n * 3.1 + i * 2) * 0.5;
      const high =
        scale * (0.42 + 0.2 * hash(i, n + 9) + 0.12 * beat) * (0.45 + 0.55 * Math.cos(look.pitch));
      const lean = scale * 0.07 * Math.sin(now / 170 + n + i);
      FLAMES.forEach((color, k) => {
        const [w, h] = [scale * (0.15 - k * 0.042), high * (1 - k * 0.27)];
        pen.fillStyle = color;
        pen.beginPath();
        pen.moveTo(px + lean, py - h);
        pen.bezierCurveTo(px + w * 0.4, py - h * 0.6, px + w * 1.3, py - h * 0.3, px + w * 0.6, py);
        pen.quadraticCurveTo(px, py + w * 0.5, px - w * 0.6, py);
        pen.bezierCurveTo(
          px - w * 1.3,
          py - h * 0.3,
          px - w * 0.4,
          py - h * 0.6,
          px + lean,
          py - h,
        );
        pen.fill();
      });
    }
    cover(pen, stage, i, around(spot, scale * 1.5), x, y);
  };
  const movers = [
    ...carMovers(frame, cars, zoom),
    ...actorMovers(frame, city.actors, between),
    ...radiationMovers(frame, city),
    ...burning.map((fire) => ({ deep: fire.spot[1], draw: () => flames(fire) })),
  ];
  for (const { draw } of movers.sort((a, b) => a.deep - b.deep)) draw();
  // Smoke rises over all of it.
  for (const { i, spot } of burning)
    smoke(frame, x + spot[0], y + spot[1] - scale * 0.35, {
      color: look.time === "night" ? "#3a3533" : "#3d3836",
      seed: i,
      rise: 1.9,
      wide: 0.42,
      strength: 0.4,
      puffs: 5,
    });
}

/** Tops of the chimneys and cooling towers of a design. */
const tops = new WeakMap<Model, { place: Place; wide: number }[]>();
function chimneys(model: Model) {
  let found = tops.get(model);
  if (!found) {
    const round = model.solids.filter((s) => (s.round || s.loft) && !s.kind && s.z1 > 0.5);
    const highest = Math.max(0, ...round.map((s) => s.z1));
    found = [];
    for (const s of round) {
      if (s.z1 < highest * 0.9) continue;
      const place: Place = [s.x + s.w / 2, s.y + s.d / 2, s.z1];
      // The parts of one stack stand on each other.
      const same = found.find(
        (f) => Math.hypot(f.place[0] - place[0], f.place[1] - place[1]) < 0.15,
      );
      if (same) same.place[2] = Math.max(same.place[2], place[2]);
      else found.push({ place, wide: s.r1 ? s.r1 * 2 : s.w });
    }
    tops.set(model, found);
  }
  return found;
}

/** CSS pixels a tile from which factories smoke. Any further away their smoke is too small to see, and there are hundreds. */
const FACTORY_SMOKE = 14;

export function drawSmoke(frame: Frame, city: City, zoom: number) {
  const { stage, box, x, y } = frame;
  const { look } = stage;
  const night = look.time === "night";
  for (const i of stage.town.smoking) {
    if (city.tiles[i] === Tile.Works && (zoom < FACTORY_SMOKE || !city.powered[i])) continue;
    const spot = project(look, i % WIDTH, Math.floor(i / WIDTH));
    if (!isIn(spot, box, look.scale * 8)) continue;
    const steam = city.tiles[i] === Tile.Nuclear;
    const works = city.tiles[i] === Tile.Works;
    const coal = !steam && !works;
    const { model } = stage.town.pieces[i]!;
    chimneys(model).forEach(({ place, wide }, n) => {
      const [px, py] = project(look, ...place);
      smoke(frame, x + spot[0] + px, y + spot[1] + py, {
        color: steam ? (night ? "#76808f" : "#f2f3f4") : night ? "#4d5260" : "#5a5450",
        seed: i + n,
        rise: works ? 1.7 : 2.2,
        wide: Math.max(0.28, wide * (coal ? 1.2 : 0.8)),
        strength: coal ? 0.9 : 0.62,
      });
    });
  }
}

/** CSS pixels a tile from which small lots glow at full strength. Any further away, they would drown the city in light. */
const FULL_GLOW = 60;
/** Lights that go over the buildings: lit signs, lanterns and lamps. */
export function drawHalos({ pen, stage, box, x, y }: Frame, zoom: number) {
  const { look, town, sprites } = stage;
  if (!LIGHT[look.time].lamps) return;
  const small = Math.max(0.22, Math.min(1, zoom / FULL_GLOW));
  pen.globalCompositeOperation = "lighter";
  for (const i of town.glowing) {
    const spot = project(look, i % WIDTH, Math.floor(i / WIDTH));
    if (!isIn(spot, box, look.scale * 9)) continue;
    const s = sprites.get(town.pieces[i]!, "halos");
    if (!s.width) continue;
    const [col, row] = [i % WIDTH, Math.floor(i / WIDTH)];
    const { lights, model } = town.pieces[i]!;
    const isSeen = ([a, b, z]: Place) => !isHidden(stage, col + a, row + b, z);
    const seen = lights.filter(isSeen).length;
    if (!seen) continue;
    const strength = model.side > 2 ? 1 : small;
    if (seen < lights.length) {
      pen.save();
      pen.translate(x + spot[0], y + spot[1]);
      paintHalos(pen, model, look, isSeen, strength);
      pen.restore();
      continue;
    }
    pen.globalAlpha = strength;
    stamp(pen, s, x + spot[0], y + spot[1], look.scale);
  }
  pen.globalAlpha = 1;
  pen.globalCompositeOperation = "source-over";
}

/** Milliseconds that a glint comes and goes in. */
const GLINT = 3600;
/** Short light strokes that come and go on the water. */
export function drawWater({ pen, stage, box, x, y, now }: Frame) {
  const { look, town } = stage;
  const night = look.time === "night";
  const across = project(look, 1, 0);
  const lines: Path2D[] = [new Path2D(), new Path2D(), new Path2D()];
  for (const i of town.waters) {
    const [col, row] = [i % WIDTH, Math.floor(i / WIDTH)];
    const spot = project(look, col + 0.5, row + 0.5);
    if (!isIn(spot, box, look.scale)) continue;
    for (let n = 0; n < (look.band === "near" ? 4 : 2); n++) {
      const time = now / GLINT + hash(i, n + 50);
      const turn = Math.floor(time);
      const seed = i * 8 + n;
      if (hash(seed, turn & 1023) > 0.42) continue;
      const strength = Math.sin((time - turn) * Math.PI);
      if (strength < 0.2) continue;
      const dx = hash(seed, turn + 1) * 0.7 - 0.35 + (time - turn) * 0.14;
      const dy = hash(seed, turn + 2) * 0.7 - 0.35;
      const [px, py] = project(look, col + 0.5 + dx, row + 0.5 + dy);
      if (isHidden(stage, col + 0.5 + dx, row + 0.5 + dy, 0)) continue;
      const long = 0.06 + hash(seed, turn + 3) * 0.12;
      const line = lines[Math.min(2, Math.floor(strength * 3))]!;
      line.moveTo(x + px - across[0] * long, y + py - across[1] * long);
      line.lineTo(x + px + across[0] * long, y + py + across[1] * long);
    }
  }
  pen.strokeStyle = night ? "#8fb2d8" : look.time === "dusk" ? "#ffc9a0" : "#dcecf0";
  pen.lineWidth = Math.max(1, look.scale * 0.02);
  pen.lineCap = "round";
  lines.forEach((line, k) => {
    pen.globalAlpha = (night ? 0.12 : 0.16) * (k + 1);
    pen.stroke(line);
  });
  pen.globalAlpha = 1;
  pen.lineCap = "butt";
}

/** Radiation pulses, faintly. */
function radiationMovers({ pen, stage, box, x, y, now }: Frame, city: City): Mover[] {
  const { look } = stage;
  const movers: Mover[] = [];
  city.tiles.forEach((tile, i) => {
    if (tile !== Tile.Radiation) return;
    const spot = project(look, (i % WIDTH) + 0.5, Math.floor(i / WIDTH) + 0.5);
    if (!isIn(spot, box, look.scale)) return;
    const draw = () => {
      const beat = 0.22 + 0.12 * Math.sin(now / 700 + hash(i) * 6);
      pen.globalCompositeOperation = "lighter";
      shine(pen, "#a8ff3d", x + spot[0], y + spot[1], look.scale * 0.8, beat, Math.sin(look.pitch));
      pen.globalCompositeOperation = "source-over";
      pen.globalAlpha = 1;
      cover(pen, stage, i, around(spot, look.scale * 0.8), x, y);
    };
    movers.push({ deep: spot[1], draw });
  });
  return movers;
}

const NEEDS_NONE: readonly number[] = [Tile.Park, Tile.Coal, Tile.Nuclear];
/** How strong the bolts are at the low end of their pulse. */
const BOLT_LOW = 0.45;
/** A bolt over every plot that is waiting for power, which pulses. From far away, one for all that stand close together. */
export function drawUnpowered(
  { pen, stage, box, x, y, density, now }: Frame,
  city: City,
  zoom: number,
) {
  const { look } = stage;
  const size = Math.max(9, Math.min(24, zoom * 0.42)) * density;
  // Leaves out enough of the marks that they don't cover the city.
  const gap = Math.max(1, Math.ceil((size * 1.3) / look.scale));
  const crowded = new Set<number>();
  pen.globalAlpha = now % 1200 > 850 ? BOLT_LOW : 1;
  for (let i = 0; i < city.tiles.length; i++) {
    const tile = city.tiles[i]!;
    if (city.powered[i] || city.plot[i] !== i || !isBuilding(tile) || NEEDS_NONE.includes(tile))
      continue;
    const [col, row] = [i % WIDTH, Math.floor(i / WIDTH)];
    const side = city.side[i]!;
    if (side < 3 && crowded.has(i)) continue;
    for (let dy = 0; dy < gap; dy++)
      for (let dx = 1 - gap; dx < gap; dx++) crowded.add(i + dy * WIDTH + dx);
    const z = (isZone(tile) && !city.level[i] ? 0 : stage.town.heights[i]!) + 0.12;
    const spot = project(look, col + side / 2, row + side / 2, z);
    if (!isIn(spot, box, size)) continue;
    bolt(pen, x + spot[0], y + spot[1] - size * 0.5, size);
  }
  pen.globalAlpha = 1;
}
function bolt(pen: Pen, x: number, y: number, size: number) {
  pen.beginPath();
  pen.arc(x, y, size / 2, 0, 7);
  pen.fillStyle = "#1a1410";
  pen.fill();
  pen.lineWidth = size * 0.09;
  pen.strokeStyle = "#ffc53d";
  pen.stroke();
  const r = size * 0.32;
  pen.beginPath();
  for (const [dx, dy] of [
    [0.25, -1],
    [-0.6, 0.15],
    [-0.05, 0.15],
    [-0.25, 1],
    [0.6, -0.2],
    [0.05, -0.2],
  ] as const)
    pen.lineTo(x + dx * r, y + dy * r);
  pen.fillStyle = "#ffd75e";
  pen.fill();
}
