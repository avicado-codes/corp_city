import { Monitor, Moon, Sun } from "lucide-react";
import { setThemeMode, useTheme, useThemeMode, type ThemeMode } from "../lib/theme";

const NEXT: Record<ThemeMode, ThemeMode> = { system: "light", light: "dark", dark: "system" };
const WORD: Record<ThemeMode, string> = { system: "Theme follows your system", light: "Light theme", dark: "Dark theme" };

/** One button that cycles light → dark → system. The icon turns over on each switch. */
export function ThemeToggle({ size = 34 }: { size?: number }) {
  const mode = useThemeMode();
  const theme = useTheme();
  const Icon = mode === "system" ? Monitor : theme === "dark" ? Moon : Sun;
  return (
    <button
      type="button"
      className="btn btn-ghost theme-toggle"
      onClick={() => setThemeMode(NEXT[mode])}
      aria-label={`${WORD[mode]}. Switch to ${WORD[NEXT[mode]].toLowerCase()}.`}
      title={`${WORD[mode]} · click for ${WORD[NEXT[mode]].toLowerCase()}`}
      style={{ width: size, height: size, padding: 0, borderRadius: 10 }}
    >
      <Icon key={mode} size={17} className="theme-icon" />
    </button>
  );
}
