import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import type { AccessActor } from '../../../common/access/access-actor.js';
import { RoundForbiddenException } from '../../../common/access/access.exceptions.js';

/**
 * Quyền xem / thao tác trên một Trip. Dùng chung cho trips (xem Trip), rounds (snapshot)
 * và attendance (lệnh điểm danh qua MQTT).
 */
@Injectable()
export class TripAccessService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** Admin, hoặc Guide được phân công ở bất kỳ Xe × Round nào của Trip */
  async canAccessTrip(tripId: string, user: AccessActor): Promise<boolean> {
    if (user.role === 'ADMIN' || user.role === 'SYSTEM') return true;
    if (!user.userId) return false;
    const rows = (await this.db.query(
      `SELECT 1 FROM round_bus_guides rbg
         JOIN rounds r ON r.round_id = rbg.round_id
        WHERE r.trip_id = $1 AND rbg.guide_id = $2
        LIMIT 1`,
      [tripId, user.userId],
    )) as unknown[];
    return rows.length > 0;
  }

  /** Ném 403 ROUND_FORBIDDEN khi không có quyền */
  async assertTripAccess(tripId: string, user: AccessActor): Promise<void> {
    if (!(await this.canAccessTrip(tripId, user))) {
      throw new RoundForbiddenException();
    }
  }
}
