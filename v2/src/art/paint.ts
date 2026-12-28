// Paints one model by itself, seen from any side. The map stamps what this makes.

import type { Flat, Model, Place, Point, Solid } from "./model";
import { type Face, faces, farFirst, holds, hull, middle, order } from "./shapes";

export type Time = "day" | "dusk" | "night";
/** How much is drawn, by how wide a tile is on the screen: under 40 pixels, under 100, or more. */
export type Band = "far" | "mid" | "near";
export type Look = {
  yaw: number;
  pitch: number;
  /** Canvas pixels for one tile. */
  scale: number;
  time: Time;
  band: Band;
  /** Which way the model itself faces, as in `Actor`: 0 is east, a quarter turn is south. The light stays where it is. */
  heading?: number;
};
type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

type Light = {
  sky: string;
  ambient: Place;
  sun: Place;
  /** Toward the sun or moon. */
  from: Place;
  /** Shadows are painted solid black, to be laid down in this color and strength. */
  shadow: string;
  shadowStrength: number;
  /** The part of all windows that are on, and how strong lamps are. */
  lit: number;
  lamps: number;
};
export const LIGHT: Record<Time, Light> = {
  day: {
    sky: "#a9c1cc",
    ambient: [0.6, 0.65, 0.76],
    sun: [0.72, 0.62, 0.45],
    from: [-0.7, 0.15, 0.62],
    shadow: "#141c34",
    shadowStrength: 0.35,
    lit: 0,
    lamps: 0,
  },
  dusk: {
    sky: "#5a3f4e",
    ambient: [0.58, 0.48, 0.62],
    sun: [1.3, 0.76, 0.3],
    from: [-0.85, 0.3, 0.27],
    shadow: "#1c0a2a",
    shadowStrength: 0.38,
    lit: 0.24,
    lamps: 0.65,
  },
  night: {
    sky: "#05080f",
    ambient: [0.22, 0.27, 0.43],
    sun: [0.11, 0.14, 0.24],
    from: [0.4, -0.5, 0.75],
    shadow: "#000000",
    shadowStrength: 0.25,
    lit: 0.36,
    lamps: 1,
  },
};
/** In tiles. Without it, a tall stack at dusk would throw one of eight. */
const LONGEST_SHADOW = 4;

const GLASS = "#33414d";
const DOOR = "#3a2a22";
const WARM = ["#ffd58a", "#ffe7b5", "#ffc46b"];
const COOL = "#cfe4ff";
const OFFICE = "#8f8a7e";
const FLOOD: Place = [200, 222, 246];
const DEFAULT_LANTERN = "#8fb8ff";
const UP: Place = [0, 0, 1];

const parsed = new Map<string, Place>();
function rgb(hex: string): Place {
  let c = parsed.get(hex);
  if (!c) {
    const n = parseInt(hex.slice(1), 16);
    parsed.set(hex, (c = [n >> 16, (n >> 8) & 255, n & 255]));
  }
  return c;
}
/** 0 to 1: how squarely the light falls on something that faces `normal`. */
export function facing([x, y, z]: Place, time: Time, heading = 0): number {
  const [fx, fy, fz] = LIGHT[time].from;
  const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
  const dot = x * (fx * cos + fy * sin) + y * (fy * cos - fx * sin) + z * fz;
  return Math.max(0, dot / Math.hypot(fx, fy, fz) / Math.hypot(x, y, z));
}
/** A color (#rrggbb) in this light. Says how squarely it is lit, or else lies flat on the ground. */
export function lit(hex: string, time: Time, square = facing(UP, time)): string {
  const { ambient, sun } = LIGHT[time];
  const c = rgb(hex);
  const part = (k: 0 | 1 | 2) => Math.min(255, c[k] * (ambient[k] + sun[k] * square)) | 0;
  return `rgb(${part(0)},${part(1)},${part(2)})`;
}

/** Part of the way from a color `lit` gave to a lantern's (#rrggbb). */
function blend(from: string, to: string, part: number): string {
  if (part >= 1) return to;
  const b = rgb(to);
  const a = from.match(/\d+/g)!.map(Number);
  return `rgb(${a.map((v, k) => Math.round(v + (b[k]! - v) * part)).join(",")})`;
}

