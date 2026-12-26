// The still city at full quality, kept in chunks of the screen. Moving over the map slides them, and a change in the city
// only paints the part of a chunk that it shows in.

import { meet, type Rect, union } from "./camera";
import { makeAll, paintCity, type Stage, standing } from "./stage";

const CHUNK = 512;
/** Kept ready around the edge of the screen. */
const MARGIN = 256;

type Chunk = {
  col: number;
  row: number;
  canvas: OffscreenCanvas;
  pen: OffscreenCanvasRenderingContext2D;
  /** The part that is out of date, in projected pixels. */
  dirty: Rect | null;
  /** False until it has been painted once. */
  ready: boolean;
};

const boxOf = (col: number, row: number): Rect => ({
  x0: col * CHUNK,
  y0: row * CHUNK,
  x1: (col + 1) * CHUNK,
  y1: (row + 1) * CHUNK,
});
const grown = (box: Rect, by: number): Rect => ({
  x0: box.x0 - by,
  y0: box.y0 - by,
  x1: box.x1 + by,
  y1: box.y1 + by,
});

export class Still {
  stage: Stage | null = null;
  private chunks = new Map<string, Chunk>();
  private idle: Chunk[] = [];

  /** Starts again for another way of looking. */
  begin(stage: Stage) {
    this.end();
    stage.sprites.begin(stage.look);
    stage.ground.focus(stage.look.scale);
    this.stage = stage;
  }
  end() {
    this.stage = null;
    this.idle.push(...this.chunks.values());
    this.chunks.clear();
  }

  touch(box: Rect) {
    for (const chunk of this.chunks.values()) {
      const all = boxOf(chunk.col, chunk.row);
      if (!meet(all, box)) continue;
      chunk.dirty = union(chunk.dirty, {
        x0: Math.max(all.x0, Math.floor(box.x0)),
        y0: Math.max(all.y0, Math.floor(box.y0)),
        x1: Math.min(all.x1, Math.ceil(box.x1)),
        y1: Math.min(all.y1, Math.ceil(box.y1)),
      });
    }
  }

  /** Paints what is missing or out of date, what is on the screen (`box`) first, until time runs out. */
  work(box: Rect, until: number) {
    const stage = this.stage!;
    const wide = grown(box, MARGIN);
    for (const [key, chunk] of this.chunks) {
      if (meet(boxOf(chunk.col, chunk.row), grown(wide, CHUNK / 2))) continue;
      this.chunks.delete(key);
      this.idle.push(chunk);
    }
    if (stage.sprites.full) stage.sprites.begin(stage.look);

    const jobs: { chunk: Chunk; area: Rect; first: number }[] = [];
    const [midX, midY] = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
    for (let row = Math.floor(wide.y0 / CHUNK); row * CHUNK < wide.y1; row++)
      for (let col = Math.floor(wide.x0 / CHUNK); col * CHUNK < wide.x1; col++) {
        const area = boxOf(col, row);
        const key = `${col} ${row}`;
        let chunk = this.chunks.get(key);
        if (!chunk) {
          chunk = this.idle.pop() ?? blank();
          Object.assign(chunk, { col, row, ready: false, dirty: area });
          this.chunks.set(key, chunk);
        }
        if (!chunk.dirty) continue;
        const away = Math.hypot((area.x0 + area.x1) / 2 - midX, (area.y0 + area.y1) / 2 - midY);
        const first = away + (meet(area, box) ? 0 : 1e6) + (chunk.ready ? 1e5 : 0);
        jobs.push({ chunk, area, first });
      }
    jobs.sort((a, b) => a.first - b.first);
    for (const { chunk, area } of jobs) {
      if (performance.now() > until) return;
      const dirty = chunk.dirty!;
      if (!stage.ground.prepare(stage.look, dirty, stage.ground.level, until)) return;
      const plots = standing(stage, dirty);
      if (!makeAll(stage, plots, until)) return;
      const { pen } = chunk;
      pen.save();
      pen.beginPath();
      pen.rect(dirty.x0 - area.x0, dirty.y0 - area.y0, dirty.x1 - dirty.x0, dirty.y1 - dirty.y0);
      pen.clip();
      paintCity(pen, stage, plots, dirty, -area.x0, -area.y0, false);
      pen.restore();
      chunk.dirty = null;
      chunk.ready = true;
    }
  }

  /** Whether everything on the screen has been painted at least once. */
  covers(box: Rect): boolean {
    for (let row = Math.floor(box.y0 / CHUNK); row * CHUNK < box.y1; row++)
      for (let col = Math.floor(box.x0 / CHUNK); col * CHUNK < box.x1; col++)
        if (!this.chunks.get(`${col} ${row}`)?.ready) return false;
    return true;
  }

  draw(pen: CanvasRenderingContext2D, box: Rect, x: number, y: number) {
    for (const { canvas, ready, col, row } of this.chunks.values()) {
      if (ready && meet(boxOf(col, row), box))
        pen.drawImage(canvas, col * CHUNK + x, row * CHUNK + y);
    }
  }
}

function blank(): Chunk {
  const canvas = new OffscreenCanvas(CHUNK, CHUNK);
  return {
    col: 0,
    row: 0,
    canvas,
    pen: canvas.getContext("2d", { alpha: false })!,
    dirty: null,
    ready: false,
  };
}
