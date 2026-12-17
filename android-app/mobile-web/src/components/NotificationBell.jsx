import React, { useState } from 'react';
import { Bell, CheckCheck, MessageSquare, Activity, UserCheck, AlertTriangle, ArrowRight } from 'lucide-react';
import { formatDateTime } from '../utils/uiHelpers';
import { useBackHandler } from '../utils/backButton';

function getIconMeta(kind) {
  switch (kind) {
    case 'comment':
      return { Icon: MessageSquare, bg: 'var(--secondary-soft)', color: 'var(--secondary)' };
    case 'assignment':
      return { Icon: UserCheck, bg: 'var(--primary-soft)', color: 'var(--primary)' };
    case 'escalation':
      return { Icon: AlertTriangle, bg: 'var(--accent-rose-soft)', color: 'var(--accent-rose)' };
    default:
      return { Icon: Activity, bg: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' };
  }
}

export default function NotificationBell({
  notifications = [],
  unreadCount = 0,
  onMarkAsRead,
  onMarkAllAsRead,
  onSelectComplaint,
  onViewAll,
}) {
  const [open, setOpen] = useState(false);
  useBackHandler(open, () => setOpen(false), 26);

  const handleClickItem = (notif) => {
    if (!notif.isRead && onMarkAsRead) {
      onMarkAsRead(notif.id);
    }
    setOpen(false);
    if (onSelectComplaint) {
      onSelectComplaint(notif.complaintId);
    }
  };

  const handleViewAllClick = () => {
    setOpen(false);
    if (onViewAll) {
      onViewAll();
    }
  };

  const previewItems = notifications.slice(0, 10);

  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        className="btn btn-outline btn-sm"
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        style={{ position: 'relative', padding: '7px 10px' }}
      >
        <Bell size={16} style={{ color: 'var(--primary)' }} />
        {unreadCount > 0 && (
          <span
            style={{
              position: 'absolute',
              top: '-5px',
              right: '-5px',
              minWidth: '18px',
              height: '18px',
              padding: '0 5px',
              borderRadius: '999px',
              background: 'var(--accent-rose)',
              color: '#FFFFFF',
              fontSize: '0.68rem',
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '2px solid var(--bg-surface-solid)',
            }}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 40 }} onClick={() => setOpen(false)} />
          <div
            className="glass-card"
            style={{
              position: 'absolute',
              top: 'calc(100% + 8px)',
              right: 0,
              width: '320px',
              maxWidth: '88vw',
              zIndex: 55,
              background: 'var(--bg-surface-solid)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '12px 14px',
                borderBottom: '1px solid var(--border-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
              </span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => onMarkAllAsRead && onMarkAllAsRead()}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--primary)',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <CheckCheck size={13} /> Mark all as read
                </button>
              )}
            </div>

            <div style={{ maxHeight: '340px', overflowY: 'auto' }}>
              {previewItems.length === 0 ? (
                <div style={{ padding: '26px 16px', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  No recent updates yet.
                </div>
              ) : (
                previewItems.map((n) => {
                  const isUnread = !n.isRead;
                  const meta = getIconMeta(n.kind);
                  const Icon = meta.Icon;

                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => handleClickItem(n)}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '11px 14px',
                        border: 'none',
                        borderBottom: '1px solid var(--border-color)',
                        background: isUnread ? 'var(--primary-soft)' : 'transparent',
                        color: 'var(--text-primary)',
                        cursor: 'pointer',
                        display: 'flex',
                        gap: '10px',
                        alignItems: 'flex-start',
                      }}
                    >
                      <div
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '8px',
                          flexShrink: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: meta.bg,
                          color: meta.color,
                          marginTop: '2px',
                        }}
                      >
                        <Icon size={14} />
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {isUnread && (
                            <span
                              style={{
                                width: '7px',
                                height: '7px',
                                borderRadius: '50%',
                                background: 'var(--primary)',
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <span style={{ fontWeight: 700, fontSize: '0.82rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {n.title}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          {n.subtitle}
                        </div>
                        {n.detail && (
                          <div
                            style={{
                              fontSize: '0.73rem',
                              color: 'var(--text-muted)',
                              marginTop: '2px',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {n.detail}
                          </div>
                        )}
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                          {formatDateTime(n.createdAt)}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {onViewAll && (
              <button
                type="button"
                onClick={handleViewAllClick}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: 'none',
                  borderTop: '1px solid var(--border-color)',
                  background: 'var(--bg-muted)',
                  color: 'var(--primary)',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                }}
              >
                <span>View All Notifications</span>
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
