import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../features/auth/AuthProvider';
import { colors } from '../lib/theme';

function RootStack() {
  const { status } = useAuth();
  if (status === 'loading') {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.page,
        }}
      >
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }
  const signedIn = status === 'signedIn';
  return (
    <Stack
      screenOptions={{
        headerTransparent: false,
        headerTintColor: colors.brand,
        headerTitleStyle: { color: colors.text, fontWeight: '600' },
        contentStyle: { backgroundColor: colors.page },
      }}
    >
      <Stack.Protected guard={signedIn} redirectTo="/sign-in">
        <Stack.Screen name="index" options={{ title: 'Chuyến của tôi', headerShown: false }} />
        <Stack.Screen name="account" options={{ title: 'Tài khoản' }} />
        <Stack.Screen name="trip/[tripId]" options={{ title: 'Chuyến đi' }} />
        <Stack.Screen name="round/[roundId]" options={{ title: 'Điểm danh' }} />
        <Stack.Screen name="change-password" options={{ title: 'Đổi mật khẩu' }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn} redirectTo="/">
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        <Stack.Screen name="forgot-password" options={{ title: 'Quên mật khẩu' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <RootStack />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
