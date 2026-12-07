import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { useAuthStore } from '../../features/auth/auth.store';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { Sidebar } from './Sidebar';

export function AppLayout() {
  const { user } = useAuthStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const formattedIst = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(now);

  return (
    <div className="flex h-dvh min-h-dvh overflow-hidden bg-slate-50">
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:px-5 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="shrink-0 rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden truncate text-xs font-medium text-slate-500 sm:block">
              {formattedIst} <span className="text-slate-400">IST</span>
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="hidden items-center gap-1.5 md:flex">
              {user?.roles.map((r) => (
                <StatusBadge key={r.id} variant="sky">
                  {r.name}
                </StatusBadge>
              ))}
            </div>
            <div className="min-w-0 text-right">
              <p className="max-w-[140px] truncate text-sm font-semibold text-slate-800 sm:max-w-[240px] md:max-w-none">
                {user?.fullName}
              </p>
              <p className="max-w-[140px] truncate text-xs text-slate-500 sm:max-w-[240px] md:max-w-none">
                {user?.email}
              </p>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-3 py-4 sm:px-5 sm:py-6 lg:px-8 2xl:px-10">
          <div className="mx-auto w-full max-w-7xl 2xl:max-w-[1800px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
