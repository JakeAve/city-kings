// The mixing desk: every sound goes through it, live or in a test render.

/** Numbers from 0 up to 1, the same ones for the same seed. */
export function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export type Desk = {
  ctx: BaseAudioContext;
  /** Volume knobs. Sounds connect to these. */
  effects: GainNode;
  music: GainNode;
  /** The last knob, for fading everything at once. */
  master: GainNode;
  /** An echo of a wide valley, for making one of the inputs sound far away. */
  echo: AudioBuffer;
  white: AudioBuffer;
  /** Noise with far more low than high in it: rumble, traffic, hum. */
  brown: AudioBuffer;
  random: () => number;
};

const NOISE_SECONDS = 7;
const ECHO_SECONDS = 2.2;
/** Sound below this level passes untouched. Above it bends, and never reaches 1, so nothing can clip. */
const BEND = 0.7;
const CEILING = 0.97;
/** The bending curve covers this many times full level. */
const HEADROOM = 4;

export function createDesk(ctx: BaseAudioContext, seed: number): Desk {
  const desk = {
    ctx,
    effects: new GainNode(ctx),
    music: new GainNode(ctx),
    master: new GainNode(ctx),
    random: random(seed),
    ...noises(ctx, random(1)),
  };
  const points = 4097;
  const curve = Float32Array.from({ length: points }, (_, i) => {
    const level = ((i / (points - 1)) * 2 - 1) * HEADROOM;
    const over = Math.max(0, Math.abs(level) - BEND);
    const room = CEILING - BEND;
    return Math.sign(level) * (Math.min(Math.abs(level), BEND) + room * Math.tanh(over / room));
  });
  const sum = new GainNode(ctx, { gain: 1 / HEADROOM });
  desk.effects.connect(sum);
  desk.music.connect(sum);
  sum.connect(new WaveShaperNode(ctx, { curve })).connect(desk.master).connect(ctx.destination);
  return desk;
}

function noises(ctx: BaseAudioContext, next: () => number) {
  const rate = ctx.sampleRate;
  const buffer = (seconds: number, channels: number, fill: (data: Float32Array) => void) => {
    const made = new AudioBuffer({
      length: Math.round(seconds * rate),
      sampleRate: rate,
      numberOfChannels: channels,
    });
    for (let c = 0; c < channels; c++) fill(made.getChannelData(c));
    return made;
  };
  const hiss = (data: Float32Array) => {
    for (let i = 0; i < data.length; i++) data[i] = next() * 2 - 1;
  };
  return {
    white: buffer(NOISE_SECONDS, 1, hiss),
    brown: buffer(NOISE_SECONDS, 1, (data) => {
      const raw = new Float32Array(data.length);
      hiss(raw);
      let level = 0;
      // Twice around, so the end meets the beginning and the loop has no seam.
      for (let round = 0; round < 2; round++)
        for (let i = 0; i < raw.length; i++) {
          level = level * 0.985 + raw[i]! * 0.15;
          data[i] = level;
        }
    }),
    echo: buffer(ECHO_SECONDS, 2, (data) => {
      let soft = 0;
      for (let i = 0; i < data.length; i++) {
        soft += (next() * 2 - 1 - soft) * 0.25;
        data[i] = soft * (1 - i / data.length) ** 3;
      }
    }),
  };
}

/** Somewhere to connect a sound that should come with an echo. */
export function withEcho(desk: Desk, out: AudioNode, amount: number): GainNode {
  const input = new GainNode(desk.ctx);
  input.connect(out);
  input
    .connect(new ConvolverNode(desk.ctx, { buffer: desk.echo }))
    .connect(new GainNode(desk.ctx, { gain: amount }))
    .connect(out);
  return input;
}
