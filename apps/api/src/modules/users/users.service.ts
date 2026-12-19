import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import type {
  AccountAssignment,
  AccountCounts,
  AccountDetail,
  AccountListItem,
  AccountListResponse,
  AccountRole,
  AccountSession,
  AccountStatusFilter,
  CreateAccountResponse,
  LockAccountResponse,
  ResetPasswordResponse,
} from '@tour/shared';
import { DataSource, Repository } from 'typeorm';
import { generatePassword } from '../../common/utils/generated-password.util.js';
import { PasswordUtil } from '../../common/utils/password.util.js';
import { isUuid } from '../../common/utils/uuid.util.js';
import type { MailConfig } from '../../config/mail.config.js';
import { Role } from '../../database/entities/role.entity.js';
import { User } from '../../database/entities/user.entity.js';
import { TokenStoreService } from '../auth/token-store.service.js';
import { MailService } from '../mail/mail.service.js';
import { accountCreatedMail, newPasswordMail } from '../mail/mail.templates.js';
import { isValidEmail, normalizePhone } from '../sheets/sheet-text.util.js';
import {
  AccountConflictException,
  AccountInvalidException,
  AccountNotFoundException,
} from './users.exceptions.js';

/** Admin đang thao tác (từ JWT) */
export interface AccountActor {
  userId: string;
  fullName: string;
}

export interface ListAccountsQuery {
  role?: string;
  status?: string;
  q?: string;
  page?: string | number;
  pageSize?: string | number;
}

const ROLES: readonly AccountRole[] = ['ADMIN', 'GUIDE'];
const STATUSES: readonly AccountStatusFilter[] = [
  'active',
  'locked',
  'never_logged_in',
];

interface UserRow {
  user_id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: AccountRole;
  is_active: boolean;
  last_login_at: Date | null;
  created_at: Date;
}

interface AssignmentRow {
  trip_id: string;
  trip_name: string;
  trip_code: string | null;
  trip_status: AccountAssignment['tripStatus'];
  round_id: string;
  round_no: number;
  round_title: string;
  round_status: AccountAssignment['roundStatus'];
  round_count: number;
  scheduled_at: Date;
  trip_bus_id: string;
  bus_code: string;
}

const USER_COLUMNS = `u.user_id, u.email, u.full_name, u.phone, ro.code AS role,
  u.is_active, u.last_login_at, u.created_at`;

const ASSIGNMENT_COLUMNS = `t.trip_id, t.name AS trip_name, t.code AS trip_code, t.status AS trip_status,
  r.round_id, r.round_no, r.title AS round_title, r.status AS round_status, r.scheduled_at,
  (SELECT count(*)::int FROM rounds r2 WHERE r2.trip_id = t.trip_id) AS round_count,
  tb.trip_bus_id, tb.bus_code`;

const ASSIGNMENT_JOINS = `FROM round_bus_guides rbg
  JOIN rounds r ON r.round_id = rbg.round_id
  JOIN trips t ON t.trip_id = r.trip_id
  JOIN trip_buses tb ON tb.trip_bus_id = rbg.trip_bus_id`;

/** Phân công còn hiệu lực: Trip chưa kết thúc, Round chưa đóng */
const ACTIVE_ASSIGNMENT = `t.status IN ('READY', 'IN_PROGRESS') AND r.status <> 'CLOSED'`;

/**
 * Quản lý tài khoản (README cùng thư mục). Không xóa tài khoản – chỉ khóa / mở khóa,
 * để giữ lịch sử điểm danh (round_events.created_by).
 */
