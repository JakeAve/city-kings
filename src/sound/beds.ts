// The quiet sounds that never stop. All of them always run, and the scene only turns them up and down.
import { type Desk, withEcho } from "./desk";
import type { AmbienceScene } from "./scene";
import { foghorn, trainHorn } from "./voices";

/** Seconds to get most of the way to a new level. */
const FADE = 0.8;
/** Seconds between horns: at least the first, at most both added together. */
const HORN_WAIT = [35, 60] as const;
const FIRST_HORN_WAIT = [4, 12] as const;

type BedName = "hum" | "traffic" | "works" | "river" | "crickets" | "rumble";

/** How loud each bed is in a scene, from 0 to 1. */
function levels(scene: AmbienceScene): Record<BedName, number> {
  const night = { day: 0, dusk: 0.35, night: 1 }[scene.time];
  const { city, disaster } = scene;
  return {
    hum: city * (1 - night * 0.4),
    traffic: scene.traffic * (1 - night * 0.4),
    works: scene.works,
    river: scene.water,
    crickets: night * (1 - city * 0.8) * (1 - scene.water * 0.5) * (1 - disaster),
    rumble: disaster,
  };
}

/** Call the answer a few times a second. Null quiets everything. */
export function createBeds(desk: Desk): (scene: AmbienceScene | null) => void {
  const { ctx } = desk;
  const far = withEcho(desk, desk.effects, 0.5);

  const bed = (buffer: AudioBuffer, peak: number, ...filters: BiquadFilterOptions[]) => {
    const source = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    const swing = new GainNode(ctx, { gain: peak });
    const level = new GainNode(ctx, { gain: 0 });
    let last: AudioNode = source;
    for (const options of filters) last = last.connect(new BiquadFilterNode(ctx, options));
    last.connect(swing).connect(level).connect(desk.effects);
    source.start(0, desk.random() * buffer.duration);
    return { level: level.gain, swing: swing.gain, peak, now: 0 };
  };
  /** Makes a bed louder and softer by a share of itself, `rate` times a second. */
  const sway = (each: { swing: AudioParam; peak: number }, rate: number, share: number) => {
    const wave = new OscillatorNode(ctx, { frequency: rate });
    wave.connect(new GainNode(ctx, { gain: share * each.peak })).connect(each.swing);
    wave.start();
  };

  const { brown, white } = desk;
  const beds = {
    hum: bed(
      brown,
      0.045,
      { type: "lowpass", frequency: 260 },
      { type: "highpass", frequency: 60 },
    ),
    traffic: bed(brown, 0.05, { type: "bandpass", frequency: 480, Q: 0.6 }),
    works: bed(brown, 0.045, { type: "bandpass", frequency: 150, Q: 1.5 }),
    river: bed(
      white,
      0.036,
      { type: "bandpass", frequency: 750, Q: 0.4 },
      { type: "lowpass", frequency: 2200 },
    ),
    crickets: bed(crickets(desk), 0.026),
    rumble: bed(brown, 0.1, { type: "lowpass", frequency: 110 }),
  } satisfies Record<BedName, unknown>;
  sway(beds.traffic, 0.11, 0.35);
  sway(beds.traffic, 0.17, 0.25);
  sway(beds.works, 1.3, 0.5);
  sway(beds.river, 0.23, 0.25);
  sway(beds.rumble, 0.4, 0.3);

  const wait = ([least, more]: readonly [number, number]) =>
    ctx.currentTime + least + desk.random() * more;
  let nextTrain = wait(FIRST_HORN_WAIT);
  let nextShip = wait(FIRST_HORN_WAIT);

  return (scene) => {
    const now = ctx.currentTime;
    const wanted = scene && levels(scene);
    for (const name of Object.keys(beds) as BedName[]) {
      const each = beds[name];
      const level = wanted?.[name] ?? 0;
      if (level === each.now || (level && Math.abs(level - each.now) < 0.01)) continue;
      each.now = level;
      each.level.setTargetAtTime(level, now, FADE);
    }
    // Two horns at once would be a muddle, so one that blows also holds the other back a little.
    if (scene?.train && now >= nextTrain) {
      trainHorn(desk, far, now);
      nextTrain = wait(HORN_WAIT);
      nextShip = Math.max(nextShip, now + 8);
    } else if (scene?.seaport && now >= nextShip) {
      foghorn(desk, far, now);
      nextShip = wait(HORN_WAIT);
      nextTrain = Math.max(nextTrain, now + 8);
    }
  };
}

/** Three crickets in a loop, each with its own note and pace, starting and ending in silence. */
function crickets({ ctx }: Desk): AudioBuffer {
  const rate = ctx.sampleRate;
  const seconds = 12;
  const buffer = new AudioBuffer({ length: seconds * rate, sampleRate: rate, numberOfChannels: 2 });
  const insects = [
    { note: 4150, chirps: 17, pulses: 3, left: 0.9, right: 0.4 },
    { note: 4480, chirps: 13, pulses: 4, left: 0.3, right: 0.8 },
    { note: 3890, chirps: 10, pulses: 3, left: 0.4, right: 0.4 },
  ];
  const PULSE = 0.022;
  for (const [channel, side] of (["left", "right"] as const).entries()) {
    const data = buffer.getChannelData(channel);
    for (const insect of insects)
      for (let chirp = 0; chirp < insect.chirps; chirp++)
        for (let pulse = 0; pulse < insect.pulses; pulse++) {
          const from = Math.round(
            ((chirp * seconds) / insect.chirps + 0.1 + pulse * PULSE * 1.6) * rate,
          );
          const length = Math.round(PULSE * rate);
          for (let i = 0; i < length; i++)
            data[from + i]! +=
              insect[side] *
              Math.sin((Math.PI * i) / length) ** 2 *
              Math.sin((2 * Math.PI * insect.note * i) / rate);
        }
  }
  return buffer;
}
