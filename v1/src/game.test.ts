import { expect, test } from "vite-plus/test";
import { Game, type Speed } from "./game.svelte";
import { DAYS_IN_MONTH, MOST_OWED } from "./balance";
import { toFiles } from "./kings";
import { powerOf } from "./power";
import { demand, jamsIn, lacking, tick } from "./simulate";
import { powered, streets } from "./test-city";
import { trafficOf } from "./traffic";
import { build } from "./build";
import { landOf } from "./land";

const quiet = { changed: () => {}, aged: () => {} };

/** Plays to the same day with frames of these lengths, one after another. */
function play(speed: Speed, frames: number[], pauseOn = -1): string {
  const game = new Game(streets(20, "HHSW"), quiet);
  game.setSpeed(speed);
  for (let at = 0; game.city.day < 300; at++) {
    if (game.city.day === pauseOn && game.speed) {
      game.pause();
      for (let still = 0; still < 50; still++) game.pass(100);
      expect(game.city.day).toBe(pauseOn);
      game.pause();
      expect(game.speed).toBe(speed);
    }
    game.pass(frames[at % frames.length]!);
  }
  while (game.city.day > 300) throw new Error("Went past the day");
  return JSON.stringify(toFiles(game.city));
}

test("speed, frame rate and pausing make no difference to the city", () => {
  const usual = play(1, [16.7]);
  expect(play(2, [16.7])).toBe(usual);
  expect(play(3, [16.7])).toBe(usual);
  expect(play(3, [6.9, 41, 13])).toBe(usual);
  expect(play(2, [8.3], 123)).toBe(usual);
});

test("a city plays the same on the screen as it does day by day, through builds and jams", () => {
  const start = () => powered(streets(43, "HHSWHW", true));
  const [game, city] = [new Game(start(), quiet), start()];
  const block = { left: 0, top: 21, right: 42, bottom: 21 };
  for (const upTo of [400, 900]) {
    while (city.day < upTo) tick(city);
    // A day at a time, so none goes by too many. A fire can pause it.
    while (game.city.day < upTo) {
      game.setSpeed(3);
      game.pass(50);
    }
    if (upTo === 900) break;
    // Every other street goes, and the longest one gets wider.
    for (const each of [game.city, city]) {
      build(each, "bulldoze", { left: 14, top: 1, right: 14, bottom: 41 });
      build(each, "main", block);
    }
    game.changed();
  }
  expect(jamsIn(city, landOf(city), trafficOf(city)).held).toBeGreaterThan(0);
  expect(toFiles(game.city)).toEqual(toFiles(city));
});

test("speeds are 2, 6 and 18 days a second, and a long gap is not caught up", () => {
  for (const [speed, days] of [
    [0, 0],
    [1, 20],
    [2, 60],
    [3, 180],
  ] as const) {
    const game = new Game(streets(8, "H"), quiet);
    game.setSpeed(speed);
    // A little over 10 seconds, so that rounding can't hide the last day.
    for (let frame = 0; frame < 1001; frame++) game.pass(10);
    expect(game.day).toBe(days);
  }
  const game = new Game(streets(8, "H"), quiet);
  game.setSpeed(3);
  game.pass(3_600_000);
  expect(game.day).toBe(4);
});

test("time passing, building and pausing each tell autosave", () => {
  const calls: string[] = [];
  const game = new Game(streets(8, "H"), {
    changed: () => calls.push("changed"),
    aged: () => calls.push("aged"),
  });
  game.pass(100);
  expect(calls).toEqual([]);
  for (let frame = 0; frame < 5; frame++) game.pass(100);
  expect(calls).toEqual(["aged"]);
  game.changed();
  game.setSpeed(2);
  game.pause();
  game.setSpeed(0);
  expect(calls).toEqual(["aged", "changed", "changed"]);
});

test("running out of money pauses the city once, on the day it happens, and changes nothing else", () => {
  const city = () => {
    const made = streets(20, "H");
    made.money.funds = 100;
    return made;
  };
  const [slow, fast] = ([1, 3] as const).map((speed) => {
    const game = new Game(city(), quiet);
    game.setSpeed(speed);
    for (let frame = 0; frame < 2000 && game.speed; frame++) game.pass(250);
    return game;
  }) as [Game, Game];
  expect([slow.speed, slow.ranOut]).toEqual([0, 1]);
  expect(slow.money.funds).toBeLessThan(0);
  expect(slow.day % 30).toBe(0);
  expect(toFiles(fast.city)).toEqual(toFiles(slow.city));
  // Carrying on in debt is up to the player.
  slow.pause();
  for (let frame = 0; frame < 2000; frame++) slow.pass(250);
  expect([slow.speed, slow.ranOut, slow.money.funds]).toEqual([1, 1, -MOST_OWED]);
});

test("changing taxes shows what they will bring, and saves", () => {
  const calls: string[] = [];
  const made = streets(20, "HHSW");
  made.sizes = made.tiles.map((land) => (land === "road" ? 0 : 1));
  const game = new Game(made, { changed: () => calls.push("changed"), aged: () => {} });
  const before = game.money.next.homes;
  game.setTax(20);
  expect([made.money.tax, game.money.tax, game.money.next.homes]).toEqual([20, 20, 2 * before]);
  expect(calls).toEqual(["changed"]);
});

test("what lacks power is up to date after every build and at the start of every month", () => {
  const game = new Game(streets(20, "HHSW"), quiet);
  const now = () => lacking(game.city, demand(game.city), powerOf(game.city));
  expect(game.lacks).toEqual({ homes: null, shops: null, works: null });
  const seen = new Set<string>();
  while (game.day < 300) {
    game.pass(250);
    if (game.day % DAYS_IN_MONTH) continue;
    expect(game.lacks).toEqual(now());
    seen.add(`${game.lacks.homes}`);
  }
  expect(seen).toEqual(new Set(["null", "road"]));
  game.city.tiles.fill("empty");
  game.city.sizes.fill(0);
  game.changed();
  expect(game.lacks.homes).toBe(null);
});
