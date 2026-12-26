/** How soon everything new is saved, and how often a running city saves. */
const WAIT = 500;

/** Saves one city soon after a change, one save at a time. */
export class Autosave {
  /**
   * "saving" from the player's first change on, and when saves can't keep up with a running city. "saved" can still be
   * up to about `WAIT` of passing time behind.
   */
  state = $state.raw<"saved" | "saving" | "failed">("saved");
  /** Why the last save failed. */
  error = $state.raw<unknown>(null);

  #write: () => Promise<void>;
  #changed = false;
  /** Whether time has passed since the last save began. */
  #aged = false;
  /** Whether the next save was due before the one being written was done. */
  #late = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #running: Promise<void> | null = null;

  constructor(write: () => Promise<void>) {
    this.#write = write;
  }

  /** Call this after every change to the city. */
  changed() {
    this.#mustSave();
    this.#soon();
  }

  /** Call this when time has passed in the city and nothing else has changed. */
  aged() {
    this.#aged = true;
    this.#soon();
  }

  #mustSave() {
    this.#changed = true;
    if (this.state === "saved") this.state = "saving";
  }
  #soon() {
    this.#timer ??= setTimeout(() => this.#due(), WAIT);
  }
  #due() {
    this.#timer = undefined;
    if (!this.#running) return void this.now();
    // It gets a save of its own. Making this one go on would keep whoever waits for it waiting as long as time passes.
    this.#late = true;
    if (this.state === "saved") this.state = "saving";
  }
  #stopTimer() {
    clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  /** Drops what isn't saved, for when its city is closed. Done when nothing is being written any more. */
  async forget() {
    this.#stopTimer();
    this.#changed = this.#aged = this.#late = false;
    await this.#running;
  }

  /** Saves without waiting. Done when everything is saved, or a save has failed. */
  now(): Promise<void> {
    this.#stopTimer();
    // The save being written began before this time passed.
    if (this.#running && this.#aged) this.#mustSave();
    this.#running ??= this.#run().finally(() => {
      this.#running = null;
      if (this.#late) void this.now();
    });
    return this.#running;
  }

  async #run() {
    // Time that passes during a save waits for the next one, or a running city would never stop saving.
    for (let aged = this.#aged; this.#changed || aged; aged = false) {
      this.#changed = this.#aged = this.#late = false;
      try {
        await this.#write();
      } catch (error) {
        // Still unsaved. The next change tries again, and so can the player.
        this.#changed = true;
        this.#late = false;
        this.error = error;
        this.state = "failed";
        return;
      }
    }
    this.state = this.#late ? "saving" : "saved";
  }
}
