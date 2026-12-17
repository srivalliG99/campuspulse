import React, { useMemo, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Trash2,
  Activity,
  UserCheck,
  MessageSquare,
  AlertTriangle,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { formatDateTime } from '../utils/uiHelpers';

function getKindMeta(kind) {
  switch (kind) {
    case 'comment':
      return {
        label: 'Comment',
        icon: MessageSquare,
        bg: 'var(--secondary-soft)',
        color: 'var(--secondary)',
      };
    case 'assignment':
      return {
        label: 'Assignment',
        icon: UserCheck,
        bg: 'var(--primary-soft)',
        color: 'var(--primary)',
      };
    case 'escalation':
      return {
        label: 'Escalation',
        icon: AlertTriangle,
        bg: 'var(--accent-rose-soft)',
        color: 'var(--accent-rose)',
      };
    default:
      return {
        label: 'Status Update',
        icon: Activity,
        bg: 'var(--accent-amber-soft)',
        color: 'var(--accent-amber)',
      };
  }
}

export default function NotificationsPage({
  notifications = [],
  unreadCount = 0,
  readCount = 0,
  loading = false,
  onMarkAsRead,
  onMarkAllAsRead,
  onClearReadHistory,
  onSelectComplaint,
}) {
  const [filter, setFilter] = useState('all'); // 'all' | 'unread' | 'read'

  const filtered = useMemo(() => {
    if (filter === 'unread') return notifications.filter((n) => !n.isRead);
    if (filter === 'read') return notifications.filter((n) => n.isRead);
    return notifications;
  }, [notifications, filter]);

  const handleOpenNotification = (notif) => {
    if (!notif.isRead && onMarkAsRead) {
      onMarkAsRead(notif.id);
    }
    if (onSelectComplaint) {
      onSelectComplaint(notif.complaintId);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '980px' }}>
      {/* Header Toolbar */}
      <section className="glass-card" style={{ padding: '20px 22px' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              className="kpi-icon-box"
              style={{ background: 'var(--primary-soft)', color: 'var(--primary)', width: '42px', height: '42px' }}
            >
              <Bell size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.12rem', fontWeight: 800 }}>Notifications & Activity Inbox</h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                {unreadCount > 0
                  ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'} · ${notifications.length} total in history`
                  : `All caught up · ${notifications.length} notification${notifications.length === 1 ? '' : 's'} in history`}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={unreadCount === 0}
              onClick={onMarkAllAsRead}
            >
              <CheckCheck size={15} />
              <span>Mark All as Read</span>
            </button>

            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={readCount === 0}
              onClick={onClearReadHistory}
            >
              <Trash2 size={14} />
              <span>Clear Read History</span>
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="pill-group" style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid var(--border-color)' }}>
          <button
            type="button"
            className={`pill ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All ({notifications.length})
          </button>
          <button
            type="button"
            className={`pill ${filter === 'unread' ? 'active' : ''}`}
            onClick={() => setFilter('unread')}
          >
            Unread ({unreadCount})
          </button>
          <button
            type="button"
            className={`pill ${filter === 'read' ? 'active' : ''}`}
            onClick={() => setFilter('read')}
          >
            Read ({readCount})
          </button>
        </div>
      </section>

      {/* Notifications List */}
      {loading ? (
        <div
          className="glass-card"
          style={{ padding: '42px', textAlign: 'center', color: 'var(--text-muted)', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px' }}
        >
          <Loader2 size={18} className="spin" />
          <span>Loading notification history...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card" style={{ padding: '46px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <Bell size={34} style={{ opacity: 0.4, marginBottom: '10px' }} />
          <div style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--text-secondary)' }}>
            {filter === 'unread'
              ? 'No unread notifications'
              : filter === 'read'
                ? 'No read notifications in history'
                : 'No notifications yet'}
          </div>
          <p style={{ fontSize: '0.8rem', marginTop: '4px' }}>
            Status changes, worker assignments, comments, and escalations will appear here automatically.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filtered.map((n) => {
            const meta = getKindMeta(n.kind);
            const Icon = meta.icon;

            return (
              <button
                key={n.id}
                type="button"
                onClick={() => handleOpenNotification(n)}
                className="glass-card glass-card-hover"
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '16px 18px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '14px',
                  cursor: 'pointer',
                  borderLeft: !n.isRead ? '4px solid var(--primary)' : '1px solid var(--border-color)',
                  background: !n.isRead
                    ? 'color-mix(in srgb, var(--primary-soft) 55%, var(--bg-surface-solid))'
                    : 'var(--bg-surface)',
                }}
              >
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '11px',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: meta.bg,
                    color: meta.color,
                  }}
                >
                  <Icon size={19} />
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', minWidth: 0 }}>
                      <span
                        className="badge"
                        style={{ background: meta.bg, color: meta.color, fontSize: '0.68rem', padding: '2px 8px' }}
                      >
                        {meta.label}
                      </span>
                      <span
                        className="badge"
                        style={{
                          background: !n.isRead ? 'var(--primary)' : 'var(--bg-muted)',
                          color: !n.isRead ? '#FFFFFF' : 'var(--text-muted)',
                          fontSize: '0.68rem',
                          padding: '2px 8px',
                        }}
                      >
                        {!n.isRead ? '● Unread' : 'Read'}
                      </span>
                    </div>

                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {formatDateTime(n.createdAt)}
                    </span>
                  </div>

                  <div style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--text-primary)', marginTop: '6px' }}>
                    {n.title}
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {n.subtitle}
                  </div>
                  {n.detail && (
                    <div
                      style={{
                        fontSize: '0.8rem',
                        color: 'var(--text-muted)',
                        marginTop: '4px',
                        lineHeight: 1.45,
                      }}
                    >
                      {n.detail}
                    </div>
                  )}
                </div>

                <div style={{ color: 'var(--primary)', alignSelf: 'center', flexShrink: 0 }}>
                  <ExternalLink size={16} />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
