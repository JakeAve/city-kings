// The map on a canvas. Give it the city and where the player looks from, every frame.
//
// Four layers, from the bottom: `ground.ts` paints everything flat once, from above, for any angle. `stage.ts` stamps what
// stands on it, back to front, from pictures that `sprites.ts` paints once for each design. `still.ts` keeps the result in
// chunks, so a city where nothing changes costs nothing. `effects.ts` puts everything that moves over that, each frame.

import type { Model } from "../art/model";
import { type Look, project, type Time } from "../art/paint";
import { at, type City, type FieldName, inside, xOf, yOf } from "../sim/city";
import {
  boxAround,
  groundIn,
  lookOf,
  originOf,
  placeAt,
  type Rect,
  type Size,
  tileAt,
} from "./camera";
import { Traffic } from "./cars";
import {
  drawActors,
  drawCars,
  drawFires,
  drawHalos,
  drawRadiation,
  drawSmoke,
  drawUnpowered,
  drawWater,
  type Frame,
} from "./effects";
import { GroundMap } from "./ground";
import { Wash } from "./layers";
import { drawMarks } from "./marks";
import { Sprites } from "./sprites";
import { freshenSome, paintCity, type Stage, standing } from "./stage";
import { Still } from "./still";
import { type Change, Town } from "./town";

export type { Time };
export { drawMiniMap, drawMiniView, layerColor } from "./layers";

/** Where the player looks from. `x` and `y` are the tile in the middle of the screen. */
export type View = {
  x: number;
  y: number;
  /** Screen pixels (CSS) for one tile's width. */
  zoom: number;
  /** Turn and tilt, in radians. */
  yaw: number;
  pitch: number;
};
export type Layer = FieldName | "power";
export type Scene = {
  city: City;
  view: View;
  time: Time;
  /** Shows a measurement over a faded city. */
  layer?: Layer | null;
  hover?: number | null;
  selected?: number | null;
  /** What the tool in hand would do. `model` is what would stand there, on the plot that starts at the first tile. */
  ghost?: { tiles: number[]; ok: boolean; clear?: boolean; model?: Model } | null;
  /** How far the city is between this tick and the next, 0 to 1, for smooth movement. */
  between?: number;
};

export type Renderer = {
  /** Call it every frame, also when nothing happens: it finishes its picture a little at a time. */
  draw(scene: Scene, now: number): void;
  /** Canvas pixels. Call when the element's size or density changes. */
  resize(width: number, height: number, density: number): void;
  /** The tile at a place on the canvas in CSS pixels, or null. */
  tileAt(view: View, x: number, y: number): number | null;
  /** The same, but whatever building is seen there, even its roof. For looking at things, where `tileAt` is for building. */
  pickAt(view: View, x: number, y: number): number | null;
  /** The map place, in tiles with fractions, at a place on the canvas. */
  placeAt(view: View, x: number, y: number): { x: number; y: number };
};

/** Milliseconds the view has to hold still before the city is painted at full quality. */
const SETTLE = 120;
/** Milliseconds a frame for painting the still city: when some of it is missing, and when all is there. */
const HURRY = 9;
const SPARE = 4;
/** How long one time of day takes to turn into the next. */
const FADE = 700;
/** The longest the old picture stays while the city is painted for another time of day. */
const HOLD = 1000;
/** Milliseconds a frame can take in all while the view turns. What the rest leaves goes to painting buildings again. */
const FRAME = 14;
const LEAST = 3;
/** The very first picture may take longer, because there is nothing to show until then. */
const FIRST = 60;
/** The city stands still if no tick has passed for this long, and so do its cars. */
const PAUSED = 400;

