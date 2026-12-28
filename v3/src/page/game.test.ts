import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import type { OpenCity } from "../save/store";
import { act, type Action, newCity, pack, step, unpack } from "../sim";
import { Game } from "./game.svelte";
import { type FromHost, Host, type ToHost } from "./host";
import type { Join } from "./link";

beforeEach(() => vi.stubGlobal("requestAnimationFrame", (draw: () => void) => setTimeout(draw, 1)));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const TEXT = pack(newCity({ name: "Slow", seed: 1, map: "empty" }));
const TOWN: Action[] = [
  { do: "road", kind: "road", from: [10, 40], to: [60, 40] },
  { do: "zone", use: "homes", density: "light", from: [10, 38], to: [30, 42] },
  { do: "zone", use: "works", density: "light", from: [40, 38], to: [60, 42] },
];

/** Every message arrives later and as a copy, as from a real worker. `alter` can spoil the host or its answers. */
const joinHere =
  (alter: { after?: (message: FromHost) => FromHost } = {}): Join =>
  (hear) => {
    let isOpen = true;
    const host = new Host((message) => {
      const copy = structuredClone(alter.after?.(message) ?? message);
      setTimeout(() => isOpen && hear(copy));
    });
    return {
      post: (message: ToHost) => {
        const copy = structuredClone(message);
        setTimeout(() => host.receive(copy));
      },
      end: () => void (isOpen = false),
    };
  };

/** A game whose file takes a while, and fails when `disk.full`. */
async function start(join = joinHere()) {
  const disk = { full: false, text: TEXT, closed: 0 };
  const open: OpenCity = {
    file: "Slow.city3",
    save: async (text) => {
      await new Promise((done) => setTimeout(done, 5));
      if (disk.full) throw new Error("Full");
      disk.text = text;
    },
    close: async () => {
      disk.closed++;
    },
  };
  return { game: await Game.start(TEXT, null, open, false, join), disk };
}
const fareIn = (text: string) => unpack(text).fare;

test("leaving never says that a failed save was fine, however many wait for it", async () => {
  const { game, disk } = await start();
  disk.full = true;
  await game.act({ do: "fare", dollars: 60 });
  const both = [game.close(false), game.close(false), game.save()];
  expect(game.isDirty).toBe(true);
  expect(await Promise.all(both)).toEqual([false, false, undefined]);
  expect([game.problem, disk.closed]).toEqual(["Full", 0]);
  disk.full = false;
  expect(await game.close(false)).toBe(true);
  expect([fareIn(disk.text), disk.closed]).toEqual([60, 1]);
});

test("leaving right after an action or a week saves it, though the page hasn't heard of it", async () => {
  const { game, disk } = await start();
  void game.act({ do: "fare", dollars: 60 });
  // Closing the tab now must ask first.
  expect(game.isDirty).toBe(true);
  game.pass(1);
  expect(await game.close(false)).toBe(true);
  expect(fareIn(disk.text)).toBe(60);
});

test("a change during a save isn't counted as saved", async () => {
  const { game, disk } = await start();
  await game.act({ do: "fare", dollars: 60 });
  const saving = game.save();
  await new Promise((done) => setTimeout(done, 3));
  const acting = game.act({ do: "fare", dollars: 70 });
  await Promise.all([saving, acting]);
  expect([fareIn(disk.text), game.isDirty]).toEqual([60, true]);
  await game.close(false);
  expect(fareIn(disk.text)).toBe(70);
});

test("a city that can't be packed is never written, and says why", async () => {
  const after = (message: FromHost): FromHost =>
    message.is === "reply" && (message.value as { text?: string } | null)?.text
      ? { is: "failed", id: message.id, why: "A number in the city is broken (funds)" }
      : message;
  const { game, disk } = await start(joinHere({ after }));
  await game.act({ do: "fare", dollars: 60 });
  expect(await game.close(false)).toBe(false);
  expect([game.problem, game.isDirty]).toEqual([expect.stringContaining("(funds)"), true]);
  expect([disk.text, disk.closed]).toEqual([TEXT, 0]);
});

test("without a folder a new city is unsaved until it is downloaded, and again after an action", async () => {
  const files: Blob[] = [];
  vi.stubGlobal("document", { createElement: () => ({ click: () => {} }) });
  vi.spyOn(URL, "createObjectURL").mockImplementation((file) => (files.push(file as Blob), ""));
  const game = await Game.start(TEXT, null, null, true, joinHere());
  expect(game.isDirty).toBe(true);
  await game.download();
  expect([game.isDirty, await files[0]!.text()]).toEqual([false, TEXT]);
  await game.act({ do: "fare", dollars: 60 });
  expect(await game.close(false)).toBe(false);
  await game.download();
  expect(fareIn(await files[1]!.text())).toBe(60);
  expect(await game.close(false)).toBe(true);
});

test("a damaged file says so and is let go", async () => {
  let closed = 0;
  const open: OpenCity = {
    file: "A",
    save: async () => {},
    close: async () => {
      closed++;
    },
  };
  await expect(Game.start("{", null, open, false, joinHere())).rejects.toThrow("damaged");
  expect(closed).toBe(1);
  const noWorker = () => {
    throw new Error("No workers");
  };
  await expect(Game.start(TEXT, null, open, false, noWorker)).rejects.toThrow("No workers");
  expect(closed).toBe(2);
});

test("when the worker is gone, nobody waits for it and the city can still be left", async () => {
  await expect(
    Game.start(TEXT, null, null, false, (_, fail) => {
      setTimeout(() => fail("Not there"));
      return { post: () => {}, end: () => {} };
    }),
  ).rejects.toThrow("Not there");

  let lose: (why: string) => void = () => {};
  const { game, disk } = await start((hear, fail) => {
    lose = fail;
    return joinHere()(hear, fail);
  });
  const acting = game.act({ do: "fare", dollars: 60 });
  lose("Lost");
  expect(await acting).toMatchObject({ ok: false, why: "Lost" });
  expect(game.stopped).toBe("Lost");
  expect(await game.close(false)).toBe(false);
  expect(await game.close(true)).toBe(true);
  expect([disk.text, disk.closed]).toEqual([TEXT, 1]);
});

test("a city plays the same through the host as without it, and the page only has copies", async () => {
  const { game, disk } = await start();
  const alone = unpack(TEXT);
  for (const action of TOWN) {
    act(alone, action);
    expect(await game.act(action)).toMatchObject({ ok: true });
  }
  expect(game.city.use).toEqual(alone.use);
  const before = game.city;
  const [level, week] = [before.level.slice(), before.week];
  game.pass(60);
  for (let n = 0; n < 60; n++) step(alone);
  await vi.waitFor(() => expect(game.now.week).toBe(60), 10_000);
  await game.save();
  expect(disk.text).toBe(pack(alone));
  expect(game.city.level).toEqual(alone.level);
  expect([before.level, before.week]).toEqual([level, week]);
  expect(game.isDirty).toBe(false);
  await game.close(false);
});