@Injectable()
export class UsersService implements OnModuleInit {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    @InjectDataSource() private readonly db: DataSource,
    private readonly tokenStore: TokenStoreService,
    private readonly mail: MailService,
    private readonly configService: ConfigService,
  ) {}

  /** Tự tạo roles mặc định (ADMIN, GUIDE) khi ứng dụng chạy */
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
          this.logger.log(`Đã tạo role mặc định: ${r.code} (ID: ${r.roleId})`);
        }
      }
    } catch (err) {
      this.logger.warn(
        `Không thể tự động seed roles: ${(err as Error).message}`,
      );
    }
  }

  /* ------------------------------------------------------------------ */
  /* Dùng bởi module auth                                                */
  /* ------------------------------------------------------------------ */

  async findById(userId: string): Promise<User> {
    if (!isUuid(userId)) throw new AccountNotFoundException();
    const user = await this.userRepository.findOne({
      where: { userId },
      relations: { role: true },
    });
    if (!user) throw new AccountNotFoundException();
    return user;
  }

  /** includePassword: lấy thêm passwordHash (đăng nhập, xác thực lại) */
  async findByEmail(
    email: string,
    includePassword = false,
  ): Promise<User | null> {
    const query = this.userRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.role', 'role')
      .where('LOWER(user.email) = LOWER(:email)', { email });
    if (includePassword) query.addSelect('user.passwordHash');
    return query.getOne();
  }

  async setPassword(userId: string, password: string): Promise<void> {
    await this.userRepository.update(
      { userId },
      { passwordHash: PasswordUtil.hash(password), mustChangePassword: false },
    );
  }

  async touchLastLogin(userId: string): Promise<void> {
    await this.userRepository.update({ userId }, { lastLoginAt: new Date() });
  }

  /* ------------------------------------------------------------------ */
  /* Đọc                                                                 */
  /* ------------------------------------------------------------------ */

  /** GET /api/users */
  async list(
    query: ListAccountsQuery,
    actor: AccountActor,
  ): Promise<AccountListResponse> {
    const role = ROLES.find(
      (r) => r === String(query.role ?? '').toUpperCase(),
    );
    const status = STATUSES.find((s) => s === query.status);
    const q = String(query.q ?? '')
      .trim()
      .toLowerCase();
    const pageSize = clampInt(query.pageSize, 20, 1, 100);
    const page = clampInt(query.page, 1, 1, 10_000);

    const where: string[] = [];
    const params: unknown[] = [];
    if (role) {
      params.push(role);
      where.push(`ro.code = $${params.length}`);
    }
    if (status === 'active') where.push('u.is_active');
    if (status === 'locked') where.push('NOT u.is_active');
    if (status === 'never_logged_in')
      where.push('u.is_active AND u.last_login_at IS NULL');
    if (q) {
      params.push(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      const p = `$${params.length}`;
      where.push(
        `(LOWER(u.full_name) LIKE ${p} OR LOWER(u.email) LIKE ${p} OR COALESCE(u.phone, '') LIKE ${p})`,
      );
    }
    params.push(pageSize, (page - 1) * pageSize);

    const rows = (await this.db.query(
      `WITH cur AS (
         SELECT DISTINCT ON (rbg.guide_id) rbg.guide_id, ${ASSIGNMENT_COLUMNS}
           ${ASSIGNMENT_JOINS}
          WHERE ${ACTIVE_ASSIGNMENT}
          ORDER BY rbg.guide_id, (r.status = 'OPENED') DESC, r.scheduled_at, r.round_no
       )
       SELECT ${USER_COLUMNS}, cur.*, count(*) OVER () AS total
         FROM users u
         JOIN roles ro ON ro.role_id = u.role_id
         LEFT JOIN cur ON cur.guide_id = u.user_id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY u.is_active DESC, u.full_name, u.email
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    )) as (UserRow & Partial<AssignmentRow> & { total: string })[];

    return {
      items: rows.map((r) =>
        toListItem(
          r,
          r.trip_id ? toAssignment(r as AssignmentRow) : null,
          actor,
        ),
      ),
      total: rows.length ? Number(rows[0].total) : 0,
      page,
      pageSize,
      counts: await this.counts(),
    };
  }

  /** GET /api/users/:id */
  async detail(userId: string, actor: AccountActor): Promise<AccountDetail> {
    const row = await this.loadRow(userId);
    const assignments = await this.assignments(userId);
    const current =
      assignments.find((a) => a.roundStatus === 'OPENED' && isRunning(a)) ??
      assignments.find((a) => a.roundStatus === 'DRAFT' && isRunning(a)) ??
      null;
    return {
      ...toListItem(row, current, actor),
      assignments,
      sessions: await this.tokenStore.listSessions(userId),
    };
  }

  /* ------------------------------------------------------------------ */
  /* Ghi                                                                 */
  /* ------------------------------------------------------------------ */

  /** POST /api/users – tạo tài khoản, gửi mật khẩu qua email */
  async create(
    body: unknown,
    actor: AccountActor,
  ): Promise<CreateAccountResponse> {
    const input = parseAccountInput(body, true);
    const email = input.email as string;
    const existing = await this.findByEmail(email);
    if (existing) {
      throw new AccountConflictException(
        'USER_EMAIL_EXISTS',
        existing.isActive
          ? `Email ${email} đã có tài khoản`
          : `Email ${email} đã có tài khoản nhưng đang bị khóa – hãy mở khóa thay vì tạo mới`,
        { userId: existing.userId, locked: !existing.isActive },
      );
    }

    const role = input.role as AccountRole;
    const password = generatePassword();
    const user = await this.userRepository.save(
      this.userRepository.create({
        email,
        fullName: input.fullName as string,
        phone: input.phone ?? null,
        roleId: await this.roleId(role),
        passwordHash: PasswordUtil.hash(password),
        isActive: true,
        mustChangePassword: false,
      }),
    );

    const emailSent = await this.mail.send(
      accountCreatedMail({
        to: email,
        fullName: user.fullName,
        role,
        password,
        createdBy: actor.fullName,
        webUrl: this.webUrl,
      }),
    );
    this.logger.log(
      `Tạo tài khoản ${role} ${email} (${user.userId}) – email ${emailSent ? 'đã gửi' : 'LỖI'}`,
    );
    const row = await this.loadRow(user.userId);
    return { user: toListItem(row, null, actor), emailSent };
  }

  /** PATCH /api/users/:id – đổi email hoặc vai trò thì đăng xuất mọi thiết bị */
  async update(
    userId: string,
    body: unknown,
    actor: AccountActor,
  ): Promise<AccountDetail> {
    const user = await this.findById(userId);
    const input = parseAccountInput(body, false);
    const currentRole = (user.role?.code ?? 'GUIDE') as AccountRole;

    if (input.email !== undefined && input.email !== user.email.toLowerCase()) {
      const taken = await this.findByEmail(input.email);
      if (taken && taken.userId !== userId) {
        throw new AccountConflictException(
          'USER_EMAIL_EXISTS',
          `Email ${input.email} đã có tài khoản`,
          { userId: taken.userId, locked: !taken.isActive },
        );
      }
    }
    const roleChanged = input.role !== undefined && input.role !== currentRole;
    if (roleChanged && userId === actor.userId) {
      throw new AccountConflictException(
        'CANNOT_CHANGE_OWN_ROLE',
        'Không thể đổi vai trò của chính bạn – nhờ một Admin khác',
      );
    }
    if (roleChanged && currentRole === 'ADMIN' && user.isActive) {
      await this.assertNotLastAdmin(userId);
    }

    const emailChanged =
      input.email !== undefined && input.email !== user.email.toLowerCase();
    await this.userRepository.update(
      { userId },
      {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(emailChanged ? { email: input.email } : {}),
        ...(roleChanged
          ? { roleId: await this.roleId(input.role as AccountRole) }
          : {}),
      },
    );
    if (emailChanged || roleChanged) {
      await this.tokenStore.revokeAllForUser(userId);
    }
    return this.detail(userId, actor);
  }

  /** POST /api/users/:id/lock – cần xác thực lại (RequireReauth) */
  async lock(
    userId: string,
    actor: AccountActor,
  ): Promise<LockAccountResponse> {
    if (userId === actor.userId) {
      throw new AccountConflictException(
        'CANNOT_LOCK_SELF',
        'Không thể khóa tài khoản của chính bạn – nhờ một Admin khác',
      );
    }
    const user = await this.findById(userId);
    if (user.isActive && user.role?.code === 'ADMIN') {
      await this.assertNotLastAdmin(userId);
    }
    await this.userRepository.update({ userId }, { isActive: false });
    await this.tokenStore.revokeAllForUser(userId);

    const affectedAssignments = (await this.assignments(userId)).filter(
      (a) => isRunning(a) && a.roundStatus !== 'CLOSED',
    );
    this.logger.log(
      `Khóa tài khoản ${user.email} bởi ${actor.userId} – ${affectedAssignments.length} phân công còn hiệu lực`,
    );
    return {
      user: toListItem(await this.loadRow(userId), null, actor),
      affectedAssignments,
    };
  }

  /** POST /api/users/:id/unlock – giữ mật khẩu cũ */
  async unlock(userId: string, actor: AccountActor): Promise<AccountDetail> {
    await this.findById(userId);
    await this.userRepository.update({ userId }, { isActive: true });
    return this.detail(userId, actor);
  }

  /** POST /api/users/:id/reset-password – mật khẩu mới gửi qua email, mật khẩu cũ hết hiệu lực */
  async resetPassword(
    userId: string,
    body: unknown,
  ): Promise<ResetPasswordResponse> {
    const user = await this.findById(userId);
    if (!user.isActive) {
      throw new AccountConflictException(
        'ACCOUNT_LOCKED',
        'Tài khoản đang bị khóa – mở khóa trước khi gửi mật khẩu mới',
      );
    }
    const logoutAll =
      typeof body === 'object' &&
      body !== null &&
      (body as { logoutAll?: unknown }).logoutAll === true;

    const password = generatePassword();
    await this.setPassword(userId, password);
    if (logoutAll) await this.tokenStore.revokeAllForUser(userId);

    const emailSent = await this.mail.send(
      newPasswordMail({
        to: user.email,
        fullName: user.fullName,
        role: (user.role?.code ?? 'GUIDE') as AccountRole,
        password,
        reason: 'admin',
        webUrl: this.webUrl,
      }),
    );
    return { emailSent };
  }

  async sessions(userId: string): Promise<AccountSession[]> {
    await this.findById(userId);
    return this.tokenStore.listSessions(userId);
  }

  async revokeSession(userId: string, sid: string): Promise<void> {
    await this.findById(userId);
    await this.tokenStore.revokeSession(userId, sid);
  }

  async revokeAllSessions(userId: string): Promise<void> {
    await this.findById(userId);
    await this.tokenStore.revokeAllForUser(userId);
  }

  /* ------------------------------------------------------------------ */

  private get webUrl(): string {
    return (
      this.configService.get<MailConfig>('mail')?.webUrl ??
      'http://localhost:5173'
    );
  }

  private async roleId(role: AccountRole): Promise<number> {
    const found = await this.roleRepository.findOne({ where: { code: role } });
    if (!found) throw new Error(`Thiếu role ${role} trong bảng roles`);
    return found.roleId;
  }

  /** Luôn còn ít nhất một Admin hoạt động */
  private async assertNotLastAdmin(userId: string): Promise<void> {
    const [row] = (await this.db.query(
      `SELECT count(*)::int AS n FROM users u JOIN roles ro ON ro.role_id = u.role_id
        WHERE ro.code = 'ADMIN' AND u.is_active AND u.user_id <> $1`,
      [userId],
    )) as { n: number }[];
    if (row.n === 0) {
      throw new AccountConflictException(
        'LAST_ADMIN',
        'Đây là Admin cuối cùng còn hoạt động – hệ thống cần ít nhất một Admin',
      );
    }
  }

  private async loadRow(userId: string): Promise<UserRow> {
    if (!isUuid(userId)) throw new AccountNotFoundException();
    const [row] = (await this.db.query(
      `SELECT ${USER_COLUMNS} FROM users u JOIN roles ro ON ro.role_id = u.role_id
        WHERE u.user_id = $1`,
      [userId],
    )) as UserRow[];
    if (!row) throw new AccountNotFoundException();
    return row;
  }

  /** Phân công của Guide: chưa đóng trước (sớm nhất), rồi đã đóng (mới nhất) – tối đa 50 */
  private async assignments(userId: string): Promise<AccountAssignment[]> {
    const rows = (await this.db.query(
      `SELECT ${ASSIGNMENT_COLUMNS}
         ${ASSIGNMENT_JOINS}
        WHERE rbg.guide_id = $1 AND t.status <> 'DRAFT'
        ORDER BY (r.status = 'CLOSED'),
                 CASE WHEN r.status = 'CLOSED' THEN NULL ELSE r.scheduled_at END,
                 r.scheduled_at DESC, r.round_no
        LIMIT 50`,
      [userId],
    )) as AssignmentRow[];
    return rows.map(toAssignment);
  }

  private async counts(): Promise<AccountCounts> {
    const [row] = (await this.db.query(
      `SELECT count(*)::int AS n_all,
              count(*) FILTER (WHERE ro.code = 'ADMIN')::int AS admin,
              count(*) FILTER (WHERE ro.code = 'GUIDE')::int AS guide,
              count(*) FILTER (WHERE NOT u.is_active)::int AS locked,
              count(*) FILTER (WHERE u.is_active AND u.last_login_at IS NULL)::int AS never,
              count(*) FILTER (WHERE ro.code = 'GUIDE' AND EXISTS (
                SELECT 1 FROM round_bus_guides rbg
                  JOIN rounds r ON r.round_id = rbg.round_id
                  JOIN trips t ON t.trip_id = r.trip_id
                 WHERE rbg.guide_id = u.user_id AND t.status = 'IN_PROGRESS'))::int AS running
         FROM users u JOIN roles ro ON ro.role_id = u.role_id`,
    )) as {
      n_all: number;
      admin: number;
      guide: number;
      locked: number;
      never: number;
      running: number;
    }[];
    return {
      all: row.n_all,
      admin: row.admin,
      guide: row.guide,
      locked: row.locked,
      neverLoggedIn: row.never,
      guidesOnRunningTrips: row.running,
    };
  }
}

/* ---------------------------------------------------------------------- */

function clampInt(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const n = Number(value);
  if (!Number.isInteger(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

const isRunning = (a: AccountAssignment) =>
  a.tripStatus === 'READY' || a.tripStatus === 'IN_PROGRESS';

const iso = (d: Date | string | null | undefined) =>
  d ? new Date(d).toISOString() : null;

function toAssignment(r: AssignmentRow): AccountAssignment {
  return {
    tripId: r.trip_id,
    tripName: r.trip_name,
    tripCode: r.trip_code,
    tripStatus: r.trip_status,
    roundId: r.round_id,
    roundNo: r.round_no,
    roundTitle: r.round_title,
    roundStatus: r.round_status,
    roundCount: Number(r.round_count),
    scheduledAt: iso(r.scheduled_at) as string,
    tripBusId: r.trip_bus_id,
    busCode: r.bus_code,
  };
}

function toListItem(
  r: UserRow,
  current: AccountAssignment | null,
  actor: AccountActor,
): AccountListItem {
  return {
    userId: r.user_id,
    email: r.email,
    fullName: r.full_name,
    phone: r.phone,
    role: r.role,
    isActive: r.is_active,
    lastLoginAt: iso(r.last_login_at),
    createdAt: iso(r.created_at) as string,
    currentAssignment: r.is_active ? current : null,
    isSelf: r.user_id === actor.userId,
  };
}

/** Kiểm tra body POST / PATCH; requireAll = tạo mới (bắt buộc họ tên, email, vai trò) */
function parseAccountInput(
  body: unknown,
  requireAll: boolean,
): {
  fullName?: string;
  email?: string;
  phone?: string | null;
  role?: AccountRole;
} {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<
    string,
    unknown
  >;
  const errors: { field: string; message: string }[] = [];
  const out: ReturnType<typeof parseAccountInput> = {};

  if (b.fullName !== undefined || requireAll) {
    const fullName = typeof b.fullName === 'string' ? b.fullName.trim() : '';
    if (!fullName)
      errors.push({ field: 'fullName', message: 'Nhập họ và tên' });
    else if (fullName.length > 100)
      errors.push({ field: 'fullName', message: 'Họ tên tối đa 100 ký tự' });
    else out.fullName = fullName;
  }
  if (b.email !== undefined || requireAll) {
    const email =
      typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    if (!email || !isValidEmail(email) || email.length > 255)
      errors.push({ field: 'email', message: 'Email không hợp lệ' });
    else out.email = email;
  }
  if (b.phone !== undefined) {
    if (b.phone === null || b.phone === '') out.phone = null;
    else {
      const phone = normalizePhone(String(b.phone));
      if (!phone.valid)
        errors.push({
          field: 'phone',
          message: 'Số điện thoại phải gồm 10 số, bắt đầu bằng 0',
        });
      else out.phone = phone.phone;
    }
  }
  if (b.role !== undefined || requireAll) {
    const role = ROLES.find((r) => r === b.role);
    if (!role)
      errors.push({ field: 'role', message: 'Chọn vai trò Admin hoặc Guide' });
    else out.role = role;
  }

  if (errors.length) throw new AccountInvalidException(errors);
  return out;
}
