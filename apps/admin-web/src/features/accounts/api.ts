import type {
  AccountDetail,
  AccountListResponse,
  AccountRole,
  AccountStatusFilter,
  CreateAccountRequest,
  CreateAccountResponse,
  LockAccountResponse,
  ResetPasswordResponse,
  UpdateAccountRequest,
} from '@tour/shared';
import { apiDelete, apiFetch, apiPatch, apiPost } from '../../lib/api';

/** API quản lý tài khoản – apps/api/src/modules/users/README.md */

export interface ListParams {
  role?: AccountRole | 'ALL';
  status?: AccountStatusFilter | 'ALL';
  q?: string;
  page?: number;
  pageSize?: number;
}

export function listAccounts(params: ListParams) {
  const qs = new URLSearchParams();
  if (params.role && params.role !== 'ALL') qs.set('role', params.role);
  if (params.status && params.status !== 'ALL') qs.set('status', params.status);
  if (params.q?.trim()) qs.set('q', params.q.trim());
  qs.set('page', String(params.page ?? 1));
  qs.set('pageSize', String(params.pageSize ?? 20));
  return apiFetch<AccountListResponse>(`/api/users?${qs}`);
}

export const getAccount = (id: string) => apiFetch<AccountDetail>(`/api/users/${id}`);

export const createAccount = (body: CreateAccountRequest) =>
  apiPost<CreateAccountResponse>('/api/users', body);

export const updateAccount = (id: string, body: UpdateAccountRequest) =>
  apiPatch<AccountDetail>(`/api/users/${id}`, body);

/** Khóa cần xác thực lại: gọi reauth bằng mật khẩu của Admin rồi mới khóa */
export async function lockAccount(id: string, adminPassword: string) {
  await apiPost('/api/auth/reauth', { password: adminPassword });
  return apiPost<LockAccountResponse>(`/api/users/${id}/lock`, {});
}

export const unlockAccount = (id: string) => apiPost<AccountDetail>(`/api/users/${id}/unlock`, {});

export const sendNewPassword = (id: string, logoutAll: boolean) =>
  apiPost<ResetPasswordResponse>(`/api/users/${id}/reset-password`, { logoutAll });

export const revokeSession = (id: string, sid: string) =>
  apiDelete<null>(`/api/users/${id}/sessions/${sid}`);

export const revokeAllSessions = (id: string) =>
  apiPost<null>(`/api/users/${id}/sessions/revoke-all`, {});

/** Admin tự đổi mật khẩu */
export const changeOwnPassword = (body: {
  currentPassword: string;
  newPassword: string;
  logoutOthers: boolean;
}) => apiPost<{ success: boolean; loggedOutDevices: number }>('/api/auth/change-password', body);

export interface Me {
  sub: string;
  email: string;
  fullName: string;
  role: string;
}

export const getMe = () => apiFetch<Me>('/api/auth/me');
