import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Switch,
  Text,
  View,
} from 'react-native';
import { PASSWORD_MIN_LENGTH, passwordProblems, type ChangePasswordRequest } from '@tour/shared';
import { Banner, Button } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { colors } from '../../lib/theme';
import { useAuth } from './AuthProvider';
import PasswordField from './PasswordField';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { form } from './form.styles';

const RULES = [`Ít nhất ${PASSWORD_MIN_LENGTH} ký tự`, 'Có cả chữ và số'];

/** Đổi mật khẩu (không bắt buộc) – mở từ menu Tài khoản ở "Chuyến của tôi" */
export default function ChangePasswordScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [logoutOthers, setLogoutOthers] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const problems = passwordProblems(next, { current, email: user?.email });
  const mismatch = confirm.length > 0 && confirm !== next;
  const canSubmit = !!current && !!next && problems.length === 0 && confirm === next;

  async function submit() {
    if (!canSubmit) return;
    setLoading(true);
    setError(null);
    try {
      const body: ChangePasswordRequest = {
        currentPassword: current,
        newPassword: next,
        logoutOthers,
      };
      const res = await api<{ loggedOutDevices: number }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      const extra =
        res?.loggedOutDevices > 0 ? ` Đã đăng xuất ${res.loggedOutDevices} thiết bị khác.` : '';
      Alert.alert('Đã đổi mật khẩu', `Lần sau đăng nhập bằng mật khẩu mới.${extra}`, [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không đổi được mật khẩu');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}
    >
      <ScrollView contentContainerStyle={form.container} keyboardShouldPersistTaps="handled">
        <Text style={form.intro}>
          Mật khẩu hiện tại là mật khẩu trong email Admin gửi, hoặc mật khẩu bạn đã tự đặt.
        </Text>
        {error && <Banner tone="danger" icon="alert-circle" title={error} />}

        <Text style={form.label}>Mật khẩu hiện tại</Text>
        <PasswordField
          value={current}
          onChangeText={setCurrent}
          textContentType="password"
          autoComplete="password"
        />

        <Text style={form.label}>Mật khẩu mới</Text>
        <PasswordField
          value={next}
          onChangeText={setNext}
          textContentType="newPassword"
          autoComplete="new-password"
        />
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4, marginTop: 4 }}
        >
          {RULES.map(rule => {
            const ok = next.length > 0 && !problems.includes(rule);
            return (
              <View key={rule} style={form.rule}>
                <Feather
                  name={ok ? 'check-circle' : 'circle'}
                  size={14}
                  color={ok ? colors.successText : colors.text3}
                />
                <Text style={[form.ruleText, { color: ok ? colors.successText : colors.text2 }]}>
                  {rule}
                </Text>
              </View>
            );
          })}
          {next.length > 0 &&
            problems
              .filter(p => !RULES.includes(p))
              .map(p => (
                <Text key={p} style={[form.ruleText, { color: colors.dangerText }]}>
                  {p}
                </Text>
              ))}
        </View>

        <Text style={form.label}>Nhập lại mật khẩu mới</Text>
        <PasswordField
          value={confirm}
          onChangeText={setConfirm}
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
        {mismatch && (
          <Text style={[form.ruleText, { color: colors.dangerText }]}>
            Mật khẩu nhập lại chưa khớp
          </Text>
        )}

        <View style={form.card}>
          <View style={{ flex: 1 }}>
            <Text style={form.rowText}>Đăng xuất các thiết bị khác</Text>
            <Text style={form.muted}>Máy này vẫn giữ đăng nhập</Text>
          </View>
          <Switch value={logoutOthers} onValueChange={setLogoutOthers} />
        </View>
      </ScrollView>
      <View style={[form.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Button
          title="Đổi mật khẩu"
          onPress={() => void submit()}
          loading={loading}
          disabled={!canSubmit}
        />
      </View>
    </KeyboardAvoidingView>
  );
}
