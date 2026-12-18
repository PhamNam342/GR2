import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Role } from './role.entity.js';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid', { name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 255, unique: true, name: 'email' })
  email!: string;

  @Column({
    type: 'varchar',
    length: 255,
    name: 'password_hash',
    select: false,
  })
  passwordHash!: string;

  @Column({ type: 'varchar', length: 100, name: 'full_name' })
  fullName!: string;

  @Column({ type: 'smallint', name: 'role_id' })
  roleId!: number;

  @Column({ type: 'boolean', default: true, name: 'is_active' })
  isActive!: boolean;

  @Column({ type: 'varchar', length: 20, nullable: true, name: 'phone' })
  phone!: string | null;

  /** TRUE khi tài khoản được tạo tự động (Guide từ Sheet) – bắt đổi mật khẩu lần đầu */
  @Column({ type: 'boolean', default: false, name: 'must_change_password' })
  mustChangePassword!: boolean;

  /** Lần đăng nhập gần nhất; NULL = chưa đăng nhập lần nào */
  @Column({ type: 'timestamptz', nullable: true, name: 'last_login_at' })
  lastLoginAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @ManyToOne('Role', (role: Role) => role.users, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'role_id' })
  role?: Role;
}
