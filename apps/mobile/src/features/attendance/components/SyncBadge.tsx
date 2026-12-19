import { Feather } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import { colors } from '../../../lib/theme';
import { st } from '../round.styles';

/** Viên trạng thái kết nối + số thao tác chờ gửi (góc phải dòng số liệu) */
export default function SyncBadge({
  connection,
  pending,
}: {
  connection: string;
  pending: number;
}) {
  const online = connection === 'online';
  const connecting = connection === 'connecting';
  const [fg, bg, text] = online
    ? pending
      ? [colors.brandText, colors.brandSoft, `Đang gửi ${pending}…`]
      : [colors.successText, colors.successSoft, 'Đã đồng bộ']
    : connecting
      ? [colors.text2, '#f2f4f7', pending ? `Đang kết nối · ${pending} chờ` : 'Đang kết nối…']
      : [colors.warningText, colors.warningSoft, `Mất mạng · ${pending} chờ gửi`];
  return (
    <View
      style={[st.sync, { backgroundColor: bg }]}
      accessibilityRole="text"
      accessibilityLabel={text}
    >
      {online && !pending ? (
        <View style={[st.syncDot, { backgroundColor: colors.success }]} />
      ) : (
        <Feather
          name={online ? 'upload-cloud' : connecting ? 'loader' : 'wifi-off'}
          size={13}
          color={fg}
        />
      )}
      <Text style={[st.syncText, { color: fg }]}>{text}</Text>
    </View>
  );
}
