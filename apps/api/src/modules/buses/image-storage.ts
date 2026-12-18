import { createHash, randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BusImageExt } from './bus-image.js';
import { UPLOAD_URL_PREFIX, uploadDir } from './upload-dir.js';

/** Nơi lưu ảnh xe. Trả URL đầy đủ để lưu vào buses.image_url. */
export interface ImageStorage {
  readonly name: 'local' | 'cloudinary';
  save(busId: string, data: Buffer, ext: BusImageExt): Promise<string>;
  /** Xóa ảnh theo URL đã lưu; bỏ qua URL không do nơi lưu này tạo */
  remove(url: string): Promise<void>;
}

export const IMAGE_STORAGE = Symbol('IMAGE_STORAGE');

const MIME: Record<BusImageExt, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const suffix = () => randomBytes(6).toString('hex');

/** Lưu đĩa trong UPLOAD_DIR, phục vụ tĩnh tại /api/uploads (dev, hoặc server có ổ đĩa riêng) */
@Injectable()
export class LocalImageStorage implements ImageStorage {
  readonly name = 'local' as const;
  private readonly logger = new Logger(LocalImageStorage.name);
  private readonly sub = 'buses';

  async save(busId: string, data: Buffer, ext: BusImageExt): Promise<string> {
    const dir = join(uploadDir(), this.sub);
    await mkdir(dir, { recursive: true });
    const name = `${busId}-${suffix()}.${ext}`;
    await writeFile(join(dir, name), data);
    return `${UPLOAD_URL_PREFIX}/${this.sub}/${name}`;
  }

  async remove(url: string): Promise<void> {
    if (!url.startsWith(`${UPLOAD_URL_PREFIX}/${this.sub}/`)) return;
    const name = basename(url);
    await unlink(join(uploadDir(), this.sub, name)).catch(
      (err: NodeJS.ErrnoException) => {
        if (err.code !== 'ENOENT')
          this.logger.warn(`Không xóa được ảnh ${name}: ${err.message}`);
      },
    );
  }
}

export class CloudinaryError extends ServiceUnavailableException {
  constructor(message: string) {
    super({ statusCode: 503, code: 'IMAGE_STORAGE_FAILED', message });
  }
}

/**
 * Cloudinary qua REST API (không cần SDK): ký tham số bằng SHA-1 với API secret.
 * https://cloudinary.com/documentation/upload_images#generating_authentication_signatures
 *
 * - public_id = <folder>/<busId>-<ngẫu nhiên>: đổi ảnh là URL mới, ảnh cũ xóa sau khi DB đã cập nhật.
 * - transformation c_limit,w_<maxWidth>: ảnh lớn được thu nhỏ khi lưu.
 * - Trả secure_url (https://res.cloudinary.com/<cloud>/image/upload/v…/<public_id>.<đuôi>).
 */
@Injectable()
export class CloudinaryImageStorage implements ImageStorage {
  readonly name = 'cloudinary' as const;
  private readonly logger = new Logger(CloudinaryImageStorage.name);
  /** Thay trong test */
  fetchImpl: typeof fetch = (...args) => fetch(...args);
  timeoutMs = 30_000;
  readonly cloudName: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;
  readonly folder: string;
  private readonly maxWidth: number;

  constructor(config: ConfigService) {
    this.cloudName = config.get<string>('uploads.cloudinary.cloudName', '');
    this.apiKey = config.get<string>('uploads.cloudinary.apiKey', '');
    this.apiSecret = config.get<string>('uploads.cloudinary.apiSecret', '');
    this.folder = config.get<string>(
      'uploads.cloudinary.folder',
      'tour-attendance/buses',
    );
    this.maxWidth = config.get<number>('uploads.cloudinary.maxWidth', 1600);
  }

  /** Chữ ký: các tham số (trừ file, api_key) xếp theo tên, nối a=b&c=d, thêm secret, SHA-1 */
  sign(params: Record<string, string>): string {
    const base = Object.keys(params)
      .sort()
      .map((k) => `${k}=${params[k]}`)
      .join('&');
    return createHash('sha1')
      .update(base + this.apiSecret)
      .digest('hex');
  }

  async save(busId: string, data: Buffer, ext: BusImageExt): Promise<string> {
    const params = {
      public_id: `${this.folder}/${busId}-${suffix()}`,
      timestamp: String(Math.floor(Date.now() / 1000)),
      transformation: `c_limit,w_${this.maxWidth}`,
    };
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(data)], { type: MIME[ext] }),
      `bus.${ext}`,
    );
    for (const [k, v] of Object.entries(params)) form.append(k, v);
    form.append('api_key', this.apiKey);
    form.append('signature', this.sign(params));

    const body = await this.call('upload', form);
    const url = typeof body.secure_url === 'string' ? body.secure_url : null;
    if (!url)
      throw new CloudinaryError('Cloudinary không trả về đường dẫn ảnh');
    return url;
  }

  async remove(url: string): Promise<void> {
    const publicId = this.publicIdOf(url);
    if (!publicId) return;
    const params = {
      invalidate: 'true',
      public_id: publicId,
      timestamp: String(Math.floor(Date.now() / 1000)),
    };
    const form = new FormData();
    for (const [k, v] of Object.entries(params)) form.append(k, v);
    form.append('api_key', this.apiKey);
    form.append('signature', this.sign(params));
    // Ảnh mồ côi trên Cloudinary không làm hỏng dữ liệu → chỉ ghi log
    await this.call('destroy', form).catch((err: Error) =>
      this.logger.warn(
        `Không xóa được ảnh ${publicId} trên Cloudinary: ${err.message}`,
      ),
    );
  }

  /** public_id từ secure_url của chính cloud + thư mục này; URL khác → null */
  publicIdOf(url: string): string | null {
    const prefix = `https://res.cloudinary.com/${this.cloudName}/image/upload/`;
    if (!url.startsWith(prefix)) return null;
    const rest = url
      .slice(prefix.length)
      .replace(/^v\d+\//, '')
      .replace(/\.[a-z0-9]+$/i, '');
    return rest.startsWith(`${this.folder}/`) ? rest : null;
  }

  private async call(action: 'upload' | 'destroy', form: FormData) {
    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(this.cloudName)}/image/${action}`;
    let res: Response;
    try {
      res = await this.fetchImpl(endpoint, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      this.logger.error(
        `Gọi Cloudinary ${action} lỗi: ${(err as Error).message}`,
      );
      throw new CloudinaryError('Không kết nối được Cloudinary, thử lại sau');
    }
    const body = (await res.json().catch(() => ({}))) as {
      secure_url?: unknown;
      error?: { message?: string };
    };
    if (!res.ok) {
      const detail = body.error?.message ?? `HTTP ${res.status}`;
      this.logger.error(`Cloudinary ${action} lỗi: ${detail}`);
      throw new CloudinaryError(`Cloudinary từ chối (${detail})`);
    }
    return body;
  }
}

/** Xóa ảnh cũ dù nó nằm ở đĩa hay Cloudinary (vd. ảnh tải lên trước khi chuyển sang Cloudinary) */
export async function removeAnywhere(
  stores: ImageStorage[],
  url: string | null,
): Promise<void> {
  if (!url) return;
  for (const s of stores) await s.remove(url);
}
