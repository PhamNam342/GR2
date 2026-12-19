import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MyTripItem } from '@tour/shared';
import { Avatar, Banner, Card, Chip, EmptyState, SectionTitle } from '../../components/ui';
import { useAuth } from '../auth/AuthProvider';
import { colors } from '../../lib/theme';
import { formatClock, formatDateRange, formatToday, useCachedFetch } from '../../lib/use-fetch';
import { useTripRoundStatus } from '../../realtime/use-trip-status';

/** Danh sách chuyến được phân công (đề xuất G1: Round đang mở nổi lên đầu, chia nhóm) */
export default function MyTrips() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { data, error, loading, stale, reload } = useCachedFetch<MyTripItem[]>('/api/me/trips');

  // Round mở / đóng → cập nhật thẻ "Đang mở" ngay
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

  const trips = data ?? [];
  const live = trips.find(t => t.openRound);
  const sections = [
    { title: 'Đang chạy', data: trips.filter(t => t.status === 'IN_PROGRESS') },
    { title: 'Sắp diễn ra', data: trips.filter(t => t.status !== 'IN_PROGRESS') },
  ].filter(s => s.data.length > 0);

  const openRound = (tripId: string, roundId: string) =>
    router.push({ pathname: '/round/[roundId]', params: { roundId, tripId } });

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <View style={s.headerRow}>
          <Text style={s.title} accessibilityRole="header">
            Chuyến của tôi
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tài khoản"
            onPress={() => router.push('/account')}
            hitSlop={6}
          >
            <Avatar name={user?.fullName} />
          </Pressable>
        </View>
        <Text style={s.meta}>
          {formatToday()} · Xin chào, {user?.fullName ?? 'Guide'}
        </Text>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={t => t.tripId}
        contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 24 }]}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void reload()} />}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            {stale && data && (
              <Banner
                tone="warning"
                icon="wifi-off"
                title="Đang xem dữ liệu đã lưu"
                text="Không kết nối được máy chủ. Kéo xuống để thử lại."
              />
            )}
            {live?.openRound && (
              <View style={s.hero} accessibilityLabel="Round đang mở">
                <View style={s.livePill}>
                  <View style={s.liveDot} />
                  <Text style={s.liveText}>ĐANG MỞ</Text>
                </View>
                <View style={{ gap: 2 }}>
                  <Text style={s.heroTitle}>
                    Round {live.openRound.roundNo} · {live.openRound.title}
                  </Text>
                  <Text style={s.heroSub}>{live.name}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => openRound(live.tripId, live.openRound!.roundId)}
                  style={({ pressed }) => [s.heroBtn, pressed && { opacity: 0.85 }]}
                >
                  <Text style={s.heroBtnText}>Điểm danh ngay</Text>
                  <Feather name="chevron-right" size={20} color={colors.successText} />
                </Pressable>
              </View>
            )}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={{ paddingTop: 12, paddingBottom: 8 }}>
            <SectionTitle>{section.title}</SectionTitle>
          </View>
        )}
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
        ListFooterComponent={
          trips.length ? <Text style={[s.meta, s.footer]}>Kéo xuống để làm mới</Text> : undefined
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({ pathname: '/trip/[tripId]', params: { tripId: item.tripId } })
            }
          >
            {({ pressed }) => (
              <Card style={[s.card, pressed && { opacity: 0.85 }]}>
                <View style={s.row}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={s.name} numberOfLines={2}>
                      {item.name}
                    </Text>
                    <Text style={s.meta}>
                      {item.code ? `${item.code} · ` : ''}
                      {formatDateRange(item.startDate, item.endDate)}
                    </Text>
                  </View>
                  <Chip tone={item.status === 'IN_PROGRESS' ? 'success' : 'brand'}>
                    {item.status === 'IN_PROGRESS' ? 'Đang chạy' : 'Sắp diễn ra'}
                  </Chip>
                  <Feather name="chevron-right" size={20} color={colors.text3} />
                </View>
                {item.openRound ? (
                  <View style={s.foot}>
                    <View style={[s.liveDot, { backgroundColor: colors.success }]} />
                    <Text style={[s.meta, { color: colors.successText, fontWeight: '600' }]}>
                      Round {item.openRound.roundNo} · {item.openRound.title} đang mở
                    </Text>
                  </View>
                ) : item.nextRound ? (
                  <View style={s.foot}>
                    <Feather name="clock" size={15} color={colors.text2} />
                    <Text style={[s.meta, { flex: 1 }]}>
                      {item.status === 'IN_PROGRESS' ? 'Tiếp theo: ' : ''}Round{' '}
                      {item.nextRound.roundNo} · {item.nextRound.title} – tự mở{' '}
                      {formatClock(item.nextRound.scheduledAt)}
                    </Text>
                  </View>
                ) : null}
              </Card>
            )}
          </Pressable>
        )}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      />
    </View>
  );
}

const s = StyleSheet.create({
  header: {
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 2,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 24, fontWeight: '700', color: colors.text },
  list: { padding: 16 },
  meta: { fontSize: 13, color: colors.text2, lineHeight: 18 },
  footer: { textAlign: 'center', marginTop: 16 },
  hero: { backgroundColor: colors.successText, borderRadius: 14, padding: 16, gap: 10 },
  livePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 24,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' },
  liveText: { color: '#fff', fontSize: 12, fontWeight: '600', letterSpacing: 0.4 },
  heroTitle: { color: '#fff', fontSize: 19, fontWeight: '700', lineHeight: 25 },
  heroSub: { color: '#e3f6ea', fontSize: 14, lineHeight: 20 },
  heroBtn: {
    height: 48,
    borderRadius: 10,
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroBtnText: { color: colors.successText, fontSize: 16, fontWeight: '600' },
  card: { gap: 10, paddingVertical: 14, paddingLeft: 14, paddingRight: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  name: { fontSize: 17, fontWeight: '600', color: colors.text, lineHeight: 22 },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#eef1f6',
  },
});
