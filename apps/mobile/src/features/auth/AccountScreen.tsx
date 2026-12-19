import { Feather } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Chip, SectionTitle, type IconName } from '../../components/ui';
import { totalPending } from '../attendance/pending-store';
import { realtime } from '../../realtime/mqtt-client';
import { API_URL } from '../../lib/config';
import { colors, radius } from '../../lib/theme';
import { useAuth } from './AuthProvider';

const ROLE_LABEL: Record<string, string> = { GUIDE: 'Hướng dẫn viên', ADMIN: 'Admin' };

/** Màn Tài khoản (đề xuất G2) – thay hộp Alert ở "Chuyến của tôi" */
export default function AccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const [pending, setPending] = useState(0);

  useFocusEffect(
    useCallback(() => {
      void totalPending().then(setPending);
    }, []),
  );

  function confirmSignOut() {
    const message = pending
      ? `Còn ${pending} thao tác điểm danh chưa gửi được. Chúng vẫn lưu trên máy này và sẽ gửi khi bạn đăng nhập lại.`
      : 'Bạn sẽ cần email và mật khẩu để đăng nhập lại.';
    Alert.alert('Đăng xuất?', message, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Đăng xuất',
        style: 'destructive',
        onPress: () => {
          realtime.disconnect();
          void signOut();
        },
      },
    ]);
  }

  return (
    <ScrollView
      contentContainerStyle={[s.container, { paddingBottom: insets.bottom + 24 }]}
      style={{ backgroundColor: colors.page }}
    >
      <View style={s.profile}>
        <Avatar name={user?.fullName} size={72} />
        <Text style={s.name}>{user?.fullName}</Text>
        <Text style={s.meta}>{user?.email}</Text>
        {user && <Chip tone="brand">{ROLE_LABEL[user.role] ?? user.role}</Chip>}
      </View>

      <View style={{ gap: 8 }}>
        <SectionTitle>Bảo mật</SectionTitle>
        <View style={s.card}>
          <Row
            icon="key"
            tint={colors.brand}
            bg={colors.brandSoft}
            title="Đổi mật khẩu"
            sub="Không bắt buộc – đổi khi bạn muốn"
            onPress={() => router.push('/change-password')}
          />
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <SectionTitle>Ứng dụng</SectionTitle>
        <View style={s.card}>
          <Row
            icon="upload-cloud"
            tint={colors.warningText}
            bg={colors.warningSoft}
            title="Thao tác chờ gửi"
            value={String(pending)}
          />
          <Row icon="server" title="Máy chủ" value={API_URL.replace(/^https?:\/\//, '')} divider />
          <Row
            icon="smartphone"
            title="Phiên bản"
            value={Constants.expoConfig?.version ?? '—'}
            divider
          />
        </View>
      </View>

      <View style={{ gap: 8, marginTop: 8 }}>
        <Pressable
          accessibilityRole="button"
          onPress={confirmSignOut}
          style={({ pressed }) => [s.logout, pressed && { opacity: 0.8 }]}
        >
          <Feather name="log-out" size={20} color={colors.dangerText} />
          <Text style={s.logoutText}>Đăng xuất</Text>
        </Pressable>
        <Text style={[s.meta, { textAlign: 'center' }]}>
          Còn thao tác chờ gửi thì app hỏi lại trước khi đăng xuất.
        </Text>
      </View>
    </ScrollView>
  );
}

function Row({
  icon,
  title,
  sub,
  value,
  tint = colors.text2,
  bg = '#f2f4f7',
  divider,
  onPress,
}: {
  icon: IconName;
  title: string;
  sub?: string;
  value?: string;
  tint?: string;
  bg?: string;
  divider?: boolean;
  onPress?: () => void;
}) {
  const body = (
    <>
      <View style={[s.rowIcon, { backgroundColor: bg }]}>
        <Feather name={icon} size={18} color={tint} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle}>{title}</Text>
        {sub ? <Text style={s.meta}>{sub}</Text> : null}
      </View>
      {value ? (
        <Text style={s.meta} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {onPress ? <Feather name="chevron-right" size={20} color={colors.text3} /> : null}
    </>
  );
  const style = [s.row, divider && s.divider];
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [...style, pressed && { backgroundColor: colors.page }]}
    >
      {body}
    </Pressable>
  ) : (
    <View style={style}>{body}</View>
  );
}

const s = StyleSheet.create({
  container: { padding: 16, paddingTop: 24, gap: 20 },
  profile: { alignItems: 'center', gap: 6 },
  name: { fontSize: 19, fontWeight: '700', color: colors.text, marginTop: 6 },
  meta: { fontSize: 13, color: colors.text2, lineHeight: 18, maxWidth: 200 },
  card: {
    backgroundColor: '#fff',
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 14,
  },
  divider: { borderTopWidth: 1, borderTopColor: '#eef1f6' },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { fontSize: 15, fontWeight: '500', color: colors.text },
  logout: {
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#fda29b',
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logoutText: { fontSize: 16, fontWeight: '600', color: colors.dangerText },
});
