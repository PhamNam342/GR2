import { StyleSheet } from 'react-native';
import { colors, radius } from '../../lib/theme';

/** Kiểu chung cho các form tài khoản (đổi / quên mật khẩu) */
export const form = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, gap: 8 },
  intro: { fontSize: 15, color: colors.text2, lineHeight: 21, marginBottom: 8 },
  label: { fontSize: 14, fontWeight: '500', color: colors.text, marginTop: 6 },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    fontSize: 16,
    color: colors.text,
  },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ruleText: { fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  rowText: { flex: 1, fontSize: 15, color: colors.text },
  muted: { fontSize: 13, color: colors.text2 },
});
