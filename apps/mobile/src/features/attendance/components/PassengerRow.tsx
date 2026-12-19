import { Feather } from '@expo/vector-icons';
import { Linking, Pressable, Text, View } from 'react-native';
import type { ViewPassenger } from '../attendance-logic';
import { IconButton } from '../../../components/ui';
import { colors } from '../../../lib/theme';
import { st } from '../round.styles';

/** Một dòng hành khách: nút gọi + ô tick Có mặt; nhấn giữ mở menu */
export default function PassengerRow({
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
  const excused = p.status === 'EXCUSED';
  return (
    <Pressable
      onLongPress={onMenu}
      delayLongPress={350}
      accessibilityHint="Nhấn giữ để mở thêm lựa chọn"
      style={({ pressed }) => [st.row, { backgroundColor: bg }, pressed && { opacity: 0.8 }]}
    >
      <View style={{ flex: 1, gap: 3, opacity: excused ? 0.6 : 1 }}>
        <Text style={st.name} numberOfLines={1}>
          {p.fullName}
        </Text>
        <View style={st.metaRow}>
          <Text style={st.meta}>{p.passengerCode}</Text>
          {showBus && assignedCode && <Text style={st.tag}>{assignedCode}</Text>}
          {wrongBus && <Text style={[st.tag, st.tagWarn]}>lên {actualCode}</Text>}
          {p.status === 'ABSENT' && <Text style={[st.tag, st.tagDanger]}>Vắng</Text>}
          {excused && <Text style={[st.tag, st.tagWarn]}>Không tham gia</Text>}
          {p.pending && (
            <View style={[st.tag, st.tagWarn, st.pending]}>
              <Feather name="clock" size={11} color={colors.warningText} />
              <Text style={st.pendingText}>Chờ gửi</Text>
            </View>
          )}
        </View>
        {p.note || p.excuseReason ? (
          <Text style={st.note} numberOfLines={1}>
            {p.excuseReason ?? p.note}
          </Text>
        ) : null}
      </View>
      {p.phone ? (
        <IconButton
          icon="phone"
          label={`Gọi ${p.fullName}`}
          filled={false}
          onPress={() => void Linking.openURL(`tel:${p.phone}`)}
        />
      ) : (
        <View style={{ width: 40 }} />
      )}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: p.status === 'PRESENT', disabled: !editable || excused }}
        accessibilityLabel={`Có mặt: ${p.fullName}`}
        disabled={!editable || excused}
        onPress={onToggle}
        onLongPress={onMenu}
        hitSlop={6}
        style={[
          st.tick,
          p.status === 'PRESENT' && st.tickOn,
          p.status === 'ABSENT' && st.tickAbsent,
          (!editable || excused) && { opacity: 0.4 },
        ]}
      >
        {p.status === 'PRESENT' && <Feather name="check" size={22} color="#fff" />}
        {p.status === 'ABSENT' && <Feather name="x" size={20} color={colors.danger} />}
      </Pressable>
    </Pressable>
  );
}
