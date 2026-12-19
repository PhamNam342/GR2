import { CreateRolesAndUsers1730930000000 } from './1730930000000-CreateRolesAndUsers.js';
import { AlterUsersAddPhoneAndFlags1731100000000 } from './1731100000000-AlterUsersAddPhoneAndFlags.js';
import { CreateEnums1731100000100 } from './1731100000100-CreateEnums.js';
import { CreateBuses1731100000200 } from './1731100000200-CreateBuses.js';
import { CreateTrips1731100000300 } from './1731100000300-CreateTrips.js';
import { CreateRounds1731100000400 } from './1731100000400-CreateRounds.js';
import { CreateAttendance1731100000500 } from './1731100000500-CreateAttendance.js';
import { AddTripBusDriver1733500000000 } from './1733500000000-AddTripBusDriver.js';
import { AddUserLastLoginAt1734500000000 } from './1734500000000-AddUserLastLoginAt.js';

/**
 * Danh sách migration theo thứ tự chạy – dùng chung cho DatabaseModule (app),
 * data-source.ts (lệnh migration:run / revert) và integration test.
 * Không sửa migration đã chạy; thay đổi mới thì thêm file mới vào cuối danh sách.
 */
export const MIGRATIONS = [
  CreateRolesAndUsers1730930000000,
  AlterUsersAddPhoneAndFlags1731100000000,
  CreateEnums1731100000100,
  CreateBuses1731100000200,
  CreateTrips1731100000300,
  CreateRounds1731100000400,
  CreateAttendance1731100000500,
  AddTripBusDriver1733500000000,
  AddUserLastLoginAt1734500000000,
];
