import React from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { useBackHandler } from '../utils/backButton';

export default function ConfirmModal({
  open = false,
  title = 'Confirm Action',
  message = 'Are you sure you want to proceed?',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) {
  useBackHandler(open && !loading, onCancel, 40);

  if (!open) return null;

  const isDanger = tone === 'danger';
  const accentColor = isDanger ? 'var(--accent-rose)' : 'var(--primary)';
  const accentBg = isDanger ? 'var(--accent-rose-soft)' : 'var(--primary-soft)';

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 95 }}
      onClick={() => !loading && onCancel?.()}
    >
      <div
        className="modal-card"
        style={{ maxWidth: '420px', padding: '18px' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div
              className="kpi-icon-box"
              style={{ background: accentBg, color: accentColor, width: '38px', height: '38px' }}
            >
              <AlertTriangle size={18} />
            </div>
            <h3 style={{ fontSize: '1.04rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              {title}
            </h3>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={loading}
            onClick={onCancel}
            aria-label="Close confirmation"
          >
            <X size={18} />
          </button>
        </div>

        <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '16px' }}>
          {message}
        </p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={loading}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${isDanger ? 'btn-danger' : 'btn-primary'}`}
            disabled={loading}
            onClick={onConfirm}
          >
            {loading && <Loader2 size={14} className="spin" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
