const WAIT = 1000;
/** The most often a running city saves, because at full speed a month goes by in under half a second. */
const WAIT_AGED = 5000;

/** Saves soon after a change, one save at a time. */
export class Autosave {
  /** About what the player did: "saving" from the first change on. Time passing doesn't count as unsaved. */
  state = $state.raw<"saved" | "saving" | "failed">("saved");
  /** Why the last save failed. */
  error = $state.raw<unknown>(null);

  #write: () => Promise<void>;
  #changed = false;
  /** Whether time has passed since the last save began. */
  #aged = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #agedTimer: ReturnType<typeof setTimeout> | undefined;
  #running: Promise<void> | null = null;

  constructor(write: () => Promise<void>) {
    this.#write = write;
  }

  /** Call this after every change to the city. */
  changed() {
    this.#changed = true;
    if (this.state === "saved") this.state = "saving";
    this.#timer ??= setTimeout(() => this.now(), WAIT);
  }

  /** Call this when time has passed in the city and nothing else has changed. */
  aged() {
    this.#aged = true;
    this.#agedTimer ??= setTimeout(() => this.now(), WAIT_AGED);
  }

  /** Drops what isn't saved, for when its city is closed. */
  forget() {
    clearTimeout(this.#timer);
    clearTimeout(this.#agedTimer);
    this.#timer = this.#agedTimer = undefined;
    this.#changed = this.#aged = false;
    this.state = "saved";
    this.error = null;
  }

  /** Saves without waiting. Done when everything is saved, or a save has failed. */
  now(): Promise<void> {
    clearTimeout(this.#timer);
    clearTimeout(this.#agedTimer);
    this.#timer = this.#agedTimer = undefined;
    this.#running ??= this.#run().finally(() => (this.#running = null));
    return this.#running;
  }

  async #run() {
    // Time that passes during a save waits for the next one, or a running city would never stop saving.
    for (let aged = this.#aged; this.#changed || aged; aged = false) {
      this.#changed = this.#aged = false;
      try {
        await this.#write();
      } catch (error) {
        // Still unsaved. The next change tries again, and so can the player.
        this.#changed = true;
        this.error = error;
        this.state = "failed";
        return;
      }
    }
    this.state = "saved";
  }
}
