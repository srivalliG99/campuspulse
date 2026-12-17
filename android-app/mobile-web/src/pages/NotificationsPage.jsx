import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCheck,
  CheckSquare,
  Trash2,
  Activity,
  UserCheck,
  MessageSquare,
  AlertTriangle,
  ExternalLink,
  Loader2,
  CheckCircle2,
  X,
} from 'lucide-react';
import { formatDateTime } from '../utils/uiHelpers';
import ConfirmModal from '../components/ConfirmModal';
import { useNetwork } from '../context/NetworkContext';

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
  onDeleteNotifications,
  onSelectComplaint,
}) {
  const [filter, setFilter] = useState('all'); // 'all' | 'unread' | 'read'
  const [selectedIds, setSelectedIds] = useState([]);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const { requireOnline } = useNetwork();

  const filtered = useMemo(() => {
    if (filter === 'unread') return notifications.filter((n) => !n.isRead);
    if (filter === 'read') return notifications.filter((n) => n.isRead);
    return notifications;
  }, [notifications, filter]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allFilteredSelected =
    filtered.length > 0 && filtered.every((n) => selectedSet.has(n.id));

  // Keep selectedIds synced if underlying notifications change
  useEffect(() => {
    const activeIds = new Set(notifications.map((n) => n.id));
    setSelectedIds((prev) => prev.filter((id) => activeIds.has(id)));
  }, [notifications]);

  useEffect(() => {
    if (!toastMsg) return undefined;
    const timer = setTimeout(() => setToastMsg(''), 3000);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const handleOpenNotification = (notif) => {
    if (!notif.isRead && onMarkAsRead) {
      onMarkAsRead(notif.id);
    }
    if (onSelectComplaint) {
      onSelectComplaint(notif.complaintId);
    }
  };

  const handleToggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (selectedIds.length > 0) {
      setSelectedIds([]);
      return;
    }
    setSelectedIds(filtered.map((n) => n.id));
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds(filtered.map((n) => n.id));
  };

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0 || !onDeleteNotifications) return;
    if (!requireOnline()) return;
    setConfirmDeleteOpen(true);
  };

  const confirmDeleteSelected = () => {
    setConfirmDeleteOpen(false);
    if (selectedIds.length === 0 || !onDeleteNotifications) return;
    const count = selectedIds.length;
    onDeleteNotifications(selectedIds);
    setSelectedIds([]);
    setToastMsg(`Deleted ${count} notification${count === 1 ? '' : 's'}`);
  };

  const handleDeleteSingle = (e, id) => {
    e.stopPropagation();
    if (!onDeleteNotifications) return;
    onDeleteNotifications([id]);
    setSelectedIds((prev) => prev.filter((item) => item !== id));
    setToastMsg('Deleted 1 notification');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '980px' }}>
      {/* Confirmation Toast */}
      {toastMsg && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 14px',
            borderRadius: '12px',
            background: 'var(--secondary-soft)',
            color: 'var(--secondary)',
            border: '1px solid color-mix(in srgb, var(--secondary) 35%, transparent)',
            fontSize: '0.84rem',
            fontWeight: 700,
          }}
        >
          <CheckCircle2 size={16} />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header Toolbar */}
      <section className="glass-card" style={{ padding: '16px' }}>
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

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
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

            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={filtered.length === 0 && selectedIds.length === 0}
              onClick={handleToggleSelectAll}
            >
              {selectedIds.length > 0 ? <X size={14} /> : <CheckSquare size={14} />}
              <span>{selectedIds.length > 0 ? 'Cancel' : 'Select All'}</span>
            </button>

            {selectedIds.length > 0 && !allFilteredSelected && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleSelectAllFiltered}
              >
                <CheckSquare size={14} />
                <span>Select All ({filtered.length})</span>
              </button>
            )}

            {selectedIds.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleDeleteSelected}
                style={{
                  background: 'var(--accent-rose-soft)',
                  color: 'var(--accent-rose)',
                  borderColor: 'color-mix(in srgb, var(--accent-rose) 38%, transparent)',
                  fontWeight: 700,
                }}
              >
                <Trash2 size={14} />
                <span>Delete Selected ({selectedIds.length})</span>
              </button>
            )}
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
            const isSelected = selectedSet.has(n.id);

            return (
              <div
                key={n.id}
                onClick={() => handleOpenNotification(n)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenNotification(n);
                  }
                }}
                className="glass-card glass-card-hover"
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '14px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '12px',
                  cursor: 'pointer',
                  borderLeft: !n.isRead ? '4px solid var(--primary)' : '1px solid var(--border-color)',
                  outline: isSelected ? '2px solid var(--primary)' : 'none',
                  background: isSelected
                    ? 'color-mix(in srgb, var(--primary-soft) 70%, var(--bg-surface-solid))'
                    : !n.isRead
                      ? 'color-mix(in srgb, var(--primary-soft) 55%, var(--bg-surface-solid))'
                      : 'var(--bg-surface)',
                }}
              >
                {/* Selection Checkbox */}
                <label
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '4px',
                    marginTop: '6px',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => handleToggleSelect(n.id)}
                    aria-label={`Select notification ${n.title}`}
                    style={{
                      width: '18px',
                      height: '18px',
                      accentColor: 'var(--primary)',
                      cursor: 'pointer',
                    }}
                  />
                </label>

                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '11px',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: meta.bg,
                    color: meta.color,
                  }}
                >
                  <Icon size={18} />
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', minWidth: 0 }}>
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

                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {formatDateTime(n.createdAt)}
                    </span>
                  </div>

                  <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--text-primary)', marginTop: '6px', overflowWrap: 'anywhere' }}>
                    {n.title}
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '2px', overflowWrap: 'anywhere' }}>
                    {n.subtitle}
                  </div>
                  {n.detail && (
                    <div
                      style={{
                        fontSize: '0.79rem',
                        color: 'var(--text-muted)',
                        marginTop: '4px',
                        lineHeight: 1.45,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {n.detail}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '10px',
                    flexShrink: 0,
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={(e) => handleDeleteSingle(e, n.id)}
                    aria-label="Delete notification"
                    title="Delete notification"
                    style={{
                      padding: '5px',
                      color: 'var(--accent-rose)',
                      borderRadius: '8px',
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                  <ExternalLink size={15} style={{ color: 'var(--primary)' }} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Delete Selected Notifications?"
        message={`Remove ${selectedIds.length} selected notification${selectedIds.length === 1 ? '' : 's'} from your inbox?`}
        confirmLabel={`Delete (${selectedIds.length})`}
        cancelLabel="Cancel"
        tone="danger"
        onConfirm={confirmDeleteSelected}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
