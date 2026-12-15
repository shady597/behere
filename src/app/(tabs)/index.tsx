import { useMemo } from 'react';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useApp } from '../../lib/appState';
import { useAuth } from '../../lib/auth';
import { dayKey, formatDuration, formatMinutes } from '../../lib/storage';
import { useNowMs } from '../../lib/useNow';
import { GlassCard, Muted, Notice, PrimaryButton, Screen, SectionTitle, Stat, Title } from '../../components/ui';

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { activeSession, usage, blockerStatus, totalXp, completedCount, focusMinutes, refreshBlockerStatus } = useApp();
  const now = useNowMs();

  const todayMinutes = useMemo(() => {
    if (!usage) return 0;
    const today = dayKey(new Date());
    return usage.rows.filter((r) => r.date === today).reduce((s, r) => s + r.minutes, 0);
  }, [usage]);

  const remainingMs = activeSession ? Date.parse(activeSession.endsAt) - now : 0;

  return (
    <Screen>
      <Title>Hi{user?.displayName ? `, ${user.displayName.split(' ')[0]}` : ''} 👋</Title>
      <Muted>Less scrolling, more life. Start a Present Session when you want to put the phone down.</Muted>

      {activeSession ? (
        <GlassCard strong>
          <SectionTitle>
            {activeSession.mode === 'beast' ? '🔒 Beast Mode session running' : 'Present Session running'}
          </SectionTitle>
          <Muted>
            {formatDuration(remainingMs)} left · {activeSession.blockedApps.length} app(s) blocked
            {activeSession.mode === 'beast' ? ' · cannot be ended early' : ''}
          </Muted>
          <PrimaryButton label="Open session" onPress={() => router.push('/sessions')} variant={activeSession.mode === 'beast' ? 'beast' : 'primary'} />
        </GlassCard>
      ) : (
        <PrimaryButton label="Start a Present Session" onPress={() => router.push('/sessions')} />
      )}

      <GlassCard>
        <View style={{ flexDirection: 'row' }}>
          <Stat value={formatMinutes(todayMinutes)} label="Screen time today" />
          <Stat value={String(totalXp)} label="XP earned" />
          <Stat value={String(completedCount)} label="Sessions done" />
          <Stat value={formatMinutes(focusMinutes)} label="Time present" />
        </View>
      </GlassCard>

      {blockerStatus && !blockerStatus.available ? (
        <Notice>{blockerStatus.detail}</Notice>
      ) : blockerStatus && !blockerStatus.authorized ? (
        <Notice>
          Real blocking is not authorized yet. Open Settings to grant Screen Time (iOS) or Usage Access +
          Accessibility (Android) permission, then refresh the status.
        </Notice>
      ) : blockerStatus?.authorized ? (
        <Notice tone="info">✅ Real app-blocking is authorized on this device.</Notice>
      ) : null}

      <GlassCard>
        <SectionTitle>Beast Mode, explained</SectionTitle>
        <Muted>
          Focus sessions can be ended early (no XP). Beast Mode locks your selected distracting apps until the
          timer ends — the lock is enforced by the operating system (Android Accessibility Service / iOS Screen
          Time shield), not just this screen, so closing BeHere does not break it.
        </Muted>
        <PrimaryButton
          variant="ghost"
          label={blockerStatus?.available ? 'Refresh permission status' : 'Status unavailable in demo'}
          disabled={!blockerStatus?.available}
          onPress={() => void refreshBlockerStatus()}
        />
      </GlassCard>

      <Muted>
        Today&apos;s screen time{usage?.source === 'demo' ? ' (demo data — build a development build on a real device for actual usage stats)' : ''}:{' '}
        {formatMinutes(todayMinutes)}. See Reports for the breakdown.
      </Muted>
    </Screen>
  );
}
