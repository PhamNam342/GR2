import { createContext, useContext } from 'react';
import { normalizePhone } from './manual-checks';
import type {
  SheetAssignment,
  SheetGuide,
  SheetPassenger,
  SheetPreviewData,
  SheetPreviewResponse,
} from '@tour/shared';

/**
 * Dữ liệu của wizard "Tạo Trip" dùng chung cho các bước.
 * Chỉ nằm trong trình duyệt (sessionStorage để F5 không mất) – KHÔNG ghi database
 * cho tới khi bấm "Lưu nháp" / "Tạo Trip" (apps/api/src/modules/sheets/README.md mục 2).
 */
export interface TripInfo {
  name: string;
  code: string;
  /** dd/MM/yyyy */
  startDate: string;
  endDate: string;
  sheetUrl: string;
}

/** sheet: đọc từ Google Sheet (bước 2a) · manual: nhập tay (bước 2b), hệ thống tự tạo Sheet */
export type ImportMode = 'sheet' | 'manual';

/** Round nhập tay – ngày và giờ để dạng chữ cho dễ sửa, đổi sang ISO khi gửi */
export interface ManualRound {
  id: string;
  name: string;
  /** dd/MM/yyyy */
  date: string;
  /** HH:mm */
  time: string;
}

export interface ManualBus {
  id: string;
  code: string;
  plate: string;
  /** chữ số; trống khi chưa nhập */
  capacity: string;
  note: string;
  /** Tài xế (tùy chọn) – nháp cũ có thể chưa có */
  driverName?: string;
  driverPhone?: string;
}

export interface ManualData {
  rounds: ManualRound[];
  buses: ManualBus[];
  /** Guide được chọn / thêm cho Trip này */
  guides: SheetGuide[];
}

export interface WizardState {
  trip: TripInfo;
  mode: ImportMode;
  preview: SheetPreviewResponse | null;
  manual: ManualData;
  /** Bản sao sửa được: sheet – lấy từ preview; manual – nhập ở bước 2b */
  passengers: SheetPassenger[];
  /** Guide theo Xe × Round */
  assignments: SheetAssignment[];
  /** Gửi kèm khi tạo Trip để bấm 2 lần không tạo trùng */
  idempotencyKey: string;
}

export interface WizardContextValue {
  state: WizardState;
  setTrip: (patch: Partial<TripInfo>) => void;
  setMode: (mode: ImportMode) => void;
  /** Kết quả đọc Sheet mới → làm mới dữ liệu */
  setPreview: (preview: SheetPreviewResponse) => void;
  setManual: (updater: (manual: ManualData) => ManualData) => void;
  setPassengers: (updater: (passengers: SheetPassenger[]) => SheetPassenger[]) => void;
  setAssignment: (busCode: string, roundOrder: number, guideEmail: string | null) => void;
  /** Sửa hàng loạt phân công (xóa Round / xóa xe / bỏ Guide) */
  setAssignments: (updater: (assignments: SheetAssignment[]) => SheetAssignment[]) => void;
  /** Đổi mã xe → cập nhật xe dự kiến của khách và phân công theo mã mới */
  renameBus: (from: string, to: string) => void;
  reset: () => void;
}

export const WizardContext = createContext<WizardContextValue | null>(null);

export function useCreateTripWizard(): WizardContextValue {
  const ctx = useContext(WizardContext);
  if (!ctx) throw new Error('useCreateTripWizard phải dùng bên trong CreateTripWizardProvider');
  return ctx;
}

const DATE_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const TIME_RE = /^(\d{1,2}):(\d{2})$/;

/** "20/10/2026" + "06:30" (giờ Việt Nam) → ISO UTC; null nếu sai */
export function toIsoVn(date: string, time: string): string | null {
  const d = DATE_RE.exec(date.trim());
  const t = TIME_RE.exec(time.trim());
  if (!d || !t) return null;
  const [day, month, year] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const [hour, minute] = [Number(t[1]), Number(t[2])];
  if (hour > 23 || minute > 59) return null;
  const utc = Date.UTC(year, month - 1, day, hour - 7, minute);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return new Date(utc).toISOString();
}

/** Dữ liệu 5 phần theo đúng hình dạng Sheet – dùng cho bước Xem lại và body tạo Trip */
export function wizardData(state: WizardState): SheetPreviewData {
  if (state.mode === 'sheet') {
    const data = state.preview?.data;
    return {
      passengers: state.passengers,
      buses: data?.buses ?? [],
      rounds: data?.rounds ?? [],
      guides: data?.guides ?? [],
      assignments: state.assignments,
    };
  }
  const { manual } = state;
  return {
    passengers: state.passengers.map((p, i) => ({ ...p, row: i + 2 })),
    buses: manual.buses.map((b, i) => {
      const capacity = Number.parseInt(b.capacity, 10);
      return {
        row: i + 2,
        code: b.code.trim().toUpperCase(),
        plate: b.plate.trim() || null,
        capacity: Number.isFinite(capacity) && capacity > 0 ? capacity : null,
        note: b.note.trim() || null,
        driverName: b.driverName?.trim() || null,
        driverPhone: normalizePhone(b.driverPhone ?? '').phone,
        driverPhoneRaw: normalizePhone(b.driverPhone ?? '').raw,
      };
    }),
    rounds: manual.rounds.map((r, i) => ({
      row: i + 2,
      order: i + 1,
      name: r.name.trim(),
      startAt: toIsoVn(r.date, r.time),
      startAtRaw: `${r.date} ${r.time}`.trim() || null,
      note: null,
    })),
    guides: manual.guides.map((g, i) => ({ ...g, row: i + 2 })),
    // Chỉ giữ phân công của Guide còn trong danh sách
    assignments: state.assignments
      .filter(a => manual.guides.some(g => g.email === a.guideEmail))
      .map((a, i) => ({ ...a, row: i + 2 })),
  };
}
