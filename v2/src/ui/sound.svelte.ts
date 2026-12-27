import { type AmbienceScene, createSound, type Effect, type SoundSettings } from "../sound";

const made = createSound();
let settings = $state.raw<Readonly<SoundSettings>>(made.settings);

/** The one sound of the page. What `createSound` makes, with settings that a template can follow. */
export const sound = {
  unlock: () => made.unlock(),
  hidden: (now: boolean) => made.hidden(now),
  effect: (name: Effect) => made.effect(name),
  ambience: (scene: AmbienceScene | null) => made.ambience(scene),
  get settings() {
    return settings;
  },
  set(change: Partial<SoundSettings>) {
    made.set(change);
    settings = made.settings;
  },
};
