import { NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PasswordUtil } from '../../src/common/utils/password.util.js';

export interface FakeUser {
  userId: string;
  email: string;
  fullName: string;
  passwordHash: string;
  isActive: boolean;
  role: { code: 'ADMIN' | 'GUIDE' };
  lastLoginAt?: Date | null;
}

/** Thay UsersService để test auth không cần PostgreSQL */
export class FakeUsersService {
  readonly users = new Map<string, FakeUser>();

  add(input: {
    email: string;
    password: string;
    role: 'ADMIN' | 'GUIDE';
    isActive?: boolean;
  }): FakeUser {
    const user: FakeUser = {
      userId: randomUUID(),
      email: input.email.toLowerCase(),
      fullName: `Test ${input.role}`,
      passwordHash: PasswordUtil.hash(input.password),
      isActive: input.isActive ?? true,
      role: { code: input.role },
    };
    this.users.set(user.userId, user);
    return user;
  }

  async findByEmail(email: string, includePassword = false) {
    const user = [...this.users.values()].find(
      (u) => u.email === email.toLowerCase(),
    );
    if (!user) return null;
    return includePassword ? { ...user } : { ...user, passwordHash: undefined };
  }

  async findById(userId: string) {
    const user = this.users.get(userId);
    if (!user) throw new NotFoundException();
    return { ...user, passwordHash: undefined };
  }

  async setPassword(userId: string, password: string) {
    const user = this.users.get(userId);
    if (!user) throw new NotFoundException();
    user.passwordHash = PasswordUtil.hash(password);
  }

  async touchLastLogin(userId: string) {
    const user = this.users.get(userId);
    if (user) user.lastLoginAt = new Date();
  }
}
