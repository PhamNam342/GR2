import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from '../../database/entities/role.entity.js';
import { User } from '../../database/entities/user.entity.js';
import { PasswordUtil } from '../../common/utils/password.util.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { TokenStoreService } from '../auth/token-store.service.js';

@Injectable()
export class UsersService implements OnModuleInit {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    private readonly tokenStore: TokenStoreService,
  ) {}

  /**
   * Tự động khởi tạo dữ liệu mẫu cho bảng roles (ADMIN, GUIDE) khi ứng dụng chạy
   */
  async onModuleInit() {
    try {
      const defaultRoles = [
        { roleId: 1, code: 'ADMIN' },
        { roleId: 2, code: 'GUIDE' },
      ];

      for (const r of defaultRoles) {
        const existing = await this.roleRepository.findOne({
          where: [{ roleId: r.roleId }, { code: r.code }],
        });
        if (!existing) {
          await this.roleRepository.save(this.roleRepository.create(r));
          this.logger.log(
            `🌱 Đã tạo role mặc định: ${r.code} (ID: ${r.roleId})`,
          );
        }
      }
    } catch (err) {
      this.logger.warn(
        `Không thể tự động seed roles: ${(err as Error).message}`,
      );
    }
  }

  /**
   * Lấy danh sách toàn bộ roles trong hệ thống
   */
  async findAllRoles(): Promise<Role[]> {
    return this.roleRepository.find({ order: { roleId: 'ASC' } });
  }

  /**
   * Lấy danh sách toàn bộ users kèm thông tin vai trò
   */
  async findAll(): Promise<User[]> {
    return this.userRepository.find({
      relations: { role: true },
      order: { fullName: 'ASC' },
    });
  }

  /**
   * Tìm người dùng theo ID
   */
  async findById(userId: string): Promise<User> {
    const user = await this.userRepository.findOne({
      where: { userId },
      relations: { role: true },
    });

    if (!user) {
      throw new NotFoundException(
        `Không tìm thấy người dùng với ID: ${userId}`,
      );
    }
    return user;
  }

  /**
   * Tìm người dùng theo Email (hỗ trợ lấy thêm passwordHash khi đăng nhập)
   */
  async findByEmail(
    email: string,
    includePassword = false,
  ): Promise<User | null> {
    const query = this.userRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.role', 'role')
      .where('LOWER(user.email) = LOWER(:email)', { email });

    if (includePassword) {
      query.addSelect('user.passwordHash');
    }

    return query.getOne();
  }

  /**
   * Tạo tài khoản người dùng mới
   */
  async create(dto: CreateUserDto): Promise<User> {
    const normalizedEmail = dto.email.trim().toLowerCase();

    // Kiểm tra trùng email
    const existing = await this.findByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictException(`Email '${normalizedEmail}' đã được sử dụng`);
    }

    // Xác định roleId
    let roleId = dto.roleId;
    if (!roleId && dto.roleCode) {
      const role = await this.roleRepository.findOne({
        where: { code: dto.roleCode },
      });
      if (!role) {
        throw new BadRequestException(
          `Role code '${dto.roleCode}' không tồn tại`,
        );
      }
      roleId = role.roleId;
    }

    if (!roleId) {
      // Mặc định là GUIDE (ID: 2) nếu không chỉ định
      roleId = 2;
    }

    // Băm mật khẩu
    const passwordHash = PasswordUtil.hash(dto.password);

    const user = this.userRepository.create({
      email: normalizedEmail,
      fullName: dto.fullName.trim(),
      passwordHash,
      roleId,
      isActive: true,
    });

    const saved = await this.userRepository.save(user);
    return this.findById(saved.userId);
  }

  /**
   * Cập nhật thông tin tài khoản người dùng
   */
  async update(userId: string, dto: UpdateUserDto): Promise<User> {
    const user = await this.findById(userId);

    if (dto.fullName !== undefined) {
      user.fullName = dto.fullName.trim();
    }

    if (dto.roleId !== undefined) {
      const role = await this.roleRepository.findOne({
        where: { roleId: dto.roleId },
      });
      if (!role) {
        throw new BadRequestException(`Role ID '${dto.roleId}' không tồn tại`);
      }
    }

    // Đổi mật khẩu, khóa tài khoản hoặc đổi vai trò → thu hồi mọi phiên (auth/README.md mục 4.5)
    const mustRevokeSessions =
      Boolean(dto.password) ||
      (dto.isActive === false && user.isActive) ||
      (dto.roleId !== undefined && dto.roleId !== user.roleId);

    if (dto.roleId !== undefined) {
      user.roleId = dto.roleId;
    }

    if (dto.isActive !== undefined) {
      user.isActive = dto.isActive;
    }

    if (dto.password) {
      user.passwordHash = PasswordUtil.hash(dto.password);
    }

    await this.userRepository.save(user);
    if (mustRevokeSessions) {
      await this.tokenStore.revokeAllForUser(userId);
    }
    return this.findById(userId);
  }

  /**
   * Vô hiệu hóa (Deactivate) tài khoản
   */
  async deactivate(userId: string): Promise<User> {
    return this.update(userId, { isActive: false });
  }
}
