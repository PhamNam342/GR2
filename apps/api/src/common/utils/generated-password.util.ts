import { randomInt } from 'node:crypto';

/** Bỏ ký tự dễ nhầm khi đọc qua Zalo/điện thoại: 0/O, 1/l/I */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/**
 * Mật khẩu hệ thống tự tạo (tạo tài khoản, Admin gửi mật khẩu mới, quên mật khẩu):
 * 12 ký tự ngẫu nhiên (crypto), luôn có chữ hoa, chữ thường và số.
 * Chỉ gửi qua email cho người dùng, lưu dạng băm.
 */
export function generatePassword(length = 12): string {
  for (;;) {
    let out = '';
    for (let i = 0; i < length; i++)
      out += ALPHABET[randomInt(ALPHABET.length)];
    if (/[A-Z]/.test(out) && /[a-z]/.test(out) && /\d/.test(out)) return out;
  }
}