export function createRenderer(canvas: HTMLCanvasElement): Renderer {
  const pen = canvas.getContext("2d", { alpha: false })!;
  const size: Size = { width: canvas.width, height: canvas.height, density: 1 };
  const town = new Town();
  const ground = new GroundMap(town);
  const traffic = new Traffic();
  const wash = new Wash();
  const still = new Still();
  const stillSprites = new Sprites(48e6);

  /** The whole screen, painted quickly: shown while the view turns, and until the full picture is ready. */
  const draft = new OffscreenCanvas(1, 1);
  const draftPen = draft.getContext("2d", { alpha: false })!;
  const draftSprites = new Sprites(24e6);
  let draftStage: Stage | null = null;
  let draftOf = "";
  let warmed = "";
  /** What the last draft took, without painting buildings. */
  let otherWork = 0;

  const old = new OffscreenCanvas(1, 1);
  let fadeFrom = -Infinity;
  /** Since when the old picture has been kept, until the new time of day is painted. */
  let heldFrom: number | null = null;

  let shown = "";
  let time: Time | null = null;
  let movedAt = -Infinity;
  let last = 0;
  let clock = -1;
  let tickedAt = 0;

  function change({ i, before }: Change, look: Look) {
    const [x, y] = [xOf(i), yOf(i)];
    const tile = { x0: x, y0: y, x1: x + 1, y1: y + 1 };
    ground.touch(tile);
    still.touch(boxAround(look, tile));
    for (const piece of [before, town.pieces[i]!]) {
      if (!piece) continue;
      const r = ground.reachOf(piece);
      const area = { x0: x + r.x0, y0: y + r.y0, x1: x + r.x1, y1: y + r.y1 };
      ground.touch(area);
      still.touch(boxAround(look, area));
      if (!still.stage) continue;
      const s = stillSprites.find(piece, "body");
      const [px, py] = project(look, x, y);
      const [x0, y0] = [px + s.left - 1, py + s.top - 1];
      still.touch({ x0, y0, x1: x0 + s.width + 2, y1: y0 + s.height + 2 });
    }
  }

  /** One canvas pixel for each CSS pixel is enough in motion. */
  function aimDraft(look: Look, faded: boolean): Stage {
    draftSprites.aim({ ...look, scale: look.scale / size.density });
    return { town, ground, look, sprites: draftSprites, faded, settled: false };
  }
  /** Gets the pictures for the draft ready while nothing moves, so that a turn starts without a hitch. */
  function warm(look: Look, box: Rect, spot: string) {
    if (warmed === spot) return;
    const stage = aimDraft(look, false);
    if (freshenSome(stage, standing(stage, box), performance.now() + LEAST)) warmed = spot;
  }
  /** False if some of its buildings are still a little behind the view. */
  function paintDraft(look: Look, faded: boolean, box: Rect, x: number, y: number): boolean {
    const start = performance.now();
    draftStage = aimDraft(look, faded);
    ground.prepare(look, box, 0, Infinity);
    const found = standing(draftStage, box);
    const before = performance.now();
    const done = freshenSome(
      draftStage,
      found,
      before + (draftOf || otherWork ? Math.max(LEAST, FRAME - otherWork) : FIRST),
    );
    const after = performance.now();
    paintCity(draftPen, draftStage, found, box, x, y, true);
    otherWork = performance.now() - after + before - start;
    return done;
  }

  return {
    draw(scene, now) {
      const { city, view, between = 0 } = scene;
      const { width, height, density } = size;
      if (!width || !height) return;
      // Not in `resize`, because a new size wipes the canvas, and it would stay black until the next frame.
      if (draft.width !== width || draft.height !== height) {
        canvas.width = draft.width = width;
        canvas.height = draft.height = height;
        draftOf = "";
        heldFrom = null;
      }
      const look = lookOf(view, density, scene.time);
      const faded = Boolean(scene.layer);
      const [x, y] = originOf(look, view, size);
      const box = { x0: -x, y0: -y, x1: width - x, y1: height - y };

      const changes = town.sync(city);
      if (changes === "all" || time !== scene.time) {
        if (changes === "all") traffic.reset();
        heldFrom = changes === "all" ? null : now;
        time = scene.time;
        ground.reset(time, changes === "all");
        still.end();
      } else for (const each of changes) change(each, still.stage?.look ?? look);

      if (heldFrom !== null) {
        const until = performance.now() + FRAME;
        const stage = aimDraft(look, faded);
        const done =
          ground.prepare(look, box, 0, until) && freshenSome(stage, standing(stage, box), until);
        if (!done && now - heldFrom < HOLD) return;
        heldFrom = null;
        old.width = width;
        old.height = height;
        old.getContext("2d")!.drawImage(canvas, 0, 0);
        fadeFrom = now;
      }

      const looks = [look.yaw, look.pitch, look.scale, time, faded, width, height].join();
      if (looks !== shown) {
        if (shown) movedAt = now;
        shown = looks;
        still.end();
      }
      if (now - movedAt > SETTLE) {
        if (!still.stage)
          still.begin({ town, ground, look, sprites: stillSprites, faded, settled: true });
        still.work(box, performance.now() + (still.covers(box) ? SPARE : HURRY));
      }

      const whole = still.stage !== null && still.covers(box);
      if (whole) {
        ground.tidy();
        warm(look, box, `${looks} ${x >> 9} ${y >> 9}`);
      } else {
        const wanted = `${looks} ${x} ${y} ${town.version}`;
        if (draftOf !== wanted) {
          draftOf = paintDraft(look, faded, box, x, y) ? wanted : "";
        }
        pen.drawImage(draft, 0, 0);
      }
      still.draw(pen, box, x, y);

      const { layer } = scene;
      if (layer) {
        const [a, b] = project(look, 1, 0);
        const [c, d] = project(look, 0, 1);
        pen.setTransform(a, b, c, d, x, y);
        wash.draw(pen, city, layer);
        pen.setTransform(1, 0, 0, 1, 0, 0);
      }

      const frame: Frame = {
        pen,
        stage: whole ? still.stage! : draftStage!,
        box,
        x,
        y,
        density,
        now,
      };
      const seconds = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (city.tick + between !== clock) {
        clock = city.tick + between;
        tickedAt = now;
      }
      if (now - tickedAt < PAUSED) traffic.move(town, groundIn(look, box), seconds);
      if (!layer) {
        drawWater(frame);
        drawCars(frame, traffic.cars, view.zoom);
      }
      drawRadiation(frame, city);
      drawActors(frame, city.actors, between);
      drawFires(frame, city);
      if (!layer) {
        drawSmoke(frame, city, view.zoom);
        drawHalos(frame, view.zoom);
        drawUnpowered(frame, city, view.zoom);
      }
      drawMarks(pen, look, x, y, density, city, scene);

      const fading = (now - fadeFrom) / FADE;
      if (fading < 1 && old.width === width && old.height === height) {
        pen.globalAlpha = 1 - fading;
        pen.drawImage(old, 0, 0);
        pen.globalAlpha = 1;
      }
    },

    resize(width, height, density) {
      Object.assign(size, { width, height, density });
    },
    tileAt: (view, x, y) => tileAt(view, size, x, y),
    pickAt(view, x, y) {
      const place = placeAt(view, size, x, y);
      const rise = Math.tan(view.pitch);
      const [dx, dy] = [Math.sin(view.yaw), Math.cos(view.yaw)];
      // From the viewer's side back to the ground: the first building that is high enough is the one seen.
      for (let far = town.tallest / rise; far > 0; far -= 0.1) {
        const [col, row] = [Math.floor(place.x + dx * far), Math.floor(place.y + dy * far)];
        if (inside(col, row) && town.heights[at(col, row)]! > far * rise) return at(col, row);
      }
      return tileAt(view, size, x, y);
    },
    placeAt: (view, x, y) => placeAt(view, size, x, y),
  };
}
