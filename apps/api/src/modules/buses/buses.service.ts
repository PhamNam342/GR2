import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { BusListItem, BusListResponse } from '@tour/shared';
import { DataSource } from 'typeorm';
import { isUuid } from '../../common/utils/uuid.util.js';
import { detectImage } from './bus-image.js';
import {
  BusImageInvalidException,
  BusNotFoundException,
} from './buses.exceptions.js';
import {
  CloudinaryImageStorage,
  IMAGE_STORAGE,
  type ImageStorage,
  LocalImageStorage,
  removeAnywhere,
} from './image-storage.js';

interface BusRow {
  bus_id: string;
  plate_number: string;
  capacity: number;
  image_url: string | null;
  created_at: Date;
  trips: BusListItem['trips'] | null;
}

/** Danh mục xe và ảnh xe (README.md cùng thư mục) */
@Injectable()
export class BusesService {
  private readonly logger = new Logger(BusesService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(IMAGE_STORAGE) private readonly storage: ImageStorage,
    private readonly local: LocalImageStorage,
    private readonly cloudinary: CloudinaryImageStorage,
  ) {}

  /** Nơi đang lưu ảnh mới: local | cloudinary */
  get storageName(): ImageStorage['name'] {
    return this.storage.name;
  }

  async list(q?: string): Promise<BusListResponse> {
    const rows = (await this.db.query(
      `SELECT b.bus_id, b.plate_number, b.capacity, b.image_url, b.created_at,
              (SELECT json_agg(json_build_object(
                        'tripId', t.trip_id, 'tripBusId', tb.trip_bus_id, 'busCode', tb.bus_code,
                        'driverName', tb.driver_name, 'driverPhone', tb.driver_phone,
                        'code', t.code, 'name', t.name, 'status', t.status,
                        'startDate', to_char(t.start_date, 'YYYY-MM-DD'),
                        'endDate', to_char(t.end_date, 'YYYY-MM-DD'))
                      ORDER BY t.start_date DESC NULLS LAST, t.created_at DESC)
                 FROM trip_buses tb JOIN trips t ON t.trip_id = tb.trip_id
                WHERE tb.bus_id = b.bus_id) AS trips
         FROM buses b
        ORDER BY b.plate_number`,
    )) as BusRow[];

    const all = rows.map((r) => this.toItem(r));
    const term = q
      ?.trim()
      .toLowerCase()
      .replace(/[\s.-]/g, '');
    const items = term
      ? all.filter(
          (b) =>
            b.plate.toLowerCase().includes(term) ||
            b.trips.some(
              (t) =>
                t.busCode.toLowerCase().includes(term) ||
                (t.code ?? '').toLowerCase().includes(term),
            ),
        )
      : all;
    return {
      items,
      counts: {
        total: all.length,
        withImage: all.filter((b) => b.imageUrl).length,
        inActiveTrips: all.filter((b) =>
          b.trips.some(
            (t) => t.status === 'READY' || t.status === 'IN_PROGRESS',
          ),
        ).length,
      },
    };
  }

  async get(busId: string): Promise<BusListItem> {
    const found = (await this.list()).items.find((b) => b.busId === busId);
    if (!found) throw new BusNotFoundException();
    return found;
  }

  /** Lưu ảnh mới (thay ảnh cũ). File đặt tên ngẫu nhiên nên cache lâu được. */
  async setImage(
    busId: string,
    file: { buffer: Buffer } | undefined,
  ): Promise<BusListItem> {
    const current = await this.findRow(busId);
    if (!file?.buffer?.length) {
      throw new BusImageInvalidException(
        'BUS_IMAGE_MISSING',
        'Chưa chọn ảnh (trường "image")',
      );
    }
    const ext = detectImage(file.buffer);
    if (!ext) {
      throw new BusImageInvalidException(
        'BUS_IMAGE_TYPE',
        'Ảnh phải là JPG, PNG hoặc WebP',
      );
    }

    const url = await this.storage.save(busId, file.buffer, ext);
    try {
      await this.db.query(`UPDATE buses SET image_url = $2 WHERE bus_id = $1`, [
        busId,
        url,
      ]);
    } catch (err) {
      await this.storage.remove(url).catch(() => undefined);
      throw err;
    }
    await this.removeFile(current.image_url);
    return this.get(busId);
  }

  async removeImage(busId: string): Promise<BusListItem> {
    const current = await this.findRow(busId);
    await this.db.query(`UPDATE buses SET image_url = NULL WHERE bus_id = $1`, [
      busId,
    ]);
    await this.removeFile(current.image_url);
    return this.get(busId);
  }

  private async findRow(busId: string): Promise<{ image_url: string | null }> {
    if (!isUuid(busId)) throw new BusNotFoundException();
    const [row] = (await this.db.query(
      `SELECT image_url FROM buses WHERE bus_id = $1`,
      [busId],
    )) as Array<{ image_url: string | null }>;
    if (!row) throw new BusNotFoundException();
    return row;
  }

  /** Xóa ảnh cũ (đĩa hoặc Cloudinary); lỗi chỉ ghi log – DB đã đúng */
  private async removeFile(url: string | null): Promise<void> {
    await removeAnywhere([this.local, this.cloudinary], url).catch(
      (err: Error) =>
        this.logger.warn(`Không xóa được ảnh cũ ${url}: ${err.message}`),
    );
  }

  private toItem(r: BusRow): BusListItem {
    return {
      busId: r.bus_id,
      plate: r.plate_number,
      capacity: r.capacity,
      imageUrl: r.image_url,
      createdAt: new Date(r.created_at).toISOString(),
      trips: r.trips ?? [],
    };
  }
}
