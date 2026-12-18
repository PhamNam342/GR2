import { Feather } from '@expo/vector-icons';
import { Linking, Pressable, Text, View } from 'react-native';
import type { ViewPassenger } from '../attendance-logic';
import { colors } from '../../../lib/theme';
import { st } from '../round.styles';

/** Một dòng hành khách: tick Có mặt, gọi điện, ghi chú; nhấn giữ mở menu */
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
