import { Bus } from './bus.entity.js';
import { Role } from './role.entity.js';
import { RoundAttendance } from './round-attendance.entity.js';
import { RoundBusGuide } from './round-bus-guide.entity.js';
import { RoundEvent } from './round-event.entity.js';
import { Round } from './round.entity.js';
import { TripBus } from './trip-bus.entity.js';
import { TripPassenger } from './trip-passenger.entity.js';
import { Trip } from './trip.entity.js';
import { User } from './user.entity.js';

export * from './role.entity.js';
export * from './user.entity.js';
export * from './bus.entity.js';
export * from './trip.entity.js';
export * from './trip-bus.entity.js';
export * from './trip-passenger.entity.js';
export * from './round.entity.js';
export * from './round-bus-guide.entity.js';
export * from './round-attendance.entity.js';
export * from './round-event.entity.js';

/** 10 bảng (docs/database.md mục 2) – dùng cho data-source.ts và test */
export const ENTITIES = [
  Role,
  User,
  Bus,
  Trip,
  TripBus,
  TripPassenger,
  Round,
  RoundBusGuide,
  RoundAttendance,
  RoundEvent,
];
