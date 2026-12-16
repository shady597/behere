export type ThemeMode = 'light' | 'dark';

interface ThemeColors {
  bg: string;
  card: string;
  cardStrong: string;
  ink: string;
  muted: string;
  primary: string;
  primaryDark: string;
  primarySoft: string;
  beast: string;
  beastBg: string;
  border: string;
  borderStrong: string;
  warn: string;
  warnBg: string;
  overlay: string;
  glass: string;
  glassStrong: string;
  glassDark: string;
}

interface Theme {
  colors: ThemeColors;
  radius: number;
  radiusLg: number;
  spacing: number;
  blur: number;
}

const lightTheme: Theme = {
  colors: {
    bg: '#F0F9FF',
    card: 'rgba(255,255,255,0.72)',
    cardStrong: 'rgba(255,255,255,0.9)',
    ink: '#0C1B2A',
    muted: '#5A7A94',
    primary: '#0EA5E9',
    primaryDark: '#0C4A6E',
    primarySoft: 'rgba(14,165,233,0.12)',
    beast: '#B3261E',
    beastBg: 'rgba(179,38,30,0.08)',
    border: 'rgba(207,232,249,0.6)',
    borderStrong: 'rgba(207,232,249,0.9)',
    warn: '#B7791F',
    warnBg: 'rgba(254,243,220,0.9)',
    overlay: 'rgba(12,27,42,0.35)',
    glass: 'rgba(255,255,255,0.55)',
    glassStrong: 'rgba(255,255,255,0.8)',
    glassDark: 'rgba(12,27,42,0.55)',
  },
  radius: 20,
  radiusLg: 28,
  spacing: 16,
  blur: 18,
};

const darkTheme: Theme = {
  colors: {
    bg: '#0A0F1A',
    card: 'rgba(15,23,42,0.72)',
    cardStrong: 'rgba(15,23,42,0.9)',
    ink: '#F0F9FF',
    muted: '#8CA8C8',
    primary: '#38BDF8',
    primaryDark: '#7DD3FC',
    primarySoft: 'rgba(56,189,248,0.15)',
    beast: '#F87171',
    beastBg: 'rgba(248,113,113,0.12)',
    border: 'rgba(51,65,85,0.6)',
    borderStrong: 'rgba(51,65,85,0.9)',
    warn: '#FBBF24',
    warnBg: 'rgba(251,191,36,0.15)',
    overlay: 'rgba(0,0,0,0.5)',
    glass: 'rgba(15,23,42,0.55)',
    glassStrong: 'rgba(15,23,42,0.8)',
    glassDark: 'rgba(240,249,255,0.1)',
  },
  radius: 20,
  radiusLg: 28,
  spacing: 16,
  blur: 18,
};

export const themes = {
  light: lightTheme,
  dark: darkTheme,
} as const;

export type ThemeModeType = 'light' | 'dark';
export type { Theme, ThemeColors };

export function getTheme(mode: ThemeModeType): Theme {
  return themes[mode];
}

export const defaultThemeMode: ThemeModeType = 'dark';