/** The sketches' own dice, so windows light up as they did there. */
export function random(seed: number): () => number {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

/**
 * Where a place on the map lands on the canvas, from where the map's 0, 0 lands. No perspective, so a building looks the
 * same wherever it stands.
 */
export function project(look: Look, x: number, y: number, z = 0): Point {
  const { pitch, scale } = look;
  const yaw = look.yaw + (look.heading ?? 0);
  const across = x * Math.cos(yaw) - y * Math.sin(yaw);
  const deep = x * Math.sin(yaw) + y * Math.cos(yaw);
  return [across * scale, (deep * Math.sin(pitch) - z * Math.cos(pitch)) * scale];
}

const shown = (s: Solid, band: Band) =>
  s.kind === "clutter" ? band === "near" : s.kind === "car" ? band !== "far" : true;
const throws = (s: Solid, band: Band) =>
  shown(s, band) && s.kind !== "tree" && !(band === "far" && s.kind);

/** Where a place's shadow falls on the ground. */
function caster(look: Look): (q: Place) => Point {
  const [fx, fy, fz] = LIGHT[look.time].from;
  const [cos, sin] = [Math.cos(look.heading ?? 0), Math.sin(look.heading ?? 0)];
  const [dx, dy] = [-(fx * cos + fy * sin) / fz, -(fy * cos - fx * sin) / fz];
  const highest = LONGEST_SHADOW / Math.hypot(dx, dy);
  return ([x, y, z]) => {
    const h = Math.min(z, highest);
    return project(look, x + h * dx, y + h * dy);
  };
}

const outline = (f: Flat): Point[] =>
  f.pts ?? [
    [f.x, f.y],
    [f.x + f.w, f.y],
    [f.x + f.w, f.y + f.d],
    [f.x, f.y + f.d],
  ];

type Glow = { color: string; at: Point; r: number; strength: number; squash: number };
function poolsOf(model: Model, look: Look): Glow[] {
  const { lamps } = LIGHT[look.time];
  if (!lamps) return [];
  const squash = Math.sin(look.pitch);
  const glows = model.pools.map((p): Glow => {
    const at = project(look, p.x, p.y);
    return { color: p.color, at, r: look.scale * p.r, strength: p.strength * lamps, squash };
  });
  for (const s of model.solids)
    if (s.shop) {
      const at = project(look, s.x + s.w / 2, s.y + s.d + 0.15);
      glows.push({ color: s.shop, at, r: look.scale * 0.5, strength: 0.25 * lamps, squash });
    }
  return glows;
}
/** A halo also says where its light is on the plot. */
type Halo = Glow & { place: Place };
function halosOf(model: Model, look: Look): Halo[] {
  const { lamps } = LIGHT[look.time];
  if (!lamps) return [];
  const solids = model.solids.filter((s) => shown(s, look.band));
  const out: Halo[] = [];
  const halo = (color: string, place: Place, size: number, strength: number) => {
    const [at, r] = [project(look, ...place), Math.max(look.scale * size, 7)];
    out.push({ color, place, at, r, strength: strength * lamps, squash: 1 });
  };
  const yaw = look.yaw + (look.heading ?? 0);
  for (const s of solids) {
    if (!s.glow) continue;
    if (s.bowl) {
      for (const f of faces(s))
        if (f.shines && f.normal[0] * Math.sin(yaw) + f.normal[1] * Math.cos(yaw) > 0)
          halo(s.glow, middle(f.points), 0.4, 0.5);
      continue;
    }
    if (!inSight(s, solids, look)) continue;
    const [cx, cy, long] = [s.x + s.w / 2, s.y + s.d / 2, Math.max(s.w, s.d)];
    if (long < 1 || s.round) {
      halo(s.glow, [cx, cy, s.z1], Math.min(s.round ? 1 : 0.5, s.w * 1.2), long < 1 ? 1 : 0.6);
      continue;
    }
    // A long lit wall glows all along, not in one ball.
    const n = Math.round(long / 0.5);
    const near = (toward: number, low: number, size: number) =>
      toward > 0 ? low + size + 0.002 : low - 0.002;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const [x, y] =
        s.w >= s.d
          ? [s.x + s.w * u, near(Math.cos(yaw), s.y, s.d)]
          : [near(Math.sin(yaw), s.x, s.w), s.y + s.d * u];
      const at: Place = [x, y, (s.z0 + s.z1) / 2];
      if (clear(at, s, solids, look)) halo(s.glow, at, 0.5, 0.35);
    }
  }
  return out;
}
/** Halos go over everything, so one behind a building has to be left out. */
function inSight(s: Solid, solids: Solid[], look: Look): boolean {
  const yaw = look.yaw + (look.heading ?? 0);
  const [cx, cy, cz] = [s.x + s.w / 2, s.y + s.d / 2, (s.z0 + s.z1) / 2];
  const out = 0.002;
  const starts: Place[] = [
    [Math.sin(yaw) > 0 ? s.x + s.w + out : s.x - out, cy, cz],
    [cx, Math.cos(yaw) > 0 ? s.y + s.d + out : s.y - out, cz],
    [cx, cy, s.z1 + out],
  ];
  return starts.some((from) => clear(from, s, solids, look));
}
/** Whether nothing but `s` itself stands between this place and the player. */
function clear(from: Place, s: Solid, solids: Solid[], look: Look): boolean {
  const yaw = look.yaw + (look.heading ?? 0);
  const tall = Math.cos(look.pitch);
  const ray: Place = [Math.sin(yaw) * tall, Math.cos(yaw) * tall, Math.sin(look.pitch)];
  return !solids.some((o) => o !== s && !o.bowl && hits(from, ray, o));
}
function hits(from: Place, ray: Place, o: Solid): boolean {
  let enter = 0;
  let leave = Infinity;
  const sides = [
    [o.x, o.x + o.w],
    [o.y, o.y + o.d],
    [o.z0, o.z1],
  ] as const;
  for (const k of [0, 1, 2] as const) {
    const [low, high] = sides[k];
    if (Math.abs(ray[k]) < 1e-9) {
      if (from[k] < low || from[k] > high) return false;
      continue;
    }
    const [t0, t1] = [(low - from[k]) / ray[k], (high - from[k]) / ray[k]];
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
  }
  return enter < leave;
}

