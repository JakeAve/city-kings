import type { Autosave } from "./autosave.svelte";
import { DAYS_A_SECOND, DAYS_IN_MONTH } from "./balance";
import type { Bill, City, Money, Zone } from "./city";
import { expected } from "./money";
import { burning } from "./fire";
import { landOf } from "./land";
import { powerOf, type Power } from "./power";
import { coverOf } from "./stations";
import {
  crimeIn,
  demand,
  jamsIn,
  lacking,
  tick,
  type Crime,
  type Demand,
  type Jams,
  type Lack,
} from "./simulate";
import { trafficOf, type Traffic } from "./traffic";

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
  /** What traffic holds back, and the fullest road. As old as `lacks`. */
  jams = $state.raw<Jams>()!;

  /** The lot the fire began on, the buildings burning now, and how many no fire station reaches. Null when nothing burns. */
  fire = $state.raw<{ first: number; lots: number[]; bare: number } | null>(null);
  /** How many buildings the last fire that spread took, for as long as the screen says so. */
  burned = $state.raw<number | null>(null);
  /** Whether a fire that no station reaches has paused the city since it was opened. Later ones don't. */
  #warned = false;
  /** The city's money, and what a month like today would bring. */
  money = $state.raw<Omit<Money, "month"> & { next: Bill }>()!;
  /** How many times funds have dropped below $0 while playing. The city pauses each time. */
  ranOut = $state.raw(0);

  /** Worked out once for each change, and only if something asks, because it takes the most time of all on a big map. */
  #traffic: Traffic | null = null;
  get traffic(): Traffic {
    return (this.#traffic ??= trafficOf(this.city));
  }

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
    // The player may not know yet that it needs a plant, as in a city from before there was power. The fire is asked about
    // first, so that one pause is enough for both.
    if (this.#alarm() || this.power.short) this.speed = 0;
  }

  /** Call this after every change the player makes to the city. */
  changed() {
    this.#edited();
    this.#notice();
    this.#autosave.changed();
  }

  #edited() {
    this.#traffic = null;
    this.edits++;
    this.#look();
  }

  #look() {
    this.demand = demand(this.city);
    this.power = powerOf(this.city);
    this.fire = this.#blaze();
    this.#count();
  }

  #blaze() {
    const lots = burning(this.city);
    if (!lots.length) return null;
    const { fire } = coverOf(this.city);
    return { first: this.city.fire!.lots[0]!, lots, bare: lots.filter((at) => !fire[at]).length };
  }
  /** Whether the first fire that no station reaches is burning. True only once. */
  #alarm() {
    if (this.#warned || !this.city.fire || !this.#blaze()?.bare) return false;
    return (this.#warned = true);
  }
  /** On a big map this takes too long to do every time something grows. */
  #notice() {
    this.lacks = lacking(this.city, this.demand, this.power, this.traffic);
    const land = landOf(this.city, this.traffic);
    this.crime = crimeIn(this.city, land);
    this.jams = jamsIn(this.city, land, this.traffic);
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
    let alarm = false;
    for (; this.#part >= 1 && !ranOut && !alarm; this.#part--) {
      const had = this.city.money.funds;
      const alight = burning(this.city);
      if (tick(this.city, this.traffic)) {
        this.#traffic = null;
        grew = true;
      }
      ranOut = had >= 0 && this.city.money.funds < 0;
      if (this.fire?.bare && !this.city.fire)
        this.burned = alight.filter((at) => !this.city.sizes[at]).length;
      alarm = this.#alarm();
    }
    this.day = this.city.day;
    if (grew) this.#edited();
    else this.#count();
    if (this.#month() !== month) this.#notice();
    if (ranOut) this.ranOut++;
    if (ranOut || alarm) {
      // The rest of this frame's days wait too, so the player sees the day that did it.
      this.#part = 0;
      this.setSpeed(0);
    }
    this.#autosave.aged();
  }
}
