import { api } from '../../shared/services/api';
import type { ApiResponse, AuthUser } from '../../shared/types/api';

export async function loginApi(email: string, password: string) {
  const { data } = await api.post<ApiResponse<{ accessToken: string; user: AuthUser }>>(
    '/auth/login',
    { email, password },
  );
  return data.data;
}

export async function logoutApi() {
  await api.post('/auth/logout');
}

export async function getMeApi() {
  const { data } = await api.get<ApiResponse<AuthUser>>('/auth/me');
  return data.data;
}

export async function changePasswordApi(currentPassword: string, newPassword: string) {
  const { data } = await api.patch<ApiResponse<null>>('/auth/change-password', {
    currentPassword,
    newPassword,
  });
  return data;
}