/** How far the paint reaches from where the plot's top left lands, in canvas pixels. All 0 if there is nothing to paint. */
export type Bounds = { left: number; top: number; right: number; bottom: number };
export function bounds(model: Model, look: Look, part: Part): Bounds {
  const b = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  const reach = ([x, y]: Point, dx = 1, dy = dx) => {
    b.left = Math.min(b.left, x - dx);
    b.right = Math.max(b.right, x + dx);
    b.top = Math.min(b.top, y - dy);
    b.bottom = Math.max(b.bottom, y + dy);
  };
  if (part === "ground") {
    for (const f of model.flats) for (const [x, y] of outline(f)) reach(project(look, x, y));
  } else if (part === "pools" || part === "halos") {
    const glows = part === "pools" ? poolsOf(model, look) : halosOf(model, look);
    for (const g of glows) reach(g.at, g.r, g.r * g.squash);
  } else {
    const cast = caster(look);
    const keep = part === "shadow" ? throws : shown;
    for (const s of model.solids)
      if (keep(s, look.band))
        for (const f of faces(s))
          for (const q of f.points) reach(part === "shadow" ? cast(q) : project(look, ...q));
  }
  if (b.left > b.right) return { left: 0, top: 0, right: 0, bottom: 0 };
  return {
    left: Math.floor(b.left),
    top: Math.floor(b.top),
    right: Math.ceil(b.right),
    bottom: Math.ceil(b.bottom),
  };
}

/** Whether a place on the canvas, from where the plot's top left lands, shows this model. Lamps and the like are seen through. */
export function isOver(model: Model, look: Look, spot: Point): boolean {
  return model.solids.some(
    (s) =>
      s.kind !== "clutter" &&
      shown(s, look.band) &&
      faces(s).some((f) =>
        holds(
          f.points.map((q) => project(look, ...q)),
          spot,
        ),
      ),
  );
}

/**
 * `ground` is what lies flat, `shadow` one flat black shape, `body` what stands up. `pools` and `halos` are light, to be
 * added (`lighter`) under and over the bodies.
 */
export type Part = "ground" | "shadow" | "pools" | "body" | "halos";

/** The halos of only those lights that are in sight, for a plot that is partly behind another. `dim` weakens them all. */
export function paintHalos(
  pen: Pen,
  model: Model,
  look: Look,
  isSeen: (place: Place) => boolean,
  dim: number,
): void {
  for (const h of halosOf(model, look))
    if (isSeen(h.place)) shine(pen, { ...h, strength: h.strength * dim });
}

/** Paints one part with the plot's top left at the pen's 0, 0. */
export function paint(pen: Pen, model: Model, look: Look, part: Part): void {
  if (part === "ground") paintGround(pen, model, look);
  else if (part === "shadow") paintShadow(pen, model, look);
  else if (part === "body") paintBody(pen, model, look);
  else
    for (const g of part === "pools" ? poolsOf(model, look) : halosOf(model, look)) shine(pen, g);
}

