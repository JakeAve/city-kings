import { expect, test, vi } from "vite-plus/test";
import { SPEEDS, STEPS_IN_YEAR, TICKS_IN_STEP } from "../balance";
import { newCity, tell } from "../sim/city";
import { Game } from "./game.svelte";

// A slow computer runs a slower city, which these tests must not depend on.
vi.spyOn(performance, "now").mockReturnValue(0);

const play = () => {
  const autosave = { changed: vi.fn(), aged: vi.fn() };
  const city = newCity("Test", 1);
  return { city, autosave, game: new Game(city, autosave) };
};

test("time goes at the chosen speed, and not at all when paused", () => {
  const { city, game, autosave } = play();
  game.pass(100);
  expect(city.tick).toBe(0);
  game.setSpeed(3);
  for (let i = 0; i < 100; i++) game.pass(10);
  expect(Math.abs(city.tick - SPEEDS[3])).toBeLessThanOrEqual(1);
  game.pause();
  expect(autosave.changed).toHaveBeenCalledOnce();
  const { tick } = city;
  game.pass(100);
  expect(city.tick).toBe(tick);
  game.pause();
  expect(game.speed).toBe(3);
});

test("a long gap counts as a short one", () => {
  const { city, game } = play();
  game.setSpeed(1);
  game.pass(60_000);
  expect(city.tick).toBeLessThanOrEqual(SPEEDS[1] / 4);
});

test("the budget is due once, just before the year ends, when it isn't automatic", () => {
  const { city, game } = play();
  city.tick = STEPS_IN_YEAR * TICKS_IN_STEP - 3;
  city.autoBudget = false;
  game.setSpeed(4);
  game.pass(200);
  expect(game.budgetDue).toBe(1);
  expect(city.tick).toBe(STEPS_IN_YEAR * TICKS_IN_STEP - 1);
  game.pass(200);
  expect(game.budgetDue).toBe(1);
  expect(city.tick).toBeGreaterThanOrEqual(STEPS_IN_YEAR * TICKS_IN_STEP);
});

test("news becomes toasts, the newest three and never the same one twice", () => {
  vi.useFakeTimers();
  const { city, game } = play();
  for (const text of ["a", "b", "c", "b", "d"]) tell(city, text, "danger");
  game.changed();
  expect(city.news).toEqual([]);
  expect(game.toasts.map((toast) => toast.text)).toEqual(["c", "b", "d"]);
  tell(city, "e");
  game.changed();
  vi.advanceTimersByTime(60_000);
  expect(game.toasts.map((toast) => toast.text)).toEqual(["b", "d"]);
  vi.useRealTimers();
});
