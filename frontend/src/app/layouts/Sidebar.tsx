import { useNavigate, useLocation } from 'react-router-dom';
import {
  BarChart3,
  BriefcaseMedical,
  CalendarDays,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Shield,
  Stethoscope,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { logoutApi } from '../../features/auth/auth.api';
import { hasAnyPermission, useAuthStore } from '../../features/auth/auth.store';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  label: string;
  path?: string;
  icon: typeof LayoutDashboard;
  permissions: string[];
  phase2?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    label: 'Dashboard',
    path: '/dashboard',
    icon: LayoutDashboard,
    permissions: ['dashboard.view'],
  },
  {
    label: 'User Management',
    path: '/users',
    icon: Users,
    permissions: ['users.view'],
  },
  {
    label: 'Role Management',
    path: '/roles',
    icon: Shield,
    permissions: ['roles.view'],
  },
  {
    label: 'Permission Management',
    path: '/permissions',
    icon: KeyRound,
    permissions: ['roles.assign_permissions', 'roles.view'],
  },
  {
    label: 'Audit Logs',
    path: '/audit-logs',
    icon: FileText,
    permissions: ['audit.view'],
  },
  {
    label: 'Calendar',
    path: '/calendar',
    icon: CalendarDays,
    permissions: ['calendar.view', 'appointments.view'],
  },
  {
    label: 'Appointments',
    path: '/appointments',
    icon: FileText,
    permissions: ['appointments.view', 'calendar.view'],
  },
  {
    label: 'Visits',
    path: '/visits',
    icon: ClipboardCheck,
    permissions: ['visits.view'],
  },
  {
    label: 'Patients',
    path: '/patients',
    icon: Stethoscope,
    permissions: ['patients.view'],
  },
  {
    label: 'Services',
    path: '/services',
    icon: BriefcaseMedical,
    permissions: ['services.view'],
  },
  {
    label: 'Invoices',
    path: '/invoices',
    icon: FileSpreadsheet,
    permissions: ['invoices.view'],
  },
  {
    label: 'Reports',
    path: '/reports',
    icon: BarChart3,
    permissions: ['reports.view'],
  },
];

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, clearSession } = useAuthStore();

  const visibleItems = NAV_ITEMS.filter((item) => hasAnyPermission(user, item.permissions));

  const handleNavigate = (path: string) => {
    navigate(path);
    onCloseMobile();
  };

  const handleLogout = async () => {
    try {
      await logoutApi();
    } catch {
      // Clear local session regardless of network failure
    } finally {
      clearSession();
      toast.success('Signed out');
      navigate('/login', { replace: true });
    }
  };

  const sidebarBody = (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white">
      <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-600 to-sky-600 text-white shadow-sm">
            <Stethoscope className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">Doctor ERP</p>
            <p className="text-[11px] font-medium text-slate-400">Practice Suite</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = item.path ? location.pathname.startsWith(item.path) : false;

          if (item.phase2 || !item.path) {
            return (
              <div
                key={item.label}
                aria-disabled="true"
                title="Planned for Phase 2"
                className="flex cursor-not-allowed items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-slate-400"
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Phase 2
                </span>
              </div>
            );
          }

          return (
            <button
              key={item.path}
              type="button"
              onClick={() => handleNavigate(item.path!)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${
                active
                  ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-600/15'
                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-teal-600' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="space-y-1 border-t border-slate-100 p-3">
        <button
          type="button"
          onClick={() => handleNavigate('/profile')}
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${
            location.pathname === '/profile'
              ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-600/15'
              : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
          }`}
        >
          <UserCircle className="h-4 w-4 text-slate-400" />
          <span>My Profile</span>
        </button>

        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-rose-600 transition hover:bg-rose-50"
        >
          <LogOut className="h-4 w-4" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarBody}</aside>
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/40" onClick={onCloseMobile} />
          <aside className="relative z-10 w-64 max-w-[80vw]">{sidebarBody}</aside>
        </div>
      ) : null}
    </>
  );
}