function trace(pen: Pen, points: Point[]) {
  points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
  pen.closePath();
}
/** Edged in its own color, so neighbors meet without a hairline gap. */
function ink(pen: Pen, color: string) {
  pen.fillStyle = pen.strokeStyle = color;
  pen.lineWidth = 0.6;
  pen.fill();
  pen.stroke();
}
function fill(pen: Pen, points: Point[], color: string) {
  pen.beginPath();
  trace(pen, points);
  ink(pen, color);
}

function paintGround(pen: Pen, model: Model, look: Look) {
  const { lamps, lit: on } = LIGHT[look.time];
  for (const f of model.flats) {
    if (f.fine && look.band === "far") continue;
    let color = f.glow && on ? f.glow : lit(f.color, look.time);
    if (f.flood && lamps) {
      // A floodlit field turns pale and cold instead of dark.
      const c = rgb(f.color);
      const mix = ([0, 1, 2] as const).map(
        (k) => (c[k] * (1 - lamps * 0.55) + FLOOD[k] * lamps * 0.55) | 0,
      );
      color = `rgb(${mix.join()})`;
    }
    fill(
      pen,
      outline(f).map(([x, y]) => project(look, x, y)),
      color,
    );
  }
}

function paintShadow(pen: Pen, model: Model, look: Look) {
  const cast = caster(look);
  pen.fillStyle = "#000";
  for (const s of model.solids) {
    if (!throws(s, look.band)) continue;
    const shapes = s.bowl
      ? faces(s).map((f) => f.points)
      : [[...new Set(faces(s).flatMap((f) => f.points))]];
    for (const points of shapes) {
      pen.beginPath();
      trace(pen, hull(points.map(cast)));
      pen.fill();
    }
  }
}

function paintBody(pen: Pen, model: Model, look: Look) {
  const { time, band, pitch } = look;
  const heading = look.heading ?? 0;
  const yaw = look.yaw + heading;
  const night = LIGHT[time].lit > 0;
  const [sin, cos, up, tall] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
  const seen = ([x, y, z]: Place) => (x * sin + y * cos) * tall + z * up > 0.001;
  const solids = model.solids.filter((s) => shown(s, band));
  for (const s of order(solids, yaw, pitch)) {
    if (s.kind === "tree" && band !== "near") {
      // Seen from above it is a disc, which is all that shows from here.
      const top = faces(s).at(-1)!.points;
      fill(
        pen,
        top.map(([x, y]) => project(look, x, y, s.z0 + 0.03)),
        lit(s.color, time, 0.6),
      );
      continue;
    }
    const list = s.bowl ? farFirst(faces(s), sin, cos) : faces(s);
    for (const f of list) {
      if (!seen(f.normal)) continue;
      const wall = !f.normal[2];
      const square = facing(f.shade ?? f.normal, time, heading);
      let color = lit(f.color ?? ((wall && s.side) || s.color), time, square);
      // A lit lantern keeps its own color after dark.
      if (night) {
        if (f.shines) color = s.lantern ?? DEFAULT_LANTERN;
        else if (s.ring && (wall || s.whole || s.round))
          color = blend(color, s.lantern ?? DEFAULT_LANTERN, s.shine ?? 1);
        else if (s.awn) color = time === "night" ? s.awn : lit(s.color, time, 1);
      }
      fill(
        pen,
        f.points.map((q) => project(look, ...q)),
        color,
      );
      if (wall && !s.round && !s.bowl && !s.loft) openings(pen, s, f, look, square);
    }
  }
}

