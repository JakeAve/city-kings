// Paints each design once for one way of looking, and keeps the pictures to stamp.

import { bounds, type Look, type Part, paint, project } from "../art/paint";
import type { Rect } from "./camera";
import type { Pen } from "./light";
import type { Piece } from "./props";

const PAGE_WIDE = 2048;
const PAGE_HIGH = 1024;
const PARTS: Part[] = ["ground", "shadow", "pools", "body", "halos"];
const WIRE = "#23262b";
/** Ways a moving thing can face. */
export const HEADINGS = 32;

type Sheet = { canvas: OffscreenCanvas; pen: OffscreenCanvasRenderingContext2D };
export type Sprite = {
  /** How far the paint reaches from the plot's top left. Empty if there is nothing to paint. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** Where it is, once painted. */
  sheet: Sheet | null;
  x: number;
  y: number;
};

const sheetOf = (width: number, height: number): Sheet => {
  const canvas = new OffscreenCanvas(width, height);
  return { canvas, pen: canvas.getContext("2d")! };
};

export class Sprites {
  look: Look | null = null;
  private all = new Map<number, Sprite>();
  private pages: Sheet[] = [];
  /** For a picture too big to share a page. */
  private large: Sheet[] = [];
  private page = 0;
  private x = 0;
  private y = 0;
  private row = 0;
  private pixels = 0;

  private readonly limit: number;

  /** `limit` is the most pixels to keep. */
  constructor(limit: number) {
    this.limit = limit;
  }

  /** Starts again for another way of looking. The pages are used again. */
  begin(look: Look) {
    this.look = look;
    this.clear();
  }
  clear() {
    this.all.clear();
    for (const { canvas, pen } of this.pages) pen.clearRect(0, 0, canvas.width, canvas.height);
    this.large = [];
    this.page = this.x = this.y = this.row = this.pixels = 0;
  }
  /** Whether it is over its limit. Only then may it be cleared, and never while stamping. */
  get full() {
    return this.pixels > this.limit;
  }

  /** Its place and size, without painting it. */
  find(piece: Piece, part: Part, heading = 0): Sprite {
    const key = (piece.id * HEADINGS + heading) * PARTS.length + PARTS.indexOf(part);
    let sprite = this.all.get(key);
    if (!sprite) {
      const look = this.facing(heading);
      const b = bounds(piece.model, look, part);
      if (part === "body" && piece.wires)
        for (const wire of piece.wires)
          for (const place of wire) {
            const [px, py] = project(look, ...place);
            b.left = Math.min(b.left, px);
            b.right = Math.max(b.right, px);
            b.top = Math.min(b.top, py);
            b.bottom = Math.max(b.bottom, py);
          }
      const empty = b.left >= b.right || b.top >= b.bottom;
      const [left, top] = [Math.floor(b.left) - 1, Math.floor(b.top) - 1];
      const [width, height] = empty
        ? [0, 0]
        : [Math.ceil(b.right) + 1 - left, Math.ceil(b.bottom) + 1 - top];
      sprite = { left, top, width, height, sheet: null, x: 0, y: 0 };
      this.all.set(key, sprite);
    }
    return sprite;
  }
  private facing(heading: number): Look {
    return heading ? { ...this.look!, heading: (heading * 2 * Math.PI) / HEADINGS } : this.look!;
  }

  /** Paints it if it isn't yet. */
  get(piece: Piece, part: Part, heading = 0): Sprite {
    const sprite = this.find(piece, part, heading);
    if (sprite.sheet || !sprite.width) return sprite;
    this.makeRoom(sprite);
    const { pen } = sprite.sheet!;
    pen.save();
    pen.beginPath();
    pen.rect(sprite.x, sprite.y, sprite.width, sprite.height);
    pen.clip();
    pen.translate(sprite.x - sprite.left, sprite.y - sprite.top);
    const look = this.facing(heading);
    paint(pen, piece.model, look, part);
    if (part === "body" && piece.wires) {
      pen.strokeStyle = WIRE;
      pen.lineWidth = Math.max(0.7, look.scale * 0.009);
      pen.beginPath();
      for (const wire of piece.wires) {
        const [a, b, c] = wire.map((place) => project(look, ...place));
        pen.moveTo(...a!);
        pen.quadraticCurveTo(...b!, ...c!);
      }
      pen.stroke();
    }
    pen.restore();
    return sprite;
  }

  /** Fills pages row by row. */
  private makeRoom(sprite: Sprite) {
    const { width, height } = sprite;
    this.pixels += width * height;
    if (width > PAGE_WIDE / 2 || height > PAGE_HIGH / 2) {
      sprite.sheet = sheetOf(width, height);
      this.large.push(sprite.sheet);
      return;
    }
    if (this.x + width > PAGE_WIDE) {
      this.x = 0;
      this.y += this.row;
      this.row = 0;
    }
    if (this.y + height > PAGE_HIGH) {
      this.page++;
      this.x = this.y = this.row = 0;
    }
    sprite.sheet = this.pages[this.page] ??= sheetOf(PAGE_WIDE, PAGE_HIGH);
    sprite.x = this.x;
    sprite.y = this.y;
    this.x += width;
    this.row = Math.max(this.row, height);
  }
}

/** Puts it down with its plot's top left at x, y. `grow` is for a picture painted at another size. */
export function stamp(pen: Pen, sprite: Sprite, x: number, y: number, grow = 1) {
  const { sheet, width, height, left, top } = sprite;
  if (!sheet) return;
  if (grow === 1)
    pen.drawImage(
      sheet.canvas,
      sprite.x,
      sprite.y,
      width,
      height,
      Math.round(x) + left,
      Math.round(y) + top,
      width,
      height,
    );
  else
    pen.drawImage(
      sheet.canvas,
      sprite.x,
      sprite.y,
      width,
      height,
      x + left * grow,
      y + top * grow,
      width * grow,
      height * grow,
    );
}

/** The same, but only the part of it inside `box`. */
export function stampPart(pen: Pen, sprite: Sprite, x: number, y: number, grow: number, box: Rect) {
  const { sheet } = sprite;
  if (!sheet) return;
  if (grow === 1) [x, y] = [Math.round(x), Math.round(y)];
  const [left, top] = [x + sprite.left * grow, y + sprite.top * grow];
  const x0 = Math.max(left, Math.floor(box.x0));
  const y0 = Math.max(top, Math.floor(box.y0));
  const width = Math.min(left + sprite.width * grow, Math.ceil(box.x1)) - x0;
  const height = Math.min(top + sprite.height * grow, Math.ceil(box.y1)) - y0;
  if (width <= 0 || height <= 0) return;
  const [sx, sy] = [sprite.x + (x0 - left) / grow, sprite.y + (y0 - top) / grow];
  pen.drawImage(sheet.canvas, sx, sy, width / grow, height / grow, x0, y0, width, height);
}
