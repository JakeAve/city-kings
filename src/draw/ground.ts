// Everything that lies flat: land, water, roads, the ground of every lot, shadows and pools of light. There is no
// perspective, so however the map is turned this is one picture from straight above, turned and squashed. It is painted
// in square chunks, which outlive any turn.

import { GROUND } from "../art/lot";
import { LIGHT, lit, type Look, project, type Time } from "../art/paint";
import { HEIGHT, WIDTH } from "../balance";
import { at, type City, Ground, hasRail, hasRoad, isBuilding, isZone, Tile } from "../sim/city";
import { boxAround, groundIn, meet, type Rect, union } from "./camera";
import { hash, noise, type Pen, tint } from "./light";
import { beside, countJoins, isStraight, joined, railJoins, roadJoins } from "./net";
import { layRail, markLot, paveRoad } from "./paving";
import type { Piece } from "./props";
import { BLOCK, waterShapes } from "./shore";
import { Sprites, stamp } from "./sprites";
import type { Town } from "./town";

/** Pixels a tile that chunks can be painted at. The first covers the whole map, and is always there to fall back on. */
const LEVELS = [16, 24, 32, 48, 64, 96, 128, 192, 256, 320];
/** Up to this level, trees are painted flat on the ground: they are only a few pixels, and there can be thousands of tiles. */
const FLAT_WOODS = 1;
const SHARP = 0.95;
export const areWoodsFlat = (scale: number) => scale * SHARP <= LEVELS[FLAT_WOODS]!;
const CHUNK = 512;
/** Painted beyond a chunk's edge, so that no seam shows between two when they are turned. */
const EDGE = 2;
const MOST_CHUNKS = 110;
/** Shadows and pools have soft or simple edges, so they can be painted smaller and stretched. */
const SOFT = 64;
/** How bright the marks on empty lots are at night. */
const MARKS_AT_NIGHT = 0.75;
/** Tiles past its own that what lies on one can reach: the shadow of a bridge, or a flood. */
export const SPILL = 0.25;
/** Tiles from a plot's top left one that its shadow or pools can reach: the widest plot is 6, and shadows go 4 further. */
const REACH = 10;

/** Bank, foam, shallows and deep water: how far into the water each starts, and its color. */
const WATER = [
  [0.36, "#a39670"],
  [0.5, "#8fb0ac"],
  [0.57, "#4d7f8b"],
  [0.86, "#3b6879"],
] as const;

type Chunk = {
  level: number;
  col: number;
  row: number;
  canvas: OffscreenCanvas;
  pen: OffscreenCanvasRenderingContext2D;
  /** The part of it that is out of date, in tiles. */
  dirty: Rect | null;
  used: number;
};
const tilesIn = (level: number) => Math.round(CHUNK / LEVELS[level]!);
const areaOf = ({ level, col, row }: Pick<Chunk, "level" | "col" | "row">): Rect => {
  const n = tilesIn(level);
  return { x0: col * n, y0: row * n, x1: (col + 1) * n, y1: (row + 1) * n };
};
/** The same with the edge that is painted beyond it. */
const paintedOf = (chunk: Pick<Chunk, "level" | "col" | "row">): Rect => {
  const { x0, y0, x1, y1 } = areaOf(chunk);
  const edge = EDGE / LEVELS[chunk.level]!;
  return { x0: x0 - edge, y0: y0 - edge, x1: x1 + edge, y1: y1 + edge };
};
const topDown = (level: number, time: Time): Look => {
  const scale = LEVELS[level]!;
  return {
    yaw: 0,
    pitch: Math.PI / 2,
    scale,
    time,
    band: scale < 48 ? "far" : scale < 160 ? "mid" : "near",
  };
};

export class GroundMap {
  /** The level for how near the player is now. */
  level = 0;
  private time: Time = "day";
  private readonly chunks = new Map<number, Chunk>();
  private water: (readonly [(Path2D | null)[], string])[] = [];
  private readonly flats = [new Sprites(8e6), new Sprites(12e6)];
  private readonly soft = new Sprites(12e6);
  private readonly spare = new OffscreenCanvas(700, 700);
  private readonly sparePen = this.spare.getContext("2d")!;
  private frame = 0;

