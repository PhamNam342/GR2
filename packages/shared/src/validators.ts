import { z } from 'zod';

export const AttendanceCommandSchema = z.object({
  eventId: z.string().uuid(),
  roundId: z.string().uuid(),
  tripPassengerId: z.string().uuid(),
  type: z.enum(['ATTENDANCE_MARKED', 'ASSIGNMENT_CHANGED']),
  baseVersion: z.number().int().nonnegative(),
  newAttendanceStatus: z.enum(['UNMARKED', 'PRESENT', 'ABSENT', 'EXCUSED']).optional(),
  excuseReason: z.string().trim().max(255).optional(),
  newAssignedTripBusId: z.string().uuid().optional(),
  newActualTripBusId: z.string().uuid().nullable().optional(),
  isOffline: z.boolean(),
  clientTs: z.string().datetime(),
});

export type AttendanceCommandInput = z.infer<typeof AttendanceCommandSchema>;
