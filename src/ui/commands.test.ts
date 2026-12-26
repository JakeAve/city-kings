import { expect, test, vi } from "vite-plus/test";
import { combo, COMMANDS, keyLabel, runKey, tooltip, typesCommand } from "./commands";

const press = (key: string, more: object = {}) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...more,
});

/** A key press on the page, aimed at a text field or not. */
const event = (key: string, more: object = {}, typing = false) => {
  const target = { closest: () => (typing ? {} : null) };
  const preventDefault = vi.fn();
  const pressed = { ...press(key, more), target, preventDefault } as unknown as KeyboardEvent;
  return { pressed, preventDefault };
};

test("a key goes by the character typed, whatever Shift or Caps Lock did", () => {
  expect(combo(press("+", { shiftKey: true }))).toBe("+");
  expect(combo(press("+"))).toBe("+");
  expect(combo(press("B"))).toBe("b");
  expect(combo(press(" "))).toBe("Space");
  expect(combo(press("ArrowUp", { shiftKey: true }))).toBe("ArrowUp");
});

test("mod is Cmd on a Mac and Ctrl elsewhere, and other modifiers are never commands", () => {
  expect(combo(press("z", { metaKey: true }), true)).toBe("mod+z");
  expect(combo(press("z", { ctrlKey: true }), false)).toBe("mod+z");
  expect(combo(press("Z", { metaKey: true, shiftKey: true }), true)).toBe("mod+shift+z");
  expect(combo(press("z", { ctrlKey: true }), true)).toBeNull();
  expect(combo(press("z", { metaKey: true }), false)).toBeNull();
  expect(combo(press("z", { altKey: true }))).toBeNull();
});

test("every key in the table is written the way a key press reads", () => {
  for (const { keys } of Object.values(COMMANDS))
    for (const key of keys) expect(key).toMatch(/^(mod\+(shift\+)?)?([^A-Z\s]|[A-Z][A-Za-z0-9]+)$/);
});

test("no key has two commands, and none is a letter that moves the map on some keyboard", () => {
  const keys = Object.values(COMMANDS).flatMap((command) => command.keys as string[]);
  expect(new Set(keys).size).toBe(keys.length);
  for (const key of keys) expect("wasdqez").not.toContain(key);
});

test("a key that goes by its place works whatever it types, but not with Cmd", () => {
  const turn = vi.fn();
  runKey(event("a", { code: "KeyQ" }).pressed, { "turn-left": turn });
  expect(turn).toHaveBeenCalledOnce();
  runKey(event("q", { code: "KeyQ", metaKey: true }).pressed, { "turn-left": turn }, true);
  expect(turn).toHaveBeenCalledOnce();
  expect(keyLabel("KeyQ")).toBe("Q");
});

test("a letter counts for its command wherever it is, and a place on the keyboard doesn't", () => {
  expect(typesCommand(press("r", { code: "KeyS" }))).toBe(true);
  expect(typesCommand(press("O", { code: "KeyS", shiftKey: true }))).toBe(true);
  for (const key of ["w", "a", "s", "d", "z", "q", "ы", "ArrowUp"])
    expect(typesCommand(press(key, { code: "KeyQ" })), key).toBe(false);
});

test("a command's key runs its action and is kept from the browser", () => {
  const zoomIn = vi.fn();
  for (const key of COMMANDS["zoom-in"].keys) {
    const { pressed, preventDefault } = event(key);
    runKey(pressed, { "zoom-in": zoomIn, cancel: () => expect.unreachable() });
    expect(preventDefault).toHaveBeenCalledOnce();
  }
  expect(zoomIn).toHaveBeenCalledTimes(2);
});

test("a key is left alone when no action has it, something else took it, or you are typing", () => {
  for (const { pressed, preventDefault } of [
    event("-"),
    event("+", { metaKey: true }),
    event("+", { ctrlKey: true }),
    event("+", { defaultPrevented: true }),
    event("+", {}, true),
  ]) {
    runKey(pressed, { "zoom-in": () => expect.unreachable() });
    expect(preventDefault).not.toHaveBeenCalled();
  }
});

test("Space presses the button the keyboard is on, and pauses anywhere else", () => {
  const pause = vi.fn();
  const onButton = event(" ");
  const closest = (selector: string) => (selector === "button:focus-visible" ? {} : null);
  Object.assign(onButton.pressed, { target: { closest } });
  runKey(onButton.pressed, { pause });
  expect(pause).not.toHaveBeenCalled();
  expect(onButton.preventDefault).not.toHaveBeenCalled();
  runKey(event(" ").pressed, { pause });
  expect(pause).toHaveBeenCalledOnce();
});

test("keys are shown the way the player's computer writes them", () => {
  expect(keyLabel("mod+shift+z", true)).toBe("⇧⌘Z");
  expect(keyLabel("mod+shift+z", false)).toBe("Ctrl+Shift+Z");
  expect(keyLabel("mod++", true)).toBe("⌘+");
  expect(tooltip("zoom-in")).toBe("Zoom in (+)");
});
