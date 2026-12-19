import { Feather } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import { type IconName } from '../../../components/ui';
import { colors } from '../../../lib/theme';
import { st } from '../round.styles';

/** Trạng thái kết nối + số thao tác chờ gửi */
export default function SyncBadge({
  connection,
  pending,
}: {
  connection: string;
  pending: number;
}) {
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
