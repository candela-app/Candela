'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowLeftRight,
  Building2,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  PanelLeft,
  Stethoscope,
  Users,
} from 'lucide-react';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { initials, type AdminSection } from './admin-types';

interface AdminSidebarProps {
  activeSection: AdminSection;
  adminName: string;
  subtitle: string;
  isSuperAdmin: boolean;
  onSelectSection: (section: AdminSection) => void;
  onSignOut: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const WORKSPACE_NAV: Array<{ id: AdminSection; label: string; icon: typeof Users }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'doctors', label: 'Doctors', icon: Stethoscope },
  { id: 'patients', label: 'Patients', icon: Users },
  { id: 'transfers', label: 'Transfers', icon: ArrowLeftRight },
  { id: 'devices', label: 'Device records', icon: FolderOpen },
];

export function AdminSidebar({
  activeSection,
  adminName,
  subtitle,
  isSuperAdmin,
  onSelectSection,
  onSignOut,
  expanded,
  onToggleExpanded,
  mobileOpen,
  onCloseMobile,
}: AdminSidebarProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onCloseMobile();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const itemClass = (collapsed: boolean, active = false) =>
    `${styles.navItem} ${collapsed ? `${styles.navItemCollapsed} ${styles.collapsedTooltip}` : ''} ${
      active ? styles.navItemActive : ''
    }`;

  const renderItem = (id: AdminSection, label: string, Icon: typeof Users, collapsed: boolean) => (
    <button
      key={id}
      type="button"
      onClick={() => {
        onSelectSection(id);
        onCloseMobile();
      }}
      aria-current={activeSection === id ? 'page' : undefined}
      aria-label={label}
      data-tooltip={collapsed ? label : undefined}
      className={itemClass(collapsed, activeSection === id)}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <Icon className="size-[17px] shrink-0" strokeWidth={1.9} />
        {!collapsed && <span className="truncate">{label}</span>}
      </span>
    </button>
  );

  const groupLabel = (text: string) => (
    <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--doc-muted-soft)]">
      {text}
    </p>
  );

  const renderBody = (collapsed: boolean, mobile: boolean) => (
    <div className="flex h-full flex-col justify-between gap-4">
      <div className="space-y-4">
        <div className={`flex ${collapsed ? 'justify-center' : 'justify-start'}`}>
          <button
            type="button"
            onClick={mobile ? onCloseMobile : onToggleExpanded}
            aria-label={mobile ? 'Close sidebar' : expanded ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-expanded={mobile ? undefined : expanded}
            data-tooltip={collapsed ? 'Expand sidebar' : undefined}
            className={`flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-[var(--doc-muted)] transition hover:bg-[var(--doc-primary-soft)] hover:text-[var(--doc-primary)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)] ${
              collapsed ? styles.collapsedTooltip : ''
            }`}
          >
            <PanelLeft className="size-[19px]" strokeWidth={1.75} />
          </button>
        </div>

        {collapsed ? (
          <div
            data-tooltip={`${adminName} · ${subtitle}`}
            className={`${styles.collapsedTooltip} mx-auto flex size-[40px] items-center justify-center rounded-[10px] bg-[var(--doc-primary-soft)] text-[12px] font-bold text-[var(--doc-primary)]`}
          >
            {initials(adminName)}
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-[13px] bg-[var(--doc-primary-soft)] p-3">
            <span
              aria-hidden
              className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-[var(--doc-primary)] text-[11px] font-bold text-white"
            >
              {initials(adminName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold leading-tight">{adminName}</p>
              <p className="mt-0.5 truncate text-[11px] text-[var(--doc-muted)]" title={subtitle}>
                {subtitle}
              </p>
            </div>
          </div>
        )}

        <div className="space-y-1">
          {!collapsed && groupLabel('Workspace')}
          {WORKSPACE_NAV.filter((item) => item.id !== 'devices' || !isSuperAdmin).map((item) => renderItem(item.id, item.label, item.icon, collapsed))}
        </div>

        <div className="space-y-1 border-t border-[var(--doc-border)] pt-3">
          {!collapsed && groupLabel(isSuperAdmin ? 'Platform' : 'Organisation')}
          {isSuperAdmin ? (
            <Link
              href="/super-admin"
              aria-label="Super Admin"
              data-tooltip={collapsed ? 'Super Admin' : undefined}
              className={itemClass(collapsed)}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <ArrowLeft className="size-[17px] shrink-0" strokeWidth={1.9} />
                {!collapsed && <span className="truncate">Super Admin</span>}
              </span>
            </Link>
          ) : (
            renderItem('organization', 'Organisation profile', Building2, collapsed)
          )}
        </div>
      </div>

      <div className="border-t border-[var(--doc-border)] pt-3">
        <button
          type="button"
          onClick={onSignOut}
          aria-label="Sign out"
          data-tooltip={collapsed ? 'Sign out' : undefined}
          className={`flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] text-[13px] font-semibold text-[var(--doc-error-text)] transition hover:bg-[var(--doc-error-bg)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)] ${
            collapsed ? `${styles.navItemCollapsed} ${styles.collapsedTooltip}` : 'px-3 py-2.5'
          }`}
        >
          <LogOut className="size-[17px] shrink-0" strokeWidth={1.9} />
          {!collapsed && <span>Sign out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`${styles.sidebar} ${styles.sidebarDesktop} ${
          expanded ? `${styles.sidebarExpanded} p-[13px]` : `${styles.sidebarCollapsed} px-[10px] py-[13px]`
        } hidden lg:sticky lg:top-[13px] lg:my-[13px] lg:ml-[13px] lg:flex lg:h-[calc(100dvh-26px)]`}
      >
        <nav aria-label="Admin navigation" className="h-full">
          {renderBody(!expanded, false)}
        </nav>
      </aside>

      {mobileOpen && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
            aria-label="Close menu"
            onClick={onCloseMobile}
          />
          <aside
            className={`${styles.sidebar} fixed inset-y-0 left-0 z-50 flex h-dvh w-[244px] max-w-[82vw] overflow-y-auto p-[13px] lg:hidden`}
          >
            <nav aria-label="Admin navigation" className="h-full">
              {renderBody(false, true)}
            </nav>
          </aside>
        </>
      )}
    </>
  );
}
