import { useState } from 'react';
import { Redirect } from 'expo-router';
import { StyleSheet, TextInput } from 'react-native';
import { useAuth } from '../lib/auth';
import { Card, Muted, Notice, PrimaryButton, Screen, Title } from '../components/ui';
import { theme } from '../lib/theme';

export default function SignInScreen() {
  const { user, mode, signIn, signUp } = useAuth();
  const [isSignUp, setIsSignUp] = useState(true);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Redirect href="/" />;

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      if (isSignUp) {
        if (!displayName.trim()) throw new Error('Please enter your name.');
        await signUp({ displayName, email, password, phone: phone.trim() || undefined });
      } else {
        await signIn({ email, password });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title>BeHere</Title>
      <Muted>
       Cut your screen time with timed focus sessions, Beast Mode, and rewards for staying present — not scrolling.
      </Muted>

      {mode === 'local-demo' ? (
        <Notice>
          Local demo mode: no cloud backend is configured, so this account lives only on this device and the
          password is never stored or sent. Set EXPO_PUBLIC_SUPABASE_URL + EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
          (see behere/.env.example and server/README notes) for real cloud accounts.
        </Notice>
      ) : (
        <Notice tone="info">Cloud mode: accounts, sessions and usage sync to your Supabase project.</Notice>
      )}

      <Card>
        {isSignUp ? (
          <TextInput
            style={styles.input}
            placeholder="Your name"
            value={displayName}
            onChangeText={setDisplayName}
            autoComplete="name"
          />
        ) : null}
        <TextInput
          style={styles.input}
          placeholder="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
        />
        <TextInput
          style={styles.input}
          placeholder="Password (6+ characters)"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={isSignUp ? 'password' : 'current-password'}
        />
        {isSignUp ? (
          <TextInput
            style={styles.input}
            placeholder="Safaricom number for M-Pesa (optional), e.g. 0712 345 678"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
          />
        ) : null}
        {error ? <Muted>{error}</Muted> : null}
        <PrimaryButton
          label={busy ? 'Please wait…' : isSignUp ? 'Create account' : 'Sign in'}
          disabled={busy}
          onPress={() => void submit()}
        />
        <PrimaryButton
          variant="ghost"
          label={isSignUp ? 'Already have an account? Sign in' : 'New here? Create an account'}
          onPress={() => {
            setIsSignUp((v) => !v);
            setError(null);
          }}
        />
      </Card>

      <Muted>
        BeHere is an independent re-creation inspired by screen-time apps like BePresent. It is not affiliated
        with BePresent. Only install and use blocking on devices and apps you own or are authorized to manage.
      </Muted>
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