  private readonly town: Town;

  constructor(town: Town) {
    this.town = town;
  }

  /** For another time of day, or another city. */
  reset(time: Time, city: boolean) {
    this.time = time;
    for (const chunk of this.chunks.values()) chunk.dirty = paintedOf(chunk);
    if (city)
      this.water = WATER.map(([from, color]) => [waterShapes(this.town.city!.ground, from), color]);
    this.soft.begin({ ...topDown(LEVELS.indexOf(SOFT), time) });
    this.flats[0]!.begin(topDown(0, time));
    this.flats[1]!.begin(topDown(this.level, time));
  }

  /** The tiles around a plot at 0, 0 that its ground, shadow and light can fall on. */
  reachOf(piece: Piece): Rect {
    const { side } = piece.model;
    let all: Rect = { x0: 0, y0: 0, x1: side, y1: side };
    for (const part of ["shadow", "pools"] as const) {
      const s = this.soft.find(piece, part);
      if (!s.width) continue;
      const [x0, y0] = [s.left / SOFT, s.top / SOFT];
      all = union(all, { x0, y0, x1: x0 + s.width / SOFT, y1: y0 + s.height / SOFT });
    }
    return all;
  }

  /** Picks the level for this many pixels a tile. */
  focus(scale: number) {
    const found = LEVELS.findIndex((each) => each >= scale * SHARP);
    const level = found < 0 ? LEVELS.length - 1 : found;
    if (level === this.level) return;
    this.level = level;
    this.flats[1]!.begin(topDown(level, this.time));
  }

  /** Something in this part of the map looks different. */
  touch(area: Rect) {
    for (const chunk of this.chunks.values()) {
      const wide = paintedOf(chunk);
      if (!meet(wide, area)) continue;
      chunk.dirty = union(chunk.dirty, {
        x0: Math.max(wide.x0, area.x0),
        y0: Math.max(wide.y0, area.y0),
        x1: Math.min(wide.x1, area.x1),
        y1: Math.min(wide.y1, area.y1),
      });
    }
  }

  /** Brings the chunks of a level that show in `box` up to date. False if it ran out of time first. */
  prepare(look: Look, box: Rect, level: number, until: number): boolean {
    for (const spot of this.within(look, box, level)) {
      const chunk = this.chunkAt(spot);
      if (!chunk.dirty) continue;
      if (performance.now() > until) return false;
      this.repaint(chunk);
    }
    return true;
  }
  /** Uses spare time to keep the fallback up to date. */
  tidy() {
    for (const chunk of this.chunks.values())
      if (!chunk.level && chunk.dirty) return this.repaint(chunk);
  }

  /** Lays down the map as seen from `look`. `box` is what to cover, and x and y where the map's 0, 0 goes. */
  draw(pen: Pen, look: Look, box: Rect, x: number, y: number, fallback: boolean) {
    this.frame++;
    const [cos, sin] = [Math.cos(look.yaw), Math.sin(look.yaw)];
    const up = Math.sin(look.pitch);
    pen.save();
    // Fine ground has no trees on it, so it would leave bare woods where no trees are put down either.
    const bare = areWoodsFlat(look.scale) && this.level > FLAT_WOODS;
    const levels = !fallback ? [this.level] : !this.level || bare ? [0] : [0, this.level];
    for (const level of levels) {
      const scale = LEVELS[level]!;
      const k = look.scale / scale;
      for (const spot of this.within(look, box, level)) {
        const chunk = this.chunks.get(keyOf(spot));
        if (!chunk || (chunk.dirty && level && fallback)) continue;
        chunk.used = this.frame;
        const area = areaOf(chunk);
        const [px, py] = project(look, area.x0, area.y0);
        pen.setTransform(cos * k, sin * up * k, -sin * k, cos * up * k, x + px, y + py);
        // One pixel of overlap all round, but never past the edge of the map.
        const lapX = area.x0 > 0 ? 1 : 0;
        const lapY = area.y0 > 0 ? 1 : 0;
        const width = Math.min(area.x1, WIDTH) - area.x0;
        const height = Math.min(area.y1, HEIGHT) - area.y0;
        const w = width * scale + lapX + (area.x1 < WIDTH ? 1 : 0);
        const h = height * scale + lapY + (area.y1 < HEIGHT ? 1 : 0);
        pen.drawImage(chunk.canvas, EDGE - lapX, EDGE - lapY, w, h, -lapX, -lapY, w, h);
      }
    }
    pen.restore();
  }

