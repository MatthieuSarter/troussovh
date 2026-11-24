import { useEffect, useState } from "react";

export type ThemeChoice = "light" | "dark" | "auto";

/** Same key as the pre-paint script of index.html. */
const THEME_KEY = "troussovh:theme";

function storedChoice(): ThemeChoice {
  try {
    const stored = globalThis.localStorage.getItem(THEME_KEY);
    return stored === "light" || stored === "dark" ? stored : "auto";
  } catch {
    // Storage blocked by the browser: follow the system.
    return "auto";
  }
}

function persistChoice(choice: ThemeChoice): void {
  try {
    if (choice === "auto") {
      globalThis.localStorage.removeItem(THEME_KEY);
    } else {
      globalThis.localStorage.setItem(THEME_KEY, choice);
    }
  } catch {
    // Storage blocked by the browser: the choice lasts until the page is closed.
  }
}

function applyTheme(choice: ThemeChoice): void {
  const dark =
    choice === "dark" || (choice === "auto" && globalThis.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

/** The light/dark/auto theme switcher: persisted, applied to `<html>`, following the OS while on auto. */
export function useTheme(): { choice: ThemeChoice; setChoice: (choice: ThemeChoice) => void } {
  const [choice, setChoice] = useState<ThemeChoice>(storedChoice);

  useEffect(() => {
    persistChoice(choice);
    applyTheme(choice);
    if (choice !== "auto") {
      return undefined;
    }
    const media = globalThis.matchMedia("(prefers-color-scheme: dark)");
    const follow = () => applyTheme("auto");
    media.addEventListener("change", follow);
    return () => media.removeEventListener("change", follow);
  }, [choice]);

  return { choice, setChoice };
}
