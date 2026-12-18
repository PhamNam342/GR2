import { Feather } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import type { MyTripItem } from '@tour/shared';
import { Banner, Card, Chip, EmptyState } from '../../components/ui';
import { useAuth } from '../auth/AuthProvider';
import { realtime } from '../../realtime/mqtt-client';
import { colors, radius } from '../../lib/theme';
import { formatDate, formatTime, useCachedFetch } from '../../lib/use-fetch';
import { useTripRoundStatus } from '../../realtime/use-trip-status';

/** Danh sách chuyến được phân công (Figma: Guide app / Chuyến của tôi) */
export default function MyTrips() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const { data, error, loading, stale, reload } = useCachedFetch<MyTripItem[]>('/api/me/trips');

  // Round mở / đóng → cập nhật lối tắt "Round đang mở" ngay
  useTripRoundStatus(
    (data ?? []).map(t => t.tripId),
    msgs => {
      const changed = msgs.some(m => {
        const open = data?.find(t => t.tripId === m.tripId)?.openRound?.roundId ?? null;
        return m.type === 'ROUND_OPENED' ? open !== m.roundId : open === m.roundId;
      });
      if (changed) void reload();
    },
  );

  function openAccountMenu() {
    Alert.alert(user?.fullName ?? 'Tài khoản', user?.email, [
      { text: 'Đổi mật khẩu', onPress: () => router.push('/change-password') },
      { text: 'Đăng xuất', style: 'destructive', onPress: confirmSignOut },
      { text: 'Đóng', style: 'cancel' },
    ]);
  }

  function confirmSignOut() {
    Alert.alert('Đăng xuất?', 'Các thao tác chưa gửi được sẽ vẫn lưu trên máy này.', [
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
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable accessibilityLabel="Tài khoản" onPress={openAccountMenu} hitSlop={10}>
              <Feather name="user" size={20} color={colors.text2} />
            </Pressable>
          ),
        }}
      />
      <FlatList
        data={data ?? []}
        keyExtractor={t => t.tripId}
        contentContainerStyle={s.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void reload()} />}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <Text style={s.hello}>Xin chào, {user?.fullName ?? 'Guide'}</Text>
            {stale && data && (
              <Banner
                tone="warning"
                icon="wifi-off"
                title="Đang xem dữ liệu đã lưu"
                text="Không kết nối được máy chủ. Kéo xuống để thử lại."
              />
            )}
          </View>
        }
        ListEmptyComponent={
          loading ? undefined : error && !data ? (
            <EmptyState icon="wifi-off" title="Không tải được" text={error} />
          ) : (
            <EmptyState
              icon="map"
              title="Chưa có chuyến nào"
              text="Khi Admin phân công bạn vào một Trip, chuyến sẽ hiện ở đây."
            />
          )
        }
        renderItem={({ item }) => (
          <Card style={{ gap: 10 }}>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push({ pathname: '/trip/[tripId]', params: { tripId: item.tripId } })
              }
              style={{ gap: 6 }}
            >
              <View style={s.row}>
                <Text style={s.name} numberOfLines={2}>
                  {item.name}
                </Text>
                <Chip tone={item.status === 'IN_PROGRESS' ? 'success' : 'brand'}>
                  {item.status === 'IN_PROGRESS' ? 'Đang chạy' : 'Sắp diễn ra'}
                </Chip>
              </View>
              <Text style={s.meta}>
                {item.code} · {formatDate(item.startDate)} – {formatDate(item.endDate)}
              </Text>
            </Pressable>
            {item.openRound ? (
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [s.openRound, pressed && { opacity: 0.85 }]}
                onPress={() =>
                  router.push({
                    pathname: '/round/[roundId]',
                    params: { roundId: item.openRound!.roundId, tripId: item.tripId },
                  })
                }
              >
                <View style={s.liveDot} />
                <View style={{ flex: 1 }}>
                  <Text style={s.openTitle}>
                    Round {item.openRound.roundNo} · {item.openRound.title}
                  </Text>
                  <Text style={s.openSub}>Đang mở – chạm để điểm danh</Text>
                </View>
                <Feather name="chevron-right" size={20} color="#fff" />
              </Pressable>
            ) : item.nextRound ? (
              <View style={s.next}>
                <Feather name="clock" size={14} color={colors.text2} />
                <Text style={s.meta}>
                  Round {item.nextRound.roundNo} · {item.nextRound.title} – tự mở{' '}
                  {formatTime(item.nextRound.scheduledAt)}
                </Text>
              </View>
            ) : null}
          </Card>
        )}
      />
    </>
  );
}

const s = StyleSheet.create({
  list: { padding: 16, gap: 12 },
  hello: { fontSize: 15, color: colors.text2 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, justifyContent: 'space-between' },
  name: { flex: 1, fontSize: 17, fontWeight: '600', color: colors.text },
  meta: { fontSize: 13, color: colors.text2 },
  openRound: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.success,
    borderRadius: radius.control,
    padding: 12,
  },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#fff' },
  openTitle: { color: '#fff', fontWeight: '600', fontSize: 15 },
  openSub: { color: '#e6f7ee', fontSize: 13 },
  next: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
