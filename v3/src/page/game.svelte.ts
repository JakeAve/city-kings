import { flushSync } from "svelte";
import { act, type Action, type City, type Quote, step, useMap, WEEKS_A_MONTH } from "../sim";
import { addCity, download, type Folder, mayWrite, type OpenCity, reason } from "../save/store";

export const WEEKS_A_YEAR = WEEKS_A_MONTH * 12;
/** Weeks a second. */
export const SPEEDS = [0, 1, 4, 16, 64];

/** How long one frame may spend on weeks. One week is always done, however long it takes. */
const FRAME = 12;
/** The numbers of a big city take a while to add up. So a city that can't keep up shows them this often. */
const SHOW_EVERY = 500;
/** For each moment that takes, at least so many go to weeks first, at any speed. */
const WEEKS_FIRST = 3;
const SAVE_EVERY = 5_000;

/** One open city: time, the player's actions, and saving. */
export class Game {
  readonly city: City;
  /** Goes up when there is something new to show. The city itself is changed in place, so read this before reading it. */
  turn = $state(0);
  speed = $state(0);
  /** Weeks still to pass, such as after "Grow a year". */
  owed = $state(0);
  file = $state<string | null>(null);
  savedAt = $state.raw<Date | null>(null);
  #changes = $state(0);
  #written = $state(0);
  /** Whether something isn't in the file yet. A save that is still being written, or that failed, doesn't count. */
  isDirty = $derived(this.#changes !== this.#written);
  /** Why the last save failed. */
  problem = $state<string | null>(null);

  #folder: Folder | null;
  #open: OpenCity | null;
  /** Saves and closing wait for each other here, so that only one uses the file. */
  #line: Promise<unknown> = Promise.resolve();
  #frame = 0;
  #timer: ReturnType<typeof setInterval>;
  #last = 0;
  /** Weeks have passed that the page doesn't show yet, and when it may. */
  #isOld = false;
  #showAt = 0;

  /** Without a folder the player saves by hand, and `isNew` says that they haven't yet. */
  constructor(city: City, folder: Folder | null, open: OpenCity | null, isNew = false) {
    this.city = city;
    useMap(city);
    this.#folder = folder;
    this.#open = open;
    this.file = open?.file ?? null;
    if (isNew) this.#changes++;
    this.#timer = setInterval(() => void this.save(), SAVE_EVERY);
    this.#frame = requestAnimationFrame((now) => this.#tick(now));
  }

  #tick(now: number) {
    this.#frame = requestAnimationFrame((next) => this.#tick(next));
    // After a pause, or in a tab that was hidden, no more than a moment is caught up.
    const passed = Math.min(now - this.#last, 250) / 1000;
    this.#last = now;
    // A city that can't keep up runs as fast as it goes, and doesn't collect weeks for later.
    if (this.speed) this.owed = Math.min(this.owed + passed * this.speed, Math.max(this.owed, 8));
    if (this.owed >= 1) {
      const end = performance.now() + FRAME;
      do {
        step(this.city);
        this.owed--;
      } while (this.owed >= 1 && performance.now() < end);
      this.#changes++;
      this.#isOld = true;
    }
    const isBehind = this.owed >= 1;
    const start = performance.now();
    if (!this.#isOld || ((this.speed || isBehind) && start < this.#showAt)) return;
    this.#isOld = false;
    this.turn++;
    flushSync();
    const shown = performance.now();
    this.#showAt = shown + Math.max(isBehind ? SHOW_EVERY : 0, (shown - start) * WEEKS_FIRST);
  }

  run(speed: number) {
    this.speed = speed;
    this.owed = 0;
    this.#isOld = false;
    this.turn++;
  }
  pass(weeks: number) {
    this.owed += weeks;
  }

  act(action: Action): Quote {
    const answer = act(this.city, action);
    if (answer.ok) {
      this.#changes++;
      this.turn++;
    }
    return answer;
  }

  /** Writes what is new to the city's file. Done when that is written, or has failed. */
  save(): Promise<void> {
    return this.#next(async () => {
      const open = this.#open;
      if (open && this.isDirty) await this.#write(() => open.save());
    });
  }
  /** Call it right after a click: the browser may have to ask the player for the folder again. */
  async retry(): Promise<void> {
    if (this.#folder) await mayWrite(this.#folder, true).catch(() => false);
    return this.save();
  }
  /** Goes on in a new file, for when the old one can't be used. */
  saveAsNew(): Promise<void> {
    const old = this.#open;
    return this.#next(async () => {
      // A second click, or the city was closed.
      if (!this.#folder || !old || this.#open !== old) return;
      await this.#write(async () => {
        this.#open = await addCity(this.#folder!, this.city);
        this.file = this.#open.file;
        await old.close();
      });
    });
  }
  #next<T>(work: () => Promise<T>): Promise<T> {
    const done = this.#line.then(work);
    this.#line = done.catch(() => {});
    return done;
  }
  async #write(work: () => Promise<void>): Promise<void> {
    // The city is packed before `work` first waits, so whatever changes later is new again.
    const changes = this.#changes;
    try {
      await work();
      this.#written = changes;
      this.savedAt = new Date();
      this.problem = null;
    } catch (error) {
      this.problem = reason(error) ?? "The browser stopped the save.";
    }
  }
  /** Gives the player a copy. Without a folder that is how a city is saved. */
  download() {
    try {
      download(this.city);
    } catch (error) {
      this.problem = reason(error);
      return;
    }
    if (this.#open) return;
    this.problem = null;
    this.#written = this.#changes;
    this.savedAt = new Date();
  }

  /** Stops, saves and lets go of the file. False if something isn't saved: then the city stays open. */
  async close(anyway: boolean): Promise<boolean> {
    this.run(0);
    await this.save();
    return this.#next(async () => {
      if (this.isDirty && !anyway) return false;
      cancelAnimationFrame(this.#frame);
      clearInterval(this.#timer);
      const open = this.#open;
      this.#open = null;
      await open?.close();
      return true;
    });
  }
}
