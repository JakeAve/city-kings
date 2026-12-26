// Single sounds. Each starts at `t`, begins and ends in silence, and clears itself away.
import type { Desk } from "./desk";

/** Seconds, and how loud at its loudest. */
type Shape = { peak: number; attack?: number; hold?: number; decay: number };
type Slide = { from: number; to?: number; slide?: number };

/** Plays `sources` through `path` with one swell. `also` is anything else to clear away after. */
function play(
  { ctx, random }: Desk,
  out: AudioNode,
  t: number,
  { peak, attack = 0.004, hold = 0, decay }: Shape,
  sources: AudioScheduledSourceNode[],
  path: AudioNode[] = [],
  also: AudioNode[] = [],
) {
  const swell = new GainNode(ctx, { gain: 0 });
  const end = t + attack + hold + decay;
  swell.gain.setValueAtTime(0, t);
  swell.gain.linearRampToValueAtTime(peak, t + attack);
  swell.gain.setValueAtTime(peak, t + attack + hold);
  // After 7 of these it is 60 dB down, so stopping it there makes no click.
  swell.gain.setTargetAtTime(0, t + attack + hold, decay / 7);
  const line = [...path, swell, out];
  line.slice(1).forEach((node, i) => line[i]!.connect(node));
  for (const source of sources) {
    source.connect(line[0]!);
    start(source, t, end, random());
  }
  sources[0]!.onended = () => {
    for (const node of [...sources, ...path, ...also, swell]) node.disconnect();
  };
}

function start(source: AudioScheduledSourceNode, t: number, end: number, spot: number) {
  if (source instanceof AudioBufferSourceNode) source.start(t, spot * source.buffer!.duration);
  else source.start(t);
  source.stop(end);
}

function glide(param: AudioParam, t: number, { from, to = from, slide = 0.1 }: Slide) {
  param.setValueAtTime(from, t);
  if (to !== from) param.exponentialRampToValueAtTime(to, t + slide);
}

function tone(
  desk: Desk,
  out: AudioNode,
  t: number,
  o: Shape & Slide & { type?: OscillatorType; soften?: number },
) {
  const osc = new OscillatorNode(desk.ctx, { type: o.type ?? "sine" });
  glide(osc.frequency, t, o);
  const path = o.soften ? [new BiquadFilterNode(desk.ctx, { frequency: o.soften, Q: 0 })] : [];
  play(desk, out, t, o, [osc], path);
}

function hiss(
  desk: Desk,
  out: AudioNode,
  t: number,
  o: Shape & Slide & { filter: BiquadFilterType; q?: number },
) {
  const source = new AudioBufferSourceNode(desk.ctx, { buffer: desk.white, loop: true });
  const filter = new BiquadFilterNode(desk.ctx, { type: o.filter, Q: o.q ?? 0.7 });
  glide(filter.frequency, t, o);
  play(desk, out, t, o, [source], [filter]);
}

export const pitch = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** A soft electric piano: a tone bent by another, bright when struck, then mellow. */
export function keys(
  desk: Desk,
  out: AudioNode,
  t: number,
  midi: number,
  length: number,
  peak: number,
) {
  const { ctx } = desk;
  const frequency = pitch(midi);
  const body = new OscillatorNode(ctx, { frequency });
  const hammer = new OscillatorNode(ctx, { frequency, detune: 3 });
  const bend = new GainNode(ctx);
  const bright = frequency * (0.5 + peak * 3);
  bend.gain.setValueAtTime(bright, t);
  bend.gain.setTargetAtTime(bright * 0.2, t, 0.25);
  hammer.connect(bend).connect(body.frequency);
  const decay = 0.8 + length * 2;
  start(hammer, t, t + decay, 0);
  play(desk, out, t, { peak, attack: 0.006, decay }, [body], [], [hammer, bend]);
  tone(desk, out, t, { from: frequency * 7, peak: peak * 0.05, decay: 0.25 });
}

export function bass(
  desk: Desk,
  out: AudioNode,
  t: number,
  midi: number,
  length: number,
  peak: number,
) {
  const from = pitch(midi);
  const shape = { attack: 0.015, hold: length * 0.5, decay: length * 0.6 + 0.15 };
  tone(desk, out, t, { from, peak, ...shape });
  tone(desk, out, t, { type: "triangle", from, peak: peak * 0.5, soften: 500, ...shape });
}

export function brush(desk: Desk, out: AudioNode, t: number, length: number, peak: number) {
  hiss(desk, out, t, {
    filter: "bandpass",
    from: 3800,
    to: 2600,
    slide: length,
    q: 0.5,
    peak,
    attack: length * 0.3,
    decay: length,
  });
}

/** Far off, so quiet, dull and with an echo: `out` should have one. */
export function trainHorn(desk: Desk, out: AudioNode, t: number) {
  const blow = (at: number, hold: number) => {
    for (const midi of [63, 66, 70, 75])
      tone(desk, out, at, {
        type: "sawtooth",
        from: pitch(midi) * 0.985,
        to: pitch(midi),
        soften: 900,
        peak: 0.018,
        attack: 0.12,
        hold,
        decay: 0.5,
      });
  };
  blow(t, 0.9);
  blow(t + 1.7, 0.3);
  blow(t + 2.5, 1.5);
}

