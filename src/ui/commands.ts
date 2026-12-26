import type { Tool } from "../sim/build";

type Command = {
  label: string;
  /**
   * What `combo` returns for the key press, like "+", "Escape" or "mod+z", or a place on the keyboard, like "KeyQ".
   * Tooltips show the first.
   */
  keys: [string, ...string[]];
};

export const COMMANDS = {
  "tool-bulldoze": { label: "Bulldoze", keys: ["b"] },
  "tool-road": { label: "Road", keys: ["r"] },
  "tool-rail": { label: "Rail", keys: ["l"] },
  "tool-wire": { label: "Power line", keys: ["j"] },
  "tool-homes": { label: "Homes", keys: ["h"] },
  "tool-shops": { label: "Shops", keys: ["p"] },
  "tool-works": { label: "Works", keys: ["k"] },
  "tool-park": { label: "Park", keys: ["t"] },
  "tool-police": { label: "Police station", keys: ["g"] },
  "tool-fire": { label: "Fire station", keys: ["f"] },
  "tool-coal": { label: "Coal plant", keys: ["c"] },
  "tool-nuclear": { label: "Nuclear plant", keys: ["n"] },
  "tool-stadium": { label: "Stadium", keys: ["u"] },
  "tool-seaport": { label: "Seaport", keys: ["o"] },
  "tool-airport": { label: "Airport", keys: ["i"] },
  use: { label: "Select or build at the middle", keys: ["Enter"] },
  cancel: { label: "Cancel or put the tool down", keys: ["Escape"] },
  pause: { label: "Pause or carry on", keys: ["Space"] },
  "speed-1": { label: "Slow", keys: ["1"] },
  "speed-2": { label: "Normal", keys: ["2"] },
  "speed-3": { label: "Fast", keys: ["3"] },
  "speed-4": { label: "Fastest", keys: ["4"] },
  "zoom-in": { label: "Zoom in", keys: ["+", "="] },
  "zoom-out": { label: "Zoom out", keys: ["-"] },
  "zoom-whole": { label: "Show the whole map", keys: ["0"] },
  "turn-left": { label: "Turn the map left", keys: ["KeyQ"] },
  "turn-right": { label: "Turn the map right", keys: ["KeyE"] },
  layer: { label: "Next map layer", keys: ["v"] },
  time: { label: "Day, dusk or night", keys: ["y"] },
  budget: { label: "Budget", keys: ["m"] },
  report: { label: "City report", keys: ["7"] },
  graphs: { label: "Graphs", keys: ["8"] },
  news: { label: "News", keys: ["9"] },
  mute: { label: "Mute or unmute", keys: ["x"] },
  keys: { label: "Keys", keys: ["?"] },
} satisfies Record<`tool-${Tool}`, Command> & Record<string, Command>;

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

const KEYS = new Set<string>(Object.values(COMMANDS).flatMap(({ keys }) => keys));
/** Whether this types a command's character. A place on the keyboard doesn't count. */
export const typesCommand = (event: Press) => KEYS.has(combo(event) ?? "");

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
  if (!pressed) return;
  // A place on the keyboard only counts without Cmd or Ctrl.
  const place = pressed.startsWith("mod+") ? null : event.code;
  for (const [id, run] of Object.entries(actions)) {
    const { keys }: Command = COMMANDS[id as CommandId];
    if (!keys.includes(pressed) && !(place && keys.includes(place))) continue;
    event.preventDefault();
    return run();
  }
}

/** A key as the player knows it: "mod+z" is "⌘Z" on a Mac and "Ctrl+Z" elsewhere. */
export function keyLabel(keys: string, mac = onMac): string {
  const [, mod, shift, key] = /^(mod\+)?(shift\+)?(.+)$/.exec(keys)!;
  const letter = key!.replace(/^Key/, "");
  const name = letter.length === 1 ? letter.toUpperCase() : letter;
  if (mac) return (shift ? "⇧" : "") + (mod ? "⌘" : "") + name;
  return (mod ? "Ctrl+" : "") + (shift ? "Shift+" : "") + name;
}

/** For a button's `title`: "Zoom in (+)". */
export const tooltip = (id: CommandId) =>
  `${COMMANDS[id].label} (${keyLabel(COMMANDS[id].keys[0])})`;
