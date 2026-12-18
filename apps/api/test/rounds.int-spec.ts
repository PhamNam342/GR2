import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import mqtt, { type MqttClient } from 'mqtt';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import {
  MQTT_AUTH_PROPERTY,
  RedisKeys,
  type AttendanceCommand,
  type AttendanceEventMessage,
  type CreateTripResponse,
  type RoundSnapshotResponse,
  type MyTripItem,
  type RoundStatusMessage,
  type TripDetailResponse,
} from '@tour/shared';
import type { RedisService } from '../src/common/redis/redis.service.js';
import { PasswordUtil } from '../src/common/utils/password.util.js';
import { AttendanceCommandHandler } from '../src/modules/attendance/attendance-command.handler.js';
import { RoundSchedulerService } from '../src/modules/rounds/round-scheduler.service.js';
import { MqttService } from '../src/modules/realtime/mqtt.service.js';
import { sampleCreateTripRequest } from '../src/modules/trips/__fixtures__/create-trip-request.js';
import {
  PG_TEST_URL,
  canConnectPostgres,
  resetTestDatabase,
} from './helpers/postgres.js';
import { createTripsTestApp } from './helpers/trips-app.js';
import type { FakeMailService } from './helpers/fake-mail.service.js';

/**
 * Mở / đóng Round + điểm danh qua MQTT trên PostgreSQL, Redis và broker MQTT thật
 * (apps/api/src/modules/rounds/README.md). Thiếu PostgreSQL hoặc broker thì bỏ qua (trừ CI).
 */
const MQTT_URL = process.env.MQTT_URL!;

async function canConnectMqtt(): Promise<boolean> {
  try {
    const c = await mqtt.connectAsync(MQTT_URL, {
      protocolVersion: 5,
      connectTimeout: 2000,
      reconnectPeriod: 0,
    });
    await c.endAsync();
    return true;
  } catch {
    return false;
  }
}

const pgReady = await canConnectPostgres();
const mqttReady = await canConnectMqtt();
if (!pgReady || !mqttReady) {
  const msg = !pgReady
    ? `Không kết nối được PostgreSQL test (${PG_TEST_URL.replace(/:[^:@/]+@/, ':***@')})`
    : `Không kết nối được MQTT broker (${MQTT_URL}) – chạy pnpm dev:infra`;
  if (process.env.CI) throw new Error(msg);
  console.warn(`⚠️  Bỏ qua rounds.int-spec.ts – ${msg}`);
}

const ADMIN = { email: 'admin@tour.vn', password: 'Admin@123' };
const OUTSIDER = { email: 'outsider@tour.vn', password: 'Guide@123' };
const GUIDE_EMAIL = 'tran.minh@tour.vn';

