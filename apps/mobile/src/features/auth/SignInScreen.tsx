import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link } from 'expo-router';
import { Banner, Button } from '../../components/ui';
import { useAuth } from './AuthProvider';
import { ApiError } from '../../lib/api';
import { colors, radius } from '../../lib/theme';

/** Đăng nhập (Figma: Guide app / Đăng nhập) – tài khoản do Admin cấp khi tạo Trip */
export default function SignIn() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ title: string; text?: string; locked?: boolean } | null>(
    null,
  );

  async function submit() {
    if (!email.trim() || !password) {
      setError({ title: 'Nhập email và mật khẩu' });
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await signIn(email, password);
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === 'ACCOUNT_LOCKED'
          ? {
              title: 'Tài khoản đang bị khóa',
              text: 'Liên hệ Admin của chuyến đi để được mở khóa.',
              locked: true,
            }
          : { title: (err as Error).message },
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.page }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={s.container} keyboardShouldPersistTaps="handled">
          <View style={s.logo}>
            <Feather name="map" size={26} color="#fff" />
          </View>
          <Text style={s.title}>Tour Attendance</Text>
          <Text style={s.subtitle}>Ứng dụng điểm danh dành cho hướng dẫn viên</Text>

          <View style={s.form}>
            {error && (
              <Banner
                tone="danger"
                icon={error.locked ? 'lock' : 'alert-circle'}
                title={error.title}
                text={error.text}
              />
            )}
            <Text style={s.label}>Email</Text>
            <TextInput
              style={s.input}
              value={email}
              onChangeText={setEmail}
              placeholder="ten@congty.vn"
              placeholderTextColor={colors.text3}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="username"
              returnKeyType="next"
            />
            <Text style={s.label}>Mật khẩu</Text>
            <View>
              <TextInput
                style={[s.input, { paddingRight: 48 }]}
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={colors.text3}
                secureTextEntry={!show}
                autoComplete="password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={() => void submit()}
              />
              <Pressable
                accessibilityLabel={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                onPress={() => setShow(v => !v)}
                style={s.eye}
                hitSlop={8}
              >
                <Feather name={show ? 'eye-off' : 'eye'} size={20} color={colors.text2} />
              </Pressable>
            </View>
            <Link href="/forgot-password" asChild>
              <Pressable hitSlop={8} style={{ alignSelf: 'flex-end', paddingVertical: 10 }}>
                <Text style={s.link}>Quên mật khẩu?</Text>
              </Pressable>
            </Link>
            <Button title="Đăng nhập" onPress={() => void submit()} loading={loading} />
            <Text style={s.help}>
              Chưa có tài khoản? Admin sẽ gửi mật khẩu qua email khi thêm bạn vào chuyến.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 6 },
  logo: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 12,
  },
  title: { fontSize: 24, fontWeight: '700', color: colors.text, textAlign: 'center' },
  subtitle: { fontSize: 15, color: colors.text2, textAlign: 'center', marginBottom: 24 },
  form: { gap: 8 },
  label: { fontSize: 14, fontWeight: '500', color: colors.text, marginTop: 4 },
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
  eye: { position: 'absolute', right: 12, top: 14 },
  link: { fontSize: 14, fontWeight: '500', color: colors.brand },
  help: { fontSize: 13, color: colors.text2, textAlign: 'center', marginTop: 12 },
});
