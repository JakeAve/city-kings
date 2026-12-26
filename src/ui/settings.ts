// The player's own settings, kept by the browser. Without storage they last until the page is closed.

import { STORAGE } from "../save/store";

type Setting = "time" | "theme" | "guide";

export function recall(setting: Setting): string | null {
  try {
    return localStorage.getItem(`${STORAGE}/${setting}`);
  } catch {
    return null;
  }
}
export function store(setting: Setting, value: string) {
  try {
    localStorage.setItem(`${STORAGE}/${setting}`, value);
  } catch {
    // Blocked or full.
  }
}

export const THEMES = [
  { theme: "system", name: "Automatic", scheme: "light dark" },
  { theme: "light", name: "Light", scheme: "light" },
  { theme: "dark", name: "Dark", scheme: "dark" },
] as const;
export type Theme = (typeof THEMES)[number]["theme"];

export const themeNow = (): Theme =>
  THEMES.find(({ theme }) => theme === recall("theme"))?.theme ?? "system";
/** Every color in the tokens follows `color-scheme`. */
export function setTheme(theme: Theme) {
  store("theme", theme);
  document.documentElement.style.colorScheme = THEMES.find((each) => each.theme === theme)!.scheme;
}
