import { expect, test, vi } from "vite-plus/test";
import {
  ADVICE_REPEAT_DANGER,
  SPEEDS,
  STEPS_IN_MONTH,
  STEPS_IN_YEAR,
  TICKS_IN_STEP,
} from "../balance";
import { planBuild } from "../sim/build";
import { newCity, tell } from "../sim/city";
import { Game } from "./game.svelte";

// A slow computer runs a slower city, which these tests must not depend on.
const clock = vi.spyOn(performance, "now").mockReturnValue(0);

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
  expect(autosave.aged).toHaveBeenCalled();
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

test("small news never hides a danger, and none of it stays forever", () => {
  vi.useFakeTimers();
  const { city, game } = play();
  tell(city, "fire", "danger");
  for (const text of ["a", "b", "c"]) tell(city, text, "warn");
  game.changed();
  expect(game.toasts.map((toast) => toast.text)).toEqual(["fire", "b", "c"]);
  vi.advanceTimersByTime(60_000);
  expect(game.toasts.map((toast) => toast.text)).toEqual(["fire"]);
  city.tick += ADVICE_REPEAT_DANGER * STEPS_IN_MONTH * TICKS_IN_STEP;
  clock.mockReturnValue(60_000);
  game.setSpeed(4);
  for (let n = 0; n < 5; n++) game.pass(200);
  expect(game.toasts.map((toast) => toast.text)).not.toContain("fire");
  clock.mockReturnValue(0);
  vi.useRealTimers();
});

test("closed news can be read again, the newest first, but not why something couldn't be built", () => {
  const { city, game } = play();
  for (let n = 1; n <= 60; n++) tell(city, `${n}`, "danger");
  game.changed();
  for (const toast of game.toasts) game.dismiss(toast.id);
  expect(game.toasts).toEqual([]);
  expect(game.news).toHaveLength(50);
  expect(game.news[0]!.text).toBe("60");
  expect(game.build(planBuild(city, "bulldoze", 0, 0))).toBe(false);
  expect(game.toasts.map((toast) => toast.text)).toEqual(["There is nothing to clear here."]);
  expect(game.news).toHaveLength(50);
});
