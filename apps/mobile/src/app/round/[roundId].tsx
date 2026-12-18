import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TripDetailResponse } from '@tour/shared';
import { Banner, EmptyState, type IconName } from '../../components/ui';
import type { ViewPassenger } from '../../lib/attendance-logic';
import { useAuth } from '../../lib/auth';
import { colors, radius } from '../../lib/theme';
import { formatTime, useCachedFetch } from '../../lib/use-fetch';
import { useTripRoundStatus } from '../../lib/use-trip-status';
import { useRound, type MarkInput } from '../../lib/use-round';

/**
 * Bảng điểm danh (Figma: Guide app / Điểm danh).
 * - Chạm ô tick: Có mặt ↔ Chưa điểm danh. Khách xe khác: xác nhận đón lên xe mình.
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
  const [query, setQuery] = useState('');
  const [menuFor, setMenuFor] = useState<ViewPassenger | null>(null);
  const filter = busFilter ?? myBus ?? 'ALL';

  const visible = useMemo(() => {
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
  const scoped = filter === 'ALL' ? counts : countOfList(visible);
  const need = scoped.PRESENT + scoped.ABSENT + scoped.UNMARKED;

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
      label: b.tripBusId === myBus ? `${b.code} · xe tôi` : b.code,
    })),
    { id: 'ALL', label: 'Tất cả' },
  ];

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: tripRound ? `Round ${tripRound.roundNo} · ${tripRound.title}` : 'Điểm danh',
        }}
      />

      <View style={st.header}>
        <SyncBadge connection={connection} pending={pendingCount} />
        <View style={st.statsRow}>
          <Stat label="Có mặt" value={`${scoped.PRESENT}/${need}`} color={colors.success} />
          <Stat label="Vắng" value={scoped.ABSENT} color={colors.danger} />
          <Stat label="Chưa" value={scoped.UNMARKED} color={colors.text2} />
          <Stat label="Không TG" value={scoped.EXCUSED} color={colors.warning} />
        </View>
        <View style={st.progress}>
          <View style={{ flex: scoped.PRESENT, backgroundColor: colors.success }} />
          <View style={{ flex: scoped.ABSENT, backgroundColor: colors.danger }} />
          <View
            style={{ flex: scoped.UNMARKED || (need ? 0 : 1), backgroundColor: colors.border }}
          />
        </View>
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
        <View style={st.search}>
          <Feather name="search" size={16} color={colors.text3} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Tìm tên, mã, số điện thoại"
            placeholderTextColor={colors.text3}
            style={st.searchInput}
            clearButtonMode="while-editing"
          />
        </View>
        {snapshot && snapshot.status !== 'OPENED' && (
          <Banner
            tone={snapshot.status === 'DRAFT' ? 'brand' : 'neutral'}
            icon={snapshot.status === 'DRAFT' ? 'clock' : 'lock'}
            title={snapshot.status === 'DRAFT' ? 'Round chưa mở' : 'Round đã đóng'}
            text={
              snapshot.status === 'DRAFT'
                ? `Tự mở lúc ${formatTime(snapshot.scheduledAt)} – khi đó mới điểm danh được.`
                : 'Kết quả đã được lưu, không sửa được nữa.'
            }
          />
        )}
        {otherOpen && (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.replace({ pathname: '/round/[roundId]', params: { roundId: otherOpen, tripId } })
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

      {round.loading && !snapshot ? (
        <ActivityIndicator style={{ marginTop: 48 }} color={colors.brand} />
      ) : round.error && !snapshot ? (
        <EmptyState icon="wifi-off" title="Không tải được danh sách" text={round.error} />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={p => p.tripPassengerId}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          refreshControl={
            <RefreshControl refreshing={false} onRefresh={() => void round.reload()} />
          }
          ListEmptyComponent={<EmptyState icon="users" title="Không có khách phù hợp" />}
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

      <ActionMenu
        p={menuFor}
        editable={editable}
        myBus={myBus}
        myBusCode={busCode(myBus)}
        onClose={() => setMenuFor(null)}
        onMark={(p, input) => {
          setMenuFor(null);
          mark(p, input);
        }}
      />

      <View pointerEvents="none" style={[st.toasts, { bottom: insets.bottom + 16 }]}>
        {round.notices.map(n => (
          <View
            key={n.id}
            style={[
              st.toast,
              n.tone === 'error' && { backgroundColor: colors.danger },
              n.tone === 'warning' && { backgroundColor: '#b54708' },
            ]}
          >
            <Text style={st.toastText}>{n.text}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function SyncBadge({ connection, pending }: { connection: string; pending: number }) {
  const online = connection === 'online';
  const icon: IconName = online
    ? pending
      ? 'upload-cloud'
      : 'check-circle'
    : connection === 'connecting'
      ? 'loader'
      : 'wifi-off';
  const text = online
    ? pending
      ? `Đang gửi ${pending} thao tác…`
      : 'Trực tiếp – đã đồng bộ'
    : connection === 'connecting'
      ? `Đang kết nối…${pending ? ` · ${pending} chờ gửi` : ''}`
      : `Mất kết nối · ${pending} thao tác chờ gửi`;
  const color = online
    ? colors.success
    : connection === 'connecting'
      ? colors.text2
      : colors.warning;
  return (
    <View style={st.sync}>
      <Feather name={icon} size={14} color={color} />
      <Text style={[st.syncText, { color }]}>{text}</Text>
    </View>
  );
}

function Stat({ label, value, color }: { label: string; value: number | string; color: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={[st.statValue, { color }]}>{value}</Text>
      <Text style={st.statLabel}>{label}</Text>
    </View>
  );
}

function PassengerRow({
  p,
  editable,
  assignedCode,
  actualCode,
  showBus,
  onToggle,
  onMenu,
}: {
  p: ViewPassenger;
  editable: boolean;
  assignedCode: string | null;
  actualCode: string | null;
  showBus: boolean;
  onToggle: () => void;
  onMenu: () => void;
}) {
  const bg =
    p.status === 'PRESENT'
      ? colors.successSoft
      : p.status === 'ABSENT'
        ? colors.dangerSoft
        : '#fff';
  const wrongBus = actualCode && actualCode !== assignedCode;
  return (
    <Pressable
      onLongPress={onMenu}
      delayLongPress={350}
      accessibilityHint="Nhấn giữ để mở thêm lựa chọn"
      style={({ pressed }) => [
        st.row,
        { backgroundColor: bg },
        p.status === 'EXCUSED' && { opacity: 0.55 },
        pressed && { opacity: 0.8 },
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.name} numberOfLines={1}>
          {p.fullName}
        </Text>
        <View style={st.metaRow}>
          <Text style={st.meta}>{p.passengerCode}</Text>
          {showBus && assignedCode && <Text style={st.tag}>{assignedCode}</Text>}
          {wrongBus && <Text style={[st.tag, st.tagWarn]}>lên {actualCode}</Text>}
          {p.status === 'ABSENT' && <Text style={[st.tag, st.tagDanger]}>Vắng</Text>}
          {p.status === 'EXCUSED' && <Text style={st.tag}>Không tham gia</Text>}
          {p.pending && (
            <View style={st.pending}>
              <Feather name="clock" size={11} color={colors.warning} />
              <Text style={st.pendingText}>Chờ gửi</Text>
            </View>
          )}
        </View>
        {p.phone ? (
          <Pressable
            hitSlop={6}
            onPress={() => void Linking.openURL(`tel:${p.phone}`)}
            style={{ alignSelf: 'flex-start' }}
          >
            <Text style={st.phone}>
              <Feather name="phone" size={12} /> {p.phone}
            </Text>
          </Pressable>
        ) : null}
        {p.note || p.excuseReason ? (
          <Text style={st.note} numberOfLines={2}>
            {p.excuseReason ?? p.note}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: p.status === 'PRESENT', disabled: !editable }}
        accessibilityLabel={`Có mặt: ${p.fullName}`}
        disabled={!editable || p.status === 'EXCUSED'}
        onPress={onToggle}
        onLongPress={onMenu}
        hitSlop={8}
        style={[
          st.tick,
          p.status === 'PRESENT' && st.tickOn,
          (!editable || p.status === 'EXCUSED') && { opacity: 0.4 },
        ]}
      >
        {p.status === 'PRESENT' && <Feather name="check" size={22} color="#fff" />}
        {p.status === 'ABSENT' && <Feather name="x" size={20} color={colors.danger} />}
      </Pressable>
    </Pressable>
  );
}

function ActionMenu({
  p,
  editable,
  myBus,
  myBusCode,
  onClose,
  onMark,
}: {
  p: ViewPassenger | null;
  editable: boolean;
  myBus: string | null;
  myBusCode: string | null;
  onClose: () => void;
  onMark: (p: ViewPassenger, input: MarkInput) => void;
}) {
  const insets = useSafeAreaInsets();
  const [reasonFor, setReasonFor] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  if (!p) return null;
  const askingReason = reasonFor === p.tripPassengerId;

  const items: Array<{
    icon: IconName;
    label: string;
    color?: string;
    onPress: () => void;
    hidden?: boolean;
  }> = [
    {
      icon: 'check-circle',
      label: 'Có mặt',
      color: colors.success,
      hidden: !editable || p.status === 'PRESENT',
      onPress: () => onMark(p, { status: 'PRESENT', ...(myBus ? { actualTripBusId: myBus } : {}) }),
    },
    {
      icon: 'x-circle',
      label: 'Vắng',
      color: colors.danger,
      hidden: !editable || p.status === 'ABSENT',
      onPress: () => onMark(p, { status: 'ABSENT' }),
    },
    {
      icon: 'user-x',
      label: 'Không tham gia Round này…',
      color: colors.warning,
      hidden: !editable || p.status === 'EXCUSED',
      onPress: () => {
        setReason('');
        setReasonFor(p.tripPassengerId);
      },
    },
    {
      icon: 'rotate-ccw',
      label: 'Đặt lại – chưa điểm danh',
      hidden: !editable || p.status === 'UNMARKED',
      onPress: () => onMark(p, { status: 'UNMARKED' }),
    },
    {
      icon: 'repeat',
      label: `Chuyển sang ${myBusCode ?? 'xe của tôi'}`,
      hidden: !editable || !myBus || p.assignedTripBusId === myBus,
      onPress: () => onMark(p, { assignedTripBusId: myBus! }),
    },
    {
      icon: 'phone',
      label: p.phone ? `Gọi ${p.phone}` : 'Không có số điện thoại',
      color: colors.brand,
      hidden: !p.phone,
      onPress: () => {
        onClose();
        void Linking.openURL(`tel:${p.phone}`);
      },
    },
  ];

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <Pressable style={st.backdrop} onPress={onClose} accessibilityLabel="Đóng" />
      <View style={[st.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={st.handle} />
        <Text style={st.sheetTitle}>{p.fullName}</Text>
        <Text style={st.sheetSub}>
          {p.passengerCode}
          {p.note ? ` · ${p.note}` : ''}
        </Text>
        {askingReason ? (
          <View style={{ gap: 10, marginTop: 8 }}>
            <Text style={st.reasonLabel}>Lý do không tham gia (tùy chọn)</Text>
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder="VD: Ở lại khách sạn, đi riêng…"
              placeholderTextColor={colors.text3}
              style={st.reasonInput}
              maxLength={255}
              autoFocus
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable style={[st.sheetBtn, { flex: 1 }]} onPress={() => setReasonFor(null)}>
                <Text style={st.sheetBtnText}>Quay lại</Text>
              </Pressable>
              <Pressable
                style={[
                  st.sheetBtn,
                  { flex: 1, backgroundColor: colors.warning, borderColor: colors.warning },
                ]}
                onPress={() => {
                  setReasonFor(null);
                  onMark(p, { status: 'EXCUSED', excuseReason: reason.trim() || undefined });
                }}
              >
                <Text style={[st.sheetBtnText, { color: '#fff' }]}>Xác nhận</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={{ marginTop: 4 }}>
            {items
              .filter(i => !i.hidden)
              .map(i => (
                <Pressable
                  key={i.label}
                  accessibilityRole="button"
                  onPress={i.onPress}
                  style={({ pressed }) => [
                    st.menuItem,
                    pressed && { backgroundColor: colors.page },
                  ]}
                >
                  <Feather name={i.icon} size={20} color={i.color ?? colors.text} />
                  <Text style={st.menuText}>{i.label}</Text>
                </Pressable>
              ))}
            {!editable && <Text style={st.sheetSub}>Round không mở – chỉ xem.</Text>}
            <Pressable style={[st.sheetBtn, { marginTop: 8 }]} onPress={onClose}>
              <Text style={st.sheetBtnText}>Đóng</Text>
            </Pressable>
          </View>
        )}
      </View>
    </Modal>
  );
}

function countOfList(list: ViewPassenger[]) {
  const c = { UNMARKED: 0, PRESENT: 0, ABSENT: 0, EXCUSED: 0 };
  for (const p of list) c[p.status] += 1;
  return c;
}

const st = StyleSheet.create({
  header: { padding: 16, paddingBottom: 8, gap: 10, backgroundColor: colors.page },
  sync: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  syncText: { fontSize: 13, fontWeight: '500' },
  statsRow: { flexDirection: 'row', gap: 8 },
  statValue: { fontSize: 20, fontWeight: '700' },
  statLabel: { fontSize: 12, color: colors.text2 },
  progress: {
    flexDirection: 'row',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: colors.border,
  },
  chips: { gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 14,
    height: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { fontSize: 14, fontWeight: '500', color: colors.text },
  chipTextOn: { color: '#fff' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
  },
  searchInput: { flex: 1, fontSize: 15, color: colors.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  meta: { fontSize: 13, color: colors.text2 },
  tag: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.text2,
    backgroundColor: '#eef1f6',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    overflow: 'hidden',
  },
  tagWarn: { color: colors.warning, backgroundColor: colors.warningSoft },
  tagDanger: { color: colors.danger, backgroundColor: '#fde3e1' },
  pending: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  pendingText: { fontSize: 11, fontWeight: '600', color: colors.warning },
  phone: { fontSize: 13, color: colors.brand },
  note: { fontSize: 12, color: colors.text2, fontStyle: 'italic' },
  tick: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#c4cbd6',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickOn: { backgroundColor: colors.success, borderColor: colors.success },
  backdrop: { flex: 1, backgroundColor: 'rgba(16,24,40,0.4)' },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: 12,
  },
  sheetTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  sheetSub: { fontSize: 13, color: colors.text2, marginTop: 2, marginBottom: 6 },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderRadius: 8,
  },
  menuText: { fontSize: 16, color: colors.text },
  sheetBtn: {
    height: 48,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBtnText: { fontSize: 16, fontWeight: '600', color: colors.text },
  reasonLabel: { fontSize: 14, fontWeight: '500', color: colors.text },
  reasonInput: {
    height: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    paddingHorizontal: 12,
    fontSize: 16,
    color: colors.text,
  },
  toasts: { position: 'absolute', left: 16, right: 16, gap: 8 },
  toast: { backgroundColor: colors.text, borderRadius: radius.control, padding: 12 },
  toastText: { color: '#fff', fontSize: 14 },
});
