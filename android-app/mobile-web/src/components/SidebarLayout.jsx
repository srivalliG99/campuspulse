import React, { useState } from 'react';
import { LogOut, X, Menu, ChevronRight } from 'lucide-react';
import AppLogo from './AppLogo';
import NotificationBell from './NotificationBell';
import ConfirmModal from './ConfirmModal';
import { useTheme, WALLPAPER_PRESETS } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { getInitials, getRoleBadgeInfo } from '../utils/uiHelpers';
import { useBackHandler } from '../utils/backButton';

export default function SidebarLayout({
  profile,
  navItems = [],
  bottomNavItems,
  moreNavItems,
  activeTab,
  onTabChange,
  onLogout,
  onNotificationSelect,
  notificationState,
  headerTitle,
  headerSubtitle,
  rightHeaderExtra,
  children,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const { localBgUrl } = useTheme();
  const { t } = useLanguage();
  const roleBadge = getRoleBadgeInfo(profile);

  useBackHandler(drawerOpen, () => setDrawerOpen(false), 25);
  useBackHandler(activeTab !== 'overview', () => onTabChange('overview'), 10);

  const primaryTabs = bottomNavItems || navItems.slice(0, 5);
  const drawerTabs = moreNavItems || navItems.slice(5);
  const unreadNotifs = notificationState?.unreadCount || 0;

  const effectiveBg = profile?.bg_image_url || localBgUrl || '';
  const presetMatch = WALLPAPER_PRESETS.find(
    (p) => p.id === effectiveBg || p.url === effectiveBg
  );
  const resolvedBgUrl = presetMatch ? presetMatch.url : effectiveBg;

  const bgLayerStyle = resolvedBgUrl
    ? {
        backgroundImage: `url("${resolvedBgUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : {};

  const compactRoleLabel =
    profile?.role === 'principal'
      ? 'PRINCIPAL'
      : profile?.role === 'worker'
        ? 'WORKER'
        : profile?.student_type === 'hosteller'
          ? 'HOSTELLER'
          : 'DAY SCHOLAR';

  const handleSelectTab = (tabId) => {
    onTabChange(tabId);
    setDrawerOpen(false);
  };

  return (
    <div className="app-shell">
      {/* Real Photographic or Custom Uploaded Wallpaper Layer */}
      {resolvedBgUrl && (
        <>
          <div className="app-bg-layer" style={bgLayerStyle} />
          <div className="app-bg-scrim" />
        </>
      )}

      {/* Main Content */}
      <div className="main-area">
        {/* Clean Native Mobile Top App Bar */}
        <header className="mobile-top-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <AppLogo size={30} showText subtitle="" />
            <span
              className="badge"
              style={{
                backgroundColor: roleBadge.bg,
                color: roleBadge.color,
                fontSize: '0.62rem',
                padding: '2px 7px',
              }}
            >
              {compactRoleLabel}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            <NotificationBell
              notifications={notificationState?.notifications || []}
              unreadCount={unreadNotifs}
              onMarkAsRead={notificationState?.markAsRead}
              onMarkAllAsRead={notificationState?.markAllAsRead}
              onSelectComplaint={onNotificationSelect}
              onViewAll={() => handleSelectTab('notifications')}
            />

            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setDrawerOpen(true)}
              aria-expanded={drawerOpen}
              aria-label="Open navigation menu"
              style={{ padding: '7px 10px', position: 'relative' }}
            >
              <Menu size={18} style={{ color: 'var(--primary)' }} />
            </button>
          </div>
        </header>

        {/* Compact Page Title & Context Strip */}
        {(headerTitle || rightHeaderExtra) && (
          <div className="mobile-sub-header">
            <div style={{ minWidth: 0, flex: '1 1 220px' }}>
              {headerTitle && (
                <h1 style={{ fontSize: '1.12rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {headerTitle}
                </h1>
              )}
              {headerSubtitle && (
                <p style={{ fontSize: '0.77rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {headerSubtitle}
                </p>
              )}
            </div>
            {rightHeaderExtra && <div style={{ flexShrink: 0 }}>{rightHeaderExtra}</div>}
          </div>
        )}

        {/* Scrollable Content Area with pb-24 bottom clearance */}
        <main className="page-content pb-24">{children}</main>
      </div>

      {/* Fixed Native Bottom Navigation Bar (Exact 5 Primary Tabs) */}
      <nav
        className="mobile-bottom-nav fixed bottom-0 inset-x-0 z-50"
        aria-label="Mobile navigation"
      >
        {primaryTabs.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`bottom-nav-btn ${active ? 'active' : ''}`}
              onClick={() => handleSelectTab(item.id)}
            >
              <Icon size={20} strokeWidth={active ? 2.4 : 2} />
              <span className="bottom-nav-label">{item.label}</span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="bottom-nav-badge">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Top-Right Three-Line Slide-Over Drawer */}
      {drawerOpen && (
        <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <aside
            className="mobile-drawer"
            aria-label="Portal menu"
            onClick={(e) => e.stopPropagation()}
          >
            {/* User Name / Role Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '12px',
                borderRadius: '14px',
                background: 'var(--bg-muted)',
                border: '1px solid var(--border-color)',
                marginBottom: '14px',
              }}
            >
              <button
                type="button"
                onClick={() => handleSelectTab('profile')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '11px',
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  textAlign: 'left',
                  cursor: 'pointer',
                  minWidth: 0,
                  flex: 1,
                }}
              >
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt={profile.full_name} className="avatar-circle" />
                ) : (
                  <div className="avatar-circle">{getInitials(profile?.full_name)}</div>
                )}
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 800,
                      fontSize: '0.94rem',
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {profile?.full_name || 'Campus User'}
                  </div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {roleBadge.label}
                  </div>
                </div>
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
              >
                <X size={18} />
              </button>
            </div>

            {/* Remaining Portal Features */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
              {drawerTabs.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: active ? '1.5px solid var(--primary)' : '1px solid var(--border-color)',
                      background: active ? 'var(--primary-soft)' : 'var(--bg-surface-solid)',
                      color: active ? 'var(--primary)' : 'var(--text-primary)',
                      fontWeight: active ? 700 : 600,
                      fontSize: '0.9rem',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '12px' }}>
                      <Icon size={18} style={{ color: active ? 'var(--primary)' : 'var(--text-secondary)' }} />
                      <span>{item.label}</span>
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span
                          className="badge"
                          style={{
                            background: 'var(--accent-rose)',
                            color: '#FFFFFF',
                            fontSize: '0.7rem',
                            padding: '2px 7px',
                          }}
                        >
                          {item.badge > 99 ? '99+' : item.badge}
                        </span>
                      )}
                      <ChevronRight size={16} style={{ opacity: 0.45 }} />
                    </span>
                  </button>
                );
              })}

              {/* Logout Action */}
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setLogoutConfirmOpen(true);
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  padding: '12px 14px',
                  borderRadius: '12px',
                  border: '1px solid color-mix(in srgb, var(--accent-rose) 30%, transparent)',
                  background: 'var(--accent-rose-soft)',
                  color: 'var(--accent-rose)',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  marginTop: 'auto',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '12px' }}>
                  <LogOut size={18} />
                  <span>{t('nav.logout')}</span>
                </span>
                <ChevronRight size={16} style={{ opacity: 0.6 }} />
              </button>
            </div>
          </aside>
        </div>
      )}

      <ConfirmModal
        open={logoutConfirmOpen}
        title="Sign Out of CampusPulse?"
        message="You will be returned to the sign-in screen."
        confirmLabel={t('nav.logout')}
        cancelLabel="Stay Signed In"
        tone="danger"
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          onLogout();
        }}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    </div>
  );
}
