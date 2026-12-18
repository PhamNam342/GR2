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
  TextInput,
  View,
} from 'react-native';
import { PASSWORD_MIN_LENGTH, passwordProblems, type ChangePasswordRequest } from '@tour/shared';
import { Banner, Button } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { colors } from '../../lib/theme';
import { useAuth } from './AuthProvider';
import { form } from './form.styles';

const RULES = [`Ít nhất ${PASSWORD_MIN_LENGTH} ký tự`, 'Có cả chữ và số'];

/** Đổi mật khẩu (không bắt buộc) – mở từ menu Tài khoản ở "Chuyến của tôi" */
export default function ChangePasswordScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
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

  const input = (
    value: string,
    onChange: (v: string) => void,
    props: Partial<React.ComponentProps<typeof TextInput>> = {},
  ) => (
    <TextInput
      style={form.input}
      value={value}
      onChangeText={onChange}
      secureTextEntry={!show}
      autoCapitalize="none"
      autoCorrect={false}
      placeholderTextColor={colors.text3}
      {...props}
    />
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={form.container} keyboardShouldPersistTaps="handled">
        <Text style={form.intro}>
          Mật khẩu hiện tại là mật khẩu trong email Admin gửi, hoặc mật khẩu bạn đã tự đặt.
        </Text>
        {error && <Banner tone="danger" icon="alert-circle" title={error} />}

        <Text style={form.label}>Mật khẩu hiện tại</Text>
        {input(current, setCurrent, { textContentType: 'password', autoComplete: 'password' })}

        <Text style={form.label}>Mật khẩu mới</Text>
        {input(next, setNext, { textContentType: 'newPassword', autoComplete: 'new-password' })}
        <View style={{ gap: 4, marginTop: 4 }}>
          {RULES.map(rule => {
            const ok = next.length > 0 && !problems.includes(rule);
            return (
              <View key={rule} style={form.rule}>
                <Feather
                  name={ok ? 'check-circle' : 'circle'}
                  size={14}
                  color={ok ? colors.success : colors.text3}
                />
                <Text style={[form.ruleText, { color: ok ? colors.success : colors.text2 }]}>
                  {rule}
                </Text>
              </View>
            );
          })}
          {next.length > 0 &&
            problems
              .filter(p => !RULES.includes(p))
              .map(p => (
                <Text key={p} style={[form.ruleText, { color: colors.danger }]}>
                  {p}
                </Text>
              ))}
        </View>

        <Text style={form.label}>Nhập lại mật khẩu mới</Text>
        {input(confirm, setConfirm, {
          returnKeyType: 'go',
          onSubmitEditing: () => void submit(),
        })}
        {mismatch && (
          <Text style={[form.ruleText, { color: colors.danger }]}>Mật khẩu nhập lại chưa khớp</Text>
        )}

        <View style={form.row}>
          <Text style={form.rowText}>Hiện mật khẩu</Text>
          <Switch value={show} onValueChange={setShow} />
        </View>
        <View style={form.row}>
          <View style={{ flex: 1 }}>
            <Text style={form.rowText}>Đăng xuất các thiết bị khác</Text>
            <Text style={form.muted}>Máy này vẫn giữ đăng nhập</Text>
          </View>
          <Switch value={logoutOthers} onValueChange={setLogoutOthers} />
        </View>

        <Button
          title="Đổi mật khẩu"
          onPress={() => void submit()}
          loading={loading}
          disabled={!canSubmit}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
