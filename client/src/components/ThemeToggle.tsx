import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const KEY = "filing-watch-theme";
export type DeskTheme = "dark" | "light";

/** Dark unless the machine asks for light. A saved choice wins over the machine. */
export function systemTheme(): DeskTheme {
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function readTheme(): DeskTheme {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    /* storage unavailable */
  }
  return systemTheme();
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
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(KEY);
      } catch {
        /* ignore */
      }
      if (saved !== "dark" && saved !== "light") setTheme(systemTheme());
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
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
