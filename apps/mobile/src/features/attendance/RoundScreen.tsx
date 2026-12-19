import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { countByStatus, type TripDetailResponse } from '@tour/shared';
import { Banner, EmptyState, IconButton } from '../../components/ui';
import type { ViewPassenger } from './attendance-logic';
import { useAuth } from '../auth/AuthProvider';
import { colors } from '../../lib/theme';
import { formatClock, useCachedFetch } from '../../lib/use-fetch';
import { cache } from '../../storage/storage';
import { useTripRoundStatus } from '../../realtime/use-trip-status';
import { useRound, type MarkInput } from './use-round';
import { st } from './round.styles';
import SyncBadge from './components/SyncBadge';
import PassengerRow from './components/PassengerRow';
import ActionMenu from './components/ActionMenu';

/**
 * Bảng điểm danh (đề xuất G4).
 * - Chạm ô tick: Có mặt ↔ Chưa điểm danh. Khách xe khác: xác nhận đón lên xe mình.
 * - Lọc theo xe (mặc định xe của tôi) và theo trạng thái; thanh đáy báo số khách chưa điểm danh.
 * - Nhấn giữ dòng: menu Có mặt / Vắng / Không tham gia / Đặt lại / Gọi / Chuyển sang xe mình.
 * - Mất mạng vẫn thao tác được: dòng hiện "Chờ gửi", tự gửi khi có mạng.
 */
