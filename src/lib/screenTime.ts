import { Platform } from 'react-native';
import { requireNativeModule } from 'expo';
import { dayKey } from './storage';
import { DISTRACTOR_APPS, type AppUsage, type BlockerStatus, type PresentSession, type UsageReport } from './types';

interface NativeBlocker {
  getStatus(): Promise<BlockerStatus>;
  requestAuthorization(): Promise<BlockerStatus>;
  /** iOS: present the FamilyControls app/category picker. Android: no-op (packages come from JS). */
  presentAppPicker?(): Promise<{ selectedCount: number }>;
  startBlocking(session: PresentSession): Promise<{ started: boolean; detail: string }>;
  /** Beast Mode sessions are refused natively until endsAt, even if JS asks to stop. */
  stopBlocking(sessionId: string, force: boolean): Promise<{ stopped: boolean; detail: string }>;
  getUsageReport(days: number): Promise<AppUsage[]>;
  openUsageAccessSettings?(): Promise<boolean>;
  openAccessibilitySettings?(): Promise<boolean>;
}

let cached: NativeBlocker | null | undefined;
function nativeModule(): NativeBlocker | null {
  if (cached !== undefined) return cached;
  try {
    cached = requireNativeModule<NativeBlocker>('BepresentBlocker');
  } catch {
    cached = null; // Expo Go / web / build without the local module
  }
  return cached;
}

export function isNativeBlockerAvailable(): boolean {
  return nativeModule() !== null;
}

const baseStatus = (detail: string): BlockerStatus => ({
  available: false,
  platform: Platform.OS,
  authorized: false,
  usageAccess: false,
  accessibilityEnabled: false,
  detail,
});

export async function getBlockerStatus(): Promise<BlockerStatus> {
  const mod = nativeModule();
  if (!mod) {
    return baseStatus(
      Platform.OS === 'web'
        ? 'Demo mode on web: screen-time reports are simulated and app-blocking is not enforced.'
        : 'Demo mode (Expo Go): build a development build (`eas build --profile development`) to enable real blocking.',
    );
  }
  try {
    return await mod.getStatus();
  } catch (e) {
    return baseStatus(`Native blocker error: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export async function requestAuthorization(): Promise<BlockerStatus> {
  const mod = nativeModule();
  if (!mod) return getBlockerStatus();
  return mod.requestAuthorization();
}

export async function presentAppPicker(): Promise<{ selectedCount: number }> {
  const mod = nativeModule();
  if (!mod?.presentAppPicker) return { selectedCount: 0 };
  return mod.presentAppPicker();
}

export async function openUsageAccessSettings(): Promise<boolean> {
  return nativeModule()?.openUsageAccessSettings?.() ?? false;
}

export async function openAccessibilitySettings(): Promise<boolean> {
  return nativeModule()?.openAccessibilitySettings?.() ?? false;
}

export async function startBlocking(session: PresentSession): Promise<{ started: boolean; detail: string }> {
  const mod = nativeModule();
  if (!mod) {
    return {
      started: false,
      detail: 'Native blocker not linked in this build — session timer runs in-app only (demo).',
    };
  }
  return mod.startBlocking(session);
}

export async function stopBlocking(
  sessionId: string,
  force: boolean,
): Promise<{ stopped: boolean; detail: string }> {
  const mod = nativeModule();
  if (!mod) return { stopped: true, detail: 'Demo mode: no native shield to remove.' };
  return mod.stopBlocking(sessionId, force);
}

/** Deterministic demo usage so reports/profile screens are meaningful in Expo Go & web.
 * Clearly labelled source:'demo' — never presented as real device data. */
function demoUsage(days: number): AppUsage[] {
  const rows: AppUsage[] = [];
  const weights = [
    { app: DISTRACTOR_APPS[4], base: 52, opens: 31 }, // Facebook
    { app: DISTRACTOR_APPS[0], base: 78, opens: 44 }, // TikTok
    { app: DISTRACTOR_APPS[3], base: 64, opens: 12 }, // YouTube
    { app: DISTRACTOR_APPS[7], base: 35, opens: 58 }, // WhatsApp
    { app: DISTRACTOR_APPS[1], base: 41, opens: 36 }, // Instagram
  ];
  for (let d = days - 1; d >= 0; d--) {
    const date = new Date(Date.now() - d * 24 * 3600 * 1000);
    const key = dayKey(date);
    const wave = 0.75 + ((date.getDate() * 7) % 5) / 10; // stable pseudo-variation
    for (const w of weights) {
      rows.push({
        appId: w.app.appId,
        label: w.app.label,
        date: key,
        minutes: Math.round(w.base * wave),
        opens: Math.round(w.opens * wave),
      });
    }
  }
  return rows;
}

export async function getUsageReport(days = 7): Promise<UsageReport> {
  const mod = nativeModule();
  if (mod) {
    try {
      const rows = await mod.getUsageReport(days);
      return {
        source: Platform.OS === 'ios' ? 'ios-device-activity' : 'android-usage-stats',
        days,
        rows,
        generatedAt: new Date().toISOString(),
      };
    } catch {
      // fall through to demo with honest labelling
    }
  }
  return { source: 'demo', days, rows: demoUsage(days), generatedAt: new Date().toISOString() };
}
