import { requireNativeModule } from 'expo';
import type { AppUsage, BlockerStatus, PresentSession } from '../../../src/lib/types';

export interface NativeBlocker {
  getStatus(): Promise<BlockerStatus>;
  requestAuthorization(): Promise<BlockerStatus>;
  presentAppPicker(): Promise<{ selectedCount: number }>;
  startBlocking(session: PresentSession): Promise<{ started: boolean; detail: string }>;
  stopBlocking(sessionId: string, force: boolean): Promise<{ stopped: boolean; detail: string }>;
  getUsageReport(days: number): Promise<AppUsage[]>;
  openUsageAccessSettings(): Promise<boolean>;
  openAccessibilitySettings(): Promise<boolean>;
}

/**
 * Direct typed access to the local module. App code should go through
 * src/lib/screenTime.ts, which falls back to demo behaviour when this module
 * is not linked (Expo Go / web). Re-exported here so the module is usable
 * standalone, following the create-expo-module local-module layout.
 */
export default requireNativeModule<NativeBlocker>('BepresentBlocker');
