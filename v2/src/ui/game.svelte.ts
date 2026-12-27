import {
  ADVICE_REPEAT_DANGER,
  SPEEDS,
  STEPS_IN_MONTH,
  STEPS_IN_YEAR,
  TICKS_IN_STEP,
} from "../balance";
import type { Autosave } from "../save/autosave.svelte";
import { build, planBuild, type Plan } from "../sim/build";
import { dateOf, stepOf, ZONE_TILES, type City, type News, type Service } from "../sim/city";
import { updateNeeds } from "../sim/demand";
import { strike, type Disaster } from "../sim/disasters";
import { spreadPower } from "../sim/power";
import { tick } from "../sim/tick";
import type { Effect } from "../sound";
import { setTheme, themeNow, type Theme } from "./settings";
import { sound } from "./sound.svelte";

export type Speed = 0 | 1 | 2 | 3 | 4;
/** `shown` is when it came up, by `performance.now()`. */
export type Toast = News & { id: number; shown: number };

/** The longest real time that one frame makes up for, in milliseconds. */
const LONGEST_GAP = 250;
/** How long a frame may spend on time passing, in milliseconds. A computer that can't keep up runs a slower city. */
const BUDGET = 10;
const MOST_TOASTS = 3;
const NEWS_KEPT = 50;
/** How long news stays, in milliseconds. Advice that still holds comes again later. */
const TOAST_LASTS = { good: 12_000, info: 12_000, warn: 30_000 };
/** Danger stays until it is closed, or for this many steps of the city, when it is said again if it still holds. */
const DANGER_LASTS = ADVICE_REPEAT_DANGER * STEPS_IN_MONTH;

const NEWS_SOUNDS: Partial<Record<News["severity"], Effect>> = {
  good: "good",
  warn: "warn",
  danger: "alarm",
};

const isLastTick = ({ tick }: City) => (tick + 1) % (TICKS_IN_STEP * STEPS_IN_YEAR) === 0;

/** The city being played: how fast time runs, and what tells the screen and autosave about every change. */
export class Game {
  /** The city, for drawing and for rules. Reading it follows nothing. */
  readonly city: City;
  /** Holds the city in a new object each time the screen should look at it again, because Svelte can't see inside it. */
  #now: { city: City };
  /** 0 is paused. */
  speed = $state.raw<Speed>(0);
  toasts = $state.raw<Toast[]>([]);
  /** All that happened since the city was opened, the newest first. */
  news = $state.raw<Toast[]>([]);
  /** How many times the budget has been due since the city was opened. */
  budgetDue = $state.raw(0);
  #theme = $state.raw(themeNow());
  /** How far it is from this tick to the next, 0 to 1. */
  between = 0;

  readonly #autosave: Pick<Autosave, "changed" | "aged">;
  /** The speed to carry on at after a pause. */
  #last: Speed = 2;
  /** The last year the player was asked about. */
  #asked: number | null = null;
  #nextToast = 1;
  #answered = 0;

  constructor(city: City, autosave: Pick<Autosave, "changed" | "aged">) {
    this.city = city;
    this.#now = $state.raw({ city });
    this.#autosave = autosave;
    this.#takeNews();
  }

  /** The city, for anything that must follow it. Read what you need from it at once, and never keep it in a `$derived`. */
  get live(): City {
    return this.#now.city;
  }

  get theme(): Theme {
    return this.#theme;
  }
  set theme(theme: Theme) {
    this.#theme = theme;
    setTheme(theme);
  }

  /** Call this after every change the player makes to the city. */
  changed() {
    this.#look();
    this.#autosave.changed();
  }

