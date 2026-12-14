export type SessionMode = 'focus' | 'beast';

export interface BlockedApp {
  /** Android package name, e.g. com.zhiliaoapp.musically (TikTok) */
  appId: string;
  label: string;
  category: string;
}

export interface PresentSession {
  id: string;
  mode: SessionMode;
  durationMinutes: number;
  blockedApps: BlockedApp[];
  startedAt: string; // ISO
  endsAt: string; // ISO
  completedAt?: string | null;
  abandonedAt?: string | null;
  xpEarned: number;
}

export interface AppUsage {
  appId: string;
  label: string;
  date: string; // YYYY-MM-DD
  minutes: number;
  opens: number;
}

export interface UsageReport {
  source: 'android-usage-stats' | 'ios-device-activity' | 'demo';
  days: number;
  rows: AppUsage[];
  generatedAt: string;
}

export interface LocalUser {
  id: string; // Supabase user id when cloud-configured, otherwise `local:<email>`
  email: string;
  displayName: string;
  phone?: string; // E.164-ish Kenyan number used for M-Pesa STK Push
}

export interface BlockerStatus {
  /** Native module linked in this build (false in Expo Go / web). */
  available: boolean;
  platform: string;
  /** iOS Screen Time authorized / Android: usage-access + accessibility granted. */
  authorized: boolean;
  usageAccess: boolean;
  accessibilityEnabled: boolean;
  detail: string;
}

/** Preset distractors offered in the session picker. On Android these map to real
 * packages; on iOS the native picker (FamilyControls) stores opaque tokens and
 * these labels are only display names — see modules/bepresent-blocker/README. */
export const DISTRACTOR_APPS: BlockedApp[] = [
  { appId: 'com.zhiliaoapp.musically', label: 'TikTok', category: 'Social' },
  { appId: 'com.instagram.android', label: 'Instagram', category: 'Social' },
  { appId: 'com.twitter.android', label: 'X (Twitter)', category: 'Social' },
  { appId: 'com.google.android.youtube', label: 'YouTube', category: 'Entertainment' },
  { appId: 'com.facebook.katana', label: 'Facebook', category: 'Social' },
  { appId: 'com.netflix.mediaclient', label: 'Netflix', category: 'Entertainment' },
  { appId: 'com.spotify.music', label: 'Spotify', category: 'Entertainment' },
  { appId: 'com.whatsapp', label: 'WhatsApp', category: 'Chat' },
];
