import type { Autosave } from "./autosave.svelte";
import { DAYS_A_SECOND } from "./balance";
import type { City, Zone } from "./city";
import { demand, tick, type Demand } from "./simulate";

export type Speed = 0 | 1 | 2 | 3;

/** The city being played: how fast time runs, and what tells the screen and autosave about every change. */
export class Game {
  readonly city: City;
  /** 0 is paused. */
  speed = $state.raw<Speed>(1);
  /** The city's own day, for the screen. */
  day = $state.raw(0);
  /** Goes up when land or buildings change, because Svelte can't see inside the city. */
  edits = $state.raw(0);
  demand = $state.raw<Record<Zone, Demand>>()!;

  #autosave: Pick<Autosave, "changed" | "aged">;
  /** The speed to carry on at after a pause. */
  #last: Speed = 1;
  /** The part of a day that has gone by. Only ever decides when the next day comes, never what happens in it. */
  #part = 0;

  constructor(city: City, autosave: Pick<Autosave, "changed" | "aged">) {
    this.city = city;
    this.day = city.day;
    this.demand = demand(city);
    this.#autosave = autosave;
  }

  /** Call this after every change the player makes to the city. */
  changed() {
    this.#edited();
    this.#autosave.changed();
  }

  #edited() {
    this.edits++;
    this.demand = demand(this.city);
  }

  setSpeed(speed: Speed) {
    if (speed) this.#last = speed;
    else if (this.speed) this.#autosave.changed();
    this.speed = speed;
  }

  pause() {
    this.setSpeed(this.speed ? 0 : this.#last);
  }

  /** Lets time go by. `ms` is real time since the last call, and a long gap counts as a short one. */
  pass(ms: number) {
    this.#part += (Math.min(250, ms) / 1000) * DAYS_A_SECOND[this.speed];
    if (this.#part < 1) return;
    let grew = false;
    for (; this.#part >= 1; this.#part--) grew = tick(this.city) || grew;
    this.day = this.city.day;
    if (grew) this.#edited();
    this.#autosave.aged();
  }
}
