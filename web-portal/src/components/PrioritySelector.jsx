import React from 'react';
import { PRIORITY_CONFIG } from './PriorityBadge';
import { useLanguage } from '../context/LanguageContext';

const PRIORITY_KEYS = ['High', 'Medium', 'Low'];

export default function PrioritySelector({ value = 'Medium', onChange, label = 'Priority / Urgency Level' }) {
  const { t } = useLanguage();

  return (
    <div>
      {label && <label className="label">{label}</label>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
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
                padding: '9px 18px',
                borderRadius: '999px',
                border: active ? `2px solid ${cfg.color}` : '1px solid var(--border-color)',
                background: active ? cfg.bg : 'var(--bg-surface-solid)',
                color: active ? cfg.color : 'var(--text-secondary)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                fontWeight: 700,
                fontSize: '0.86rem',
                transition: 'all 0.15s ease',
              }}
            >
              <Icon size={16} style={{ color: cfg.color }} />
              <span>{t(`priority.${key}`, cfg.shortLabel)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
