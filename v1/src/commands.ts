type Command = {
  label: string;
  /** What `combo` returns for the key press, like "+", "Escape" or "mod+z". Tooltips show the first. */
  keys: [string, ...string[]];
};

export const COMMANDS = {
  "zoom-in": { label: "Zoom in", keys: ["+", "="] },
  "zoom-out": { label: "Zoom out", keys: ["-"] },
  "zoom-whole": { label: "Show the whole map", keys: ["0"] },
  "select-left": { label: "Select the lot to the left", keys: ["ArrowLeft"] },
  "select-right": { label: "Select the lot to the right", keys: ["ArrowRight"] },
  "select-up": { label: "Select the lot above", keys: ["ArrowUp"] },
  "select-down": { label: "Select the lot below", keys: ["ArrowDown"] },
  "tool-road": { label: "Draw roads", keys: ["r"] },
  "tool-main": { label: "Draw main roads", keys: ["n"] },
  "tool-homes": { label: "Mark land for Homes", keys: ["h"] },
  "tool-shops": { label: "Mark land for Shops", keys: ["p"] },
  "tool-works": { label: "Mark land for Works", keys: ["k"] },
  "tool-park": { label: "Build parks", keys: ["t"] },
  "tool-coal": { label: "Build a coal plant", keys: ["c"] },
  "tool-solar": { label: "Build a solar farm", keys: ["l"] },
  "tool-police": { label: "Build a police station", keys: ["g"] },
  "tool-fire": { label: "Build a fire station", keys: ["f"] },
  "tool-bulldoze": { label: "Clear land", keys: ["b"] },
  build: { label: "Start building, then build", keys: ["Enter"] },
  cancel: { label: "Cancel, put the tool down or clear the selection", keys: ["Escape"] },
  undo: { label: "Undo", keys: ["mod+z"] },
  "layer-value": { label: "Show land value", keys: ["v"] },
  "layer-pollution": { label: "Show pollution", keys: ["o"] },
  "layer-power": { label: "Show power", keys: ["e"] },
  "layer-crime": { label: "Show crime", keys: ["i"] },
  "layer-fire": { label: "Show fire cover", keys: ["x"] },
  "layer-traffic": { label: "Show traffic", keys: ["j"] },
  budget: { label: "Monthly budget", keys: ["m"] },
  pause: { label: "Pause or carry on", keys: ["Space"] },
  "speed-1": { label: "Speed 1", keys: ["1"] },
  "speed-2": { label: "Speed 2", keys: ["2"] },
  "speed-3": { label: "Speed 3", keys: ["3"] },
} satisfies Record<string, Command>;

export type CommandId = keyof typeof COMMANDS;
export type Actions = Partial<Record<CommandId, () => void>>;

type Press = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">;

const onMac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? "");

/**
 * The key press as the table writes it, or null if it can't be a command. Goes by the character typed, so
 * "+" works wherever a keyboard puts it. "mod" is Cmd on a Mac and Ctrl elsewhere. Shift only counts along
 * with it, because on its own it is already in the character.
 */
// ponytail: a keyboard that types no Latin letters can't press "mod+z". Fall back to event.code if that matters.
export function combo(event: Press, mac = onMac): string | null {
  const [mod, other] = mac ? [event.metaKey, event.ctrlKey] : [event.ctrlKey, event.metaKey];
  if (other || event.altKey) return null;
  const key =
    event.key === " " ? "Space" : event.key.length === 1 ? event.key.toLowerCase() : event.key;
  return (mod ? (event.shiftKey ? "mod+shift+" : "mod+") : "") + key;
}

const FIELDS = "input, textarea, select, [contenteditable]";

/**
 * Runs the action whose command has this key. Leaves the key alone if there is none, if you are typing, or
 * if a dialog is open over the page.
 */
export function runKey(event: KeyboardEvent, actions: Actions, mac = onMac) {
  if (event.defaultPrevented || (event.target as Element | null)?.closest?.(FIELDS)) return;
  if (globalThis.document?.querySelector("dialog:modal")) return;
  const pressed = combo(event, mac);
  // Space presses the button you have moved to with the keyboard, as it does everywhere else.
  if (pressed === "Space" && (event.target as Element | null)?.closest?.("button:focus-visible"))
    return;
  for (const [id, run] of Object.entries(actions)) {
    const { keys }: Command = COMMANDS[id as CommandId];
    if (!pressed || !keys.includes(pressed)) continue;
    event.preventDefault();
    return run();
  }
}

/** A key as the player knows it: "mod+z" is "⌘Z" on a Mac and "Ctrl+Z" elsewhere. */
export function keyLabel(keys: string, mac = onMac): string {
  const [, mod, shift, key] = /^(mod\+)?(shift\+)?(.+)$/.exec(keys)!;
  const name = key!.length === 1 ? key!.toUpperCase() : key!;
  if (mac) return (shift ? "⇧" : "") + (mod ? "⌘" : "") + name;
  return (mod ? "Ctrl+" : "") + (shift ? "Shift+" : "") + name;
}

/** For a button's `title`: "Zoom in (+)". */
export const tooltip = (id: CommandId) =>
  `${COMMANDS[id].label} (${keyLabel(COMMANDS[id].keys[0])})`;