  private *within(look: Look, box: Rect, level: number) {
    const area = groundIn(look, box);
    const n = tilesIn(level);
    for (let row = Math.floor(area.y0 / n); row * n < area.y1; row++)
      for (let col = Math.floor(area.x0 / n); col * n < area.x1; col++) {
        const spot = { level, col, row };
        if (meet(boxAround(look, areaOf(spot)), box)) yield spot;
      }
  }

  private chunkAt(spot: Pick<Chunk, "level" | "col" | "row">): Chunk {
    let chunk = this.chunks.get(keyOf(spot));
    if (!chunk) {
      let canvas: OffscreenCanvas | undefined;
      if (this.chunks.size >= MOST_CHUNKS) {
        // Takes over the one that was shown longest ago.
        let oldest: Chunk | null = null;
        for (const each of this.chunks.values())
          if (each.level && (!oldest || each.used < oldest.used)) oldest = each;
        this.chunks.delete(keyOf(oldest!));
        canvas = oldest!.canvas;
      }
      const size = tilesIn(spot.level) * LEVELS[spot.level]! + EDGE * 2;
      canvas ??= new OffscreenCanvas(size, size);
      if (canvas.width !== size) canvas.width = canvas.height = size;
      const pen = canvas.getContext("2d")!;
      chunk = { ...spot, canvas, pen, dirty: paintedOf(spot), used: this.frame };
      this.chunks.set(keyOf(spot), chunk);
    }
    chunk.used = this.frame;
    return chunk;
  }

