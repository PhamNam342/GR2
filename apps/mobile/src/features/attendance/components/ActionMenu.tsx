import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Linking, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type IconName } from '../../../components/ui';
import type { ViewPassenger } from '../attendance-logic';
import { colors } from '../../../lib/theme';
import { type MarkInput } from '../use-round';
import { st } from '../round.styles';

/** Menu nhấn giữ: Có mặt / Vắng / Không tham gia / Đặt lại / Gọi / Chuyển xe */
export default function ActionMenu({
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
