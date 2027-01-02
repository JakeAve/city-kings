import { expect, test, vi } from "vite-plus/test";
import { COMMANDS, runKey } from "./commands";

const press = (key: string, more: object = {}) =>
  ({ key, code: "", target: null, preventDefault: vi.fn(), ...more }) as unknown as KeyboardEvent;

test("no key has two commands, and none is a letter that moves the map on some keyboard", () => {
  const keys = Object.values(COMMANDS).flatMap((command) => command.keys as string[]);
  expect(new Set(keys).size).toBe(keys.length);
  for (const key of keys) expect("wasdqez").not.toContain(key);
});

test("a key runs its command, by what it types or where it is, but not with Cmd or in a box", () => {
  const [undo, turn, zoom] = [vi.fn(), vi.fn(), vi.fn()];
  const run = (event: KeyboardEvent) => runKey(event, { undo, "turn-left": turn, "zoom-in": zoom });
  run(press("z", { metaKey: true }));
  run(press("z", { metaKey: true, repeat: true }));
  run(press("Z", { metaKey: true, shiftKey: true }));
  run(press("z"));
  expect(undo).toHaveBeenCalledOnce();
  run(press("a", { code: "KeyQ" }));
  run(press("q", { code: "KeyQ", metaKey: true }));
  expect(turn).toHaveBeenCalledOnce();
  run(press("+", { shiftKey: true }));
  run(press("+", { repeat: true }));
  run(press("+", { ctrlKey: true }));
  run(press("+", { target: { closest: () => ({}) } }));
  expect(zoom).toHaveBeenCalledTimes(2);
});
