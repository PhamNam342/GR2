import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Linking, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { initials, type IconName } from '../../../components/ui';
import type { ViewPassenger } from '../attendance-logic';
import { colors } from '../../../lib/theme';
import { type MarkInput } from '../use-round';
import { st } from '../round.styles';

const STATUS_LABEL: Record<ViewPassenger['status'], string> = {
  PRESENT: 'Có mặt',
  ABSENT: 'Vắng',
  EXCUSED: 'Không tham gia',
  UNMARKED: 'Chưa điểm danh',
};

/**
 * Menu nhấn giữ (đề xuất G5): 3 ô lớn Có mặt / Vắng / Không tham gia,
 * khách xe khác có nút "Có mặt trên xe của tôi", thao tác phụ ở dưới.
 */
export default function ActionMenu({
  p,
  editable,
  myBus,
  myBusCode,
  assignedCode,
  onClose,
  onMark,
}: {
  p: ViewPassenger | null;
  editable: boolean;
  myBus: string | null;
  myBusCode: string | null;
  assignedCode: string | null;
  onClose: () => void;
  onMark: (p: ViewPassenger, input: MarkInput) => void;
}) {
  const insets = useSafeAreaInsets();
  const [reasonFor, setReasonFor] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  if (!p) return null;
  const askingReason = reasonFor === p.tripPassengerId;
  const otherBus = !!myBus && !!p.assignedTripBusId && p.assignedTripBusId !== myBus;
  const present = (): MarkInput => ({
    status: 'PRESENT',
    ...(myBus ? { actualTripBusId: myBus } : {}),
  });

  const tiles: Array<{
    status: ViewPassenger['status'];
    icon: IconName;
    label: string;
    fg: string;
    bg: string;
    border: string;
    onPress: () => void;
  }> = [
    {
      status: 'PRESENT',
      icon: 'check',
      label: 'Có mặt',
      fg: colors.successText,
      bg: colors.successSoft,
      border: colors.success,
      onPress: () => onMark(p, present()),
    },
    {
      status: 'ABSENT',
      icon: 'x',
      label: 'Vắng',
      fg: colors.dangerText,
      bg: colors.dangerSoft,
      border: '#f97066',
      onPress: () => onMark(p, { status: 'ABSENT' }),
    },
    {
      status: 'EXCUSED',
      icon: 'user-x',
      label: 'Không tham gia',
      fg: colors.warningText,
      bg: colors.warningSoft,
      border: '#fdb022',
      onPress: () => {
        setReason(p.excuseReason ?? '');
        setReasonFor(p.tripPassengerId);
      },
    },
  ];

  const extras: Array<{ icon: IconName; label: string; onPress: () => void; color?: string }> = [
    ...(p.phone
      ? [
          {
            icon: 'phone' as const,
            label: `Gọi ${p.phone}`,
            color: colors.brand,
            onPress: () => {
              onClose();
              void Linking.openURL(`tel:${p.phone}`);
            },
          },
        ]
      : []),
    ...(editable && otherBus
      ? [
          {
            icon: 'repeat' as const,
            label: `Chuyển khách sang ${myBusCode ?? 'xe của tôi'}`,
            onPress: () => onMark(p, { assignedTripBusId: myBus! }),
          },
        ]
      : []),
    ...(editable && p.status !== 'UNMARKED'
      ? [
          {
            icon: 'rotate-ccw' as const,
            label: 'Đặt lại – chưa điểm danh',
            onPress: () => onMark(p, { status: 'UNMARKED' }),
          },
        ]
      : []),
  ];

  const sub = [p.passengerCode, assignedCode ? `xếp ${assignedCode}` : null, STATUS_LABEL[p.status]]
    .filter(Boolean)
    .join(' · ');

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <Pressable style={st.backdrop} onPress={onClose} accessibilityLabel="Đóng" />
      <View style={[st.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={st.handle} />
        <View style={st.sheetHead}>
          <View style={st.sheetAvatar}>
            <Text style={st.sheetAvatarText}>{initials(p.fullName)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.sheetTitle}>{p.fullName}</Text>
            <Text style={st.sheetSub}>{sub}</Text>
          </View>
        </View>

        {askingReason ? (
          <View style={{ gap: 10 }}>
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
              <Pressable
                accessibilityRole="button"
                style={[st.sheetBtn, { flex: 1 }]}
                onPress={() => setReasonFor(null)}
              >
                <Text style={st.sheetBtnText}>Quay lại</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                style={[
                  st.sheetBtn,
                  { flex: 1, backgroundColor: colors.warningText, borderColor: colors.warningText },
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
          <View style={{ gap: 14 }}>
            {editable && otherBus && p.status !== 'PRESENT' && (
              <Pressable
                accessibilityRole="button"
                onPress={() => onMark(p, present())}
                style={({ pressed }) => [st.onMyBus, pressed && { opacity: 0.85 }]}
              >
                <Feather name="arrow-right-circle" size={20} color={colors.brandText} />
                <Text style={st.onMyBusText}>Có mặt trên {myBusCode ?? 'xe của tôi'}</Text>
              </Pressable>
            )}
            {editable ? (
              <View style={st.tiles}>
                {tiles.map(t => {
                  const current = p.status === t.status;
                  return (
                    <Pressable
                      key={t.status}
                      accessibilityRole="button"
                      accessibilityState={{ selected: current }}
                      onPress={t.onPress}
                      style={({ pressed }) => [
                        st.tile,
                        { backgroundColor: t.bg, borderColor: t.border },
                        current && { borderWidth: 3 },
                        pressed && { opacity: 0.8 },
                      ]}
                    >
                      <Feather name={t.icon} size={22} color={t.fg} />
                      <Text style={[st.tileText, { color: t.fg }]}>{t.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Text style={st.sheetSub}>Round không mở – chỉ xem.</Text>
            )}
            {extras.length > 0 && (
              <View style={st.extras}>
                {extras.map((i, idx) => (
                  <Pressable
                    key={i.label}
                    accessibilityRole="button"
                    onPress={i.onPress}
                    style={({ pressed }) => [
                      st.menuItem,
                      idx > 0 && st.menuDivider,
                      pressed && { backgroundColor: colors.page },
                    ]}
                  >
                    <Feather name={i.icon} size={20} color={i.color ?? colors.text2} />
                    <Text style={st.menuText}>{i.label}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <Pressable accessibilityRole="button" style={st.sheetBtn} onPress={onClose}>
              <Text style={st.sheetBtnText}>Đóng</Text>
            </Pressable>
          </View>
        )}
      </View>
    </Modal>
  );
}
