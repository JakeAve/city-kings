// Every keyboard shortcut. Nothing else compares keys.

type Command = {
  label: string;
  /** The character typed, like "+" or "mod+z", or a place on the keyboard, like "KeyQ". Tooltips show the first. */
  keys: [string, ...string[]];
  /** Runs again and again while it is held. */
  isHeld?: boolean;
};
// W, A, S, D and the arrows move the map while they are held: see `map/controls.ts`.
export const COMMANDS = {
  undo: { label: "Undo", keys: ["mod+z"] },
  build: { label: "Build what is drawn", keys: ["Enter"] },
  cancel: { label: "Cancel", keys: ["Escape"] },
  "zoom-in": { label: "Zoom in", keys: ["+", "="], isHeld: true },
  "zoom-out": { label: "Zoom out", keys: ["-"], isHeld: true },
  "turn-left": { label: "Turn left", keys: ["KeyQ"] },
  "turn-right": { label: "Turn right", keys: ["KeyE"] },
  grid: { label: "Gridlines", keys: ["g"] },
} satisfies Record<string, Command>;
export type CommandId = keyof typeof COMMANDS;

const isMac = () => /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? "");
const FIELDS = "input, textarea, select, [contenteditable]";

/** Whether a key press is for the page: not for a box that is typed in, or for a dialog over it. */
export const isFree = (event: KeyboardEvent) =>
  !event.defaultPrevented &&
  !(event.target as Element | null)?.closest?.(FIELDS) &&
  !globalThis.document?.querySelector("dialog:modal");

/** Runs the command of this key, if it is one of these. */
export function runKey(event: KeyboardEvent, actions: Partial<Record<CommandId, () => void>>) {
  if (event.altKey || !isFree(event)) return;
  const hasMod = event.metaKey || event.ctrlKey;
  // Shift is already in the character.
  if (hasMod && event.shiftKey) return;
  // Enter presses a button that has the focus.
  if (event.key === "Enter" && (event.target as Element | null)?.closest?.("button, a")) return;
  const typed =
    (hasMod ? "mod+" : "") + (event.key.length === 1 ? event.key.toLowerCase() : event.key);
  for (const [id, run] of Object.entries(actions)) {
    const { keys, isHeld }: Command = COMMANDS[id as CommandId];
    if (!keys.includes(typed) && (hasMod || !keys.includes(event.code))) continue;
    event.preventDefault();
    if (isHeld || !event.repeat) run();
    return;
  }
}

/** For a button's `title`: "Undo (⌘Z)". */
export function tooltip(id: CommandId): string {
  const { label, keys } = COMMANDS[id];
  const key = keys[0]
    .replace(/^Key/, "")
    .replace("mod+z", isMac() ? "⌘Z" : "Ctrl+Z")
    .replace(/^[a-z]$/, (letter) => letter.toUpperCase());
  return `${label} (${key})`;
}