  /** Paints the part of a chunk that is out of date. */
  private repaint(chunk: Chunk) {
    const { pen } = chunk;
    const { town, time } = this;
    const scale = LEVELS[chunk.level]!;
    const area = areaOf(chunk);
    const dirty = chunk.dirty!;
    chunk.dirty = null;
    const size = chunk.canvas.width;
    const left = Math.max(0, Math.floor((dirty.x0 - area.x0) * scale) + EDGE);
    const top = Math.max(0, Math.floor((dirty.y0 - area.y0) * scale) + EDGE);
    const width = Math.min(size, Math.ceil((dirty.x1 - area.x0) * scale) + EDGE) - left;
    const height = Math.min(size, Math.ceil((dirty.y1 - area.y0) * scale) + EDGE) - top;
    if (width <= 0 || height <= 0) return;

    const [ox, oy] = [EDGE - area.x0 * scale, EDGE - area.y0 * scale];
    /** The tiles that show in the part to paint, and `more` around them. */
    const eachTile = (more: number, work: (i: number, x: number, y: number) => void) => {
      const from = (n: number, o: number) => Math.max(0, Math.floor((n - o) / scale) - more);
      const x1 = Math.min(WIDTH, Math.ceil((left + width - ox) / scale) + more);
      const y1 = Math.min(HEIGHT, Math.ceil((top + height - oy) / scale) + more);
      for (let y = from(top, oy); y < y1; y++)
        for (let x = from(left, ox); x < x1; x++) work(at(x, y), x, y);
    };
    const inTiles = (each: Pen, x = 0, y = 0) =>
      each.setTransform(scale, 0, 0, scale, ox + x * scale, oy + y * scale);
    const isShown = (
      s: { left: number; top: number; width: number; height: number },
      x: number,
      y: number,
      k = 1,
    ) =>
      s.width > 0 &&
      ox + x * scale + s.left * k < left + width &&
      ox + x * scale + (s.left + s.width) * k > left &&
      oy + y * scale + s.top * k < top + height &&
      oy + y * scale + (s.top + s.height) * k > top;

    pen.save();
    pen.beginPath();
    pen.rect(left, top, width, height);
    pen.clip();

    const city = town.city!;
    inTiles(pen);
    eachTile(0, (i, x, y) => {
      pen.fillStyle = lit(landColor(city, i, x, y), time);
      pen.fillRect(x, y, 1, 1);
    });
    if (scale >= 48) eachTile(0, (i, x, y) => speckle(pen, city, i, x, y, time));
    const cols = Math.ceil(WIDTH / BLOCK);
    const blocks = new Set<number>();
    eachTile(0, (_, x, y) => blocks.add(Math.floor(y / BLOCK) * cols + Math.floor(x / BLOCK)));
    for (const [shapes, color] of this.water) {
      pen.fillStyle = lit(color, time);
      for (const block of blocks) if (shapes[block]) pen.fill(shapes[block]!);
    }

    const flats = this.flats[chunk.level ? 1 : 0]!;
    if (flats.full) flats.clear();
    const ink = (color: string) => lit(color, time);
    const fine = scale >= 24;
    const buildings = new Set<number>();
    eachTile(1, (i, x, y) => {
      const tile = city.tiles[i]!;
      if (isBuilding(tile)) {
        buildings.add(city.plot[i]!);
        return;
      }
      if (tile < Tile.Rubble || tile > Tile.RailWire) return;
      inTiles(pen, x, y);
      paintTile(pen, ink, city, i, tile, fine);
    });
    pen.setTransform(1, 0, 0, 1, 0, 0);
    for (const i of buildings) {
      const [x, y] = [i % WIDTH, Math.floor(i / WIDTH)];
      const tile = city.tiles[i]!;
      stamp(pen, flats.get(town.pieces[i]!, "ground"), ox + x * scale, oy + y * scale);
      if (!isZone(tile) || city.level[i]) continue;
      inTiles(pen, x, y);
      pen.scale(city.side[i]!, city.side[i]!);
      // Marks are for reading, so they keep their own colors at night.
      const clear = (color: string) =>
        time === "night" ? tint(color, MARKS_AT_NIGHT) : lit(color, time);
      markLot(pen, clear, tile === Tile.Homes ? "homes" : tile === Tile.Shops ? "shops" : "works");
      pen.setTransform(1, 0, 0, 1, 0, 0);
    }

    // Shadows go down together, so that overlapping ones don't get darker.
    const shade = this.sparePen;
    const { soft } = this;
    const grow = scale / SOFT;
    const reaching: [Piece, number, number][] = [];
    eachTile(REACH, (i, x, y) => {
      const piece = town.pieces[i];
      if (piece) reaching.push([piece, x, y]);
    });
    if (soft.full) soft.clear();
    shade.globalCompositeOperation = "source-over";
    shade.clearRect(0, 0, size, size);
    for (const [piece, x, y] of reaching)
      if (isShown(soft.find(piece, "shadow"), x, y, grow))
        stamp(shade, soft.get(piece, "shadow"), ox + x * scale, oy + y * scale, scale);
    const { shadow, shadowStrength, lamps } = LIGHT[time];
    shade.globalCompositeOperation = "source-in";
    shade.fillStyle = shadow;
    shade.fillRect(0, 0, size, size);
    pen.globalAlpha = shadowStrength;
    pen.drawImage(this.spare, 0, 0);
    pen.globalAlpha = 1;

    if (chunk.level <= FLAT_WOODS)
      eachTile(1, (i, x, y) => {
        if (city.tiles[i] !== Tile.Trees) return;
        for (const s of town.pieces[i]!.model.solids) {
          if (!s.r0) continue;
          pen.fillStyle = lit(s.color, time, s.z0 > 0.08 ? 0.75 : 0.45);
          pen.beginPath();
          const r = (s.z0 > 0.08 ? 0.7 : 1) * (s.w / 2);
          pen.arc(
            ox + (x + s.x + s.w / 2) * scale,
            oy + (y + s.y + s.d / 2) * scale,
            r * scale,
            0,
            7,
          );
          pen.fill();
        }
      });

    if (lamps) {
      pen.globalCompositeOperation = "lighter";
      for (const [piece, x, y] of reaching)
        if (isShown(soft.find(piece, "pools"), x, y, grow))
          stamp(pen, soft.get(piece, "pools"), ox + x * scale, oy + y * scale, scale);
    }
    pen.restore();
  }
}
const keyOf = ({ level, col, row }: Pick<Chunk, "level" | "col" | "row">) =>
  (level * 100 + row) * 100 + col;

