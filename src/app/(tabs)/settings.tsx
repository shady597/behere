import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/appState';
import {
  openAccessibilitySettings,
  openUsageAccessSettings,
  requestAuthorization,
} from '../../lib/screenTime';
import { normalizeKenyanPhone, pollPaymentStatus, PREMIUM_PLAN, PREMIUM_PRICE_KES, requestStkPush } from '../../lib/payments';
import { Card, Muted, Notice, PrimaryButton, Screen, SectionTitle, Title } from '../../components/ui';
import { theme } from '../../lib/theme';

export default function SettingsScreen() {
  const { user, mode, signOut } = useAuth();
  const { blockerStatus, refreshBlockerStatus } = useApp();
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [payMessage, setPayMessage] = useState<string | null>(null);
  const [payBusy, setPayBusy] = useState(false);
  const [permBusy, setPermBusy] = useState(false);

  async function authorize() {
    setPermBusy(true);
    try {
      await requestAuthorization();
      await refreshBlockerStatus();
    } finally {
      setPermBusy(false);
    }
  }

  async function subscribe() {
    if (!user) return;
    setPayMessage(null);
    setPayBusy(true);
    try {
      const normalized = normalizeKenyanPhone(phone);
      const result = await requestStkPush({ phone: normalized, userId: user.id });
      setPayMessage(
        `${result.customerMessage} Check your phone and enter your M-Pesa PIN. Waiting for confirmation…`,
      );
      // Poll the payments server a few times; entitlement is granted server-side
      // on the Daraja callback, never by this client.
      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const status = await pollPaymentStatus(result.checkoutRequestId);
        if (status.status === 'paid') {
          setPayMessage('✅ Payment confirmed. BeHere Premium is active on your account.');
          return;
        }
        if (status.status === 'failed' || status.status === 'cancelled') {
          setPayMessage(`Payment did not complete: ${status.resultDesc ?? status.status}. No charge was made by BeHere.`);
          return;
        }
      }
      setPayMessage('Still waiting for M-Pesa confirmation. If you paid, Premium will activate automatically once Safaricom confirms.');
    } catch (e) {
      setPayMessage(e instanceof Error ? e.message : 'Payment failed. Please try again.');
    } finally {
      setPayBusy(false);
    }
  }

  return (
    <Screen>
      <Title>Settings</Title>

      <Card>
        <SectionTitle>Account</SectionTitle>
        <Muted>{user?.displayName}</Muted>
        <Muted>{user?.email}</Muted>
        <Muted>{mode === 'cloud' ? 'Cloud account (Supabase)' : 'Local demo account (this device only)'}</Muted>
        <PrimaryButton variant="ghost" label="Sign out" onPress={() => void signOut()} />
      </Card>

      <Card>
        <SectionTitle>Permissions for real blocking</SectionTitle>
        {blockerStatus ? (
          <Muted>
            Native module: {blockerStatus.available ? 'linked' : 'not linked (demo build)'} · Authorized:{' '}
            {blockerStatus.authorized ? 'yes' : 'no'} · Usage access: {blockerStatus.usageAccess ? 'yes' : 'no'} ·
            Accessibility: {blockerStatus.accessibilityEnabled ? 'yes' : 'no'}
          </Muted>
        ) : (
          <Muted>Checking…</Muted>
        )}
        <Muted>{blockerStatus?.detail}</Muted>
        <PrimaryButton
          label={permBusy ? 'Working…' : 'Request authorization'}
          disabled={permBusy || !blockerStatus?.available}
          onPress={() => void authorize()}
        />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              variant="ghost"
              label="Usage Access (Android)"
              disabled={!blockerStatus?.available}
              onPress={() => void openUsageAccessSettings()}
            />
          </View>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              variant="ghost"
              label="Accessibility (Android)"
              disabled={!blockerStatus?.available}
              onPress={() => void openAccessibilitySettings()}
            />
          </View>
        </View>
        <Muted>
          iOS: authorization uses Apple Screen Time (FamilyControls) and needs the Family Controls entitlement
          approved for your App ID. Android: turning on our Accessibility Service lets BeHere detect when a
          blocked app opens — it reads no screen content, text, or keystrokes.
        </Muted>
        <PrimaryButton variant="ghost" label="Refresh status" onPress={() => void refreshBlockerStatus()} />
      </Card>

      <Card>
        <SectionTitle>
          {PREMIUM_PLAN} — KES {PREMIUM_PRICE_KES}/month
        </SectionTitle>
        <Muted>
          Pay with M-Pesa STK Push (Safaricom Daraja). Enter the Safaricom number to charge, approve with your
          PIN on the phone, and Premium activates server-side on Safaricom’s callback. BeHere never sees your PIN.
        </Muted>
        <TextInput
          style={styles.input}
          placeholder="Safaricom number, e.g. 0712 345 678"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoComplete="tel"
        />
        {payMessage ? <Notice tone="info">{payMessage}</Notice> : null}
        <PrimaryButton
          label={payBusy ? 'Waiting for M-Pesa…' : `Pay KES ${PREMIUM_PRICE_KES} with M-Pesa`}
          disabled={payBusy}
          onPress={() => void subscribe()}
        />
        <Muted>
          Requires the payments server in behere/server/mpesa deployed with Daraja credentials and a public
          callback URL. Until then this button explains exactly what is missing instead of pretending to charge.
        </Muted>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: theme.colors.ink,
    backgroundColor: '#fff',
  },
});
