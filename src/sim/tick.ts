import type { City } from "./city";

/** Moves the city on by one tick. The only way time passes. */
export function tick(city: City): void {
  city.tick++;
}

/** Works out everything that isn't saved. Call once for a new or opened city. */
export function wake(_city: City): void {}
