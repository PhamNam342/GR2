import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput } from 'react-native';
import { Banner, Button } from '../../components/ui';
import { CLIENT_HEADERS, readError } from '../../lib/api';
import { API_URL } from '../../lib/config';
import { colors } from '../../lib/theme';
import { form } from './form.styles';

/**
 * Quên mật khẩu: gửi email xác nhận. Người dùng bấm link trong email (mở trang web)
 * thì hệ thống mới gửi mật khẩu mới – tránh người khác nhập email để phá.
 */
export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const value = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(value)) {
      setError('Nhập đúng địa chỉ email');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...CLIENT_HEADERS },
        body: JSON.stringify({ email: value }),
      });
      if (!res.ok) throw await readError(res);
      const body = (await res.json()) as { message?: string };
      setSent(
        body.message ??
          'Nếu email có tài khoản, hệ thống đã gửi hướng dẫn. Kiểm tra hộp thư (cả mục Spam).',
      );
    } catch (err) {
      setError(
        err instanceof TypeError
          ? `Không kết nối được máy chủ (${API_URL}).`
          : (err as Error).message,
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={form.container} keyboardShouldPersistTaps="handled">
        {sent ? (
          <>
            <Banner tone="success" icon="mail" title="Đã gửi email" text={sent} />
            <Text style={form.intro}>
              Bấm link trong email để nhận mật khẩu mới, rồi quay lại đây đăng nhập. Link có hiệu
              lực 60 phút.
            </Text>
            <Button title="Về trang đăng nhập" onPress={() => router.back()} />
          </>
        ) : (
          <>
            <Text style={form.intro}>
              Nhập email tài khoản. Chúng tôi sẽ gửi một link xác nhận; bấm vào đó để nhận mật khẩu
              mới qua email.
            </Text>
            {error && <Banner tone="danger" icon="alert-circle" title={error} />}
            <Text style={form.label}>Email</Text>
            <TextInput
              style={form.input}
              value={email}
              onChangeText={setEmail}
              placeholder="ten@congty.vn"
              placeholderTextColor={colors.text3}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="username"
              returnKeyType="send"
              onSubmitEditing={() => void submit()}
            />
            <Button title="Gửi link xác nhận" onPress={() => void submit()} loading={loading} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
