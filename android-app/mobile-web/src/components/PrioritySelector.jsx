import React from 'react';
import { PRIORITY_CONFIG } from './PriorityBadge';
import { useLanguage } from '../context/LanguageContext';

const PRIORITY_KEYS = ['High', 'Medium', 'Low'];

export default function PrioritySelector({ value = '', onChange, label = 'Priority / Urgency Level' }) {
  const { t } = useLanguage();

  return (
    <div style={{ width: '100%' }}>
      {label && <label className="label">{label}</label>}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: '8px',
          width: '100%',
        }}
      >
        {PRIORITY_KEYS.map((key) => {
          const cfg = PRIORITY_CONFIG[key];
          const Icon = cfg.icon;
          const active = value === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              style={{
                width: '100%',
                minWidth: 0,
                padding: '8px 6px',
                borderRadius: '999px',
                border: active ? `2px solid ${cfg.color}` : '1px solid var(--border-color)',
                background: active ? cfg.bg : 'var(--bg-surface-solid)',
                color: active ? cfg.color : 'var(--text-secondary)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                fontWeight: 700,
                fontSize: '0.8rem',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease',
              }}
            >
              <Icon size={15} style={{ color: cfg.color, flexShrink: 0 }} />
              <span>{t(`priority.${key}`, cfg.shortLabel)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
