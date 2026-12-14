import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useApp } from '../../lib/appState';
import { dayKey, formatMinutes } from '../../lib/storage';
import { Card, Chip, Muted, Notice, PrimaryButton, Screen, SectionTitle, Stat, Title } from '../../components/ui';
import { theme } from '../../lib/theme';

export default function ReportsScreen() {
  const { usage, refreshUsage } = useApp();
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void refreshUsage(days);
  }, [days, refreshUsage]);

  async function refresh() {
    setBusy(true);
    try {
      await refreshUsage(days);
    } finally {
      setBusy(false);
    }
  }

  const totals = useMemo(() => {
    const rows = usage?.rows ?? [];
    const byApp = new Map<string, { label: string; minutes: number; opens: number }>();
    for (const r of rows) {
      const cur = byApp.get(r.appId) ?? { label: r.label, minutes: 0, opens: 0 };
      cur.minutes += r.minutes;
      cur.opens += r.opens;
      byApp.set(r.appId, cur);
    }
    const apps = [...byApp.entries()]
      .map(([appId, v]) => ({ appId, ...v }))
      .sort((a, b) => b.minutes - a.minutes);

    const byDay = new Map<string, number>();
    for (const r of rows) byDay.set(r.date, (byDay.get(r.date) ?? 0) + r.minutes);
    const dayList = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));

    return {
      apps,
      dayList,
      totalMinutes: apps.reduce((s, a) => s + a.minutes, 0),
      totalOpens: apps.reduce((s, a) => s + a.opens, 0),
      maxAppMinutes: apps[0]?.minutes ?? 0,
      maxDayMinutes: Math.max(0, ...dayList.map(([, m]) => m)),
    };
  }, [usage]);

  const sourceNote =
    usage?.source === 'demo'
      ? 'Demo data: shown because no native usage access is available in this build (Expo Go/web). On a real Android dev build this comes from UsageStats; on iOS it requires a DeviceActivityReport extension.'
      : usage?.source === 'android-usage-stats'
        ? 'Live data from Android Usage Stats for this device.'
        : 'Live data via iOS DeviceActivity.';

  return (
    <Screen>
      <Title>Screen Time</Title>
      <Muted>Where your minutes and opens went. Use this to pick what to block next.</Muted>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[7, 30].map((d) => (
          <Chip key={d} label={`Last ${d} days`} selected={days === d} onPress={() => setDays(d)} />
        ))}
        <Chip label={busy ? 'Refreshing…' : 'Refresh'} onPress={() => void refresh()} />
      </View>

      <Notice tone={usage?.source === 'demo' ? 'warn' : 'info'}>{sourceNote}</Notice>

      <Card>
        <View style={{ flexDirection: 'row' }}>
          <Stat value={formatMinutes(totals.totalMinutes)} label={`Total (${days}d)`} />
          <Stat value={formatMinutes(days > 0 ? totals.totalMinutes / days : 0)} label="Per day avg" />
          <Stat value={String(totals.totalOpens)} label="App opens" />
        </View>
      </Card>

      <SectionTitle>By day</SectionTitle>
      {totals.dayList.length === 0 ? (
        <Muted>No usage recorded yet. Grant usage access in Settings, use the phone for a while, then refresh.</Muted>
      ) : (
        <Card>
          {totals.dayList.map(([date, minutes]) => (
            <View key={date} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Muted>
                  {date === dayKey(new Date())
                    ? 'Today'
                    : new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                </Muted>
                <Muted>{formatMinutes(minutes)}</Muted>
              </View>
              <View style={{ height: 8, borderRadius: 999, backgroundColor: theme.colors.border, overflow: 'hidden' }}>
                <View
                  style={{
                    height: '100%',
                    width: `${totals.maxDayMinutes > 0 ? Math.round((minutes / totals.maxDayMinutes) * 100) : 0}%`,
                    backgroundColor: theme.colors.primary,
                  }}
                />
              </View>
            </View>
          ))}
        </Card>
      )}

      <SectionTitle>By app</SectionTitle>
      {totals.apps.length === 0 ? (
        <Muted>No per-app usage yet.</Muted>
      ) : (
        totals.apps.map((app) => (
          <Card key={app.appId}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Muted>
                {app.label} — {formatMinutes(app.minutes)} · {app.opens} opens
              </Muted>
            </View>
            <View style={{ height: 8, borderRadius: 999, backgroundColor: theme.colors.border, overflow: 'hidden' }}>
              <View
                style={{
                  height: '100%',
                  width: `${totals.maxAppMinutes > 0 ? Math.round((app.minutes / totals.maxAppMinutes) * 100) : 0}%`,
                  backgroundColor: theme.colors.beast,
                }}
              />
            </View>
          </Card>
        ))
      )}

      <PrimaryButton variant="ghost" label="How to get real data" onPress={() => setDays(days)} disabled />
      <Muted>
        Android: Settings → grant Usage Access + Accessibility, then refresh. iOS: Screen Time authorization
        plus a DeviceActivityReport extension (see modules/bepresent-blocker/README.md) — raw per-app minutes are
        intentionally not exposed to the main app by Apple.
      </Muted>
    </Screen>
  );
}
