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

test("many changes make one save, half a second after the first", async () => {
  const { saves, autosave } = slow();
  autosave.changed();
  expect(autosave.state).toBe("saving");
  await vi.advanceTimersByTimeAsync(400);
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

test("time passing saves twice a second, and doesn't count as unsaved", async () => {
  const { saves, autosave } = slow();
  for (let frame = 0; frame < 100; frame++) {
    autosave.aged();
    expect(autosave.state).toBe("saved");
    await vi.advanceTimersByTimeAsync(50);
    // Time goes on while each save is being written.
    autosave.aged();
    saves.at(-1)?.done();
    await settle();
  }
  expect(saves.length).toBeGreaterThan(7);
  expect(saves.length).toBeLessThanOrEqual(10);
});

test("saves too slow to keep up with passing time say so", async () => {
  const { saves, autosave } = slow();
  autosave.aged();
  await vi.advanceTimersByTimeAsync(500);
  const first = vi.fn();
  void autosave.now().then(first);
  autosave.aged();
  expect([saves.length, autosave.state]).toEqual([1, "saved"]);
  await vi.advanceTimersByTimeAsync(500);
  expect(autosave.state).toBe("saving");
  saves[0]!.done();
  await settle();
  // Whoever waits for a save isn't kept by the next one.
  expect(first).toHaveBeenCalledOnce();
  expect([saves.length, autosave.state]).toEqual([2, "saving"]);
  saves[1]!.done();
  await settle();
  expect([saves.length, autosave.state]).toEqual([2, "saved"]);
});

test("a save asked for during another takes the time that passed since, as when the tab is hidden", async () => {
  const { saves, autosave } = slow();
  autosave.aged();
  void autosave.now();
  autosave.aged();
  const all = autosave.now();
  saves[0]!.done();
  await settle();
  expect(saves.length).toBe(2);
  saves[1]!.done();
  await all;
});

test("forgetting a city waits for the save being written, and starts no other", async () => {
  const { saves, autosave } = slow();
  autosave.changed();
  void autosave.now();
  autosave.changed();
  const forgotten = vi.fn();
  void autosave.forget().then(forgotten);
  await vi.advanceTimersByTimeAsync(5000);
  expect(forgotten).not.toHaveBeenCalled();
  saves[0]!.done();
  await vi.advanceTimersByTimeAsync(5000);
  expect(forgotten).toHaveBeenCalledOnce();
  expect(saves.length).toBe(1);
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
