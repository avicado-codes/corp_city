// Light / dark / follow-the-system theme. The resolved theme lives on <html data-theme>, set before
// first paint by the inline script in index.html, then kept in sync here.
import { useSyncExternalStore } from "react";

export type ThemeMode = "light" | "dark" | "system";
export type Theme = "light" | "dark";

const KEY = "corp.theme";
const media = typeof matchMedia !== "undefined" ? matchMedia("(prefers-color-scheme: dark)") : null;
const listeners = new Set<() => void>();

function readMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

let mode: ThemeMode = readMode();
const resolve = (m: ThemeMode): Theme => (m === "system" ? (media?.matches ? "dark" : "light") : m);
let theme: Theme = resolve(mode);

function apply() {
  theme = resolve(mode);
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  listeners.forEach((l) => l());
}

media?.addEventListener("change", () => mode === "system" && apply());
if (typeof document !== "undefined") apply();

export function setThemeMode(next: ThemeMode) {
  mode = next;
  try {
    if (next === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
  } catch {
    /* private window: the choice lasts for this tab only */
  }
  // Cross-fade colours for this one switch, not on every hover.
  const root = document.documentElement;
  root.classList.add("theme-switching");
  apply();
  window.setTimeout(() => root.classList.remove("theme-switching"), 420);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useTheme = () => useSyncExternalStore(subscribe, () => theme, () => "light" as Theme);
export const useThemeMode = () => useSyncExternalStore(subscribe, () => mode, () => "system" as ThemeMode);
