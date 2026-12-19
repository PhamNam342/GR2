import { Feather } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { colors, radius, shadow } from '../lib/theme';

export type IconName = ComponentProps<typeof Feather>['name'];
type Tone = 'neutral' | 'brand' | 'success' | 'danger' | 'warning';

const toneColors: Record<Tone, { fg: string; bg: string }> = {
  neutral: { fg: colors.text2, bg: '#eef1f6' },
  brand: { fg: colors.brandText, bg: colors.brandSoft },
  success: { fg: colors.successText, bg: colors.successSoft },
  danger: { fg: colors.dangerText, bg: colors.dangerSoft },
  warning: { fg: colors.warningText, bg: colors.warningSoft },
};

export function Chip({
  tone = 'neutral',
  icon,
  children,
}: {
  tone?: Tone;
  icon?: IconName;
  children: ReactNode;
}) {
  const c = toneColors[tone];
  return (
    <View style={[styles.chip, { backgroundColor: c.bg }]}>
      {icon && <Feather name={icon} size={12} color={c.fg} />}
      <Text style={[styles.chipText, { color: c.fg }]}>{children}</Text>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  loading,
  disabled,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
}) {
  const fg = variant === 'secondary' ? colors.text : '#fff';
  const bg = variant === 'primary' ? colors.brand : variant === 'danger' ? colors.danger : '#fff';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        variant === 'secondary' && styles.buttonSecondary,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon && <Feather name={icon} size={18} color={fg} />}
          <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Banner({
  tone,
  icon,
  title,
  text,
}: {
  tone: Tone;
  icon: IconName;
  title: string;
  text?: string;
}) {
  const c = toneColors[tone];
  return (
    <View style={[styles.banner, { backgroundColor: c.bg }]}>
      <Feather name={icon} size={18} color={c.fg} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.bannerTitle, { color: c.fg }]}>{title}</Text>
        {text ? <Text style={styles.bannerText}>{text}</Text> : null}
      </View>
    </View>
  );
}

/** "Trần Minh Đức" → "ĐT" (chữ cái đầu của tên và họ) */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = parts[parts.length - 1][0];
  const second = parts.length > 1 ? parts[0][0] : '';
  return (first + second).toUpperCase();
}

export function Avatar({ name, size = 44 }: { name: string | null | undefined; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.brandSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: colors.brandText, fontWeight: '700', fontSize: size * 0.36 }}>
        {initials(name)}
      </Text>
    </View>
  );
}

/** Nút chỉ có icon, vùng chạm ≥ 40px */
export function IconButton({
  icon,
  label,
  onPress,
  color = colors.brand,
  size = 40,
  iconSize = 18,
  filled = true,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  size?: number;
  iconSize?: number;
  filled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: filled ? colors.brandSoft : 'transparent',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Feather name={icon} size={iconSize} color={color} />
    </Pressable>
  );
}

/** Tiêu đề nhóm viết hoa nhỏ */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.section}>{children}</Text>;
}

export function EmptyState({
  icon,
  title,
  text,
}: {
  icon: IconName;
  title: string;
  text?: string;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Feather name={icon} size={22} color={colors.text2} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {text ? <Text style={styles.emptyText}>{text}</Text> : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  chipText: { fontSize: 12, fontWeight: '600' },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    ...shadow,
  },
  button: {
    height: 48,
    borderRadius: radius.control,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  buttonSecondary: { borderWidth: 1, borderColor: colors.border },
  buttonText: { fontSize: 16, fontWeight: '600' },
  banner: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: radius.card },
  bannerTitle: { fontSize: 14, fontWeight: '600' },
  bannerText: { fontSize: 13, color: colors.text2, marginTop: 2 },
  empty: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24, gap: 8 },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#eef1f6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
    color: colors.text2,
    textTransform: 'uppercase',
    marginTop: 8,
  },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  emptyText: { fontSize: 14, color: colors.text2, textAlign: 'center' },
});
