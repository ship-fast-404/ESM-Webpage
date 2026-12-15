"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

type Theme = "light" | "dark";

/** Light / dark switch. The starting theme is set before paint in app/layout.tsx (saved choice, else the device setting). */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);     // unknown until mounted, so server and client markup agree
  useEffect(() => { setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light"); }, []);
  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { window.localStorage.setItem("esm-theme", next); } catch { /* the choice just will not be remembered */ }
    setTheme(next);
  };
  return (
    <button type="button" data-theme-toggle onClick={toggle} aria-pressed={theme === "dark"} title={theme === "dark" ? "Switch to the light theme" : "Switch to the dark theme"}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-ink-line bg-surface text-ink-soft transition-colors hover:border-teal hover:text-teal-deep">
      {theme === "dark" ? <Sun className="h-[18px] w-[18px]" aria-hidden="true" /> : <Moon className="h-[18px] w-[18px]" aria-hidden="true" />}
      <span className="sr-only">Dark theme</span>
    </button>
  );
}
