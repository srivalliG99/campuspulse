import React from 'react';
import { Image as ImageIcon, Video, ExternalLink, Clock } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

function MediaTile({ item, height = '144px' }) {
  return (
    <div
      style={{
        borderRadius: '8px',
        overflow: 'hidden',
        border: '1px solid var(--border-color)',
        background: '#0F172A',
        position: 'relative',
      }}
    >
      {item.media_type === 'video' ? (
        <video
          src={item.file_url}
          controls
          style={{ width: '100%', height, objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <a href={item.file_url} target="_blank" rel="noreferrer" title="Open full image">
          <img
            src={item.file_url}
            alt="Complaint media"
            style={{ width: '100%', height, objectFit: 'cover', display: 'block' }}
          />
        </a>
      )}
      <a
        href={item.file_url}
        target="_blank"
        rel="noreferrer"
        style={{
          position: 'absolute',
          top: '6px',
          right: '6px',
          width: '26px',
          height: '26px',
          borderRadius: '6px',
          background: 'rgba(15, 23, 42, 0.78)',
          color: '#FFFFFF',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          textDecoration: 'none',
        }}
        title="Open full preview in new tab"
      >
        {item.media_type === 'video' ? <Video size={13} /> : <ExternalLink size={13} />}
      </a>
    </div>
  );
}

function StageHeader({ label, count }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        fontSize: '0.78rem',
        fontWeight: 700,
        color: 'var(--text-secondary)',
      }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
        <ImageIcon size={14} style={{ flexShrink: 0, color: 'var(--primary)' }} />
        <span>{label}</span>
      </span>
      {count > 0 && (
        <span
          className="badge"
          style={{
            background: 'var(--primary-soft)',
            color: 'var(--primary)',
            fontSize: '0.68rem',
            padding: '1px 7px',
          }}
        >
          {count}
        </span>
      )}
    </div>
  );
}

function PendingPlaceholder({ height = '144px', label = 'Pending' }) {
  return (
    <div
      style={{
        height,
        borderRadius: '8px',
        border: '1px dashed var(--border-color)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '5px',
        color: 'var(--text-muted)',
        fontSize: '0.76rem',
        fontWeight: 600,
      }}
    >
      <Clock size={16} style={{ opacity: 0.65 }} />
      <span>{label}</span>
    </div>
  );
}

export function EvidenceGrid({ mediaList = [] }) {
  const { t } = useLanguage();
  const studentItems = mediaList.filter((m) => m.stage === 'student_evidence');
  const beforeItems = mediaList.filter((m) => m.stage === 'worker_before');
  const afterItems = mediaList.filter((m) => m.stage === 'worker_after');

  const workerStages = [
    { key: 'worker_before', label: t('label.workerBeforeProof'), items: beforeItems },
    { key: 'worker_after', label: t('label.workerAfterProof'), items: afterItems },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
      {/* Row 1 — Full-Width Roomy Student Evidence Grid */}
      <div
        style={{
          padding: '12px',
          borderRadius: '12px',
          background: 'var(--bg-muted)',
          border: '1px solid var(--border-color)',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <StageHeader label={t('label.studentEvidence')} count={studentItems.length} />
        {studentItems.length === 0 ? (
          <PendingPlaceholder height="104px" label={t('label.pending')} />
        ) : (
          <div className="evidence-student-grid">
            {studentItems.map((item) => (
              <MediaTile key={item.id || item.file_url} item={item} height="144px" />
            ))}
          </div>
        )}
      </div>

      {/* Row 2 — Roomy 2-Column Worker Before & After Proof */}
      <div className="evidence-worker-row">
        {workerStages.map((stage) => (
          <div
            key={stage.key}
            style={{
              padding: '12px',
              borderRadius: '12px',
              background: 'var(--bg-muted)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              minWidth: 0,
            }}
          >
            <StageHeader label={stage.label} count={stage.items.length} />
            {stage.items.length === 0 ? (
              <PendingPlaceholder height="144px" label={t('label.pending')} />
            ) : stage.items.length === 1 ? (
              <MediaTile item={stage.items[0]} height="144px" />
            ) : (
              <div className="evidence-worker-subgrid">
                {stage.items.map((item) => (
                  <MediaTile key={item.id || item.file_url} item={item} height="144px" />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function MediaGallery({ mediaList = [], stage, title }) {
  const filtered = stage ? mediaList.filter((m) => m.stage === stage) : mediaList;
  if (!filtered.length) return null;

  return (
    <div style={{ marginTop: '12px' }}>
      {title && (
        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <ImageIcon size={14} />
          <span>{title} ({filtered.length})</span>
        </div>
      )}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
          gap: '10px',
        }}
      >
        {filtered.map((item) => (
          <MediaTile key={item.id || item.file_url} item={item} height="144px" />
        ))}
      </div>
    </div>
  );
}