/** Doors and windows on one wall. */
function openings(pen: Pen, s: Solid, f: Face, look: Look, square: number) {
  if (!s.floors && !s.bays && !s.door) return;
  const { time, band } = look;
  const night = LIGHT[time].lit;
  const [a, b] = [f.points[0]!, f.points[1]!];
  const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const front = f.normal[1] === 1;
  const high = s.z1 - s.z0;
  // Panes of one color are painted together, which is far quicker than one by one.
  const panes = new Map<string, Point[][]>();
  const on = (u: number, z: number) =>
    project(look, a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, z);
  const pane = (u: number, w: number, z: number, h: number, color: string) => {
    if (!panes.has(color)) panes.set(color, []);
    panes.get(color)!.push([on(u, z), on(u + w, z), on(u + w, z + h), on(u, z + h)]);
  };
  const glass = lit(GLASS, time, 0.6);
  const seed = s.x * 131 + s.y * 71 + a[0] * 37 + a[1] * 53;
  const dice = random(Math.floor(seed + (s.style === "home" ? s.z0 * 887 : 0)));
  dice();
  dice();
  const lights = s.glow ? [s.lantern ?? DEFAULT_LANTERN] : [...WARM, COOL];
  const tone = () =>
    dice() < night * (s.busy ?? 1) ? lights[(dice() * lights.length) | 0]! : glass;

  const floors = s.floors ?? 0;
  const step = high / floors;
  // Doors for trucks take up the ground floor.
  const tallDoor = floors > 1 ? step * 0.85 : high * (s.bayLight ? 0.8 : 0.7);
  const halfDoor = s.door && front ? Math.min(0.1 / width, 0.13) : 0;
  if (s.bays && front && (s.bayLight || band !== "far"))
    for (let i = 0; i < s.bays; i++) {
      const color = night ? (s.bayLight ?? "#ffe0a0") : lit(s.bayColor ?? "#d9d3c4", time, square);
      pane((i + 0.12) / s.bays, 0.76 / s.bays, s.z0 + 0.005, tallDoor, color);
    }
  if (halfDoor && band !== "far")
    pane(0.5 - halfDoor, halfDoor * 2, s.z0 + 0.005, Math.min(0.18, high), lit(DOOR, time, square));
  if (s.style === "home") {
    // Homes light up window by window from any distance: that is how they are told from shops.
    const n = Math.max(1, Math.round(width * 6));
    const odds = night * 1.2 * (s.busy ?? (s.z1 <= 0.3 ? 2.2 : 1));
    for (let f = 0; f < floors; f++)
      for (let i = 0; i < n; i++) {
        const color = dice() < odds ? WARM[(dice() * 3) | 0]! : glass;
        const inDoor = f === 0 && halfDoor && Math.abs((i + 0.5) / n - 0.5) < halfDoor + 0.28 / n;
        if (inDoor && band !== "far") continue;
        pane((i + 0.22) / n, 0.56 / n, s.z0 + f * step + step * 0.22, step * 0.56, color);
      }
  } else {
    const across = Math.max(2, Math.round(width * (s.style === "tall" ? 5 : 7)));
    for (let f = 0; f < floors; f++) {
      const z = s.z0 + f * step + step * 0.28;
      if (f === 0 && s.bays && front) continue;
      if (s.shop && f === 0) {
        pane(0.08, 0.84, s.z0 + 0.01, step * 0.7, night ? s.shop : glass);
      } else if (s.office) {
        // Offices light whole floors, all the way round.
        const die = random(Math.floor(s.x * 131 + s.y * 71 + s.z0 * 53 + f * 977));
        die();
        die();
        pane(0.06, 0.88, z, step * 0.3, die() < night * (s.busy ?? 0.9) ? OFFICE : glass);
      } else if (band !== "near") {
        pane(0.06, 0.88, z, step * 0.45, tone());
      } else if (s.style === "ribbon") {
        for (let i = 0; i < 4; i++) pane(0.04 + i * 0.235, 0.21, z, step * 0.45, tone());
      } else
        for (let i = 0; i < across; i++) {
          if (s.style === "tall") {
            const h = step * (floors === 1 ? 0.62 : 0.65);
            pane((i + 0.3) / across, 0.4 / across, s.z0 + f * step + step * 0.2, h, tone());
          } else pane((i + 0.22) / across, 0.56 / across, z, step * 0.5, tone());
        }
    }
  }
  for (const [color, list] of panes) {
    pen.beginPath();
    for (const points of list) trace(pen, points);
    ink(pen, color);
  }
}

/** A soft round light, painted once per color and stretched wherever it is needed. */
const glows = new Map<string, OffscreenCanvas>();
function glow(color: string): OffscreenCanvas {
  let sprite = glows.get(color);
  if (!sprite) {
    glows.set(color, (sprite = new OffscreenCanvas(64, 64)));
    const pen = sprite.getContext("2d")!;
    const fade = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, color);
    fade.addColorStop(0.35, `${color}66`);
    fade.addColorStop(1, `${color}00`);
    pen.fillStyle = fade;
    pen.fillRect(0, 0, 64, 64);
  }
  return sprite;
}
function shine(pen: Pen, { color, at: [x, y], r, strength, squash }: Glow) {
  pen.globalCompositeOperation = "lighter";
  pen.globalAlpha = strength;
  pen.drawImage(glow(color), x - r, y - r * squash, r * 2, r * 2 * squash);
  pen.globalAlpha = 1;
  pen.globalCompositeOperation = "source-over";
}
