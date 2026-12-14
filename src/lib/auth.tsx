import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { storage } from './storage';
import { supabase, isCloudConfigured } from './supabase';
import type { LocalUser } from './types';

export type AuthMode = 'cloud' | 'local-demo';

interface AuthContextValue {
  user: LocalUser | null;
  ready: boolean;
  mode: AuthMode;
  signUp: (input: { displayName: string; email: string; password: string; phone?: string }) => Promise<void>;
  signIn: (input: { email: string; password: string }) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function assertPassword(password: string) {
  if (password.length < 6) throw new Error('Password must be at least 6 characters.');
}

/**
 * Cloud mode: Supabase Auth (email + password). New projects confirm email by
 * default, so signUp may return a user with no session until confirmed.
 * Local demo mode: no server, password is never stored or sent — the account
 * record on-device holds only display name + email. Do not use for real users.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<LocalUser | null>(null);
  const [ready, setReady] = useState(false);
  const mode: AuthMode = isCloudConfigured ? 'cloud' : 'local-demo';

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        const u = data.session?.user;
        if (u && !cancelled) {
          setUser({
            id: u.id,
            email: u.email ?? '',
            displayName: (u.user_metadata?.display_name as string) ?? u.email?.split('@')[0] ?? 'BeHere user',
            phone: u.user_metadata?.phone as string | undefined,
          });
        }
        const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
          const su = session?.user;
          if (su) {
            setUser((prev) =>
              prev?.id === su.id
                ? prev
                : {
                    id: su.id,
                    email: su.email ?? prev?.email ?? '',
                    displayName:
                      (su.user_metadata?.display_name as string) ?? prev?.displayName ?? su.email?.split('@')[0] ?? 'BeHere user',
                    phone: (su.user_metadata?.phone as string | undefined) ?? prev?.phone,
                  },
            );
          } else {
            setUser(null);
          }
        });
        setReady(true);
        return () => listener.subscription.unsubscribe();
      }
      const saved = await storage.getUser();
      if (!cancelled && saved) setUser(saved);
      setReady(true);
      return undefined;
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const signUp: AuthContextValue['signUp'] = useCallback(
    async ({ displayName, email, password, phone }) => {
      assertPassword(password);
      const cleanEmail = email.trim().toLowerCase();
      if (supabase) {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { display_name: displayName.trim(), phone: phone?.trim() || undefined } },
        });
        if (error) throw new Error(error.message);
        if (!data.user) throw new Error('Could not create account. Please try signing in.');
        if (!data.session) {
          throw new Error('Account created — check your email to confirm, then sign in.');
        }
        const next: LocalUser = { id: data.user.id, email: cleanEmail, displayName: displayName.trim(), phone: phone?.trim() || undefined };
        setUser(next);
        await storage.saveUser(next);
        return;
      }
      const existing = await storage.getLocalAccount();
      if (existing && existing.email === cleanEmail) {
        throw new Error('An account with this email already exists on this device. Sign in instead.');
      }
      await storage.saveLocalAccount({ email: cleanEmail, displayName: displayName.trim() });
      const next: LocalUser = {
        id: `local:${cleanEmail}`,
        email: cleanEmail,
        displayName: displayName.trim(),
        phone: phone?.trim() || undefined,
      };
      setUser(next);
      await storage.saveUser(next);
    },
    [],
  );

  const signIn: AuthContextValue['signIn'] = useCallback(async ({ email, password }) => {
    assertPassword(password);
    const cleanEmail = email.trim().toLowerCase();
    if (supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
      if (error) throw new Error(error.message);
      const u = data.user;
      const next: LocalUser = {
        id: u.id,
        email: u.email ?? cleanEmail,
        displayName: (u.user_metadata?.display_name as string) ?? cleanEmail.split('@')[0],
        phone: u.user_metadata?.phone as string | undefined,
      };
      setUser(next);
      await storage.saveUser(next);
      return;
    }
    const account = await storage.getLocalAccount();
    if (!account || account.email !== cleanEmail) {
      throw new Error('No local account found for this email. Create one first (local demo mode).');
    }
    const next: LocalUser = { id: `local:${cleanEmail}`, email: cleanEmail, displayName: account.displayName, phone: (await storage.getUser())?.phone };
    setUser(next);
    await storage.saveUser(next);
  }, []);

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    await storage.saveUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, ready, mode, signUp, signIn, signOut }),
    [user, ready, mode, signUp, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
