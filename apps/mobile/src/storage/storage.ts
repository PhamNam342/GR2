import * as SecureStore from 'expo-secure-store';
import Storage from 'expo-sqlite/kv-store';

/** Token đăng nhập – mã hóa trong Keychain / Keystore */
export const secure = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};

/** Dữ liệu JSON (snapshot Round, hàng đợi lệnh offline) – SQLite key-value */
export const cache = {
  async get<T>(key: string): Promise<T | null> {
    const raw = await Storage.getItem(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },
  set: (key: string, value: unknown) => Storage.setItem(key, JSON.stringify(value)),
  remove: (key: string) => Storage.removeItem(key),
};
