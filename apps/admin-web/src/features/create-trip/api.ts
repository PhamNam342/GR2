import type {
  CreateTripRequest,
  CreateTripResponse,
  SheetPreviewResponse,
  TripSheetResult,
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

interface UserRow {
  email: string;
  fullName: string;
  phone?: string | null;
  isActive: boolean;
  role?: { code?: string } | null;
}

export async function getGuideAccounts(): Promise<GuideAccount[]> {
  const users = await apiFetch<UserRow[]>('/api/users');
  return users
    .filter(u => u.role?.code === 'GUIDE')
    .map(u => ({
      email: u.email,
      fullName: u.fullName,
      phone: u.phone ?? null,
      isActive: u.isActive,
    }));
}
