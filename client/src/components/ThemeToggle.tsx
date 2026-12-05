import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const KEY = "filing-watch-theme";
export type DeskTheme = "dark" | "light";

/** Saved choice wins. The first visit is the dark desk, not the device setting. */
export function readTheme(): DeskTheme {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    /* storage unavailable */
  }
  return "dark";
}

export function applyTheme(theme: DeskTheme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<DeskTheme>(() => readTheme());
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
  const dark = theme === "dark";
  return (
    <button
      type="button"
      className="theme-toggle"
      data-testid="theme-toggle"
      aria-pressed={dark}
      aria-label={dark ? "Dark theme. Switch to light" : "Light theme. Switch to dark"}
      onClick={() => {
        const next: DeskTheme = dark ? "light" : "dark";
        try {
          localStorage.setItem(KEY, next);
        } catch {
          /* ignore */
        }
        setTheme(next);
      }}
    >
      {dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
      <span>{dark ? "Switch to light" : "Switch to dark"}</span>
    </button>
  );
}
