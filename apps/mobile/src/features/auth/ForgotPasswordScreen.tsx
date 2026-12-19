import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, Button } from '../../components/ui';
import { CLIENT_HEADERS, readError } from '../../lib/api';
import { API_URL } from '../../lib/config';
import { colors } from '../../lib/theme';
import { form } from './form.styles';

const RESEND_AFTER_SEC = 60;

/**
 * Quên mật khẩu (đề xuất G6): gửi email xác nhận. Người dùng bấm link trong email
 * thì hệ thống mới gửi mật khẩu mới – tránh người khác nhập email để phá.
 */
export default function ForgotPasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function send(value: string) {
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
      setSentTo(value);
      setWait(RESEND_AFTER_SEC);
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

  if (sentTo) {
    const steps = [
      ['Mở email ', '“Xác nhận đặt lại mật khẩu”', ' (xem cả mục Spam).'],
      ['Bấm ', 'Xác nhận', ' trong vòng 60 phút.'],
      ['Bạn nhận email thứ hai có ', 'mật khẩu mới', ' – quay lại đây đăng nhập.'],
    ];
    return (
      <View style={{ flex: 1, backgroundColor: colors.page }}>
        <ScrollView contentContainerStyle={[form.container, { paddingTop: 32, gap: 16 }]}>
          <View style={s.mailIcon}>
            <Feather name="mail" size={32} color={colors.brand} />
          </View>
          <Text style={s.title}>Kiểm tra email của bạn</Text>
          <Text style={s.lead}>
            Nếu <Text style={{ fontWeight: '700', color: colors.text }}>{sentTo}</Text> có tài
            khoản, chúng tôi đã gửi một link xác nhận.
          </Text>
          {error && <Banner tone="danger" icon="alert-circle" title={error} />}
          <View style={s.steps}>
            {steps.map(([a, b, c], i) => (
              <View key={i} style={s.step}>
                <View style={s.stepNo}>
                  <Text style={s.stepNoText}>{i + 1}</Text>
                </View>
                <Text style={s.stepText}>
                  {a}
                  <Text style={{ fontWeight: '700' }}>{b}</Text>
                  {c}
                </Text>
              </View>
            ))}
          </View>
          <Text style={[form.muted, { textAlign: 'center' }]}>
            Mật khẩu cũ vẫn dùng được cho tới khi bạn bấm xác nhận.
          </Text>
        </ScrollView>
        <View style={[s.actions, { paddingBottom: insets.bottom + 16 }]}>
          <Button title="Về trang đăng nhập" onPress={() => router.back()} />
          <Button
            title={wait > 0 ? `Gửi lại sau 0:${String(wait).padStart(2, '0')}` : 'Gửi lại email'}
            variant="secondary"
            disabled={wait > 0}
            loading={loading}
            onPress={() => void send(sentTo)}
          />
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={form.container} keyboardShouldPersistTaps="handled">
        <Text style={form.intro}>
          Nhập email tài khoản. Chúng tôi sẽ gửi một link xác nhận; bấm vào đó để nhận mật khẩu mới
          qua email.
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
          onSubmitEditing={() => void send(email.trim().toLowerCase())}
        />
        <View style={{ height: 8 }} />
        <Button
          title="Gửi link xác nhận"
          onPress={() => void send(email.trim().toLowerCase())}
          loading={loading}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  mailIcon: {
    alignSelf: 'center',
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 21, fontWeight: '700', color: colors.text, textAlign: 'center' },
  lead: { fontSize: 15, lineHeight: 22, color: colors.text2, textAlign: 'center' },
  steps: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 16,
    gap: 14,
  },
  step: { flexDirection: 'row', gap: 12 },
  stepNo: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNoText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  stepText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text },
  actions: { paddingHorizontal: 20, paddingTop: 12, gap: 10 },
});
