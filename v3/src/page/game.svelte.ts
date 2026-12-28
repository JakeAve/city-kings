import { untrack } from "svelte";
import {
  type Action,
  type LayerName,
  type Part,
  type Quote,
  type Report,
  useMap,
  WEEKS_A_MONTH,
} from "../sim";
import { addCity, download, type Folder, mayWrite, type OpenCity, reason } from "../save/store";
import type { Answer, Asked, FromHost, Look, Packed, Seen, Shown, ToHost } from "./host";
import { type Join, joinWorker, type Link } from "./link";

export const WEEKS_A_YEAR = WEEKS_A_MONTH * 12;
/** Weeks a second. */
export const SPEEDS = [0, 1, 4, 16, 64];

const SAVE_EVERY = 5_000;
/** The file of a big city is large, and writing it all the time would wear out a disk. So after each save it rests: ms a letter. */
const SAVE_REST = 1 / 1000;
/** More changes than were ever saved: the city is dirty until a save says otherwise. */
const NOTHING = -1;

/** One open city as the page sees it, and saving. The real one is in the host: see `host.ts`. */
export class Game {
  // Each of these is replaced as a whole, never changed. They are there before `start` is done.
  city: Shown = $state.raw(null!);
  now: Report = $state.raw(null!);
  /** What stands on airports, seaports and farms. */
  parts: Part[] = $state.raw([]);
  layers: LayerName[] = [];
  speed = $state(0);
  /** Weeks still to pass, such as after "Grow a year". */
  owed = $state(0);
  file = $state<string | null>(null);
  savedAt = $state.raw<Date | null>(null);
  #changes = $state(0);
  #written = $state(0);
  /** Actions that the host hasn't answered yet. */
  #acting = $state(0);
  /** Whether something isn't in the file yet. A save that is still being written, or that failed, doesn't count. */
  isDirty = $derived(this.#acting > 0 || this.#changes !== this.#written);
  /** Why the last save failed. */
  problem = $state<string | null>(null);
  /** Why no more weeks pass. */
  stopped = $state<string | null>(null);

  #folder: Folder | null;
  #open: OpenCity | null;
  /** Saves and closing wait for each other here, so that only one uses the file. */
  #line: Promise<unknown> = Promise.resolve();
  #timer: ReturnType<typeof setInterval> | undefined;
  /** Until then the city isn't saved by itself. */
  #restUntil = 0;

  #link: Link;
  /** Set when the host is gone, so that nobody waits for it. */
  #lost: string | null = null;
  #ids = 0;
  #waiting = new Map<number, { done: (value: unknown) => void; fail: (error: Error) => void }>();
  #looks = new Map<number, { mark: number; set: (seen: Answer["seen"]) => void }>();

  private constructor(folder: Folder | null, open: OpenCity | null, join: Join) {
    this.#folder = folder;
    this.#open = open;
    this.file = open?.file ?? null;
    this.#link = join(
      (message) => this.#hear(message),
      (why) => this.#lose(why),
    );
  }

