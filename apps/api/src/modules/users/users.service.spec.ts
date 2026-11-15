import { UsersService } from './users.service.js';
import type { TokenStoreService } from '../auth/token-store.service.js';

/** Unit test: đổi mật khẩu / khóa / đổi vai trò phải thu hồi mọi phiên (auth/README.md 4.5) */
describe('UsersService.update – thu hồi phiên', () => {
  const baseUser = {
    userId: 'u1',
    email: 'g@tour.vn',
    fullName: 'Guide',
    roleId: 2,
    isActive: true,
  };

  function setup() {
    let stored = { ...baseUser };
    const userRepo = {
      findOne: vi.fn(async () => ({ ...stored })),
      save: vi.fn(async (u: typeof stored) => (stored = { ...u })),
    };
    const roleRepo = {
      findOne: vi.fn(async () => ({ roleId: 1, code: 'ADMIN' })),
    };
    const revokeAllForUser = vi.fn(async () => undefined);
    const service = new UsersService(
      userRepo as never,
      roleRepo as never,
      { revokeAllForUser } as unknown as TokenStoreService,
    );
    return { service, revokeAllForUser };
  }

  it.each([
    ['đổi mật khẩu', { password: 'Moi@1234' }],
    ['khóa tài khoản', { isActive: false }],
    ['đổi vai trò', { roleId: 1 }],
  ])('%s → revokeAllForUser', async (_label, dto) => {
    const { service, revokeAllForUser } = setup();
    await service.update('u1', dto);
    expect(revokeAllForUser).toHaveBeenCalledWith('u1');
  });

  it.each([
    ['chỉ đổi tên', { fullName: 'Tên mới' }],
    ['mở khóa tài khoản đang hoạt động', { isActive: true }],
    ['giữ nguyên vai trò', { roleId: 2 }],
  ])('%s → không thu hồi', async (_label, dto) => {
    const { service, revokeAllForUser } = setup();
    await service.update('u1', dto);
    expect(revokeAllForUser).not.toHaveBeenCalled();
  });
});
