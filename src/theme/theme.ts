import { useCallback, useEffect, useState } from "react";

export type AppTheme = "dark" | "light";

export const THEME_STORAGE_KEY = "iphone-mock.theme";

function normalizeTheme(value: string | null | undefined): AppTheme {
  return value === "light" ? "light" : "dark";
}

export function readTheme(): AppTheme {
  if (typeof document !== "undefined") {
    const fromDocument = document.documentElement.dataset.theme;
    if (fromDocument === "dark" || fromDocument === "light") return fromDocument;
  }
  try {
    return normalizeTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "dark";
  }
}

function applyTheme(theme: AppTheme): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeColor) themeColor.content = theme === "dark" ? "#0b0f12" : "#e7e4dc";
}

export function useTheme(): { theme: AppTheme; setTheme: (theme: AppTheme) => void } {
  const [theme, setThemeState] = useState<AppTheme>(readTheme);

  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      /* storage may be disabled */
    }
  }, [theme]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY) setThemeState(normalizeTheme(event.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setTheme = useCallback((next: AppTheme) => setThemeState(next), []);
  return { theme, setTheme };
}