  /**
   * Opens the city in this text. If that fails, it throws why, and lets go of the file. Without a folder the player saves by
   * hand, and `isNew` says that they haven't yet.
   */
  static async start(
    text: string,
    folder: Folder | null,
    open: OpenCity | null,
    isNew = false,
    join = joinWorker,
  ): Promise<Game> {
    let game: Game | null = null;
    try {
      game = new Game(folder, open, join);
      game.layers = await game.#ask<LayerName[]>({ do: "open", text });
    } catch (error) {
      if (game) game.#link.end();
      await open?.close();
      throw error;
    }
    if (isNew) game.#written = NOTHING;
    game.#timer = setInterval(() => {
      if (performance.now() >= game.#restUntil) void game.save();
    }, SAVE_EVERY);
    return game;
  }

  // ---- The host

  #send(message: ToHost) {
    if (this.#lost === null) this.#link.post(message);
  }
  #ask<T>(message: Asked): Promise<T> {
    return new Promise<T>((done, fail) => {
      if (this.#lost !== null) return fail(new Error(this.#lost));
      const id = this.#ids++;
      this.#waiting.set(id, { done: done as (value: unknown) => void, fail });
      this.#link.post({ ...message, id });
    });
  }
  #lose(why: string) {
    this.#lost = this.stopped = why;
    this.speed = this.owed = 0;
    for (const { fail } of this.#waiting.values()) fail(new Error(why));
    this.#waiting.clear();
  }
  #hear(message: FromHost) {
    switch (message.is) {
      case "reply":
      case "failed": {
        const waiting = this.#waiting.get(message.id);
        this.#waiting.delete(message.id);
        if (message.is === "reply") waiting?.done(message.value);
        else waiting?.fail(new Error(message.why));
        return;
      }
      case "passed":
        this.owed = message.owed;
        this.#changes = message.changes;
        return;
      case "answer":
        return this.#see(message.answer);
      case "stopped":
        this.speed = 0;
        this.stopped = message.why;
        return;
      case "shown": {
        const { city, numbers } = message;
        // Before anything draws it.
        useMap(city);
        this.city = city;
        if (!numbers) return;
        this.now = numbers.report;
        this.parts = numbers.parts;
        for (const answer of numbers.answers) this.#see(answer);
        requestAnimationFrame(() => this.#send({ do: "drawn" }));
      }
    }
  }
  #see({ id, mark, seen }: Answer) {
    const look = this.#looks.get(id);
    if (look?.mark === mark) look.set(seen);
  }

  /**
   * Asks something for as long as the component is there. `now` is null until it is answered, unless the answer to the
   * question before may stay that long. Call it while a component is made.
   */
  look<See extends Look["see"]>(
    ask: () => Extract<Look, { see: See }> | null,
    mayStay = false,
  ): { readonly now: Seen[See] | null } {
    const id = this.#ids++;
    let now = $state.raw<Seen[See] | null>(null);
    // Much of what a question reads is new with every report. It is a new question only when it says something else.
    const words = $derived(JSON.stringify(ask()));
    $effect(() => {
      const look = words ? untrack(ask) : null;
      if (!look || !mayStay) now = null;
      const mark = this.#ids++;
      this.#looks.set(id, { mark, set: (seen) => (now = seen as Seen[See]) });
      this.#send({ do: "look", id, mark, look });
    });
    $effect(() => () => {
      this.#looks.delete(id);
      this.#send({ do: "look", id, mark: 0, look: null });
    });
    return {
      get now() {
        return now;
      },
    };
  }

  // ---- Time and actions

  run(speed: number) {
    if (this.#lost !== null) return;
    this.speed = speed;
    this.stopped = null;
    this.#send({ do: "run", speed });
  }
  pass(weeks: number) {
    this.#send({ do: "pass", weeks });
  }
  /** Time stands still while nobody sees the page. */
  sleep(on: boolean) {
    this.#send({ do: "sleep", on });
  }
  /** `city` has the action in it when this is done. The numbers follow. */
  async act(action: Action): Promise<Quote> {
    this.#acting++;
    try {
      return await this.#ask<Quote>({ do: "act", action });
    } catch (error) {
      return { ok: false, price: 0, upkeep: 0, why: (error as Error).message };
    } finally {
      this.#acting--;
    }
  }

  // ---- Saving

  /** Writes what is new to the city's file. Done when that is written, or has failed. */
  save(): Promise<void> {
    return this.#next(async () => {
      const open = this.#open;
      if (open) await this.#write((text) => open.save(text), this.#written);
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
      await this.#write(async (text) => {
        this.#open = await addCity(this.#folder!, this.city.name, text);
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
  /** Gives `use` the city as text, unless it has had only the changes that are `known`. */
  async #write(use: (text: string) => Promise<void> | void, known = NOTHING): Promise<void> {
    try {
      const packed = await this.#ask<Packed | null>({ do: "pack", known });
      if (!packed) return;
      this.#changes = Math.max(this.#changes, packed.changes);
      await use(packed.text);
      this.#restUntil = performance.now() + packed.text.length * SAVE_REST;
      // Whatever changed since it was packed is new again.
      this.#written = packed.changes;
      this.savedAt = new Date();
      this.problem = null;
    } catch (error) {
      // The host may have had changes that it couldn't tell.
      this.#written = NOTHING;
      this.problem = reason(error) ?? "The browser stopped the save.";
    }
  }
  /** Gives the player a copy. Without a folder that is how a city is saved. */
  download(): Promise<void> {
    return this.#next(async () => {
      if (!this.#open) return this.#write((text) => download(this.city.name, text));
      try {
        const { text } = await this.#ask<Packed>({ do: "pack", known: NOTHING });
        download(this.city.name, text);
      } catch (error) {
        this.problem = reason(error);
      }
    });
  }

  /** Stops, saves and lets go of the file. False if something isn't saved: then the city stays open. */
  async close(anyway: boolean): Promise<boolean> {
    this.run(0);
    await this.save();
    return this.#next(async () => {
      if (this.isDirty && !anyway) return false;
      clearInterval(this.#timer);
      this.#lost ??= "The city is closed.";
      this.#link.end();
      const open = this.#open;
      this.#open = null;
      await open?.close();
      return true;
    });
  }
}