describe.skipIf(!pgReady || !mqttReady)(
  'Rounds + điểm danh MQTT (PostgreSQL + Redis + broker thật)',
  () => {
    let app: INestApplication;
    let db: DataSource;
    let redis: RedisService;
    let mail: FakeMailService;
    let adminToken: string;
    let guideToken: string;
    let guideId: string;
    let outsiderToken: string;
    let tripId: string;
    let rounds: Array<{
      round_id: string;
      round_no: number;
      scheduled_at: Date;
    }>;
    let buses: Record<string, string>;
    let passengers: Record<string, string>;
    let observer: MqttClient;
    let mobile: MqttClient;
    const received: Array<{ topic: string; body: unknown }> = [];

    const http = () => request(app.getHttpServer());
    const as = (token: string) => ({ Authorization: `Bearer ${token}` });
    const login = async (email: string, password: string) =>
      (
        await http()
          .post('/api/auth/login')
          .send({ email, password })
          .expect(201)
      ).body.accessToken as string;
    const round = (no: number) =>
      rounds.find((r) => r.round_no === no)!.round_id;
    const snapshot = async (no: number, token = adminToken) =>
      (
        await http()
          .get(`/api/rounds/${round(no)}/snapshot`)
          .set(as(token))
          .expect(200)
      ).body as RoundSnapshotResponse;
    const stateOf = async (no: number, code: string) =>
      (await snapshot(no)).passengers.find((p) => p.passengerCode === code)!;

    /** Đợi tin MQTT khớp điều kiện (kể cả tin đã đến trước khi gọi) */
    const waitFor = <T>(
      predicate: (topic: string, body: T) => boolean,
      ms = 4000,
    ): Promise<T> =>
      new Promise((resolve, reject) => {
        const started = Date.now();
        const check = () => {
          const hit = received.find((m) => predicate(m.topic, m.body as T));
          if (hit) return resolve(hit.body as T);
          if (Date.now() - started > ms) {
            const recent = received
              .slice(-5)
              .map((m) => `${m.topic} ${JSON.stringify(m.body).slice(0, 200)}`)
              .join('\n');
            return reject(
              new Error(
                `Không nhận được tin MQTT mong đợi. Tin gần nhất:\n${recent}`,
              ),
            );
          }
          setTimeout(check, 25);
        };
        check();
      });

    const command = (
      no: number,
      code: string,
      patch: Partial<AttendanceCommand>,
    ): AttendanceCommand => ({
      eventId: randomUUID(),
      roundId: round(no),
      tripPassengerId: passengers[code],
      type: 'ATTENDANCE_MARKED',
      baseVersion: 0,
      newAttendanceStatus: 'PRESENT',
      isOffline: false,
      clientTs: new Date().toISOString(),
      ...patch,
    });

    /** App Guide gửi lệnh qua MQTT, access token trong user property */
    const send = (cmd: AttendanceCommand, token: string | null = guideToken) =>
      mobile.publishAsync(
        `tour/${tripId}/round/${cmd.roundId}/commands`,
        JSON.stringify(cmd),
        {
          qos: 1,
          properties: token
            ? { userProperties: { [MQTT_AUTH_PROPERTY]: `Bearer ${token}` } }
            : {},
        },
      );
    const eventFor = (eventId: string, index = 0) =>
      new Promise<AttendanceEventMessage>((resolve, reject) => {
        const started = Date.now();
        const check = () => {
          const hits = received.filter(
            (m) =>
              m.topic.endsWith('/events') &&
              (m.body as AttendanceEventMessage).eventId === eventId,
          );
          if (hits[index])
            return resolve(hits[index].body as AttendanceEventMessage);
          if (Date.now() - started > 4000)
            return reject(new Error(`Không nhận được Event ${eventId}`));
          setTimeout(check, 25);
        };
        check();
      });

    beforeAll(async () => {
      db = await resetTestDatabase();
      ({ app, redis, mail } = await createTripsTestApp({ rounds: true }));
      await redis.getClient().flushdb();
      for (const [u, role] of [
        [ADMIN, 'ADMIN'],
        [OUTSIDER, 'GUIDE'],
      ] as const) {
        await db.query(
          `INSERT INTO users (email, password_hash, full_name, role_id, is_active)
           SELECT $1, $2, $3, role_id, true FROM roles WHERE code = $4`,
          [u.email, PasswordUtil.hash(u.password), u.email, role],
        );
      }
      adminToken = await login(ADMIN.email, ADMIN.password);
      outsiderToken = await login(OUTSIDER.email, OUTSIDER.password);

      const created = (
        await http()
          .post('/api/trips')
          .set(as(adminToken))
          .send(sampleCreateTripRequest())
          .expect(201)
      ).body as CreateTripResponse;
      tripId = created.tripId;
      const guide = created.createdGuides.find((g) => g.email === GUIDE_EMAIL)!;
      guideToken = await login(
        guide.email,
        mail.passwordIn(mail.lastTo(guide.email)) as string,
      );
      [{ user_id: guideId }] = await db.query(
        `SELECT user_id FROM users WHERE email = $1`,
        [GUIDE_EMAIL],
      );

      rounds = await db.query(
        `SELECT round_id, round_no, scheduled_at FROM rounds WHERE trip_id = $1 ORDER BY round_no`,
        [tripId],
      );
      buses = Object.fromEntries(
        (
          (await db.query(
            `SELECT bus_code, trip_bus_id FROM trip_buses WHERE trip_id = $1`,
            [tripId],
          )) as Array<{ bus_code: string; trip_bus_id: string }>
        ).map((b) => [b.bus_code, b.trip_bus_id]),
      );
      passengers = Object.fromEntries(
        (
          (await db.query(
            `SELECT passenger_code, trip_passenger_id FROM trip_passengers WHERE trip_id = $1`,
            [tripId],
          )) as Array<{ passenger_code: string; trip_passenger_id: string }>
        ).map((p) => [p.passenger_code, p.trip_passenger_id]),
      );

      // Đợi API đăng ký shared subscription xong
      const api = app.get(MqttService);
      for (let i = 0; i < 100 && !api.connected; i += 1) {
        await new Promise((r) => setTimeout(r, 50));
      }
      await new Promise((r) => setTimeout(r, 300));

      observer = await mqtt.connectAsync(MQTT_URL, { protocolVersion: 5 });
      observer.on('message', (topic, payload) =>
        received.push({ topic, body: JSON.parse(payload.toString()) }),
      );
      await observer.subscribeAsync(`tour/${tripId}/#`, { qos: 1 });
      mobile = await mqtt.connectAsync(MQTT_URL, { protocolVersion: 5 });
    });

    afterAll(async () => {
      await observer?.endAsync();
      await mobile?.endAsync();
      await app?.close();
      await db?.destroy();
    });

    it('chỉ Admin mở được Round; mở → OPENED, Trip IN_PROGRESS, ROUND_OPENED (retained)', async () => {
      await http()
        .post(`/api/rounds/${round(1)}/open`)
        .set(as(guideToken))
        .expect(403);

      const res = await http()
        .post(`/api/rounds/${round(1)}/open`)
        .set(as(adminToken))
        .expect(200);
      expect(res.body).toMatchObject({ status: 'OPENED', tripId });

      const [trip] = await db.query(
        `SELECT status FROM trips WHERE trip_id = $1`,
        [tripId],
      );
      expect(trip.status).toBe('IN_PROGRESS');

      // App kết nối sau vẫn nhận trạng thái nhờ retained
      const late = await mqtt.connectAsync(MQTT_URL, { protocolVersion: 5 });
      const status = await new Promise<RoundStatusMessage>((resolve) => {
        late.on('message', (_t, p) => resolve(JSON.parse(p.toString())));
        void late.subscribeAsync(`tour/${tripId}/round/${round(1)}/status`);
      });
      await late.endAsync();
      expect(status).toMatchObject({ type: 'ROUND_OPENED', status: 'OPENED' });

      await http()
        .post(`/api/rounds/${round(1)}/open`)
        .set(as(adminToken))
        .expect(409)
        .expect((r) => expect(r.body.code).toBe('ROUND_ALREADY_OPEN'));
      const other = await http()
        .post(`/api/rounds/${round(2)}/open`)
        .set(as(adminToken))
        .expect(409);
      expect(other.body).toMatchObject({
        code: 'ROUND_ANOTHER_OPEN',
        openRoundId: round(1),
      });
    });

    it('snapshot: Guide trong Trip xem được, Guide ngoài Trip 403; khách không tham gia là EXCUSED', async () => {
      await http()
        .get(`/api/rounds/${round(1)}/snapshot`)
        .set(as(outsiderToken))
        .expect(403);
      const snap = await snapshot(1, guideToken);
      expect(snap).toMatchObject({ status: 'OPENED', lastSeq: 0 });
      expect(snap.passengers).toHaveLength(10);
      const p010 = snap.passengers.find((p) => p.passengerCode === 'P010')!;
      expect(p010).toMatchObject({ status: 'EXCUSED', version: 0 });
      expect(snap.counts).toMatchObject({ UNMARKED: 9, EXCUSED: 1 });

      const list = await http()
        .get(`/api/trips/${tripId}/rounds`)
        .set(as(guideToken))
        .expect(200);
      expect(list.body.map((r: { status: string }) => r.status)).toEqual([
        'OPENED',
        'DRAFT',
        'DRAFT',
      ]);
    });

    it('chi tiết Trip (Admin, Guide của Trip) và Trip của tôi (Guide)', async () => {
      await http()
        .get(`/api/trips/${tripId}`)
        .set(as(outsiderToken))
        .expect(403);
      const detail = (
        await http().get(`/api/trips/${tripId}`).set(as(guideToken)).expect(200)
      ).body as TripDetailResponse;
      expect(detail).toMatchObject({
        tripId,
        code: 'HL-T10',
        status: 'IN_PROGRESS',
        startDate: '2026-10-20',
        passengers: 10,
        joining: 9,
      });
      expect(detail.buses.map((b) => b.code)).toEqual([
        'BUS01',
        'BUS02',
        'BUS03',
      ]);
      expect(detail.rounds[0]).toMatchObject({ roundNo: 1, status: 'OPENED' });
      expect(
        detail.rounds[0].guides.find((g) => g.tripBusId === buses.BUS01),
      ).toMatchObject({ guideId, email: GUIDE_EMAIL });

      const mine = (
        await http().get('/api/me/trips').set(as(guideToken)).expect(200)
      ).body as MyTripItem[];
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({
        tripId,
        openRound: { roundId: round(1), roundNo: 1 },
        nextRound: { roundId: round(2), roundNo: 2 },
      });
      expect(
        (await http().get('/api/me/trips').set(as(outsiderToken)).expect(200))
          .body,
      ).toEqual([]);
    });

    it('Guide tick Có mặt qua MQTT → Event APPLIED version 1 tới mọi client; snapshot cập nhật', async () => {
      const cmd = command(1, 'P001', {});
      await send(cmd);
      const ev = await eventFor(cmd.eventId);
      expect(ev).toMatchObject({
        result: 'APPLIED',
        appliedVersion: 1,
        roundSeq: 1,
        createdBy: guideId,
        source: 'MOBILE',
        state: {
          tripPassengerId: passengers.P001,
          status: 'PRESENT',
          version: 1,
          updatedBy: guideId,
        },
      });
      expect(await stateOf(1, 'P001')).toMatchObject({
        status: 'PRESENT',
        version: 1,
      });
    });

    it('baseVersion cũ → CONFLICT kèm trạng thái hiện tại; gửi lại cùng eventId → kết quả như lần đầu', async () => {
      const stale = command(1, 'P001', { newAttendanceStatus: 'ABSENT' });
      await send(stale);
      const ev = await eventFor(stale.eventId);
      expect(ev).toMatchObject({
        result: 'CONFLICT',
        appliedVersion: null,
        roundSeq: 2,
        state: { status: 'PRESENT', version: 1 },
      });

      const ok = command(1, 'P002', { newAttendanceStatus: 'ABSENT' });
      await send(ok);
      const first = await eventFor(ok.eventId);
      await send(ok); // mạng gửi lại
      const again = await eventFor(ok.eventId, 1);
      expect(again).toMatchObject({
        result: 'APPLIED',
        roundSeq: first.roundSeq,
        appliedVersion: 1,
      });
      expect((await snapshot(1)).lastSeq).toBe(first.roundSeq);
    });

    it('20 lệnh song song cùng baseVersion trên một khách → đúng 1 APPLIED (Lua nguyên tử)', async () => {
      const handler = app.get(AttendanceCommandHandler);
      const topic = `tour/${tripId}/round/${round(1)}/commands`;
      const props = {
        properties: {
          userProperties: { [MQTT_AUTH_PROPERTY]: `Bearer ${guideToken}` },
        },
      };
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          handler.handle(
            topic,
            Buffer.from(
              JSON.stringify(
                command(1, 'P003', {
                  newAttendanceStatus: i % 2 ? 'PRESENT' : 'ABSENT',
                }),
              ),
            ),
            props,
          ),
        ),
      );
      const kinds = results.map((r) => r?.result);
      expect(kinds.filter((k) => k === 'APPLIED')).toHaveLength(1);
      expect(kinds.filter((k) => k === 'CONFLICT')).toHaveLength(19);
      expect((await stateOf(1, 'P003')).version).toBe(1);
    });

    it('từ chối: không token, Guide ngoài Trip, payload sai, xe lạ, khách không có xe xếp', async () => {
      const notify = (userId: string, eventId: string) =>
        waitFor<AttendanceEventMessage>(
          (t, b) =>
            t === `tour/${tripId}/notify/${userId}` && b.eventId === eventId,
        );
      const [{ user_id: outsiderId }] = await db.query(
        `SELECT user_id FROM users WHERE email = $1`,
        [OUTSIDER.email],
      );

      const anon = command(1, 'P004', {});
      await send(anon, null);
      const forbidden = command(1, 'P004', {});
      await send(forbidden, outsiderToken);
      expect(await notify(outsiderId, forbidden.eventId)).toMatchObject({
        result: 'REJECTED',
        reason: 'FORBIDDEN',
        state: null,
      });

      const bad = { ...command(1, 'P004', {}), newAttendanceStatus: 'MAYBE' };
      await send(bad as unknown as AttendanceCommand);
      expect(await notify(guideId, bad.eventId)).toMatchObject({
        reason: 'INVALID_COMMAND',
      });

      const unknownBus = command(1, 'P004', {
        type: 'ASSIGNMENT_CHANGED',
        newAttendanceStatus: undefined,
        newActualTripBusId: randomUUID(),
      });
      await send(unknownBus);
      expect(await notify(guideId, unknownBus.eventId)).toMatchObject({
        reason: 'UNKNOWN_BUS',
      });

      // Khách EXCUSED chưa được xếp xe (assigned NULL) → đánh Có mặt phải xếp xe trước
      const key = RedisKeys.roundState(round(1));
      const p010 = JSON.parse(
        (await redis.getClient().hget(key, passengers.P010))!,
      ) as Record<string, unknown>;
      await redis
        .getClient()
        .hset(
          key,
          passengers.P010,
          JSON.stringify({ ...p010, assignedTripBusId: null }),
        );
      const noBus = command(1, 'P010', {});
      await send(noBus);
      expect(await notify(guideId, noBus.eventId)).toMatchObject({
        reason: 'ASSIGNED_BUS_REQUIRED',
      });

      expect(await stateOf(1, 'P004')).toMatchObject({
        status: 'UNMARKED',
        version: 0,
      });
      expect(
        received.some(
          (m) =>
            m.topic.endsWith('/events') &&
            (m.body as AttendanceEventMessage).eventId === anon.eventId,
        ),
      ).toBe(false);
    });

    it('khách lên nhầm xe: Có mặt kèm xe thực tế, rồi đổi xe xếp', async () => {
      const present = command(1, 'P004', {
        newActualTripBusId: buses.BUS02,
      });
      await send(present);
      expect(await eventFor(present.eventId)).toMatchObject({
        result: 'APPLIED',
        state: { status: 'PRESENT', actualTripBusId: buses.BUS02 },
      });

      const move = command(1, 'P004', {
        type: 'ASSIGNMENT_CHANGED',
        newAttendanceStatus: undefined,
        baseVersion: 1,
        newAssignedTripBusId: buses.BUS02,
      });
      await send(move);
      expect(await eventFor(move.eventId)).toMatchObject({
        result: 'APPLIED',
        state: { assignedTripBusId: buses.BUS02, version: 2 },
      });
    });

    it('ghi PostgreSQL lỗi khi đóng → Round vẫn mở, Redis giữ nguyên, điểm danh tiếp được', async () => {
      await db.query(`
        CREATE FUNCTION test_fail_close() RETURNS trigger LANGUAGE plpgsql AS
          $$ BEGIN RAISE EXCEPTION 'giả lập lỗi ghi'; END $$;
        CREATE TRIGGER test_fail_close BEFORE UPDATE ON rounds
          FOR EACH ROW WHEN (NEW.status = 'CLOSED') EXECUTE FUNCTION test_fail_close();`);
      try {
        await http()
          .post(`/api/rounds/${round(1)}/close`)
          .set(as(adminToken))
          .expect(500);
      } finally {
        await db.query(
          `DROP TRIGGER test_fail_close ON rounds; DROP FUNCTION test_fail_close();`,
        );
      }
      expect((await snapshot(1)).status).toBe('OPENED');
      expect(
        await redis.getClient().hget(RedisKeys.meta(round(1)), 'status'),
      ).toBe('OPENED');
      const cmd = command(1, 'P005', {});
      await send(cmd);
      expect((await eventFor(cmd.eventId)).result).toBe('APPLIED');
    });

    it('đóng Round: chưa điểm danh → Vắng, Event ghi PostgreSQL, Redis sạch, ROUND_CLOSED; lệnh sau đó bị từ chối', async () => {
      const before = await snapshot(1);
      const unmarked = before.counts.UNMARKED;
      const lastSeq = before.lastSeq;

      const [a, b] = await Promise.all([
        http()
          .post(`/api/rounds/${round(1)}/close`)
          .set(as(adminToken)),
        http()
          .post(`/api/rounds/${round(1)}/close`)
          .set(as(adminToken)),
      ]);
      const ok = [a, b].filter((r) => r.status === 200);
      const busy = [a, b].filter((r) => r.status === 409);
      expect(ok).toHaveLength(1);
      expect(busy).toHaveLength(1);
      expect(['ROUND_BUSY', 'ROUND_CLOSED']).toContain(busy[0].body.code);
      expect(ok[0].body).toMatchObject({
        status: 'CLOSED',
        autoAbsent: unmarked,
        eventsSaved: lastSeq + unmarked,
      });

      const rows = (await db.query(
        `SELECT tp.passenger_code, ra.attendance_status, ra.final_version, ra.updated_by,
                ra.assigned_trip_bus_id, ra.actual_trip_bus_id
           FROM round_attendance ra JOIN trip_passengers tp USING (trip_passenger_id)
          WHERE ra.round_id = $1`,
        [round(1)],
      )) as Array<Record<string, unknown>>;
      const by = Object.fromEntries(rows.map((r) => [r.passenger_code, r]));
      expect(by.P001).toMatchObject({
        attendance_status: 'PRESENT',
        final_version: 1,
        updated_by: guideId,
      });
      expect(by.P002.attendance_status).toBe('ABSENT');
      expect(by.P004).toMatchObject({
        attendance_status: 'PRESENT',
        assigned_trip_bus_id: buses.BUS02,
        actual_trip_bus_id: buses.BUS02,
      });
      expect(by.P006).toMatchObject({
        attendance_status: 'ABSENT',
        updated_by: null,
      });
      expect(by.P010.attendance_status).toBe('EXCUSED');

      const events = (await db.query(
        `SELECT result, source, count(*)::int AS n FROM round_events
          WHERE round_id = $1 GROUP BY result, source ORDER BY result, source`,
        [round(1)],
      )) as Array<{ result: string; source: string; n: number }>;
      expect(events).toEqual(
        expect.arrayContaining([
          { result: 'CONFLICT', source: 'MOBILE', n: 20 },
          { result: 'APPLIED', source: 'SYSTEM', n: unmarked },
        ]),
      );
      const [{ max }] = await db.query(
        `SELECT max(round_seq)::int AS max FROM round_events WHERE round_id = $1`,
        [round(1)],
      );
      expect(max).toBe(lastSeq + unmarked);

      expect(
        await redis
          .getClient()
          .exists(
            RedisKeys.roundState(round(1)),
            RedisKeys.roundEvents(round(1)),
            RedisKeys.meta(round(1)),
          ),
      ).toBe(0);
      await waitFor<RoundStatusMessage>(
        (t, m) => t.endsWith(`${round(1)}/status`) && m.type === 'ROUND_CLOSED',
      );

      const late = command(1, 'P007', {});
      await send(late);
      expect(
        await waitFor<AttendanceEventMessage>(
          (t, m) =>
            t.endsWith(`/notify/${guideId}`) && m.eventId === late.eventId,
        ),
      ).toMatchObject({ reason: 'ROUND_NOT_OPEN' });

      const snap = await snapshot(1);
      expect(snap).toMatchObject({
        status: 'CLOSED',
        lastSeq: lastSeq + unmarked,
      });
      expect(snap.counts.UNMARKED).toBe(0);

      await http()
        .post(`/api/rounds/${round(1)}/open`)
        .set(as(adminToken))
        .expect(409)
        .expect((r) => expect(r.body.code).toBe('ROUND_CLOSED'));
    });

    it('lịch tự mở: mở Round quá giờ, đóng Round đang mở; quá ân hạn thì không tự mở', async () => {
      const scheduler = app.get(RoundSchedulerService);
      const r2 = rounds.find((r) => r.round_no === 2)!;
      const r3 = rounds.find((r) => r.round_no === 3)!;

      // Trước giờ Round 2: không mở gì
      expect(
        await scheduler.tick(
          new Date(new Date(r2.scheduled_at).getTime() - 60_000),
        ),
      ).toEqual([]);

      // Quá ân hạn (mặc định 6 giờ) so với giờ Round 2 → không tự mở
      await redis.getClient().del('scheduler:round-open');
      const tooLate = new Date(
        new Date(r2.scheduled_at).getTime() + 7 * 3600_000,
      );
      if (tooLate < new Date(r3.scheduled_at)) {
        expect(await scheduler.tick(tooLate)).toEqual([]);
      }

      await redis.getClient().del('scheduler:round-open');
      expect(
        await scheduler.tick(
          new Date(new Date(r2.scheduled_at).getTime() + 60_000),
        ),
      ).toEqual([round(2)]);
      expect((await snapshot(2)).status).toBe('OPENED');

      // Tới giờ Round 3: Round 2 đang mở được đóng (chưa điểm danh → Vắng) rồi mở Round 3
      await redis.getClient().del('scheduler:round-open');
      expect(
        await scheduler.tick(
          new Date(new Date(r3.scheduled_at).getTime() + 60_000),
        ),
      ).toEqual([round(3)]);
      const s2 = await snapshot(2);
      expect(s2.status).toBe('CLOSED');
      expect(s2.counts.UNMARKED).toBe(0);
      expect((await snapshot(3)).status).toBe('OPENED');
    });

    it('đóng Round cuối → Trip COMPLETED', async () => {
      await http()
        .post(`/api/rounds/${round(3)}/close`)
        .set(as(adminToken))
        .expect(200);
      const [trip] = await db.query(
        `SELECT status FROM trips WHERE trip_id = $1`,
        [tripId],
      );
      expect(trip.status).toBe('COMPLETED');
    });
  },
);