  #look() {
    this.#takeNews();
    this.#now = { city: this.city };
  }

  #takeNews() {
    if (!this.city.news.length) return;
    const fresh = this.city.news.splice(0).map((each) => this.#show(each));
    for (const { severity } of fresh) {
      const effect = NEWS_SOUNDS[severity];
      if (effect) sound.effect(effect);
    }
    this.news = [...fresh.reverse(), ...this.news].slice(0, NEWS_KEPT);
  }
  #show(news: News): Toast {
    const toast = { ...news, id: this.#nextToast++, shown: performance.now() };
    const others = this.toasts.filter((each) => each.text !== toast.text);
    // The oldest goes first, but never a danger to make room for something smaller.
    while (others.length >= MOST_TOASTS)
      others.splice(
        Math.max(
          0,
          others.findIndex((each) => each.severity !== "danger"),
        ),
        1,
      );
    this.toasts = [...others, toast];
    if (toast.severity !== "danger")
      setTimeout(() => this.dismiss(toast.id), TOAST_LASTS[toast.severity]);
    return toast;
  }
  /** Lets old dangers go, once there was time to read them. */
  #forget() {
    const [step, now] = [stepOf(this.city), performance.now()];
    const isOver = (toast: Toast) =>
      toast.severity === "danger" &&
      step - toast.step >= DANGER_LASTS &&
      now - toast.shown >= TOAST_LASTS.warn;
    if (this.toasts.some(isOver)) this.toasts = this.toasts.filter((toast) => !isOver(toast));
  }
  /** Answers something the player just did. It isn't news, so it isn't kept, and only the last one shows. */
  #answer(text: string) {
    this.dismiss(this.#answered);
    this.#answered = this.#show({ step: stepOf(this.city), text, severity: "info" }).id;
  }
  dismiss(id: number) {
    this.toasts = this.toasts.filter((each) => each.id !== id);
  }

  build(plan: Plan): boolean {
    // The city may have changed since the plan was made.
    const { problem } = planBuild(this.city, plan.tool, plan.from, plan.to);
    if (problem || !build(this.city, plan)) {
      this.#answer(problem ?? "That can't be built here.");
      sound.effect("refuse");
      return false;
    }
    const { tool } = plan;
    sound.effect(tool === "bulldoze" ? "bulldoze" : tool in ZONE_TILES ? "zone" : "build");
    // So that a paused city shows at once what the building did.
    spreadPower(this.city);
    updateNeeds(this.city);
    this.changed();
    return true;
  }
  setTax(rate: number) {
    this.city.taxRate = rate;
    this.changed();
  }
  setFunding(service: Service, percent: number) {
    this.city.funding[service] = percent;
    this.changed();
  }
  setOption(option: "autoBudget" | "autoBulldoze" | "disasters", on: boolean) {
    this.city[option] = on;
    this.changed();
  }
  strike(disaster: Disaster) {
    if (!strike(this.city, disaster)) {
      this.#answer("There's nowhere here for that to happen.");
      sound.effect("refuse");
    }
    this.changed();
  }

  setSpeed(speed: Speed) {
    if (speed) this.#last = speed;
    else if (this.speed) this.#autosave.changed();
    this.speed = speed;
    // The screen follows a running city a step at a time, and would stop a little behind it.
    this.#look();
  }
  pause() {
    this.setSpeed(this.speed ? 0 : this.#last);
  }

  /** Lets time go by. `ms` is real time since the last call, and a long gap counts as a short one. */
  pass(ms: number) {
    if (!this.speed) return;
    const city = this.city;
    let due = this.between + (Math.min(LONGEST_GAP, ms) / 1000) * SPEEDS[this.speed];
    const [from, step, { year }] = [city.tick, stepOf(city), dateOf(city)];
    const end = performance.now() + BUDGET;
    for (; due >= 1; due--) {
      if (performance.now() > end) {
        due = 0;
        break;
      }
      if (!city.autoBudget && this.#asked !== year && isLastTick(city)) {
        // Before January pays for it all. The open budget holds the city until the player is done with it.
        this.#asked = year;
        this.budgetDue++;
        due = 0;
        break;
      }
      tick(city);
    }
    this.between = due;
    if (stepOf(city) !== step || city.news.length) {
      this.#look();
      this.#forget();
    }
    if (city.tick !== from) this.#autosave.aged();
  }
}
