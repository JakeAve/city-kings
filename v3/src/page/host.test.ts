import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { newCity, pack } from "../sim";
import { type FromHost, Host, type ToHost } from "./host";

let clock = 0;
beforeEach(() => {
  clock = 0;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("performance", { now: () => clock });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A host whose numbers take `slow` ms to show, and what it said. */
function start(slow = 0) {
  const said: FromHost[] = [];
  const host = new Host((message) => {
    said.push(message);
    if (message.is === "shown" && message.numbers) clock += slow;
  });
  const send = (message: ToHost) => host.receive(message);
  const wait = (ms: number) => {
    const end = clock + ms;
    while (clock < end) {
      clock++;
      vi.advanceTimersByTime(1);
    }
  };
  send({ do: "open", id: 1, text: pack(newCity({ name: "A", seed: 1, map: "empty" })) });
  const numbers = () =>
    said.flatMap((each) => (each.is === "shown" && each.numbers ? [each.numbers] : []));
  return { said, send, wait, numbers };
}

test("while numbers are slow to show, most of the time goes to weeks, and a pause shows the last one", () => {
  const { send, wait, numbers } = start(1000);
  const play = (ms: number) => {
    for (let n = 0; n < ms; n += 50) {
      wait(50);
      send({ do: "drawn" });
    }
  };
  send({ do: "run", speed: 4 });
  play(20_000);
  const { week } = numbers().at(-1)!.report;
  expect(week).toBeGreaterThan(60);
  // About every four seconds.
  expect(numbers().length).toBeLessThan(8);
  send({ do: "run", speed: 0 });
  play(100);
  const last = numbers();
  play(5000);
  expect(numbers()).toEqual(last);
  send({ do: "pass", weeks: 1 });
  play(100);
  expect(numbers().at(-1)!.report.week).toBe(last.at(-1)!.report.week + 1);
});

test("new numbers wait until the page has drawn the last, and no time passes in a hidden page", () => {
  const { said, send, wait, numbers } = start();
  send({ do: "run", speed: 16 });
  wait(1000);
  expect(numbers()).toHaveLength(1);
  send({ do: "drawn" });
  wait(5);
  expect(numbers()).toHaveLength(2);
  const { week } = numbers()[1]!.report;
  expect(week).toBeGreaterThan(10);
  send({ do: "sleep", on: true });
  const { length } = said;
  wait(60_000);
  expect(said).toHaveLength(length);
  send({ do: "sleep", on: false });
  wait(100);
  send({ do: "run", speed: 0 });
  send({ do: "drawn" });
  wait(10);
  expect(numbers().at(-1)!.report.week).toBeLessThan(week + 5);
});

test("a question is answered at once and with all new numbers, until another takes its place", () => {
  const { said, send, wait, numbers } = start();
  const ask = (mark: number, tile: number) =>
    send({ do: "look", id: 7, mark, look: { see: "tile", tile } });
  ask(1, 5);
  ask(2, 6);
  wait(10);
  // The first was never worth an answer.
  expect(said.filter(({ is }) => is === "answer")).toMatchObject([
    { answer: { id: 7, mark: 2, seen: { tile: 6 } } },
  ]);
  send({ do: "drawn" });
  send({ do: "act", id: 2, action: { do: "road", kind: "dirt", from: [6, 0], to: [6, 0] } });
  // The map comes before the reply, and the numbers after.
  expect(said.at(-2)).not.toHaveProperty("numbers");
  expect(said.slice(-3)).toMatchObject([
    { is: "passed", changes: 1 },
    { is: "shown" },
    { is: "reply", id: 2, value: { ok: true } },
  ]);
  wait(10);
  expect(numbers().at(-1)!.answers).toMatchObject([{ id: 7, mark: 2, seen: { is: "road" } }]);
  send({ do: "look", id: 7, mark: 0, look: null });
  send({ do: "drawn" });
  send({ do: "pass", weeks: 1 });
  wait(10);
  expect(numbers().at(-1)!.answers).toEqual([]);
});

test("while the player builds in a big city, weeks and numbers wait, and the map doesn't", () => {
  const { said, send, wait, numbers } = start(3000);
  wait(5);
  send({ do: "drawn" });
  const { length } = numbers();
  const build = (x: number) => {
    send({ do: "act", id: x, action: { do: "road", kind: "dirt", from: [x, 0], to: [x, 0] } });
    expect(said.at(-1)).toMatchObject({ is: "reply", id: x, value: { ok: true } });
  };
  send({ do: "run", speed: 1 });
  for (let x = 1; x <= 5; x++) {
    build(x);
    wait(600);
  }
  expect(numbers()).toHaveLength(length);
  expect(said.findLast(({ is }) => is === "passed")).toMatchObject({ changes: 5 });
  wait(600);
  expect(numbers()).toHaveLength(length + 1);
});

test("the date goes on while the numbers of a big city are still old", () => {
  const { said, send, wait, numbers } = start(10_000);
  wait(5);
  send({ do: "drawn" });
  const { length } = numbers();
  send({ do: "run", speed: 4 });
  wait(4000);
  expect(numbers()).toHaveLength(length);
  const weeks = said.flatMap((each) => (each.is === "shown" ? [each.city.week] : []));
  expect(weeks.at(-1)).toBeGreaterThan(10);
  // Not with every week, because the page has to draw it.
  expect(weeks.length).toBeLessThan(12);
});

test("a throw stops the clock and says why", () => {
  const { said, send, wait } = start();
  send({ do: "run", speed: 4 });
  send({ do: "look", id: 1, mark: 1, look: { see: "opened", side: "x" as never, line: "low" } });
  send({ do: "look", id: 2, mark: 1, look: { see: "quote", action: {} as never } });
  wait(500);
  expect(said.filter(({ is }) => is === "stopped")).toHaveLength(1);
  const { length } = said;
  wait(5000);
  expect(said).toHaveLength(length);
});

test("after numbers that couldn't be added up, the next ones are shown again", () => {
  const { said, send, wait, numbers } = start();
  send({ do: "look", id: 1, mark: 1, look: { see: "quote", action: {} as never } });
  wait(5);
  send({ do: "drawn" });
  send({ do: "pass", weeks: 1 });
  wait(10);
  expect(said.filter(({ is }) => is === "stopped")).toHaveLength(2);
  send({ do: "look", id: 1, mark: 0, look: null });
  send({ do: "pass", weeks: 1 });
  wait(10);
  expect(numbers().at(-1)!.report.week).toBe(2);
});
