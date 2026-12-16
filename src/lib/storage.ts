import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppUsage, LocalUser, PresentSession } from './types';

const KEYS = {
  localAccount: 'behere.localAccount.v1',
  user: 'behere.user.v1',
  sessions: 'behere.sessions.v1',
  usageCache: 'behere.usageCache.v1',
  themeMode: 'behere.themeMode.v1',
} as const;

async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export const storage = {
  async getLocalAccount(): Promise<{ email: string; displayName: string } | null> {
    return readJson(KEYS.localAccount);
  },
  async saveLocalAccount(account: { email: string; displayName: string }): Promise<void> {
    await writeJson(KEYS.localAccount, account);
  },
  async getUser(): Promise<LocalUser | null> {
    return readJson(KEYS.user);
  },
  async saveUser(user: LocalUser | null): Promise<void> {
    if (user) await writeJson(KEYS.user, user);
    else await AsyncStorage.removeItem(KEYS.user);
  },
  async getSessions(): Promise<PresentSession[]> {
    return (await readJson<PresentSession[]>(KEYS.sessions)) ?? [];
  },
  async saveSessions(sessions: PresentSession[]): Promise<void> {
    await writeJson(KEYS.sessions, sessions);
  },
  async getUsageCache(): Promise<AppUsage[]> {
    return (await readJson<AppUsage[]>(KEYS.usageCache)) ?? [];
  },
  async saveUsageCache(rows: AppUsage[]): Promise<void> {
    await writeJson(KEYS.usageCache, rows);
  },
  async getThemeMode(): Promise<'light' | 'dark' | null> {
    return readJson(KEYS.themeMode);
  },
  async saveThemeMode(mode: 'light' | 'dark'): Promise<void> {
    await writeJson(KEYS.themeMode, mode);
  },
};

export function newId(prefix = 'ses'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatMinutes(total: number): string {
  if (total < 60) return `${Math.round(total)}m`;
  const h = Math.floor(total / 60);
  const m = Math.round(total % 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}
