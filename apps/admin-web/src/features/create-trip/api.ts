import type {
  CreateTripRequest,
  CreateTripResponse,
  SheetPreviewResponse,
  TripSheetResult,
  AccountListResponse,
} from '@tour/shared';
import { apiFetch, apiPost } from '../../lib/api';

export function previewSheet(input: { sheetUrl: string; startDate?: string; endDate?: string }) {
  return apiPost<SheetPreviewResponse>('/api/trips/sheet-preview', input);
}

export function getSheetServiceAccount() {
  return apiFetch<{ email: string }>('/api/trips/sheet-service-account');
}

/**
 * Lưu nháp / tạo Trip. Còn lỗi → ApiError 422 với body.issues (SheetIssue[]).
 * Idempotency-Key: bấm 2 lần hoặc mạng gửi lại không tạo trùng (kết quả lần 2 có replayed = true).
 */
export function createTrip(body: CreateTripRequest, idempotencyKey: string) {
  return apiFetch<CreateTripResponse>('/api/trips', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Idempotency-Key': idempotencyKey },
  });
}

/** Trip nhập thủ công: tạo lại Google Sheet khi lần đầu lỗi */
export function retryTripSheet(tripId: string) {
  return apiPost<TripSheetResult>(`/api/trips/${tripId}/sheet`, {});
}

/** Tài khoản Guide có sẵn – để chọn ở ma trận Guide theo Xe × Round */
export interface GuideAccount {
  email: string;
  fullName: string;
  phone: string | null;
  isActive: boolean;
}

/** Mọi tài khoản Guide (gồm cả đang khóa – chọn vào Trip thì được mở lại) */
export async function getGuideAccounts(): Promise<GuideAccount[]> {
  const out: GuideAccount[] = [];
  for (let page = 1; ; page++) {
    const res = await apiFetch<AccountListResponse>(
      `/api/users?role=GUIDE&pageSize=100&page=${page}`,
    );
    out.push(
      ...res.items.map(u => ({
        email: u.email,
        fullName: u.fullName,
        phone: u.phone,
        isActive: u.isActive,
      })),
    );
    if (out.length >= res.total || res.items.length === 0) return out;
  }
}
