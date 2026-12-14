import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { newId, storage } from './storage';
import { supabase } from './supabase';
import { useAuth } from './auth';
import { getBlockerStatus, getUsageReport, startBlocking, stopBlocking } from './screenTime';
import type { AppUsage, BlockerStatus, PresentSession, SessionMode, UsageReport } from './types';

interface AppContextValue {
  sessions: PresentSession[];
  activeSession: PresentSession | null;
  usage: UsageReport | null;
  blockerStatus: BlockerStatus | null;
  startSession: (input: { mode: SessionMode; durationMinutes: number; blockedApps: PresentSession['blockedApps'] }) => Promise<{ session: PresentSession; nativeDetail: string }>;
  endActiveSession: (completed: boolean) => Promise<string>;
  refreshUsage: (days?: number) => Promise<UsageReport>;
  refreshBlockerStatus: () => Promise<BlockerStatus>;
  totalXp: number;
  completedCount: number;
  focusMinutes: number;
}

const AppContext = createContext<AppContextValue | null>(null);

async function syncSessionToCloud(session: PresentSession, userId: string) {
  if (!supabase || userId.startsWith('local:')) return;
  try {
    await supabase.from('sessions').upsert({
      id: session.id,
      user_id: userId,
      mode: session.mode,
      duration_minutes: session.durationMinutes,
      blocked_apps: session.blockedApps,
      started_at: session.startedAt,
      ends_at: session.endsAt,
      completed_at: session.completedAt ?? null,
      xp_earned: session.xpEarned,
    });
  } catch {
    // Local copy is the source of truth on-device; cloud sync is best-effort.
  }
}

async function syncUsageToCloud(rows: AppUsage[], userId: string) {
  if (!supabase || userId.startsWith('local:') || rows.length === 0) return;
  try {
    await supabase.from('daily_usage').upsert(
      rows.map((r) => ({
        user_id: userId,
        day: r.date,
        app_id: r.appId,
        label: r.label,
        minutes: r.minutes,
        opens: r.opens,
      })),
      { onConflict: 'user_id,day,app_id' },
    );
  } catch {
    // best-effort
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<PresentSession[]>([]);
  const [usage, setUsage] = useState<UsageReport | null>(null);
  const [blockerStatus, setBlockerStatus] = useState<BlockerStatus | null>(null);
  const sessionsRef = useRef<PresentSession[]>([]);

  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  const persist = useCallback(async (next: PresentSession[]) => {
    sessionsRef.current = next;
    setSessions(next);
    await storage.saveSessions(next);
  }, []);

  const refreshBlockerStatus = useCallback(async () => {
    const status = await getBlockerStatus();
    setBlockerStatus(status);
    return status;
  }, []);

  const refreshUsage = useCallback(
    async (days = 7) => {
      const report = await getUsageReport(days);
      setUsage(report);
      await storage.saveUsageCache(report.rows);
      if (user) void syncUsageToCloud(report.rows, user.id);
      return report;
    },
    [user],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const loaded = await storage.getSessions();
      // A session whose timer elapsed while the app was closed counts as completed.
      const now = Date.now();
      const reconciled = loaded.map((s) => {
        if (!s.completedAt && !s.abandonedAt && Date.parse(s.endsAt) <= now) {
          return { ...s, completedAt: s.endsAt, xpEarned: s.durationMinutes };
        }
        return s;
      });
      if (!cancelled) {
        sessionsRef.current = reconciled;
        setSessions(reconciled);
        if (JSON.stringify(reconciled) !== JSON.stringify(loaded)) await storage.saveSessions(reconciled);
      }
      if (!cancelled) {
        void refreshUsage(7);
        void refreshBlockerStatus();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id, refreshUsage, refreshBlockerStatus]);

  // Expire sessions in the background (e.g. user stays on Home): when endsAt
  // passes, mark completed and ask the native side to lift the shield.
  useEffect(() => {
    const timer = setInterval(() => {
      const all = sessionsRef.current;
      const now = Date.now();
      const expired = all.filter((s) => !s.completedAt && !s.abandonedAt && Date.parse(s.endsAt) <= now);
      if (expired.length === 0) return;
      const expiredIds = new Set(expired.map((s) => s.id));
      void persist(
        all.map((s) => (expiredIds.has(s.id) ? { ...s, completedAt: s.endsAt, xpEarned: s.durationMinutes } : s)),
      );
      for (const s of expired) void stopBlocking(s.id, true);
    }, 5000);
    return () => clearInterval(timer);
  }, [persist]);

  const activeSession = useMemo(
    () => sessions.find((s) => !s.completedAt && !s.abandonedAt) ?? null,
    [sessions],
  );

  const startSession: AppContextValue['startSession'] = useCallback(
    async ({ mode, durationMinutes, blockedApps }) => {
      const startedAt = new Date();
      const session: PresentSession = {
        id: newId('ses'),
        mode,
        durationMinutes,
        blockedApps,
        startedAt: startedAt.toISOString(),
        endsAt: new Date(startedAt.getTime() + durationMinutes * 60 * 1000).toISOString(),
        completedAt: null,
        abandonedAt: null,
        xpEarned: 0,
      };
      await persist([session, ...sessionsRef.current]);
      const native = await startBlocking(session);
      if (user) void syncSessionToCloud(session, user.id);
      return { session, nativeDetail: native.detail };
    },
    [persist, user],
  );

  const endActiveSession = useCallback(
    async (completed: boolean) => {
      const all = sessionsRef.current;
      const active = all.find((s) => !s.completedAt && !s.abandonedAt);
      if (!active) return 'No active session.';
      const native = await stopBlocking(active.id, completed);
      if (!native.stopped) {
        return native.detail; // Beast Mode lock — native refused.
      }
      const updated: PresentSession = completed
        ? { ...active, completedAt: new Date().toISOString(), xpEarned: active.durationMinutes }
        : { ...active, abandonedAt: new Date().toISOString(), xpEarned: 0 };
      await persist(all.map((s) => (s.id === active.id ? updated : s)));
      if (user) void syncSessionToCloud(updated, user.id);
      return completed
        ? `Session complete. You earned ${updated.xpEarned} XP.`
        : 'Session ended early — no XP earned.';
    },
    [persist, user],
  );

  const stats = useMemo(() => {
    const completed = sessions.filter((s) => s.completedAt);
    return {
      totalXp: completed.reduce((sum, s) => sum + s.xpEarned, 0),
      completedCount: completed.length,
      focusMinutes: completed.reduce((sum, s) => sum + s.durationMinutes, 0),
    };
  }, [sessions]);

  const value = useMemo<AppContextValue>(
    () => ({
      sessions,
      activeSession,
      usage,
      blockerStatus,
      startSession,
      endActiveSession,
      refreshUsage,
      refreshBlockerStatus,
      ...stats,
    }),
    [sessions, activeSession, usage, blockerStatus, startSession, endActiveSession, refreshUsage, refreshBlockerStatus, stats],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}
