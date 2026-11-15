import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import type { User } from './user.entity.js';

@Entity('roles')
export class Role {
  @PrimaryGeneratedColumn({ type: 'smallint', name: 'role_id' })
  roleId!: number;

  @Column({ type: 'varchar', length: 20, unique: true, name: 'code' })
  code!: string;

  @OneToMany('User', (user: User) => user.role)
  users!: User[];
}
