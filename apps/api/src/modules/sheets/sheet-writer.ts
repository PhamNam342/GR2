import { SHEET_TABS, type SheetPreviewData } from '@tour/shared';

/**
 * Dựng nội dung 5 tab theo đúng mẫu Sheet (README mục 4) từ dữ liệu Trip.
 * Dùng khi hệ thống tự tạo Google Sheet cho Trip nhập thủ công: Sheet tạo ra phải đọc lại
 * được bằng chính `parseSheet` (có test round-trip), để Admin tiếp tục sửa trên Sheet.
 */
export interface SheetTabValues {
  title: string;
  values: string[][];
}

/** ISO (UTC) → "dd/MM/yyyy HH:mm" giờ Việt Nam – định dạng cột Thời gian của tab Round */
export function formatVnDateTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const vn = new Date(date.getTime() + 7 * 3600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(vn.getUTCDate())}/${pad(vn.getUTCMonth() + 1)}/${vn.getUTCFullYear()} ${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}`;
}

export function buildTripSheetTabs(data: SheetPreviewData): SheetTabValues[] {
  const rounds = [...data.rounds].sort((a, b) => a.order - b.order);
  const buses = data.buses;

  const passengers: string[][] = [
    [
      'Mã',
      'Họ tên',
      'Số điện thoại',
      'Xe dự kiến',
      'Ghi chú',
      'Tham gia',
      'Không tham gia Round',
    ],
    ...data.passengers.map((p) => [
      p.code,
      p.fullName,
      p.phone ?? '',
      p.busCode ?? '',
      p.note ?? '',
      p.joining ? 'TRUE' : 'FALSE',
      p.excusedRounds.join(', '),
    ]),
  ];

  const busRows: string[][] = [
    ['Mã xe', 'Biển số', 'Sức chứa', 'Ghi chú', 'Tài xế', 'SĐT tài xế'],
    ...buses.map((b) => [
      b.code,
      b.plate ?? '',
      b.capacity === null ? '' : String(b.capacity),
      b.note ?? '',
      b.driverName ?? '',
      b.driverPhone ?? '',
    ]),
  ];

  const roundRows: string[][] = [
    ['Thứ tự', 'Tên', 'Thời gian', 'Ghi chú'],
    ...rounds.map((r) => [
      String(r.order),
      r.name,
      formatVnDateTime(r.startAt),
      r.note ?? '',
    ]),
  ];

  const guideRows: string[][] = [
    ['Email', 'Họ tên', 'Số điện thoại'],
    ...data.guides.map((g) => [g.email, g.fullName, g.phone ?? '']),
  ];

  // Ma trận Xe × Round, ô là email Guide (parser khớp cột theo "Round n")
  const assignmentRows: string[][] = [
    ['Xe', ...rounds.map((r) => `Round ${r.order}`)],
    ...buses.map((b) => [
      b.code,
      ...rounds.map(
        (r) =>
          data.assignments.find(
            (a) => a.busCode === b.code && a.roundOrder === r.order,
          )?.guideEmail ?? '',
      ),
    ]),
  ];

  return [
    { title: SHEET_TABS.passengers, values: passengers },
    { title: SHEET_TABS.buses, values: busRows },
    { title: SHEET_TABS.rounds, values: roundRows },
    { title: SHEET_TABS.guides, values: guideRows },
    { title: SHEET_TABS.assignments, values: assignmentRows },
  ];
}
