import { expect, test } from "vite-plus/test";
import { act, type Action, type City, newCity, pack, report, RULES, step } from "./index";
import { budgetOf } from "./money";
import { forget, layoutOf, lifeOf, rulesOf } from "./world";

const TOWN: Action[] = [
  { do: "fare", dollars: 50 },
  { do: "road", kind: "road", from: [10, 40], to: [100, 40] },
  { do: "road", kind: "avenue", from: [50, 20], to: [50, 60] },
  { do: "zone", use: "homes", density: "medium", from: [10, 37], to: [49, 43] },
  { do: "zone", use: "shops", density: "medium", from: [51, 37], to: [62, 43] },
  { do: "zone", use: "works", density: "medium", from: [63, 37], to: [90, 43] },
  { do: "farm", from: [92, 41], to: [100, 48] },
  { do: "build", type: "gas", at: [102, 38] },
  { do: "build", type: "tower", at: [51, 34] },
  { do: "bus", from: [10, 40], to: [100, 40] },
];
/** Always the same numbers from 0 up to `most`. */
function dice(seed: number) {
  return (most: number) => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor((seed / 2 ** 32) * most);
  };
}
/** Something a player could do near the town. Often it isn't allowed, which is fine. */
function anything(roll: (most: number) => number): Action {
  const from = [10 + roll(90), 30 + roll(20)] as const;
  const to = [from[0] + roll(6), from[1] + roll(4)] as const;
  const all: Action[] = [
    { do: "road", kind: "road", from, to: [from[0], from[1] + roll(8)] },
    { do: "zone", use: "homes", density: "heavy", from, to },
    { do: "zone", use: "shops", density: "medium", from, to },
    { do: "park", from, to },
    { do: "farm", from, to },
    { do: "heritage", on: true, from, to },
    { do: "clear", what: "surface", from, to },
    { do: "build", type: "police1", at: from },
    { do: "undo" },
    { do: "undo" },
  ];
  return all[roll(all.length)]!;
}

const LEVELS = [RULES.counting.from, [0, 0, 1e9], [0, 0, 0]];
test.each([1, 2, 3])(
  "at level %i what is kept is the same as what is worked out again",
  (level) => {
    const rules = { counting: { from: LEVELS[level - 1]! } };
    const make = () => {
      const city = newCity({ name: "Test", seed: 7, map: "empty", funds: 1e6, rules });
      for (const action of TOWN) expect(act(city, action)).toMatchObject({ ok: true });
      return city;
    };
    const [kept, fresh] = [make(), make()];
    const each = (what: (city: City) => unknown) => {
      what(kept);
      forget(fresh);
      what(fresh);
      forget(fresh);
    };
    const budget = (city: City) => budgetOf(city, rulesOf(city), layoutOf(city), lifeOf(city));
    const roll = dice(3);
    for (let week = 0; week < 80; week++) {
      if (week > 30 && roll(2)) {
        const action = anything(roll);
        each((city) => act(city, action));
      }
      each(step);
      expect(budget(kept)).toEqual(budget(fresh));
      expect(pack(kept)).toBe(pack(fresh));
    }
    expect(kept.counting).toBe(level);
    expect(report(kept).people).toBeGreaterThan(500);
  },
);
