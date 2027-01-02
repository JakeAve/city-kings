import { type At, HEIGHT, WIDTH } from "../sim";

/** Screen pixels a tile, at the closest. Farthest is this or all of the map, whichever is smaller. */
const [CLOSEST, FARTHEST] = [220, 4];
/** Below so many screen pixels a tile, only the flat picture is drawn. */
const FLAT_BELOW = 4;
const LOWEST = (65 * Math.PI) / 180;
export const QUARTER = Math.PI / 2;
/** How the map lies at first. */
export const TURN = QUARTER / 3;
export const TILT = (52 * Math.PI) / 180;

const keep = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n));

/**
 * Where the player looks from. Without perspective, so that the ground lands on the screen with one turn and one stretch.
 * Places on the map are in tiles, with y down. Places on the screen are in pixels, from the top left.
 */
export class Camera {
  /** The place in the middle of the screen. */
  x = $state(0);
  y = $state(0);
  /** Screen pixels a tile. */
  zoom = $state(CLOSEST);
  /** Clockwise from north, and down from right above. */
  turn = $state(TURN);
  tilt = $state(TILT);
  /** Of the screen. */
  width = $state(0);
  height = $state(0);

  get smallest() {
    return Math.min(FARTHEST, this.width / WIDTH, this.height / HEIGHT);
  }

  /** So far away that nothing stands on the map. */
  get isFlat() {
    return this.zoom < FLAT_BELOW;
  }

  /** From tiles to the screen, as `setTransform` takes it. */
  get matrix(): [number, number, number, number, number, number] {
    const { x, y, zoom } = this;
    const [c, s, flat] = [Math.cos(this.turn), Math.sin(this.turn), Math.cos(this.tilt)];
    const [a, b, d, e] = [c * zoom, s * flat * zoom, -s * zoom, c * flat * zoom];
    return [a, b, d, e, this.width / 2 - a * x - d * y, this.height / 2 - b * x - e * y];
  }
  screenAt(x: number, y: number): At {
    const [a, b, c, d, e, f] = this.matrix;
    return [a * x + c * y + e, b * x + d * y + f];
  }
  groundAt(px: number, py: number): At {
    const [c, s] = [Math.cos(this.turn), Math.sin(this.turn)];
    const a = (px - this.width / 2) / this.zoom;
    const b = (py - this.height / 2) / this.zoom / Math.cos(this.tilt);
    return [this.x + c * a + s * b, this.y - s * a + c * b];
  }
  /** What is at this height above a place on the map is drawn so many pixels above it. */
  rise(height: number) {
    return height * Math.sin(this.tilt) * this.zoom;
  }

  /** Moves the map so that this place on it is at this place on the screen. */
  hold([x, y]: At, px: number, py: number) {
    const [a, b] = this.groundAt(px, py);
    this.x = keep(this.x + x - a, 0, WIDTH);
    this.y = keep(this.y + y - b, 0, HEIGHT);
  }
  pan(dx: number, dy: number) {
    const [px, py] = [this.width / 2, this.height / 2];
    this.hold([this.x, this.y], px + dx, py + dy);
  }
  /** As near to this zoom as it goes. */
  zoomWithin = (zoom: number) => keep(zoom, this.smallest, CLOSEST);
  zoomTo(zoom: number, px: number, py: number) {
    const ground = this.groundAt(px, py);
    this.zoom = this.zoomWithin(zoom);
    this.hold(ground, px, py);
  }
  steer(turn: number, tilt: number) {
    this.turn += turn;
    this.tilt = keep(this.tilt + tilt, 0, LOWEST);
  }
}
