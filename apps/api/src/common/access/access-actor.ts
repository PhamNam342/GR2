import type { JwtPayload } from '../decorators/current-user.decorator.js';

/** Người thao tác: Admin / Guide (từ JWT) hoặc hệ thống (lịch tự mở) */
export interface AccessActor {
  userId: string | null;
  role: 'ADMIN' | 'GUIDE' | 'SYSTEM';
}

export const SYSTEM_ACTOR: AccessActor = { userId: null, role: 'SYSTEM' };

export const actorOf = (user: JwtPayload): AccessActor => ({
  userId: user.sub,
  role: user.role === 'ADMIN' ? 'ADMIN' : 'GUIDE',
});