export default function RoundScreen() {
  const { roundId, tripId } = useLocalSearchParams<{ roundId: string; tripId: string }>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { data: trip, reload: reloadTrip } = useCachedFetch<TripDetailResponse>(
    tripId ? `/api/trips/${tripId}` : null,
  );

  // Round khác của Trip vừa mở (vd. Admin đóng Round này và mở Round sau) → gợi ý chuyển sang
  const [otherOpen, setOtherOpen] = useState<string | null>(null);
  useTripRoundStatus(tripId ? [tripId] : [], msgs => {
    for (const m of msgs) {
      if (m.roundId === roundId) continue;
      if (m.type === 'ROUND_OPENED') setOtherOpen(m.roundId);
      else setOtherOpen(prev => (prev === m.roundId ? null : prev));
    }
    if (msgs.some(m => trip?.rounds.find(r => r.roundId === m.roundId)?.status !== m.status)) {
      void reloadTrip();
    }
  });
  const otherOpenRound = otherOpen ? trip?.rounds.find(r => r.roundId === otherOpen) : undefined;
  const round = useRound(tripId, roundId);
  const { snapshot, passengers, counts, connection, pendingCount } = round;

  const tripRound = trip?.rounds.find(r => r.roundId === roundId);
  const myBus = tripRound?.guides.find(g => g.guideId === user?.userId)?.tripBusId ?? null;
  const busCode = (id: string | null) =>
    id ? (trip?.buses.find(b => b.tripBusId === id)?.code ?? '?') : null;

  const [busFilter, setBusFilter] = useState<string | null>(null); // null = mặc định (xe của tôi)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [menuFor, setMenuFor] = useState<ViewPassenger | null>(null);
  const [showHint, setShowHint] = useState(false);
  const filter = busFilter ?? myBus ?? 'ALL';

  useEffect(() => {
    void cache.get<boolean>(HINT_KEY).then(seen => setShowHint(!seen));
  }, []);
  function hideHint() {
    setShowHint(false);
    void cache.set(HINT_KEY, true);
  }

  // Lọc theo xe + tìm kiếm (số liệu và tab tính trên tập này)
  const scopedList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return passengers
      .filter(
        p => filter === 'ALL' || p.assignedTripBusId === filter || p.actualTripBusId === filter,
      )
      .filter(
        p =>
          !q ||
          p.fullName.toLowerCase().includes(q) ||
          p.passengerCode.toLowerCase().includes(q) ||
          (p.phone ?? '').includes(q),
      );
  }, [passengers, filter, query]);
  const scoped = filter === 'ALL' && !query.trim() ? counts : countByStatus(scopedList);
  const need = scoped.PRESENT + scoped.ABSENT + scoped.UNMARKED;
  const visible =
    statusFilter === 'ALL' ? scopedList : scopedList.filter(p => p.status === statusFilter);

  const editable = snapshot?.status === 'OPENED';

  function mark(p: ViewPassenger, input: MarkInput) {
    void Haptics.selectionAsync().catch(() => undefined);
    round.mark(p, input);
  }

  function toggle(p: ViewPassenger) {
    if (!editable) return;
    if (p.status === 'PRESENT') return mark(p, { status: 'UNMARKED' });
    if (myBus && p.assignedTripBusId && p.assignedTripBusId !== myBus) {
      Alert.alert(
        'Khách xe khác',
        `${p.fullName} được xếp ${busCode(p.assignedTripBusId)}. Xác nhận khách lên ${busCode(myBus)} của bạn?`,
        [
          { text: 'Hủy', style: 'cancel' },
          {
            text: `Có mặt trên ${busCode(myBus)}`,
            onPress: () => mark(p, { status: 'PRESENT', actualTripBusId: myBus }),
          },
        ],
      );
      return;
    }
    mark(p, { status: 'PRESENT', ...(myBus ? { actualTripBusId: myBus } : {}) });
  }

  const chips: Array<{ id: string; label: string }> = [
    ...(trip?.buses ?? []).map(b => ({
      id: b.tripBusId,
      label: b.tripBusId === myBus ? `${b.code} · của tôi` : b.code,
    })),
    { id: 'ALL', label: 'Tất cả' },
  ];
  const tabs: Array<{ id: StatusFilter; label: string; n: number }> = [
    { id: 'ALL', label: 'Tất cả', n: scopedList.length },
    { id: 'UNMARKED', label: 'Chưa', n: scoped.UNMARKED },
    { id: 'PRESENT', label: 'Có mặt', n: scoped.PRESENT },
    { id: 'ABSENT', label: 'Vắng', n: scoped.ABSENT },
  ];
  const showBar = editable && !!snapshot;
  const barHeight = showBar ? 61 : 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <Stack.Screen
        options={{
          title: tripRound ? `Round ${tripRound.roundNo} · ${tripRound.title}` : 'Điểm danh',
          headerRight: () => (
            <IconButton
              icon={searchOpen ? 'x' : 'search'}
              label={searchOpen ? 'Đóng tìm kiếm' : 'Tìm khách'}
              filled={false}
              iconSize={22}
              onPress={() => {
                if (searchOpen) setQuery('');
                setSearchOpen(o => !o);
              }}
            />
          ),
        }}
      />

      <View style={st.summary}>
        <View style={st.summaryRow}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
            <Text style={st.bigNumber}>{scoped.PRESENT}</Text>
            <Text style={st.bigOf}>/ {need} có mặt</Text>
          </View>
          <SyncBadge connection={connection} pending={pendingCount} />
        </View>
        <View
          style={st.progress}
          accessible
          accessibilityLabel={`${scoped.PRESENT} có mặt, ${scoped.ABSENT} vắng, ${scoped.UNMARKED} chưa điểm danh`}
        >
          <View style={{ flex: scoped.PRESENT, backgroundColor: colors.success }} />
          <View style={{ flex: scoped.ABSENT, backgroundColor: colors.danger }} />
          <View style={{ flex: scoped.UNMARKED || (need ? 0 : 1) }} />
        </View>
      </View>
      <View style={{ backgroundColor: '#fff' }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={st.chips}
        >
          {chips.map(c => (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === c.id }}
              onPress={() => setBusFilter(c.id)}
              style={[st.chip, filter === c.id && st.chipOn]}
            >
              <Text style={[st.chipText, filter === c.id && st.chipTextOn]}>{c.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {searchOpen && (
          <View style={st.search}>
            <Feather name="search" size={16} color={colors.text3} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Tìm tên, mã, số điện thoại"
              placeholderTextColor={colors.text3}
              style={st.searchInput}
              autoFocus
              clearButtonMode="while-editing"
              returnKeyType="search"
            />
          </View>
        )}
      </View>
      <View style={st.tabs} accessibilityRole="tablist">
        {tabs.map(t => {
          const on = statusFilter === t.id;
          return (
            <Pressable
              key={t.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setStatusFilter(t.id)}
              style={[st.tab, on && st.tabOn]}
            >
              <Text style={[st.tabText, on && st.tabTextOn]}>
                {t.label} {t.n}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {showHint && editable && (
        <View style={st.hint}>
          <Feather name="info" size={16} color={colors.brandText} />
          <Text style={st.hintText}>Nhấn giữ một khách để đánh Vắng, Không tham gia…</Text>
          <IconButton
            icon="x"
            label="Ẩn gợi ý"
            filled={false}
            size={36}
            iconSize={16}
            onPress={hideHint}
          />
        </View>
      )}

      {(snapshot?.status !== 'OPENED' && snapshot) || otherOpen || (!myBus && tripRound) ? (
        <View style={st.banners}>
          {snapshot && snapshot.status !== 'OPENED' && (
            <Banner
              tone={snapshot.status === 'DRAFT' ? 'brand' : 'neutral'}
              icon={snapshot.status === 'DRAFT' ? 'clock' : 'lock'}
              title={snapshot.status === 'DRAFT' ? 'Round chưa mở' : 'Round đã đóng'}
              text={
                snapshot.status === 'DRAFT'
                  ? `Tự mở lúc ${formatClock(snapshot.scheduledAt)} – khi đó mới điểm danh được.`
                  : 'Kết quả đã được lưu, không sửa được nữa.'
              }
            />
          )}
          {otherOpen && (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.replace({
                  pathname: '/round/[roundId]',
                  params: { roundId: otherOpen, tripId },
                })
              }
            >
              <Banner
                tone="success"
                icon="arrow-right-circle"
                title={`${otherOpenRound?.title ?? 'Round mới'} đã mở`}
                text="Chạm để chuyển sang điểm danh Round này."
              />
            </Pressable>
          )}
          {!myBus && tripRound && (
            <Banner
              tone="neutral"
              icon="info"
              title="Bạn không phụ trách xe nào trong Round này"
              text="Vẫn xem và hỗ trợ điểm danh được."
            />
          )}
        </View>
      ) : null}

      {round.loading && !snapshot ? (
        <ActivityIndicator style={{ marginTop: 48 }} color={colors.brand} />
      ) : round.error && !snapshot ? (
        <EmptyState icon="wifi-off" title="Không tải được danh sách" text={round.error} />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={p => p.tripPassengerId}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: showBar ? 12 : insets.bottom + 24 }}
          refreshControl={
            <RefreshControl refreshing={false} onRefresh={() => void round.reload()} />
          }
          ListEmptyComponent={
            statusFilter === 'UNMARKED' && scopedList.length > 0 ? (
              <EmptyState icon="check-circle" title="Đã điểm danh hết khách" />
            ) : (
              <EmptyState icon="users" title="Không có khách phù hợp" />
            )
          }
          renderItem={({ item }) => (
            <PassengerRow
              p={item}
              editable={editable}
              assignedCode={busCode(item.assignedTripBusId)}
              actualCode={busCode(item.actualTripBusId)}
              showBus={filter === 'ALL' || item.assignedTripBusId !== filter}
              onToggle={() => toggle(item)}
              onMenu={() => setMenuFor(item)}
            />
          )}
        />
      )}

      {showBar && (
        <View style={[st.bottomBar, { paddingBottom: insets.bottom + 10 }]}>
          {scoped.UNMARKED > 0 ? (
            <>
              <Text style={st.bottomText}>
                <Text style={{ fontWeight: '700' }}>{scoped.UNMARKED} khách</Text> chưa điểm danh
              </Text>
              {statusFilter !== 'UNMARKED' && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setStatusFilter('UNMARKED')}
                  style={({ pressed }) => [st.bottomBtn, pressed && { opacity: 0.8 }]}
                >
                  <Text style={st.bottomBtnText}>Xem danh sách</Text>
                </Pressable>
              )}
            </>
          ) : (
            <>
              <Feather name="check-circle" size={18} color={colors.success} />
              <Text style={[st.bottomText, { color: colors.successText, fontWeight: '600' }]}>
                Đã điểm danh hết khách{filter !== 'ALL' ? ` ${busCode(filter)}` : ''}
              </Text>
            </>
          )}
        </View>
      )}

      <ActionMenu
        p={menuFor}
        editable={editable}
        myBus={myBus}
        myBusCode={busCode(myBus)}
        assignedCode={busCode(menuFor?.assignedTripBusId ?? null)}
        onClose={() => setMenuFor(null)}
        onMark={(p, input) => {
          setMenuFor(null);
          mark(p, input);
        }}
      />

      <View
        pointerEvents="none"
        style={[st.toasts, { bottom: (showBar ? barHeight : 0) + insets.bottom + 16 }]}
      >
        {round.notices.map(n => (
          <View
            key={n.id}
            style={[
              st.toast,
              n.tone === 'error' && { backgroundColor: colors.danger },
              n.tone === 'warning' && { backgroundColor: colors.warningText },
            ]}
          >
            <Text style={st.toastText}>{n.text}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

type StatusFilter = 'ALL' | 'UNMARKED' | 'PRESENT' | 'ABSENT';
const HINT_KEY = 'hint:long-press-seen';
