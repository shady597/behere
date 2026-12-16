import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { storage } from './storage';
import type { Theme, ThemeMode, ThemeColors } from './theme';
import { getTheme, defaultThemeMode } from './theme';

interface ThemeContextValue {
  theme: Theme;
  colors: ThemeColors;
  mode: ThemeMode;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(defaultThemeMode);

  useEffect(() => {
    let cancelled = false;
    storage.getThemeMode?.().then((stored) => {
      if (!cancelled && stored) setMode(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleTheme = () => {
    setMode((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const setTheme = (newMode: ThemeMode) => {
    setMode(newMode);
  };

  useEffect(() => {
    try {
      storage.saveThemeMode?.(mode);
    } catch {
      // ignore
    }
  }, [mode]);

  const theme = useMemo(() => getTheme(mode), [mode]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      colors: theme.colors,
      mode,
      toggleTheme,
      setTheme,
    }),
    [theme, mode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}