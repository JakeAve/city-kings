import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { Autosave } from "./autosave.svelte";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Saves that finish, or fail, when the test says so. */
function slow() {
  const saves: { done: () => void; fail: (error: Error) => void }[] = [];
  const write = () => new Promise<void>((done, fail) => saves.push({ done, fail }));
  return { saves, autosave: new Autosave(write) };
}
const settle = () => vi.advanceTimersByTimeAsync(0);

test("many changes make one save, a second after the first", async () => {
  const { saves, autosave } = slow();
  autosave.changed();
  expect(autosave.state).toBe("saving");
  await vi.advanceTimersByTimeAsync(900);
  autosave.changed();
  expect(saves.length).toBe(0);
  await vi.advanceTimersByTimeAsync(100);
  expect(saves.length).toBe(1);
  saves[0]!.done();
  await vi.advanceTimersByTimeAsync(5000);
  expect(autosave.state).toBe("saved");
  expect(saves.length).toBe(1);
});

test("a change during a save starts another after it, never beside it", async () => {
  const { saves, autosave } = slow();
  autosave.changed();
  const all = autosave.now();
  autosave.changed();
  await vi.advanceTimersByTimeAsync(5000);
  expect(saves.length).toBe(1);
  saves[0]!.done();
  await settle();
  expect(saves.length).toBe(2);
  expect(autosave.state).toBe("saving");
  saves[1]!.done();
  await all;
  expect(autosave.state).toBe("saved");
});

test("a failed save says so and stays unsaved until one works", async () => {
  const { saves, autosave } = slow();
  const oops = new Error("oops");
  autosave.changed();
  const first = autosave.now();
  saves[0]!.fail(oops);
  await first;
  expect([autosave.state, autosave.error]).toEqual(["failed", oops]);
  const again = autosave.now();
  expect([saves.length, autosave.state]).toEqual([2, "failed"]);
  saves[1]!.done();
  await again;
  expect(autosave.state).toBe("saved");
});

test("saving with nothing changed writes nothing", async () => {
  const { saves, autosave } = slow();
  await autosave.now();
  expect([saves.length, autosave.state]).toEqual([0, "saved"]);
});

test("time passing saves every 30 seconds, and still says saved", async () => {
  const { saves, autosave } = slow();
  for (let second = 0; second < 90; second++) {
    autosave.aged();
    expect(autosave.state).toBe("saved");
    await vi.advanceTimersByTimeAsync(1000);
    // Time goes on while each save is being written.
    autosave.aged();
    saves.at(-1)?.done();
    await settle();
  }
  expect(saves.length).toBe(3);
});

test("a save already due takes the time that passed with it, and so does one asked for", async () => {
  const { saves, autosave } = slow();
  autosave.aged();
  autosave.changed();
  await vi.advanceTimersByTimeAsync(1000);
  saves[0]!.done();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(saves.length).toBe(1);
  autosave.aged();
  void autosave.now();
  expect(saves.length).toBe(2);
  saves[1]!.done();
  await settle();
});

test("time that couldn't be saved says so", async () => {
  const { saves, autosave } = slow();
  autosave.aged();
  void autosave.now();
  saves[0]!.fail(new Error("oops"));
  await settle();
  expect(autosave.state).toBe("failed");
});