function landColor(city: City, i: number, x: number, y: number): string {
  const tile = city.tiles[i]!;
  // Slow changes over many tiles, so that open land isn't one flat sheet.
  const k = 0.9 + noise(x / 7, y / 7, 1) * 0.16 + noise(x / 2.3, y / 2.3, 2) * 0.06;
  if (tile === Tile.Trees) return tint("#5f6f40", k);
  return tint(GROUND.grass, k);
}

/** Tufts and bare spots, up close. */
function speckle(pen: Pen, city: City, i: number, x: number, y: number, time: Time) {
  const tile = city.tiles[i]!;
  if (city.ground[i] === Ground.Water || tile > Tile.Trees) return;
  for (let n = 0; n < 9; n++) {
    const size = 0.02 + hash(i, n * 4 + 20) * 0.045;
    pen.fillStyle = lit(tint(GROUND.grass, 0.8 + hash(i, n * 4 + 21) * 0.36), time);
    const [dx, dy] = [hash(i, n * 4 + 22), hash(i, n * 4 + 23)];
    pen.fillRect(x + dx * (1 - size * 2), y + dy * (1 - size), size * 1.7, size);
  }
}

/** What lies on a tile that is no building. */
function paintTile(
  pen: Pen,
  ink: (color: string) => string,
  city: City,
  i: number,
  tile: number,
  fine: boolean,
) {
  const bridge = city.ground[i] === Ground.Water;
  if (hasRoad(tile)) {
    const mask = roadJoins(city, i);
    let beforeJunction = 0;
    if (isStraight(mask))
      for (let way = 0; way < 4; way++)
        if (joined(mask, way) && countJoins(roadJoins(city, beside(i, way))) > 2)
          beforeJunction |= 1 << way;
    paveRoad(pen, ink, mask, { bridge, beforeJunction, fine });
  }
  if (hasRail(tile))
    layRail(pen, ink, railJoins(city, i), { bridge, crossing: hasRoad(tile), fine });
  if (tile === Tile.Rubble || tile === Tile.Fire || tile === Tile.Radiation) {
    const colors =
      tile === Tile.Rubble
        ? ["#85765c", "#74684f"]
        : tile === Tile.Fire
          ? ["#4a4038", "#2b2624"]
          : ["#6f7350", "#8d9a3c"];
    blot(pen, ink(colors[0]!), i, 0.5);
    blot(pen, ink(colors[1]!), i + 1, 0.34);
  } else if (tile === Tile.Flood) {
    blot(pen, ink("#6d8f8c"), i, 0.62);
    blot(pen, ink("#4d7f8b"), i + 1, 0.56);
  }
}

/** An uneven patch. */
function blot(pen: Pen, color: string, seed: number, r: number) {
  pen.fillStyle = color;
  pen.beginPath();
  for (let n = 0; n < 12; n++) {
    const reach = r * (0.86 + hash(seed, n + 40) * 0.28);
    const a = (n / 12) * Math.PI * 2;
    pen.lineTo(0.5 + Math.cos(a) * reach, 0.5 + Math.sin(a) * reach);
  }
  pen.fill();
}
