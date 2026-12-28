import {
  act,
  type Action,
  type BudgetLine,
  type City,
  type Explain,
  explain,
  heldBack,
  layer,
  LAYER_NAMES,
  type LayerName,
  opened,
  pack,
  type Part,
  type Quote,
  quote,
  report,
  type Report,
  type Side,
  sites,
  step,
  type Thing,
  unpack,
} from "../sim";
import type { Reason } from "./words";

// The one real city, its clock, and every call to the engine. It runs in a worker (`worker.ts`), so that the page stays
// smooth while a week is counted. It only gets and sends plain messages, so the tests run it without a worker.

/** How long weeks may go on before messages are read. One week is always done, however long it takes. */
const TURN = 12;
/** The numbers of a big city take a while to add up. So a city that can't keep up shows them this often. */
const SHOW_EVERY = 500;
/**
 * Numbers that take long would keep the player's next action waiting. So after an action weeks and numbers wait as long as
 * the last numbers took, but never longer than this.
 */
const MOST_QUIET = 1000;
/** For each moment that takes, at least so many go to weeks first, at any speed. */
const WEEKS_FIRST = 3;
/** A city that can't keep up runs as fast as it goes, and never owes more weeks than this for later. */
const MOST_OWED = 8;

const TILES = [
  "ground",
  "use",
  "kind",
  "level",
  "heritage",
  "office",
  "track",
  "powerLine",
  "bus",
  "stops",
] as const;
const REST = [
  "name",
  "width",
  "height",
  "week",
  "funds",
  "rules",
  "taxes",
  "fare",
  "prices",
  "buildings",
  "ferries",
] as const;
/** What the page knows of a city: what the map draws, and the player's own choices. */
export type Shown = Pick<City, (typeof TILES)[number] | (typeof REST)[number]>;
const shownOf = (city: City) =>
  Object.fromEntries([...TILES, ...REST].map((name) => [name, city[name]])) as unknown as Shown;

/** A question that stays: it is answered at once, and again whenever the numbers are new. */
export type Look =
  | { see: "tile"; tile: number }
  | { see: "layer"; name: LayerName }
  | { see: "waits"; reason: Reason }
  | { see: "opened"; side: Side; line: BudgetLine }
  | { see: "quote"; action: Action };
export interface Seen {
  tile: Explain;
  layer: Float32Array;
  waits: Float32Array;
  opened: Thing[];
  quote: Quote;
}
/** `mark` says which question of this place on the page it answers, because the next may have been asked since. */
export interface Answer {
  id: number;
  mark: number;
  seen: Seen[keyof Seen];
}
function answerTo(city: City, look: Look): Seen[keyof Seen] {
  switch (look.see) {
    case "tile":
      return explain(city, look.tile);
    case "layer":
      return layer(city, look.name);
    case "waits":
      return heldBack(city, look.reason);
    case "opened":
      return opened(city, look.side, look.line);
    case "quote":
      return quote(city, look.action);
  }
}

/** Everything that adds up the whole city. */
export interface Numbers {
  report: Report;
  /** What stands on airports, seaports and farms. */
  parts: Part[];
  answers: Answer[];
}
export interface Packed {
  text: string;
  /** How many changes are in it: see `passed`. */
  changes: number;
}

/** Each with an `id` gets one reply. */
export type Asked =
  | { do: "open"; text: string }
  | { do: "act"; action: Action }
  /** The city as a file, or null if it has had only so many changes and so is known. */
  | { do: "pack"; known: number };
export type ToHost =
  | (Asked & { id: number })
  | { do: "look"; id: number; mark: number; look: Look | null }
  | { do: "run"; speed: number }
  | { do: "pass"; weeks: number }
  /** Nobody sees the page, so time stands still. */
  | { do: "sleep"; on: boolean }
  /** The page has drawn the last numbers, and has time for new ones. */
  | { do: "drawn" };
export type FromHost =
  | { is: "reply"; id: number; value: unknown }
  | { is: "failed"; id: number; why: string }
  /** Without `numbers` only the map is new. */
  | { is: "shown"; city: Shown; numbers?: Numbers }
  | { is: "answer"; answer: Answer }
  /** Weeks still to go, and how many changes the city has had. */
  | { is: "passed"; owed: number; changes: number }
  | { is: "stopped"; why: string };

const wordsOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class Host {
  #post: (message: FromHost) => void;
  #city: City | null = null;
  #changes = 0;

  #speed = 0;
  #owed = 0;
  #last = 0;
  #isAsleep = false;
  #timer: ReturnType<typeof setTimeout> | undefined;

  /** Something has changed that the last numbers don't say, and when the page may get new ones. */
  #isOld = false;
  #showAt = 0;
  #isDrawn = true;
  /** When the page last got the map, how long the last numbers took, and until when an action keeps all else waiting. */
  #mapAt = 0;
  #took = 0;
  #quietUntil = 0;
  #looks = new Map<number, { mark: number; look: Look; isNew: boolean }>();

  constructor(post: (message: FromHost) => void) {
    this.#post = post;
  }

  receive(message: ToHost) {
    switch (message.do) {
      case "open":
      case "act":
      case "pack":
        this.#reply(message);
        break;
      case "look": {
        const { id, mark, look } = message;
        if (look) this.#looks.set(id, { mark, look, isNew: true });
        else this.#looks.delete(id);
        break;
      }
      case "run":
        this.#speed = message.speed;
        this.#owed = 0;
        this.#last = performance.now();
        this.#tellPassed();
        break;
      case "pass":
        this.#owed += message.weeks;
        break;
      case "sleep":
        this.#isAsleep = message.on;
        this.#last = performance.now();
        break;
      case "drawn":
        this.#isDrawn = true;
    }
    this.#workIn(0);
  }

  #reply(message: Asked & { id: number }) {
    const { id } = message;
    try {
      this.#post({ is: "reply", id, value: this.#valueOf(message) });
    } catch (error) {
      this.#post({ is: "failed", id, why: wordsOf(error) });
    }
  }
  #valueOf(message: Asked): unknown {
    if (message.do === "open") {
      this.#city = unpack(message.text);
      this.#show();
      return LAYER_NAMES;
    }
    const city = this.#city!;
    if (message.do === "pack") {
      const changes = this.#changes;
      return changes === message.known ? null : ({ text: pack(city), changes } satisfies Packed);
    }
    const answer = act(city, message.action);
    if (answer.ok) {
      this.#changes++;
      this.#isOld = true;
      this.#showAt = 0;
      this.#quietUntil = performance.now() + Math.min(MOST_QUIET, this.#took);
      // The player sees at once what was built. The numbers of a big city follow.
      this.#tellPassed();
      this.#showMap();
    }
    return answer;
  }
  #showMap() {
    this.#post({ is: "shown", city: shownOf(this.#city!) });
    this.#mapAt = performance.now();
  }
  #tellPassed() {
    this.#post({ is: "passed", owed: this.#owed, changes: this.#changes });
  }

  #workIn(ms: number) {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#work(), ms);
  }
  /** Does one thing, so that no message waits longer than that. */
  #work() {
    if (!this.#city) return;
    const now = performance.now();
    if (this.#speed && !this.#isAsleep) {
      const passed = ((now - this.#last) / 1000) * this.#speed;
      this.#owed = Math.min(this.#owed + passed, Math.max(this.#owed, MOST_OWED));
    }
    this.#last = now;
    const look = [...this.#looks].find(([, { isNew }]) => isNew);
    const isQuiet = now < this.#quietUntil;
    const isRunning = !this.#isAsleep && this.#owed >= 1 && !isQuiet;
    const mayShow = !isQuiet && (now >= this.#showAt || (!this.#speed && !isRunning));
    try {
      if (look) {
        this.#post({ is: "answer", answer: this.#answer(look[0]) });
      } else if (this.#isOld && this.#isDrawn && mayShow) this.#show();
      else if (isRunning) this.#passWeeks(now + TURN);
      else return this.#rest(now);
    } catch (error) {
      this.#speed = this.#owed = 0;
      this.#isOld = false;
      this.#tellPassed();
      this.#post({ is: "stopped", why: wordsOf(error) });
    }
    this.#workIn(0);
  }
  /** Until the next week, or until old numbers may be shown. `drawn` and every other message wake it earlier. */
  #rest(now: number) {
    if (now < this.#quietUntil) return this.#workIn(this.#quietUntil - now);
    if (this.#isAsleep) return;
    const waits: number[] = [];
    if (this.#isOld && this.#isDrawn) waits.push(this.#showAt - now);
    if (this.#speed) waits.push(((1 - this.#owed) / this.#speed) * 1000);
    if (waits.length) this.#workIn(Math.max(0, Math.min(...waits)));
  }

  #passWeeks(end: number) {
    do {
      step(this.#city!);
      this.#owed--;
      this.#changes++;
      this.#isOld = true;
    } while (this.#owed >= 1 && performance.now() < end);
    this.#tellPassed();
    // The date and the buildings go on while the numbers of a big city are still old.
    if (performance.now() >= this.#mapAt + SHOW_EVERY) this.#showMap();
  }

  #answer(id: number): Answer {
    const asked = this.#looks.get(id)!;
    // Before the answer, because one that throws would be asked for ever.
    asked.isNew = false;
    const { mark, look } = asked;
    return { id, mark, seen: answerTo(this.#city!, look) };
  }
  #show() {
    const city = this.#city!;
    const start = performance.now();
    this.#isOld = false;
    const numbers: Numbers = {
      report: report(city),
      parts: sites(city).flatMap(({ parts }) => parts),
      answers: [...this.#looks.keys()].map((id) => this.#answer(id)),
    };
    this.#post({ is: "shown", city: shownOf(city), numbers });
    this.#isDrawn = false;
    const shown = (this.#mapAt = performance.now());
    this.#took = shown - start;
    const isBehind = this.#owed >= 1;
    this.#showAt = shown + Math.max(isBehind ? SHOW_EVERY : 0, this.#took * WEEKS_FIRST);
  }
}
