import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const KEY = "filing-watch-theme";
export type DeskTheme = "dark" | "light";

/** Dark on every device until the reader picks Light with the toggle. */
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
      aria-label={dark ? "Switch to Ledger Light" : "Switch to the dark desk"}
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
      <span>{dark ? "Light" : "Dark"}</span>
    </button>
  );
}
