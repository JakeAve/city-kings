// Plays sounds into memory and measures them, for `sound.html`. Not part of the game.
import { createBeds } from "./beds";
import { createDesk, type Desk } from "./desk";
import { createBand } from "./music";
import type { AmbienceScene } from "./scene";
import { type Effect, EFFECTS, foghorn, trainHorn } from "./voices";

export const QUIET: AmbienceScene = {
  city: 0,
  traffic: 0,
  works: 0,
  water: 0,
  disaster: 0,
  train: 0,
  seaport: 0,
  time: "day",
};
const FULL: AmbienceScene = { ...QUIET, city: 1, traffic: 1, works: 1, water: 1, disaster: 1 };
const RATE = 44100;

export type Level = {
  name: string;
  peak: number;
  /** As loud as it seems at its loudest 0.4 seconds, in LUFS, and at its quietest after the first 2 seconds. */
  loudest: number;
  quietest: number;
  /** The first and last samples, and the biggest jump from one to the next. Any of them high is a click. */
  first: number;
  last: number;
  jump: number;
  broken: boolean;
};

async function measure(
  name: string,
  seconds: number,
  play: (desk: Desk, ctx: OfflineAudioContext) => void,
): Promise<Level> {
  const ctx = new OfflineAudioContext(2, seconds * RATE, RATE);
  play(createDesk(ctx, 1), ctx);
  const sound = await ctx.startRendering();

  // The two filters that broadcasters use to weigh low and high sounds as ears do.
  const ears = new OfflineAudioContext(2, sound.length, RATE);
  const source = new AudioBufferSourceNode(ears, { buffer: sound });
  source
    .connect(new BiquadFilterNode(ears, { type: "highshelf", frequency: 1500, gain: 4 }))
    .connect(new BiquadFilterNode(ears, { type: "highpass", frequency: 38, Q: -6 }))
    .connect(ears.destination);
  source.start();
  const heard = await ears.startRendering();

  const level = { name, peak: 0, first: 0, last: 0, jump: 0, broken: false };
  const windows: number[] = [];
  const window = 0.4 * RATE;
  for (let c = 0; c < 2; c++) {
    const data = sound.getChannelData(c);
    level.first = Math.max(level.first, Math.abs(data[0]!));
    level.last = Math.max(level.last, Math.abs(data.at(-1)!));
    for (let i = 0; i < data.length; i++) {
      if (!Number.isFinite(data[i])) level.broken = true;
      level.peak = Math.max(level.peak, Math.abs(data[i]!));
      if (i) level.jump = Math.max(level.jump, Math.abs(data[i]! - data[i - 1]!));
    }
    heard.getChannelData(c).forEach((v, i) => {
      const w = Math.floor(i / window);
      windows[w] = (windows[w] ?? 0) + (v * v) / window;
    });
  }
  const lufs = (power: number) => -0.7 + 10 * Math.log10(power + 1e-12);
  const steady = windows.slice(5, Math.floor(sound.length / window));
  return {
    ...level,
    loudest: lufs(Math.max(...windows)),
    quietest: lufs(steady.length ? Math.min(...steady) : 0),
  };
}

/** Everything at full volume. */
export async function measureAll(musicSeconds = 120): Promise<Level[]> {
  const levels: Level[] = [];
  const names = Object.keys(EFFECTS) as Effect[];
  for (const name of names)
    levels.push(await measure(name, 6, (desk) => EFFECTS[name].play(desk, desk.effects, 0.01)));
  levels.push(await measure("train", 8, (desk) => trainHorn(desk, desk.effects, 0.01)));
  levels.push(await measure("foghorn", 6, (desk) => foghorn(desk, desk.effects, 0.01)));

  const parts = {
    city: { city: 1 },
    traffic: { traffic: 1 },
    works: { works: 1 },
    water: { water: 1 },
    crickets: { time: "night" },
    disaster: { disaster: 1 },
    everything: FULL,
  } satisfies Record<string, Partial<AmbienceScene>>;
  for (const [name, part] of Object.entries(parts))
    levels.push(
      await measure(`bed: ${name}`, 12, (desk) => createBeds(desk)({ ...QUIET, ...part })),
    );
  levels.push(
    await measure("beds changing", 12, (desk, ctx) => {
      const beds = createBeds(desk);
      for (let t = 1; t < 10; t++)
        void ctx.suspend(t).then(() => {
          beds(t % 2 ? FULL : null);
          return ctx.resume();
        });
    }),
  );
  levels.push(
    await measure("music", musicSeconds, (desk) => createBand(desk, 1).fill(musicSeconds)),
  );
  levels.push(
    await measure("music stopping", 8, (desk, ctx) => {
      const band = createBand(desk, 1, 16);
      band.fill(8);
      void ctx.suspend(5).then(() => {
        band.stop();
        return ctx.resume();
      });
    }),
  );
  levels.push(
    await measure("all at once", 12, (desk) => {
      createBeds(desk)(FULL);
      createBand(desk, 1, 16).fill(12);
      for (const name of names)
        for (let t = 3; t < 6; t += EFFECTS[name].gap) EFFECTS[name].play(desk, desk.effects, t);
    }),
  );
  return levels;
}
