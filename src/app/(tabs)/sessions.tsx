import { useEffect, useMemo, useState } from 'react';
import { Alert, Switch, View } from 'react-native';
import { useApp } from '../../lib/appState';
import { formatDuration, formatMinutes } from '../../lib/storage';
import { useNowMs } from '../../lib/useNow';
import { presentAppPicker } from '../../lib/screenTime';
import { DISTRACTOR_APPS, type SessionMode } from '../../lib/types';
import { Card, Chip, Muted, Notice, PrimaryButton, Screen, SectionTitle, Title } from '../../components/ui';
import { theme } from '../../lib/theme';

const DURATIONS = [15, 25, 45, 60, 90];


export default function SessionsScreen() {
  const { activeSession, sessions, startSession, endActiveSession, blockerStatus } = useApp();
  const [mode, setMode] = useState<SessionMode>('focus');
  const [duration, setDuration] = useState(25);
  const [selected, setSelected] = useState<string[]>([DISTRACTOR_APPS[0].appId, DISTRACTOR_APPS[1].appId]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const now = useNowMs();

  const remainingMs = activeSession ? Date.parse(activeSession.endsAt) - now : 0;
  const progress = useMemo(() => {
    if (!activeSession) return 0;
    const total = activeSession.durationMinutes * 60 * 1000;
    return Math.min(1, Math.max(0, 1 - remainingMs / total));
  }, [activeSession, remainingMs]);

  // Timer reached zero while the screen is open -> complete it (native shield is
  // also scheduled to drop at endsAt; this syncs XP/history).
  useEffect(() => {
    if (activeSession && remainingMs <= 0) {
      void endActiveSession(true).then(setMessage);
    }
  }, [activeSession, remainingMs, endActiveSession]);

  async function start() {
    if (selected.length === 0) {
      setMessage('Pick at least one app to block.');
      return;
    }
    setBusy(true);
    try {
      const blockedApps = DISTRACTOR_APPS.filter((a) => selected.includes(a.appId));
      const { nativeDetail } = await startSession({ mode, durationMinutes: duration, blockedApps });
      setMessage(
        mode === 'beast'
          ? `Beast Mode on for ${duration} minutes. ${nativeDetail}`
          : `Focus session started for ${duration} minutes. ${nativeDetail}`,
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not start the session.');
    } finally {
      setBusy(false);
    }
  }

  async function endEarly() {
    if (!activeSession) return;
    if (activeSession.mode === 'beast') {
      const result = await endActiveSession(false);
      setMessage(result);
      return;
    }
    Alert.alert('End session early?', 'You will not earn XP for this session.', [
      { text: 'Keep going', style: 'cancel' },
      {
        text: 'End early',
        style: 'destructive',
        onPress: () => void endActiveSession(false).then(setMessage),
      },
    ]);
  }

  const history = sessions.slice(0, 8);

  return (
    <Screen>
      <Title>Sessions</Title>
      <Muted>Pick the apps that steal your time, set a timer, and be present. Beast Mode means no early exit.</Muted>

      {blockerStatus && !blockerStatus.available ? (
        <Notice>{blockerStatus.detail} The countdown and XP still work in-app.</Notice>
      ) : null}
      {message ? <Notice tone="info">{message}</Notice> : null}

      {activeSession ? (
        <Card>
          <SectionTitle>
            {activeSession.mode === 'beast' ? '🔒 Beast Mode active' : 'Focus session active'}
          </SectionTitle>
          <View style={{ alignItems: 'center', paddingVertical: 8 }}>
            <Muted>{formatDuration(remainingMs)} remaining of {activeSession.durationMinutes}m</Muted>
          </View>
          <View
            style={{
              height: 10,
              borderRadius: 999,
              backgroundColor: theme.colors.border,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                width: `${Math.round(progress * 100)}%`,
                height: '100%',
                backgroundColor: activeSession.mode === 'beast' ? theme.colors.beast : theme.colors.primary,
              }}
            />
          </View>
          <Muted>Blocked: {activeSession.blockedApps.map((a) => a.label).join(', ')}</Muted>
          {activeSession.mode === 'beast' ? (
            <Muted>
              Beast Mode is locked by the operating system until the timer ends. Closing BeHere or trying to
              open a blocked app will show the blocking screen instead.
            </Muted>
          ) : (
            <PrimaryButton label="End session early (no XP)" variant="ghost" onPress={() => void endEarly()} disabled={busy} />
          )}
        </Card>
      ) : (
        <Card>
          <SectionTitle>Mode</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Chip label="Focus (can end early)" selected={mode === 'focus'} onPress={() => setMode('focus')} />
            <Chip label="🔒 Beast Mode (locked)" selected={mode === 'beast'} onPress={() => setMode('beast')} />
          </View>
          <Muted>
            {mode === 'beast'
              ? 'Duration is fixed. Selected apps stay blocked by the OS until the timer ends — no override.'
              : 'Flexible timer. Ending early forfeits XP for this session.'}
          </Muted>

          <SectionTitle>Duration (minutes)</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {DURATIONS.map((d) => (
              <Chip key={d} label={`${d}m`} selected={duration === d} onPress={() => setDuration(d)} />
            ))}
          </View>

          <SectionTitle>Apps to block</SectionTitle>
          {DISTRACTOR_APPS.map((app) => {
            const on = selected.includes(app.appId);
            return (
              <View key={app.appId} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View>
                  <Muted>
                    {app.label} · {app.category}
                  </Muted>
                </View>
                <Switch
                  value={on}
                  onValueChange={(v) =>
                    setSelected((prev) => (v ? [...prev, app.appId] : prev.filter((id) => id !== app.appId)))
                  }
                />
              </View>
            );
          })}
          <Muted>
            Android: these map to real app packages. iOS: use the system picker below — Apple does not expose
            app names/tokens to JavaScript.
          </Muted>
          <PrimaryButton
            variant="ghost"
            label="Choose apps (iOS Screen Time picker)"
            onPress={() =>
              void presentAppPicker().then((r) =>
                setMessage(
                  r.selectedCount > 0
                    ? `${r.selectedCount} app/category selection(s) saved by the system picker.`
                    : 'No system selection made (or not on iOS with the native module linked).',
                ),
              )
            }
          />

          <PrimaryButton
            label={mode === 'beast' ? `Start Beast Mode — ${duration}m locked` : `Start focus session — ${duration}m`}
            variant={mode === 'beast' ? 'beast' : 'primary'}
            disabled={busy}
            onPress={() => void start()}
          />
        </Card>
      )}

      <SectionTitle>History</SectionTitle>
      {history.length === 0 ? (
        <Muted>No sessions yet. Your completed sessions will appear here with XP earned.</Muted>
      ) : (
        history.map((s) => (
          <Card key={s.id}>
            <Muted>
              {s.mode === 'beast' ? '🔒 Beast' : 'Focus'} · {formatMinutes(s.durationMinutes)} ·{' '}
              {s.completedAt ? `Completed · +${s.xpEarned} XP` : s.abandonedAt ? 'Ended early · 0 XP' : 'Running'}
            </Muted>
            <Muted>
              {new Date(s.startedAt).toLocaleString()} · {s.blockedApps.map((a) => a.label).join(', ')}
            </Muted>
          </Card>
        ))
      )}
    </Screen>
  );
}
