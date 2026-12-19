import { Feather } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActionSheetIOS,
  Alert,
  Image,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { TripDetailResponse } from '@tour/shared';
import { Banner, Chip, EmptyState, IconButton, SectionTitle } from '../../components/ui';
import { useAuth } from '../auth/AuthProvider';
import { API_URL } from '../../lib/config';
import { colors, radius } from '../../lib/theme';
import { formatClock, formatDateRange, useCachedFetch } from '../../lib/use-fetch';
import { useTripRoundStatus } from '../../realtime/use-trip-status';

type Round = TripDetailResponse['rounds'][number];
type Bus = TripDetailResponse['buses'][number];

/** Chi tiết chuyến (đề xuất G3): xe của bạn lên đầu, Round dạng dòng thời gian */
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

  // Round mở / đóng (Admin hoặc lịch tự mở) → tải lại để hiện ngay
  useTripRoundStatus(tripId ? [tripId] : [], msgs => {
    const changed = msgs.some(
      m => trip?.rounds.find(r => r.roundId === m.roundId)?.status !== m.status,
    );
    if (changed) void reload();
  });

  if (!trip) {
    return error ? <EmptyState icon="wifi-off" title="Không tải được chuyến" text={error} /> : null;
  }

  const rounds = [...trip.rounds].sort((a, b) => a.roundNo - b.roundNo);
  // Round "hiện tại": đang mở → sắp tới gần nhất → Round cuối
  const current =
    rounds.find(r => r.status === 'OPENED') ??
    rounds.find(r => r.status === 'DRAFT') ??
    rounds[rounds.length - 1];
  const myBusIn = (r: Round | undefined) =>
    r?.guides.find(g => g.guideId === user?.userId)?.tripBusId ?? null;
  const busById = (id: string | null) => trip.buses.find(b => b.tripBusId === id);
  const myBusId = myBusIn(current);
  const myBus = busById(myBusId);
  const others = trip.buses.filter(b => b.tripBusId !== myBusId);
  const guideOf = (busId: string) => current?.guides.find(g => g.tripBusId === busId);

  const goRound = (r: Round) =>
    router.push({
      pathname: '/round/[roundId]',
      params: { roundId: r.roundId, tripId: trip.tripId },
    });

  return (
    <ScrollView
      contentContainerStyle={s.container}
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => void reload()} />}
    >
      <Stack.Screen options={{ title: trip.code ?? 'Chuyến đi' }} />
      <View style={{ gap: 4 }}>
        <Text style={s.title}>{trip.name}</Text>
        <Text style={s.meta}>
          {formatDateRange(trip.startDate, trip.endDate)} · {trip.joining} khách ·{' '}
          {trip.buses.length} xe
        </Text>
      </View>
      {stale && <Banner tone="warning" icon="wifi-off" title="Đang xem dữ liệu đã lưu" />}

      {myBus && (
        <View style={s.mine} accessibilityLabel="Xe của bạn">
          <Text style={[s.sectionInline, { color: colors.brandText }]}>
            XE CỦA BẠN{current ? ` · ROUND ${current.roundNo}` : ''}
          </Text>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <BusImage bus={myBus} size={72} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.busTitle}>
                {myBus.code} <Text style={s.plate}>· {myBus.plate}</Text>
              </Text>
              <Text style={s.meta}>{myBus.capacity} chỗ</Text>
              {myBus.driverName ? <Text style={s.meta}>Tài xế {myBus.driverName}</Text> : null}
              {myBus.note ? <Text style={s.meta}>{myBus.note}</Text> : null}
            </View>
          </View>
          {myBus.driverPhone ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void Linking.openURL(`tel:${myBus.driverPhone}`)}
              style={({ pressed }) => [s.callDriver, pressed && { opacity: 0.8 }]}
            >
              <Feather name="phone" size={18} color={colors.brandText} />
              <Text style={s.callDriverText}>Gọi tài xế</Text>
            </Pressable>
          ) : null}
        </View>
      )}
      {!myBus && current && (
        <Banner
          tone="neutral"
          icon="info"
          title={`Bạn không phụ trách xe nào trong Round ${current.roundNo}`}
          text="Vẫn xem và hỗ trợ điểm danh được."
        />
      )}

      <SectionTitle>Round điểm danh</SectionTitle>
      <View>
        {rounds.map((r, i) => {
          const bus = busById(myBusIn(r));
          const changed = !!myBusId && !!bus && bus.tripBusId !== myBusId && r.status === 'DRAFT';
          const open = r.status === 'OPENED';
          const last = i === rounds.length - 1;
          return (
            <View key={r.roundId} style={{ flexDirection: 'row', gap: 12 }}>
              <View style={s.rail}>
                <View style={[s.railLine, { height: 16, opacity: i === 0 ? 0 : 1 }]} />
                <View style={[s.dot, r.status === 'CLOSED' && s.dotDone, open && s.dotOpen]} />
                {!last && <View style={[s.railLine, { flex: 1 }]} />}
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => goRound(r)}
                style={({ pressed }) => [
                  s.roundCard,
                  open && s.roundOpen,
                  !last && { marginBottom: 10 },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={s.rowBetween}>
                      <Text style={s.sectionInline}>ROUND {r.roundNo}</Text>
                      {r.status === 'CLOSED' ? (
                        <Chip>Đã đóng</Chip>
                      ) : open ? (
                        <Chip tone="success">Đang mở</Chip>
                      ) : (
                        <Chip tone="brand">Tự mở {formatClock(r.scheduledAt)}</Chip>
                      )}
                    </View>
                    <Text style={s.roundTitle}>{r.title}</Text>
                    <Text style={[s.meta, changed && { color: colors.warningText }]}>
                      {r.status === 'CLOSED'
                        ? `Đóng ${formatClock(r.closedAt)}${bus ? ` · ${bus.code}` : ''}`
                        : open
                          ? `Mở ${formatClock(r.openedAt)}${bus ? ` · Bạn phụ trách ${bus.code}` : ''}`
                          : bus
                            ? `Bạn phụ trách ${bus.code}${changed ? ' (đổi xe)' : ''}`
                            : 'Bạn không phụ trách xe nào'}
                    </Text>
                  </View>
                  {!open && <Feather name="chevron-right" size={20} color={colors.text3} />}
                </View>
                {open && (
                  <View style={s.openBtn}>
                    <Text style={s.openBtnText}>Điểm danh</Text>
                    <Feather name="chevron-right" size={18} color="#fff" />
                  </View>
                )}
              </Pressable>
            </View>
          );
        })}
      </View>

      {others.length > 0 && (
        <>
          <SectionTitle>{myBus ? 'Xe và Guide khác' : 'Xe và Guide'}</SectionTitle>
          <View style={s.card}>
            {others.map((b, i) => {
              const g = guideOf(b.tripBusId);
              return (
                <View key={b.tripBusId} style={[s.busRow, i > 0 && s.divider]}>
                  <BusImage bus={b} size={40} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={s.busCode}>
                      {b.code} <Text style={s.plateSmall}>· {b.plate}</Text>
                    </Text>
                    <Text style={s.meta} numberOfLines={2}>
                      {[
                        g ? `Guide ${g.fullName}` : 'Chưa có Guide',
                        b.driverName && `TX ${b.driverName}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  {(g?.phone || b.driverPhone) && (
                    <IconButton
                      icon="phone"
                      label={`Gọi ${b.code}`}
                      filled={false}
                      onPress={() => callBus(b, g?.fullName ?? null, g?.phone ?? null)}
                    />
                  )}
                </View>
              );
            })}
          </View>
        </>
      )}
    </ScrollView>
  );
}

/** Có cả số Guide và tài xế → hỏi gọi ai */
function callBus(bus: Bus, guideName: string | null, guidePhone: string | null) {
  const options = [
    guidePhone && { label: `Guide ${guideName ?? ''}`.trim(), tel: guidePhone },
    bus.driverPhone && { label: `Tài xế ${bus.driverName ?? ''}`.trim(), tel: bus.driverPhone },
  ].filter(Boolean) as Array<{ label: string; tel: string }>;
  const call = (tel: string) => void Linking.openURL(`tel:${tel}`);
  if (options.length === 1) return call(options[0].tel);
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: `Gọi ${bus.code}`,
        options: [...options.map(o => o.label), 'Hủy'],
        cancelButtonIndex: options.length,
      },
      i => i < options.length && call(options[i].tel),
    );
  } else {
    Alert.alert(`Gọi ${bus.code}`, undefined, [
      ...options.map(o => ({ text: o.label, onPress: () => call(o.tel) })),
      { text: 'Hủy', style: 'cancel' as const },
    ]);
  }
}

function BusImage({ bus, size }: { bus: Bus; size: number }) {
  const style = { width: size, height: Math.round(size * 0.75), borderRadius: 8 };
  return bus.imageUrl ? (
    <Image
      source={{ uri: busImageUri(bus.imageUrl) }}
      style={[style, { backgroundColor: colors.border }]}
      accessibilityLabel={`Ảnh xe ${bus.code}`}
    />
  ) : (
    <View style={[style, s.noImage]}>
      <Feather name="truck" size={size > 50 ? 22 : 18} color={colors.text3} />
    </View>
  );
}

const s = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  title: { fontSize: 21, fontWeight: '700', color: colors.text, lineHeight: 28 },
  meta: { fontSize: 13, color: colors.text2, lineHeight: 18 },
  sectionInline: { fontSize: 12, fontWeight: '600', color: colors.text2, letterSpacing: 0.5 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mine: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: colors.brand,
    borderRadius: radius.card,
    padding: 14,
    gap: 12,
  },
  busTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  plate: { fontSize: 14, fontWeight: '500', color: colors.text2 },
  plateSmall: { fontSize: 13, fontWeight: '500', color: colors.text2 },
  callDriver: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#d0d5dd',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  callDriverText: { fontSize: 15, fontWeight: '600', color: colors.brandText },
  rail: { width: 20, alignItems: 'center' },
  railLine: { width: 2, backgroundColor: '#d0d5dd' },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.text3,
    backgroundColor: '#fff',
  },
  dotDone: { backgroundColor: colors.text3 },
  dotOpen: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 4,
    borderColor: '#d1fadf',
    backgroundColor: colors.success,
  },
  roundCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 8,
    gap: 10,
  },
  roundOpen: {
    borderWidth: 1.5,
    borderColor: colors.success,
    backgroundColor: '#f6fdf9',
    paddingRight: 14,
  },
  roundTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  openBtn: {
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.successText,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  openBtnText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  card: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    paddingLeft: 14,
    paddingRight: 8,
  },
  busRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 64,
    paddingVertical: 8,
  },
  divider: { borderTopWidth: 1, borderTopColor: '#eef1f6' },
  busCode: { fontSize: 15, fontWeight: '600', color: colors.text },
  noImage: { backgroundColor: '#f2f4f7', alignItems: 'center', justifyContent: 'center' },
});

/** Ảnh Cloudinary là URL đầy đủ (thêm bản thu nhỏ); ảnh lưu trên API là đường dẫn tương đối */
function busImageUri(url: string): string {
  if (url.includes('res.cloudinary.com/')) {
    return url.replace('/image/upload/', '/image/upload/c_fill,w_160,h_120,f_auto,q_auto/');
  }
  return /^https?:\/\//.test(url) ? url : `${API_URL}${url}`;
}
