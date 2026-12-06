import { useEffect, type ReactNode } from 'react';
import { useAuthStore } from '../../features/auth/auth.store';
import { LoadingState } from '../../shared/components/LoadingState';
import { refreshAuthSession } from '../../shared/services/api';

export function AuthProvider({ children }: { children: ReactNode }) {
  const { isHydrated, setHydrated } = useAuthStore();

  useEffect(() => {
    let active = true;

    async function hydrateSession() {
      try {
        await refreshAuthSession();
      } catch {
        // No active refresh cookie; user remains unauthenticated
      } finally {
        if (active) {
          setHydrated(true);
        }
      }
    }

    void hydrateSession();
    return () => {
      active = false;
    };
  }, [setHydrated]);

  if (!isHydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <LoadingState label="Restoring secure session..." />
      </div>
    );
  }

  return <>{children}</>;
}
