// All the sound in the game, made in code. Nothing here touches the page, so the page has to call:
//
//   const sound = createSound();                          once
//   sound.unlock()                                        on every pointerdown, pointerup and keydown: browsers allow no sound before
//                                                         one, and for a finger only the pointerup counts
//   sound.hidden(document.hidden)                         on visibilitychange
//   sound.effect("build")                                 when it happens. Too many of one kind are dropped here
//   sound.ambience(sceneAt(city, view, time))             about 4 times a second, and `ambience(null)` when no city is open
//   sound.music(on), sound.set({ effects: 0.5 })          from the settings screen, which reads `sound.settings`
//   sound.close()                                         if the game is ever taken off the page
import { createBeds } from "./beds";
import { createDesk } from "./desk";
import { createBand } from "./music";
import type { AmbienceScene } from "./scene";
import { type Effect, EFFECTS } from "./voices";

export { type AmbienceScene, sceneAt } from "./scene";
export type { Effect } from "./voices";

/** Volumes are 0 to 1, as a slider shows them. `effects` is also the volume of the city's own sounds. */
export type SoundSettings = { effects: number; music: number; musicOn: boolean; muted: boolean };
const DEFAULTS: SoundSettings = { effects: 0.7, music: 0.5, musicOn: true, muted: false };
const KEY = "city-kings/2/sound";

/** Seconds. The music is written this far ahead, and looked at this often. */
const AHEAD = 2.5;
const LOOK = 0.5;
/** Seconds to fade everything before the sound is switched off. */
const HUSH = 0.15;

/** Ears hear a slider's halfway as half only if the real level is well under half. */
export const loudness = (slider: number) => slider ** 2;

export type Sound = ReturnType<typeof createSound>;

export function createSound() {
  let settings = remembered();
  let away = false;
  let live: ReturnType<typeof begin> | null = null;

  function begin() {
    const ctx = new AudioContext();
    const seed = Date.now();
    const desk = createDesk(ctx, seed);
    desk.master.gain.value = 0;
    desk.effects.gain.value = loudness(settings.effects);
    desk.music.gain.value = loudness(settings.music);
    return {
      ctx,
      desk,
      seed,
      beds: createBeds(desk),
      band: null as ReturnType<typeof createBand> | null,
      bar: 0,
      /** When each effect last played. */
      last: {} as Partial<Record<Effect, number>>,
      writing: undefined as ReturnType<typeof setInterval> | undefined,
      sleeping: undefined as ReturnType<typeof setTimeout> | undefined,
    };
  }

  /** Makes what is heard match the settings. */
  function refresh() {
    if (!live) return;
    const { ctx, desk } = live;
    const now = ctx.currentTime;
    const awake = !away && !settings.muted;
    desk.effects.gain.setTargetAtTime(loudness(settings.effects), now, 0.03);
    desk.music.gain.setTargetAtTime(loudness(settings.music), now, 0.03);
    desk.master.gain.setTargetAtTime(awake ? 1 : 0, now, HUSH / 6);

    clearTimeout(live.sleeping);
    // Refused if the browser wants another gesture first. The next `unlock` tries again.
    if (awake) ctx.resume().catch(() => {});
    else live.sleeping = setTimeout(() => ctx.suspend().catch(() => {}), HUSH * 1000);

    const playing = settings.musicOn && settings.music > 0;
    if (playing) live.band ??= createBand(desk, live.seed, live.bar);
    else if (live.band) {
      live.bar = live.band.stop();
      live.band = null;
    }
    clearInterval(live.writing);
    if (playing && awake) {
      const write = () => live?.band?.fill(ctx.currentTime + AHEAD);
      write();
      live.writing = setInterval(write, LOOK * 1000);
    }
  }

  function set(change: Partial<SoundSettings>) {
    settings = valid({ ...settings, ...change });
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // Storage is off or full. The settings still hold until the page closes.
    }
    refresh();
  }

  return {
    get settings(): Readonly<SoundSettings> {
      return settings;
    },
    set,
    music: (on: boolean) => set({ musicOn: on }),
    unlock() {
      if (!live) {
        if (!("AudioContext" in globalThis)) return;
        live = begin();
        refresh();
      } else if (live.ctx.state !== "running" && !away && !settings.muted) refresh();
    },
    hidden(now: boolean) {
      if (away === now) return;
      away = now;
      refresh();
    },
    effect(name: Effect) {
      if (!live || away || settings.muted || !settings.effects) return;
      // While the clock stands still, sounds would pile up and then play all at once.
      if (live.ctx.state !== "running") return;
      const now = live.ctx.currentTime;
      if (now - (live.last[name] ?? -Infinity) < EFFECTS[name].gap) return;
      live.last[name] = now;
      EFFECTS[name].play(live.desk, live.desk.effects, now + 0.005);
    },
    ambience(scene: AmbienceScene | null) {
      // Silence always gets through, or what was heard before a mute would come back with the sound.
      if (!scene || (!away && !settings.muted)) live?.beds(scene);
    },
    close() {
      if (!live) return;
      clearInterval(live.writing);
      clearTimeout(live.sleeping);
      live.ctx.close().catch(() => {});
      live = null;
    },
  };
}

function remembered(): SoundSettings {
  try {
    return valid({ ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") });
  } catch {
    return DEFAULTS;
  }
}

/** A volume that isn't a number would make the browser throw, or play at full blast. */
function valid(s: SoundSettings): SoundSettings {
  const volume = (value: unknown, usual: number) =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : usual;
  return {
    effects: volume(s.effects, DEFAULTS.effects),
    music: volume(s.music, DEFAULTS.music),
    musicOn: s.musicOn !== false,
    muted: s.muted === true,
  };
}
