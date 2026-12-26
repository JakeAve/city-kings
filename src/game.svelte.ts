import type { Autosave } from "./autosave.svelte";
import { DAYS_A_SECOND, DAYS_IN_MONTH } from "./balance";
import type { Bill, City, Money, Zone } from "./city";
import { expected } from "./money";
import { landOf } from "./land";
import { powerOf, type Power } from "./power";
import { crimeIn, demand, lacking, tick, type Crime, type Demand, type Lack } from "./simulate";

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
  power = $state.raw<Power>()!;
  /** Whether power is what keeps each zone from growing. As of the last build or the start of the month. */
  lacks = $state.raw<Record<Zone, Lack>>()!;
  /** The buildings with crime that no police reach. As old as `lacks`. */
  crime = $state.raw<Crime>()!;

  /** The city's money, and what a month like today would bring. */
  money = $state.raw<Omit<Money, "month"> & { next: Bill }>()!;
  /** How many times funds have dropped below $0 while playing. The city pauses each time. */
  ranOut = $state.raw(0);

  #autosave: Pick<Autosave, "changed" | "aged">;
  /** The speed to carry on at after a pause. */
  #last: Speed = 1;
  /** The part of a day that has gone by. Only ever decides when the next day comes, never what happens in it. */
  #part = 0;

  constructor(city: City, autosave: Pick<Autosave, "changed" | "aged">) {
    this.city = city;
    this.day = city.day;
    this.#look();
    this.#notice();
    this.#autosave = autosave;
    // The player may not know yet that it needs a plant, as in a city from before there was power.
    if (this.power.short) this.speed = 0;
  }

  /** Call this after every change the player makes to the city. */
  changed() {
    this.#edited();
    this.#notice();
    this.#autosave.changed();
  }

  #edited() {
    this.edits++;
    this.#look();
  }

  #look() {
    this.demand = demand(this.city);
    this.power = powerOf(this.city);
    this.#count();
  }

  /** On a big map this takes too long to do every time something grows. */
  #notice() {
    this.lacks = lacking(this.city, this.demand, this.power);
    this.crime = crimeIn(this.city, landOf(this.city));
  }

  #count() {
    const { month: _, ...money } = this.city.money;
    this.money = { ...money, next: expected(this.city, this.demand) };
  }

  #month() {
    return Math.floor(this.city.day / DAYS_IN_MONTH);
  }

  setTax(rate: number) {
    this.city.money.tax = rate;
    this.changed();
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
    const month = this.#month();
    let grew = false;
    let ranOut = false;
    for (; this.#part >= 1 && !ranOut; this.#part--) {
      const had = this.city.money.funds;
      grew = tick(this.city) || grew;
      ranOut = had >= 0 && this.city.money.funds < 0;
    }
    this.day = this.city.day;
    if (grew) this.#edited();
    else this.#count();
    if (this.#month() !== month) this.#notice();
    if (ranOut) {
      // The rest of this frame's days wait too, so the player sees the month that did it.
      this.#part = 0;
      this.ranOut++;
      this.setSpeed(0);
    }
    this.#autosave.aged();
  }
}
