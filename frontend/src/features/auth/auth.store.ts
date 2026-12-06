import { create } from 'zustand';
import type { AuthUser } from '../../shared/types/api';

interface AuthState {
  accessToken: string | null;
  user: AuthUser | null;
  isHydrated: boolean;
  setSession: (accessToken: string, user: AuthUser) => void;
  setUser: (user: AuthUser) => void;
  setHydrated: (hydrated: boolean) => void;
  clearSession: () => void;
}

/**
 * Access tokens and user session state are stored strictly in memory
 * (never localStorage). Session restoration across page reloads uses
 * the HttpOnly rotating refresh token cookie via POST /api/v1/auth/refresh.
 */
export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  isHydrated: false,
  setSession: (accessToken, user) => set({ accessToken, user, isHydrated: true }),
  setUser: (user) => set({ user }),
  setHydrated: (isHydrated) => set({ isHydrated }),
  clearSession: () => set({ accessToken: null, user: null, isHydrated: true }),
}));

export function hasPermission(user: AuthUser | null, permissionKey: string): boolean {
  return Boolean(user?.permissions.includes(permissionKey));
}

export function hasAnyPermission(user: AuthUser | null, keys: string[]): boolean {
  if (!user) return false;
  return keys.some((key) => user.permissions.includes(key));
}
