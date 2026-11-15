import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export class PasswordUtil {
  /**
   * Băm mật khẩu kèm muối (Salted Scrypt Hash)
   */
  static hash(password: string): string {
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${hash}`;
  }

  /**
   * So khớp mật khẩu với mã băm đã lưu (chống Timing Attack)
   */
  static verify(password: string, storedHash: string): boolean {
    if (!storedHash || !storedHash.includes(':')) {
      return false;
    }
    const [salt, hash] = storedHash.split(':');
    const keyBuffer = Buffer.from(hash, 'hex');
    const matchBuffer = scryptSync(password, salt, 64);
    return timingSafeEqual(keyBuffer, matchBuffer);
  }
}
