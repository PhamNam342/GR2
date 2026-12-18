import { Text, View } from 'react-native';
import { st } from '../round.styles';

/** Một ô số liệu trên đầu bảng */
export default function Stat({
  label,
  value,
  color,
}: {
  label: string;
  value: number | string;
  color: string;
}) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={[st.statValue, { color }]}>{value}</Text>
      <Text style={st.statLabel}>{label}</Text>
    </View>
  );
}
