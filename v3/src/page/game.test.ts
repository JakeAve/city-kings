import { afterEach, expect, test, vi } from "vite-plus/test";
import type { OpenCity } from "../save/store";
import { newCity } from "../sim";
import { Game } from "./game.svelte";

afterEach(() => vi.unstubAllGlobals());

/** A game whose file takes a while, and fails when `disk.full`. */
function start() {
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  const city = newCity({ name: "Slow", seed: 1, map: "empty" });
  const disk = { full: false, fare: 0, closed: 0 };
  const open: OpenCity = {
    city,
    file: "Slow.city3",
    save: async () => {
      const { fare } = city;
      await new Promise((done) => setTimeout(done, 5));
      if (disk.full) throw new Error("Full");
      disk.fare = fare!;
    },
    close: async () => {
      disk.closed++;
    },
  };
  return { game: new Game(city, null, open), disk };
}

test("leaving never says that a failed save was fine, however many wait for it", async () => {
  const { game, disk } = start();
  disk.full = true;
  game.act({ do: "fare", dollars: 60 });
  const both = [game.close(false), game.close(false), game.save()];
  expect(game.isDirty).toBe(true);
  expect(await Promise.all(both)).toEqual([false, false, undefined]);
  expect([game.problem, disk.closed]).toEqual(["Full", 0]);
  disk.full = false;
  expect(await game.close(false)).toBe(true);
  expect(disk).toEqual({ full: false, fare: 60, closed: 1 });
});

test("a download of a broken city says why", () => {
  const { game } = start();
  game.city.funds = Infinity;
  game.download();
  expect(game.problem).toContain("broken (funds)");
});

test("a change during a save isn't counted as saved", async () => {
  const { game, disk } = start();
  game.act({ do: "fare", dollars: 60 });
  const saving = game.save();
  await new Promise((done) => setTimeout(done, 1));
  game.act({ do: "fare", dollars: 70 });
  await saving;
  expect([disk.fare, game.isDirty]).toEqual([60, true]);
  await game.close(false);
  expect(disk.fare).toBe(70);
});

test("while numbers are slow to show, most of the time goes to weeks, and a pause shows the last one", () => {
  const { game } = start();
  let frame: FrameRequestCallback = () => {};
  vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => ((frame = next), 0));
  let clock = 1000;
  vi.stubGlobal("performance", { now: () => clock });
  const slow = new Game(game.city, null, null);
  // Showing takes a second.
  let turn = 0;
  Object.defineProperty(slow, "turn", {
    get: () => turn,
    set: (next: number) => {
      turn = next;
      clock += 1000;
    },
  });
  const play = (frames: number) => {
    for (let n = 0; n < frames; n++) frame((clock += 250));
  };
  slow.run(4);
  const [week, first] = [slow.city.week, turn];
  play(40);
  const [weeks, shown] = [slow.city.week - week, turn - first];
  expect(weeks).toBeGreaterThan(35);
  expect(shown).toBeGreaterThan(2);
  expect(shown).toBeLessThan(6);
  slow.run(0);
  const last = turn;
  play(20);
  expect([turn, slow.city.week - week]).toEqual([last, weeks]);
  // "One week" is always shown at once.
  slow.pass(1);
  play(1);
  expect(turn).toBe(last + 1);
});
