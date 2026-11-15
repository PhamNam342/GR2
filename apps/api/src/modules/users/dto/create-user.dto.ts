export class CreateUserDto {
  email!: string;
  password!: string;
  fullName!: string;
  roleId?: number;
  roleCode?: 'ADMIN' | 'GUIDE';
}
