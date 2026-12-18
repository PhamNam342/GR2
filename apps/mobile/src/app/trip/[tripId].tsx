import { Feather } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { TripDetailResponse } from '@tour/shared';
import { Banner, Card, Chip, EmptyState } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { API_URL } from '../../lib/config';
import { colors } from '../../lib/theme';
import { formatDate, formatTime, useCachedFetch } from '../../lib/use-fetch';
import { useTripRoundStatus } from '../../lib/use-trip-status';

const ROUND_TONE = { DRAFT: 'neutral', OPENED: 'success', CLOSED: 'brand' } as const;
const ROUND_LABEL = { DRAFT: 'Chưa mở', OPENED: 'Đang mở', CLOSED: 'Đã đóng' } as const;

/** Chi tiết chuyến: các Round và xe mình phụ trách (Figma: Guide app / Chuyến đi) */
export default function TripScreen() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const {
    data: trip,
    error,
    stale,
    reload,
  } = useCachedFetch<TripDetailResponse>(tripId ? `/api/trips/${tripId}` : null);

  // Round mở / đóng (Admin hoặc lịch tự mở) → tải lại để hiện ngay, không cần kéo làm mới
  useTripRoundStatus(tripId ? [tripId] : [], msgs => {
    const changed = msgs.some(
      m => trip?.rounds.find(r => r.roundId === m.roundId)?.status !== m.status,
    );
    if (changed) void reload();
  });

  if (!trip) {
    return error ? <EmptyState icon="wifi-off" title="Không tải được chuyến" text={error} /> : null;
  }
  const busCode = (id: string) => trip.buses.find(b => b.tripBusId === id)?.code ?? '?';

  return (
    <ScrollView
      contentContainerStyle={s.container}
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => void reload()} />}
    >
      <Stack.Screen options={{ title: trip.code ?? 'Chuyến đi' }} />
      <View style={{ gap: 4 }}>
        <Text style={s.title}>{trip.name}</Text>
        <Text style={s.meta}>
          {formatDate(trip.startDate)} – {formatDate(trip.endDate)} · {trip.joining} khách ·{' '}
          {trip.buses.length} xe
        </Text>
      </View>
      {stale && <Banner tone="warning" icon="wifi-off" title="Đang xem dữ liệu đã lưu" />}

      <Text style={s.section}>Round điểm danh</Text>
      {trip.rounds.map(r => {
        const mine = r.guides.find(g => g.guideId === user?.userId);
        return (
          <Pressable
            key={r.roundId}
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: '/round/[roundId]',
                params: { roundId: r.roundId, tripId: trip.tripId },
              })
            }
          >
            <Card style={[s.round, r.status === 'OPENED' && s.roundOpen]}>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={s.row}>
                  <Text style={s.roundNo}>ROUND {r.roundNo}</Text>
                  <Chip tone={ROUND_TONE[r.status]}>{ROUND_LABEL[r.status]}</Chip>
                </View>
                <Text style={s.roundTitle}>{r.title}</Text>
                <Text style={s.meta}>
                  {r.status === 'DRAFT'
                    ? `Tự mở ${formatTime(r.scheduledAt)}`
                    : r.status === 'OPENED'
                      ? `Mở lúc ${formatTime(r.openedAt)}`
                      : `Đóng lúc ${formatTime(r.closedAt)}`}
                </Text>
                <Text style={[s.meta, mine && { color: colors.brand, fontWeight: '600' }]}>
                  {mine ? `Bạn phụ trách ${busCode(mine.tripBusId)}` : 'Bạn không phụ trách xe nào'}
                </Text>
              </View>
              <Feather name="chevron-right" size={20} color={colors.text3} />
            </Card>
          </Pressable>
        );
      })}

      <Text style={s.section}>Xe</Text>
      <Card style={{ paddingVertical: 4 }}>
        {trip.buses.map((b, i) => (
          <View key={b.tripBusId} style={[s.bus, i > 0 && s.divider]}>
            {b.imageUrl ? (
              <Image
                source={{ uri: busImageUri(b.imageUrl) }}
                style={s.busImage}
                accessibilityLabel={`Ảnh xe ${b.code}`}
              />
            ) : (
              <View style={[s.busImage, s.busImageEmpty]}>
                <Feather name="truck" size={18} color={colors.text3} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={s.busCode}>
                {b.code} <Text style={s.meta}>· {b.plate}</Text>
              </Text>
              <Text style={s.meta}>
                {b.capacity} chỗ
                {b.driverName ? ` · Tài xế ${b.driverName}` : ''}
              </Text>
              {b.note ? <Text style={s.meta}>{b.note}</Text> : null}
            </View>
            {b.driverPhone ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Gọi tài xế ${b.driverName ?? b.code}`}
                hitSlop={8}
                style={s.callBtn}
                onPress={() => void Linking.openURL(`tel:${b.driverPhone}`)}
              >
                <Feather name="phone" size={16} color={colors.brand} />
              </Pressable>
            ) : null}
          </View>
        ))}
      </Card>

      <Text style={s.section}>Guide các xe</Text>
      <Card style={{ paddingVertical: 4 }}>
        {uniqueGuides(trip).map((g, i) => (
          <View key={g.guideId} style={[s.bus, i > 0 && s.divider]}>
            <View style={{ flex: 1 }}>
              <Text style={s.busCode}>{g.fullName}</Text>
              <Text style={s.meta}>{g.buses}</Text>
            </View>
            {g.phone && (
              <Pressable
                accessibilityLabel={`Gọi ${g.fullName}`}
                onPress={() => void Linking.openURL(`tel:${g.phone}`)}
                style={s.call}
                hitSlop={6}
              >
                <Feather name="phone" size={18} color={colors.brand} />
              </Pressable>
            )}
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

function uniqueGuides(trip: TripDetailResponse) {
  const map = new Map<
    string,
    { guideId: string; fullName: string; phone: string | null; buses: string[] }
  >();
  for (const r of trip.rounds) {
    for (const g of r.guides) {
      const code = trip.buses.find(b => b.tripBusId === g.tripBusId)?.code ?? '?';
      const item = map.get(g.guideId) ?? {
        guideId: g.guideId,
        fullName: g.fullName,
        phone: g.phone,
        buses: [],
      };
      item.buses.push(`R${r.roundNo}: ${code}`);
      map.set(g.guideId, item);
    }
  }
  return [...map.values()].map(g => ({ ...g, buses: g.buses.join(' · ') }));
}

const s = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.text2 },
  section: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text2,
    textTransform: 'uppercase',
    marginTop: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  round: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  roundOpen: { borderColor: colors.success, backgroundColor: '#f6fdf9' },
  roundNo: { fontSize: 12, fontWeight: '600', color: colors.text2, letterSpacing: 0.5 },
  roundTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  bus: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 8 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  busImage: { width: 56, height: 42, borderRadius: 8, backgroundColor: colors.border },
  busImageEmpty: { alignItems: 'center', justifyContent: 'center' },
  callBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brandSoft,
  },
  busCode: { fontSize: 15, fontWeight: '600', color: colors.text },
  call: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

/** Ảnh Cloudinary là URL đầy đủ (thêm bản thu nhỏ); ảnh lưu trên API là đường dẫn tương đối */
function busImageUri(url: string): string {
  if (url.includes('res.cloudinary.com/')) {
    return url.replace('/image/upload/', '/image/upload/c_fill,w_160,h_120,f_auto,q_auto/');
  }
  return /^https?:\/\//.test(url) ? url : `${API_URL}${url}`;
}
