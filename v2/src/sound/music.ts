// Slow music that writes itself: electric piano, bass and brushes. `bar` decides the notes, and `createBand` plays them.
import { type Desk, random, withEcho } from "./desk";
import { bass, brush, keys } from "./voices";

const BEATS = 4;
const BEAT_SECONDS = 60 / 64;
export const BAR_SECONDS = BEATS * BEAT_SECONDS;
/** Bars that share a tune, a chord order and a set of players. */
export const PHRASE = 8;
/** An off beat comes this far into its beat: a lazy swing. */
const SWING = 0.62;

export type Note = {
  part: "chords" | "tune" | "bass" | "brush";
  /** Beats from the start of the bar, and how many it lasts. */
  at: number;
  length: number;
  midi: number;
  /** 0 to 1. */
  force: number;
};

/** Written in C and moved to the key of the moment. The first note is the bass's. */
const CHORDS = {
  C: [36, 52, 55, 59, 62],
  Dm: [38, 53, 57, 60, 64],
  Em: [40, 50, 55, 59, 62],
  F: [41, 52, 55, 57, 60],
  G: [43, 53, 57, 60, 64],
  Am: [45, 52, 55, 60, 62],
  Bb: [46, 50, 53, 57, 60],
} as const;
type Chord = keyof typeof CHORDS;
const ORDERS: Chord[][] = [
  ["C", "Am", "F", "G", "Em", "Am", "Dm", "G"],
  ["F", "Em", "Dm", "C", "F", "Em", "Bb", "G"],
  ["Am", "F", "C", "Em", "F", "Dm", "Bb", "Bb"],
  ["Dm", "G", "Em", "Am", "Dm", "F", "C", "C"],
  ["C", "Bb", "F", "C", "Am", "Em", "F", "G"],
];
/** Steps up or down from C, one for each few phrases. All near neighbors, so the change is gentle. */
const KEYS = [0, -4, 3, -2, 5];
const PHRASES_IN_KEY = 3;
/** The five notes that sound well over every chord here. */
const TUNE_NOTES = [67, 69, 72, 74, 76, 79, 81];
/** Where a tune's notes may fall, in beats, over two bars. */
const RHYTHMS = [
  [1, 1.5, 2, 4, 5.5],
  [0, 1.5, 2.5, 3, 5],
  [2, 3, 3.5, 4.5, 6],
  [0.5, 1, 3, 4],
  [1, 2.5, 4, 4.5, 5],
];
/** Who plays in each phrase, over and over. The thin ones give the ear a rest. */
const PLAYERS = [
  { bass: false, brush: false, tune: false },
  { bass: true, brush: false, tune: true },
  { bass: true, brush: true, tune: true },
  { bass: true, brush: true, tune: false },
  { bass: true, brush: true, tune: true },
  { bass: false, brush: false, tune: true },
  { bass: true, brush: true, tune: false },
];

/** The notes of bar `n`. The same seed always gives the same music. */
export function bar(n: number, seed: number): Note[] {
  const phrase = Math.floor(n / PHRASE);
  const place = n % PHRASE;
  const forPhrase = random(seed + phrase * 7919);
  const forBar = random(seed + 104729 + n * 6151);
  const pick = <T>(list: readonly T[], next: () => number) =>
    list[Math.floor(next() * list.length)]!;

  const key = KEYS[Math.floor(phrase / PHRASES_IN_KEY) % KEYS.length]!;
  const players = PLAYERS[phrase % PLAYERS.length]!;
  const [root, ...chord] = CHORDS[pick(ORDERS, forPhrase)[place]!];
  const notes: Note[] = [];
  const add = (part: Note["part"], at: number, length: number, midi: number, force: number) => {
    const beat = Math.floor(at);
    const swung = at - beat === 0.5 ? beat + SWING : at;
    notes.push({ part, at: swung, length, midi: midi + key, force });
  };

  // The chord, rolled slightly from the bottom, and sometimes a lighter answer later in the bar.
  chord.forEach((midi, i) => add("chords", i * 0.03, 3.4, midi, 0.55 + forBar() * 0.15));
  const answer = forBar();
  if (answer < 0.6)
    for (const midi of chord.slice(1))
      add("chords", answer < 0.3 ? 2.5 : 3, 1, midi, 0.25 + forBar() * 0.12);

  if (players.bass) {
    add("bass", 0, 1.8, root, 0.8);
    if (forBar() < 0.65) add("bass", 2.5, 1, root + (forBar() < 0.6 ? 7 : 12), 0.55);
  }

  if (players.brush)
    for (let beat = 0; beat < BEATS; beat++) {
      add("brush", beat, beat % 2 ? 0.5 : 0.9, 0, beat % 2 ? 0.8 : 0.4);
      if (forBar() < 0.4) add("brush", beat + 0.5, 0.15, 0, 0.3);
    }

  // One tune of two bars, played three times in a phrase, a little changed each time, and then a rest.
  if (players.tune && place < 6) {
    const rhythm = pick(RHYTHMS, forPhrase);
    let step = 1 + Math.floor(forPhrase() * 4);
    for (const when of rhythm) {
      const move = Math.floor(forPhrase() * 5) - 2;
      step = Math.max(0, Math.min(TUNE_NOTES.length - 1, step + move));
      if (Math.floor(when / BEATS) !== place % 2) continue;
      let played = place > 1 && forBar() < 0.25 ? Math.max(0, step - 1) : step;
      // Just above a note of the chord sounds sour, so go one lower.
      if (chord.some((midi) => (TUNE_NOTES[played]! - midi) % 12 === 1)) played--;
      if (forBar() < 0.9)
        add("tune", when % BEATS, 1 + forBar(), TUNE_NOTES[played]!, 0.5 + forBar() * 0.25);
    }
  }
  return notes;
}

const LEVELS = { chords: 0.085, tune: 0.13, bass: 0.15, brush: 0.045 };

/** `fill` writes the music up to a time. Call it again before that time comes. `stop` fades out and lets go. */
export function createBand(desk: Desk, seed: number, first = 0) {
  const { ctx } = desk;
  const out = new GainNode(ctx, { gain: 0.5 });
  out.connect(desk.music);
  const room = withEcho(desk, out, 0.35);
  // The piano drifts slowly from side to side, as the old ones do.
  const piano = new StereoPannerNode(ctx);
  const drift = new OscillatorNode(ctx, { frequency: 0.7 });
  const width = new GainNode(ctx, { gain: 0.3 });
  drift.connect(width).connect(piano.pan);
  piano.connect(room);
  drift.start();

  let n = first;
  let start = ctx.currentTime + 0.1;
  return {
    fill(until: number) {
      // A computer that slept or stalled has missed bars. Carry on from now.
      start = Math.max(start, ctx.currentTime);
      for (; start < until; start += BAR_SECONDS)
        for (const note of bar(n++, seed)) {
          // People are never exactly on time.
          const t = start + note.at * BEAT_SECONDS + desk.random() * 0.012;
          const length = note.length * BEAT_SECONDS;
          const peak = LEVELS[note.part] * note.force;
          if (note.part === "bass") bass(desk, out, t, note.midi, length, peak);
          else if (note.part === "brush") brush(desk, room, t, length, peak);
          else keys(desk, piano, t, note.midi, length, peak);
        }
    },
    /** Answers with the next bar, for a new band to go on from. */
    stop() {
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      drift.stop(ctx.currentTime + 1);
      drift.onended = () => {
        for (const node of [out, room, piano, drift, width]) node.disconnect();
      };
      return n;
    },
  };
}
