const WAIT = 1000;

/** Saves soon after a change, one save at a time. */
export class Autosave {
  /** "saving" from the first change on, so "saved" is only ever said when it is true. */
  state = $state.raw<"saved" | "saving" | "failed">("saved");
  /** Why the last save failed. */
  error = $state.raw<unknown>(null);

  #write: () => Promise<void>;
  #changed = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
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

  /** Saves without waiting. Done when everything is saved, or a save has failed. */
  now(): Promise<void> {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#running ??= this.#run().finally(() => (this.#running = null));
    return this.#running;
  }

  async #run() {
    while (this.#changed) {
      this.#changed = false;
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
