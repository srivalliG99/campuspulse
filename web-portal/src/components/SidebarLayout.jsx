import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Palette,
  Check,
  X,
} from 'lucide-react';
import AppLogo from './AppLogo';
import NotificationBell from './NotificationBell';
import ConfirmModal from './ConfirmModal';
import { useTheme, WALLPAPER_PRESETS } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { getInitials, getRoleBadgeInfo } from '../utils/uiHelpers';

export default function SidebarLayout({
  profile,
  navItems,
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
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const { themeId, themes, setThemeId, localBgUrl } = useTheme();
  const { t } = useLanguage();
  const roleBadge = getRoleBadgeInfo(profile);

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

  return (
    <div className="app-shell">
      {/* Real Photographic or Custom Uploaded Wallpaper Layer */}
      {resolvedBgUrl && (
        <>
          <div className="app-bg-layer" style={bgLayerStyle} />
          <div className="app-bg-scrim" />
        </>
      )}

      {/* Mobile Overlay */}
      <div
        className={`sidebar-overlay ${mobileOpen ? 'open' : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      {/* Left Navigation Sidebar */}
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-header">
          <AppLogo size={36} showText={!collapsed} inverted subtitle={collapsed ? '' : t('nav.grievancePortal')} />
          <button
            type="button"
            className="sidebar-collapse-btn desktop-collapse-btn"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
          </button>
          <button
            type="button"
            className="sidebar-collapse-btn mobile-menu-btn"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={17} />
          </button>
        </div>

        {/* User Profile Card (clicks through to My Profile) */}
        <button
          type="button"
          className="sidebar-profile"
          onClick={() => {
            onTabChange('profile');
            setMobileOpen(false);
          }}
          style={{
            border: '1px solid rgba(255, 255, 255, 0.14)',
            cursor: 'pointer',
            textAlign: 'left',
            width: collapsed ? 'calc(100% - 20px)' : 'calc(100% - 28px)',
          }}
          title={collapsed ? `${profile?.full_name} — Open My Profile` : 'Open My Profile'}
        >
          {profile?.avatar_url ? (
            <img src={profile.avatar_url} alt={profile.full_name} className="avatar-circle" />
          ) : (
            <div className="avatar-circle">{getInitials(profile?.full_name)}</div>
          )}
          {!collapsed && (
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  color: '#FFFFFF',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {profile?.full_name || 'Campus User'}
              </div>
              <span
                className="badge"
                style={{
                  backgroundColor: roleBadge.bg,
                  color: roleBadge.color,
                  fontSize: '0.64rem',
                  padding: '2px 8px',
                  marginTop: '4px',
                }}
              >
                {roleBadge.label}
              </span>
            </div>
          )}
        </button>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <React.Fragment key={item.id}>
                {item.sectionLabel && !collapsed && (
                  <div className="sidebar-section-divider">{item.sectionLabel}</div>
                )}
                {item.sectionLabel && collapsed && (
                  <div style={{ margin: '6px 8px', borderTop: '1px solid rgba(255,255,255,0.14)' }} />
                )}
                <button
                  type="button"
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    onTabChange(item.id);
                    setMobileOpen(false);
                  }}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon size={19} style={{ flexShrink: 0 }} />
                  {!collapsed && (
                    <span style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span>{item.label}</span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span
                          style={{
                            background: 'rgba(255,255,255,0.22)',
                            color: '#FFF',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            padding: '1px 7px',
                            borderRadius: '999px',
                          }}
                        >
                          {item.badge}
                        </span>
                      )}
                    </span>
                  )}
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        {/* Bottom Sidebar Actions */}
        <div className="sidebar-footer">
          <button
            type="button"
            className="nav-item"
            onClick={() => setLogoutConfirmOpen(true)}
            style={{ color: '#FECDD3' }}
            title="Sign out"
          >
            <LogOut size={18} style={{ flexShrink: 0 }} />
            {!collapsed && <span>{t('nav.logout')}</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-area">
        <header className="top-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <div style={{ minWidth: 0 }}>
              <h1 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                {headerTitle}
              </h1>
              {headerSubtitle && (
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {headerSubtitle}
                </p>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', position: 'relative' }}>
            {rightHeaderExtra}

            {/* Live Notification Bell */}
            <NotificationBell
              notifications={notificationState?.notifications || []}
              unreadCount={notificationState?.unreadCount || 0}
              onMarkAsRead={notificationState?.markAsRead}
              onMarkAllAsRead={notificationState?.markAllAsRead}
              onSelectComplaint={onNotificationSelect}
              onViewAll={() => onTabChange('notifications')}
            />

            {/* Top Header Theme Switcher */}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setThemeMenuOpen((o) => !o)}
              aria-expanded={themeMenuOpen}
            >
              <Palette size={16} style={{ color: 'var(--primary)' }} />
              <span>{themes[themeId]?.shortName}</span>
            </button>

            {themeMenuOpen && (
              <>
                <div
                  style={{ position: 'fixed', inset: 0, zIndex: 40 }}
                  onClick={() => setThemeMenuOpen(false)}
                />
                <div
                  className="glass-card"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    right: 0,
                    width: '270px',
                    maxHeight: '72vh',
                    overflowY: 'auto',
                    padding: '10px',
                    zIndex: 50,
                    background: 'var(--bg-surface-solid)',
                  }}
                >
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', padding: '4px 8px 8px', textTransform: 'uppercase' }}>
                    {t('nav.selectTheme')}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {Object.values(themes).map((t) => {
                      const active = t.id === themeId;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setThemeId(t.id);
                            setThemeMenuOpen(false);
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 10px',
                            borderRadius: '10px',
                            border: active ? '1px solid var(--primary)' : '1px solid transparent',
                            background: active ? 'var(--primary-soft)' : 'transparent',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                            textAlign: 'left',
                            fontSize: '0.84rem',
                            fontWeight: active ? 700 : 500,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
                            <div style={{ display: 'flex', gap: '3px' }}>
                              {t.swatches.slice(0, 3).map((hex) => (
                                <span
                                  key={hex}
                                  style={{
                                    width: '10px',
                                    height: '10px',
                                    borderRadius: '50%',
                                    background: hex,
                                    border: '1px solid rgba(0,0,0,0.12)',
                                  }}
                                />
                              ))}
                            </div>
                            <span>{t.name}</span>
                          </div>
                          {active && <Check size={15} style={{ color: 'var(--primary)' }} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>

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
