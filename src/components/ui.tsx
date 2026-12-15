import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { theme } from '../lib/theme';

export function Screen({
  children,
  scroll = true,
  style,
}: {
  children: ReactNode;
  scroll?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  if (!scroll) return <View style={[styles.root, style]}>{children}</View>;
  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, style]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function GlassCard({
  children,
  style,
  strong = false,
  dark = false,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  strong?: boolean;
  dark?: boolean;
}) {
  const bg = dark
    ? theme.colors.glassDark
    : strong
      ? theme.colors.glassStrong
      : theme.colors.glass;
  return (
    <BlurView intensity={theme.blur} style={[styles.glassCard, { backgroundColor: bg }, style]}>
      <View style={styles.cardInner}>{children}</View>
    </BlurView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  variant = 'primary',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'beast' | 'ghost';
}) {
  const baseStyles: any[] = [styles.button];
  if (variant === 'beast') baseStyles.push(styles.buttonBeast);
  if (variant === 'ghost') baseStyles.push(styles.buttonGhost);
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [...baseStyles, (disabled || pressed) && styles.buttonDisabled]}
    >
      <Text style={[styles.buttonText, variant === 'ghost' && styles.buttonTextGhost]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[
        styles.chip,
        selected ? styles.chipSelected : styles.chipUnselected,
      ]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export function Notice({ children, tone = 'warn' }: { children: ReactNode; tone?: 'warn' | 'info' }) {
  return (
    <BlurView
      intensity={theme.blur}
      style={[
        styles.notice,
        tone === 'info' ? styles.noticeInfo : styles.noticeWarn,
      ]}
    >
      <View style={styles.noticeInner}>
        <Text style={styles.noticeText}>{children}</Text>
      </View>
    </BlurView>
  );
}

export function GlassSheet({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <BlurView intensity={theme.blur} style={[styles.glassSheet, { backgroundColor: theme.colors.glass }, style]}>
      <View style={styles.sheetInner}>{children}</View>
    </BlurView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.bg },
  content: { padding: theme.spacing, gap: 14 },
  glassCard: {
    borderRadius: theme.radius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  cardInner: {
    padding: theme.spacing,
    gap: 8,
  },
  card: {
    backgroundColor: theme.colors.cardStrong,
    borderRadius: theme.radius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.borderStrong,
    padding: theme.spacing,
    gap: 8,
    shadowColor: theme.colors.overlay,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  title: { fontSize: 28, fontWeight: '800', color: theme.colors.ink, letterSpacing: -0.3 },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: theme.colors.ink, marginTop: 6 },
  muted: { fontSize: 14, color: theme.colors.muted, lineHeight: 20 },
  button: {
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: 'center',
    shadowColor: theme.colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 6,
  },
  buttonBeast: {
    backgroundColor: theme.colors.beast,
    shadowColor: theme.colors.beast,
  },
  buttonGhost: {
    backgroundColor: theme.colors.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    shadowOpacity: 0,
    elevation: 0,
  },
  buttonDisabled: { opacity: 0.55 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '700', letterSpacing: 0.2 },
  buttonTextGhost: { color: theme.colors.ink },
  chip: {
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipUnselected: {
    backgroundColor: theme.colors.glass,
    borderColor: theme.colors.border,
  },
  chipSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
    shadowColor: theme.colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 4,
  },
  chipText: { fontSize: 14, fontWeight: '600', color: theme.colors.ink },
  chipTextSelected: { color: '#fff' },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 22, fontWeight: '800', color: theme.colors.ink },
  statLabel: { fontSize: 11, color: theme.colors.muted, textAlign: 'center', letterSpacing: 0.3, textTransform: 'uppercase' },
  notice: {
    borderRadius: 14,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  noticeInner: { gap: 2 },
  noticeWarn: { backgroundColor: theme.colors.warnBg, borderColor: 'rgba(183,121,31,0.3)' },
  noticeInfo: { backgroundColor: 'rgba(232,243,239,0.9)', borderColor: 'rgba(187,221,210,0.5)' },
  noticeText: { fontSize: 13, lineHeight: 19, color: theme.colors.ink },
  glassSheet: {
    borderRadius: theme.radiusLg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  sheetInner: {
    padding: theme.spacing,
    gap: 10,
  },
});
