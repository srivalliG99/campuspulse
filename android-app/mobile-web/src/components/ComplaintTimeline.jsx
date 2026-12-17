import React from 'react';
import { Clock } from 'lucide-react';
import { formatDateTime } from '../utils/uiHelpers';
import { useLanguage } from '../context/LanguageContext';
import StatusBadge from './StatusBadge';

export default function ComplaintTimeline({
  items = [],
  loading = false,
  isAnonymous = false,
  complaintStudentId = null,
  viewerRole = 'student',
}) {
  const { t } = useLanguage();
  if (loading) {
    return (
      <div style={{ padding: '10px 0', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
        Loading timeline...
      </div>
    );
  }

  if (!items.length) {
    return (
      <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'var(--bg-muted)', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
        No timeline events recorded yet.
      </div>
    );
  }

  return (
    <div className="timeline">
      {items.map((entry) => {
        const shouldMaskStudent =
          isAnonymous &&
          viewerRole !== 'principal' &&
          (entry.changed_by === complaintStudentId || entry.changer?.role === 'student');

        return (
          <div key={entry.id} className="timeline-item">
            <div className="timeline-dot" />
            <div
              style={{
                padding: '8px 12px',
                borderRadius: '10px',
                background: 'var(--bg-muted)',
                border: '1px solid var(--border-color)',
              }}
            >
              {/* Top line: Status Badge + Remarks inline on left, Date & Time on right */}
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flex: '1 1 260px', minWidth: 0 }}>
                  <StatusBadge status={entry.status} />
                  {entry.remarks && (
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-primary)', lineHeight: 1.35 }}>
                      {entry.remarks}
                    </span>
                  )}
                </div>
                <span
                  style={{
                    fontSize: '0.72rem',
                    color: 'var(--text-muted)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  <Clock size={11} />
                  {formatDateTime(entry.created_at)}
                </span>
              </div>

              {/* Sub-line: Updated by */}
              {(shouldMaskStudent || entry.changer?.full_name) && (
                <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                  {t('label.updatedBy')}:{' '}
                  {shouldMaskStudent ? (
                    <strong>Anonymous Student</strong>
                  ) : (
                    <>
                      <strong>{entry.changer.full_name}</strong> ({entry.changer.role})
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
