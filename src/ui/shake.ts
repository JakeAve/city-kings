import type { View } from "../draw";
import type { City } from "../sim/city";

/** How far one explosion shakes the map, in pixels, and how long, in milliseconds. */
const [FAR, LONG] = [5, 700];
/** An earthquake comes with more than one explosion at once. More than this many make it no worse. */
const MOST = 2;
/** Shakes a second. */
const PACE = 9;

/** Shakes the view a little whenever something explodes. */
export class Shake {
  /** The newest explosion so far. Null until the first look, so that an opened city's old ones shake nothing. */
  #last: number | null = null;
  #began = -Infinity;
  #far = 0;

  /** Whether something has exploded since the last look. */
  feel({ actors, nextActor }: City, now: number): boolean {
    const last = this.#last;
    this.#last = nextActor;
    if (last === null || last === nextActor) return false;
    const fresh = actors.filter(({ kind, id }) => kind === "explosion" && id >= last).length;
    if (!fresh) return false;
    this.#began = now;
    this.#far = FAR * Math.min(MOST, fresh);
    return true;
  }

  move(view: View, now: number): View {
    const part = (now - this.#began) / LONG;
    if (part >= 1 || matchMedia("(prefers-reduced-motion: reduce)").matches) return view;
    const far = (this.#far * (1 - part) ** 2) / view.zoom;
    const turn = ((now - this.#began) / 1000) * PACE * 2 * Math.PI;
    return { ...view, x: view.x + Math.sin(turn) * far, y: view.y + Math.cos(turn * 1.3) * far };
  }
}