export function foghorn(desk: Desk, out: AudioNode, t: number) {
  for (const from of [87, 87.6, 130.5])
    tone(desk, out, t, {
      type: "sawtooth",
      from,
      to: from * 0.97,
      slide: 2.4,
      soften: 420,
      peak: 0.045,
      attack: 0.3,
      hold: 1.5,
      decay: 1,
    });
}

type Voice = {
  /** Seconds before the same sound may start again, so a long drag or a burst of news isn't a racket. */
  gap: number;
  play(desk: Desk, out: AudioNode, t: number): void;
};

/** A little higher or lower each time, so a row of the same sound isn't a machine. */
const about = (desk: Desk, n: number) => n * (0.95 + desk.random() * 0.1);

export const EFFECTS = {
  click: {
    gap: 0.04,
    play(desk, out, t) {
      tone(desk, out, t, { from: 1500, to: 800, slide: 0.03, peak: 0.22, decay: 0.07 });
      hiss(desk, out, t, {
        filter: "bandpass",
        from: 3000,
        peak: 0.12,
        attack: 0.001,
        decay: 0.03,
      });
    },
  },
  /** Two taps of a hammer. */
  build: {
    gap: 0.08,
    play(desk, out, t) {
      for (const [after, from] of [
        [0, 330],
        [0.1, 415],
      ] as const) {
        const at = t + after;
        const high = about(desk, from);
        tone(desk, out, at, {
          type: "triangle",
          from: high,
          to: high * 0.6,
          peak: 0.4,
          decay: 0.16,
        });
        hiss(desk, out, at, {
          filter: "bandpass",
          from: 1900,
          peak: 0.35,
          attack: 0.001,
          decay: 0.07,
        });
      }
    },
  },
  /** Two soft wooden notes, going up. */
  zone: {
    gap: 0.08,
    play(desk, out, t) {
      for (const [after, midi] of [
        [0, 67],
        [0.07, 74],
      ] as const) {
        tone(desk, out, t + after, { from: pitch(midi), peak: 0.25, decay: 0.4 });
        tone(desk, out, t + after, { from: pitch(midi) * 4, peak: 0.05, decay: 0.1 });
      }
    },
  },
  bulldoze: {
    gap: 0.12,
    play(desk, out, t) {
      hiss(desk, out, t, {
        filter: "lowpass",
        from: about(desk, 1600),
        to: 180,
        slide: 0.4,
        peak: 0.5,
        attack: 0.01,
        decay: 0.55,
      });
      tone(desk, out, t, { from: 120, to: 45, slide: 0.25, peak: 0.4, decay: 0.4 });
      for (const after of [0.08, 0.15, 0.27])
        hiss(desk, out, t + after, {
          filter: "bandpass",
          from: about(desk, 1100),
          peak: 0.3,
          attack: 0.002,
          decay: 0.07,
        });
    },
  },
  /** A dull "no", not a buzzer. */
  refuse: {
    gap: 0.25,
    play(desk, out, t) {
      for (const [after, midi] of [
        [0, 55],
        [0.12, 51],
      ] as const)
        tone(desk, out, t + after, {
          type: "triangle",
          from: pitch(midi),
          soften: 900,
          peak: 0.26,
          hold: 0.03,
          decay: 0.22,
        });
    },
  },
  money: {
    gap: 0.4,
    play(desk, out, t) {
      for (const [after, midi] of [
        [0, 83],
        [0.08, 88],
      ] as const) {
        tone(desk, out, t + after, { from: pitch(midi), peak: 0.16, decay: 0.6 });
        tone(desk, out, t + after, { from: pitch(midi) * 2.76, peak: 0.05, decay: 0.25 });
      }
    },
  },
  /** A town siren that winds up and down twice. */
  alarm: {
    gap: 4,
    play(desk, out, t) {
      const { ctx } = desk;
      const sirens = [0, 9].map((detune) => {
        const siren = new OscillatorNode(ctx, { type: "sawtooth", detune });
        siren.frequency.setValueAtTime(260, t);
        for (const [after, to] of [
          [0.7, 620],
          [1.4, 380],
          [2.1, 620],
          [3.2, 240],
        ] as const)
          siren.frequency.exponentialRampToValueAtTime(to, t + after);
        return siren;
      });
      const soften = new BiquadFilterNode(ctx, { frequency: 1100, Q: 0 });
      play(desk, out, t, { peak: 0.14, attack: 0.25, hold: 2, decay: 1.2 }, sirens, [soften]);
    },
  },
  explosion: {
    gap: 0.3,
    play(desk, out, t) {
      hiss(desk, out, t, {
        filter: "lowpass",
        from: about(desk, 2800),
        to: 90,
        slide: 1,
        peak: 0.5,
        attack: 0.006,
        decay: 2,
      });
      tone(desk, out, t, { from: 130, to: 32, slide: 0.5, peak: 0.35, decay: 1.1 });
    },
  },
  /** Good news: three notes up. */
  good: {
    gap: 1,
    play(desk, out, t) {
      [72, 76, 79].forEach((midi, i) => keys(desk, out, t + i * 0.11, midi, 0.4 + i * 0.2, 0.13));
    },
  },
  /** News to look at: two notes down. */
  warn: {
    gap: 1,
    play(desk, out, t) {
      keys(desk, out, t, 70, 0.4, 0.15);
      keys(desk, out, t + 0.2, 64, 0.7, 0.15);
    },
  },
} satisfies Record<string, Voice>;
export type Effect = keyof typeof EFFECTS;
