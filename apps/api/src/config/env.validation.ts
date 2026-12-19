import { z } from 'zod';

/**
 * Schema kiểm tra biến môi trường .env (hỗ trợ cả dạng IP/Port/Username/Password và dạng URL)
 */
export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    API_PORT: z.coerce.number().default(3000),

    // CSDL PostgreSQL theo từng trường (Database_IP hoặc DB_HOST)
    Database_IP: z.string().optional(),
    DB_HOST: z.string().optional(),
    Database_Port: z.coerce.number().optional(),
    DB_PORT: z.coerce.number().optional(),
    Database_Database: z.string().optional(),
    DB_DATABASE: z.string().optional(),
    DB_NAME: z.string().optional(),
    Database_Username: z.string().optional(),
    DB_USERNAME: z.string().optional(),
    Database_Password: z.string().optional(),
    DB_PASSWORD: z.string().optional(),
    DATABASE_URL: z.string().optional(),

    // Redis
    Redis_IP: z.string().optional(),
    REDIS_HOST: z.string().optional(),
    Redis_Port: z.coerce.number().optional(),
    REDIS_PORT: z.coerce.number().optional(),
    Redis_Username: z.string().optional(),
    REDIS_USERNAME: z.string().optional(),
    Redis_Password: z.string().optional(),
    REDIS_PASSWORD: z.string().optional(),
    Redis_URL: z.string().optional(),
    REDIS_URL: z.string().optional(),
    Redis_Key_Prefix: z.string().optional(),
    REDIS_KEY_PREFIX: z.string().optional(),

    // MQTT
    MQTT_ENABLED: z.enum(['true', 'false']).optional(),
    MQTT_URL: z.string().default('mqtt://localhost:1883'),
    MQTT_WS_URL: z.string().default('ws://localhost:8083/mqtt'),
    MQTT_USERNAME: z.string().optional().default(''),
    MQTT_PASSWORD: z.string().optional().default(''),

    // JWT
    JWT_ACCESS_SECRET: z
      .string()
      .default('tour_secret_access_key_change_in_production'),
    JWT_REFRESH_SECRET: z
      .string()
      .default('tour_secret_refresh_key_change_in_production'),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL: z.string().default('7d'),
    JWT_REFRESH_TTL_GUIDE: z.string().optional(),
    JWT_REFRESH_TTL_ADMIN: z.string().optional(),
    REFRESH_GRACE_SEC: z.coerce.number().int().positive().optional(),
    REAUTH_TTL_SEC: z.coerce.number().int().positive().optional(),
    REFRESH_COOKIE_NAME: z.string().optional(),

    // Rate limit (apps/api/src/common/rate-limit/README.md)
    RATE_LIMIT_ENABLED: z.enum(['true', 'false']).optional(),

    // Round: tự mở đúng giờ, trạng thái điểm danh trong Redis
    ROUND_SCHEDULER_ENABLED: z.enum(['true', 'false']).optional(),
    ROUND_SCHEDULER_INTERVAL_MS: z.coerce.number().int().min(1000).optional(),
    ROUND_AUTO_OPEN_GRACE_MIN: z.coerce.number().int().positive().optional(),
    ROUND_STATE_TTL_SEC: z.coerce.number().int().min(3600).optional(),
    ROUND_CLOSE_LOCK_MS: z.coerce.number().int().min(5000).optional(),
    RATE_LIMIT_LOGIN_IP_PER_MIN: z.coerce.number().int().positive().optional(),
    RATE_LIMIT_LOGIN_FAIL_MAX: z.coerce.number().int().positive().optional(),
    RATE_LIMIT_LOGIN_FAIL_WINDOW_SEC: z.coerce
      .number()
      .int()
      .positive()
      .optional(),
    RATE_LIMIT_REFRESH_PER_MIN: z.coerce.number().int().positive().optional(),
    RATE_LIMIT_API_USER_PER_MIN: z.coerce.number().int().positive().optional(),
    RATE_LIMIT_API_ANON_PER_MIN: z.coerce.number().int().positive().optional(),
    RATE_LIMIT_WEBHOOK_PER_MIN: z.coerce.number().int().positive().optional(),
    RATE_LIMIT_SHEET_PREVIEW_PER_MIN: z.coerce
      .number()
      .int()
      .positive()
      .optional(),

    // Express "trust proxy" (mặc định chỉ tin proxy trong mạng nội bộ như Nginx trong Docker)
    TRUST_PROXY: z.string().optional(),
    // Ảnh xe: lưu đĩa (UPLOAD_DIR) hoặc Cloudinary (modules/buses/README.md)
    UPLOAD_DIR: z.string().optional(),
    IMAGE_STORAGE: z.enum(['local', 'cloudinary']).optional(),
    CLOUDINARY_URL: z
      .string()
      .regex(
        /^cloudinary:\/\/[^:]+:[^@]+@.+$/,
        'Dạng cloudinary://<api_key>:<api_secret>@<cloud_name>',
      )
      .optional()
      .or(z.literal('')),
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
    CLOUDINARY_FOLDER: z.string().optional(),
    CLOUDINARY_MAX_WIDTH: z.coerce.number().int().positive().optional(),

    // Google service account đọc Sheet (modules/sheets/README.md mục 3)
    GOOGLE_SA_EMAIL: z.string().optional(),
    GOOGLE_SA_PRIVATE_KEY: z.string().optional(),
    GOOGLE_SHEETS_FOLDER_ID: z.string().optional(),
    SHEETS_READ_TIMEOUT_MS: z.coerce.number().int().positive().optional(),

    // Email (modules/mail): smtp = gửi thật (Gmail App Password), log = in ra console khi dev
    MAIL_TRANSPORT: z.enum(['smtp', 'log']).optional(),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().positive().optional(),
    SMTP_SECURE: z.enum(['true', 'false']).optional(),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    MAIL_FROM: z.string().optional(),
    // Địa chỉ Admin Web – dùng làm link trong email (quên mật khẩu)
    APP_WEB_URL: z.string().url().optional(),

    // Sheets
    SHEETS_WEBHOOK_SECRET: z.string().optional().default(''),
    APPS_SCRIPT_WEBAPP_URL: z.string().optional().default(''),
    // Khóa ký HMAC khi API gọi Apps Script (tạo Sheet cho Trip nhập thủ công), ≥ 32 ký tự
    APPS_SCRIPT_SECRET: z.string().optional().default(''),
  })
  .passthrough() // Cho phép các biến phụ khác nếu có
  .superRefine((env, ctx) => {
    // Chọn Cloudinary thì phải đủ khóa (không thì tải ảnh lỗi lúc chạy)
    if (
      env.IMAGE_STORAGE === 'cloudinary' &&
      !env.CLOUDINARY_URL &&
      !(
        env.CLOUDINARY_CLOUD_NAME &&
        env.CLOUDINARY_API_KEY &&
        env.CLOUDINARY_API_SECRET
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['IMAGE_STORAGE'],
        message:
          'IMAGE_STORAGE=cloudinary cần CLOUDINARY_URL hoặc đủ CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET',
      });
    }
    if (
      env.MAIL_TRANSPORT === 'smtp' &&
      !(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MAIL_TRANSPORT'],
        message: 'MAIL_TRANSPORT=smtp cần SMTP_HOST, SMTP_USER và SMTP_PASS',
      });
    }
    // Không cho chạy production với secret mặc định công khai trong mã nguồn
    if (env.NODE_ENV !== 'production') return;
    for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const) {
      if (env[key].includes('change_in_production')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${key} đang dùng giá trị mặc định, hãy đặt giá trị ngẫu nhiên khi chạy production`,
        });
      }
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    const errors = result.error.format();
    console.error('❌ [Config Error] Lỗi biến môi trường trong file .env:');
    console.error(JSON.stringify(errors, null, 2));
    throw new Error(
      'Biến môi trường không hợp lệ. Vui lòng kiểm tra file .env',
    );
  }

  return result.data as Record<string, unknown>;
}
