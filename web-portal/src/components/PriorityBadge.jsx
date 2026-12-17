import React from 'react';
import { AlertTriangle, Clock, ArrowDownCircle, Flame } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export const PRIORITY_CONFIG = {
  High: {
    label: 'HIGH PRIORITY',
    shortLabel: 'High',
    description: 'Urgent safety, power, or water disruption',
    bg: 'var(--accent-rose-soft)',
    color: 'var(--accent-rose)',
    border: 'color-mix(in srgb, var(--accent-rose) 35%, transparent)',
    icon: AlertTriangle,
  },
  Medium: {
    label: 'MEDIUM',
    shortLabel: 'Medium',
    description: 'Standard facility or academic issue',
    bg: 'var(--accent-amber-soft)',
    color: 'var(--accent-amber)',
    border: 'color-mix(in srgb, var(--accent-amber) 35%, transparent)',
    icon: Clock,
  },
  Low: {
    label: 'LOW',
    shortLabel: 'Low',
    description: 'Minor upkeep or routine request',
    bg: 'var(--secondary-soft)',
    color: 'var(--secondary)',
    border: 'color-mix(in srgb, var(--secondary) 35%, transparent)',
    icon: ArrowDownCircle,
  },
};

export default function PriorityBadge({ priority = 'Medium', upvoteCount = 0, showFastTrack = true }) {
  const { t } = useLanguage();
  const normalized = PRIORITY_CONFIG[priority] ? priority : 'Medium';
  const cfg = PRIORITY_CONFIG[normalized];
  const Icon = cfg.icon;
  const isFastTracked = showFastTrack && (upvoteCount || 0) >= 5;

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
      <span
        className="badge"
        style={{
          backgroundColor: cfg.bg,
          color: cfg.color,
          border: `1px solid ${cfg.border}`,
        }}
      >
        <Icon size={11} />
        <span>{t(`priority.badge.${normalized}`, cfg.label)}</span>
      </span>

      {isFastTracked && (
        <span
          className="badge"
          style={{
            background: 'linear-gradient(135deg, #E11D48, #F97316)',
            color: '#FFFFFF',
            border: '1px solid rgba(255,255,255,0.2)',
          }}
          title="5+ Likes = Auto Fast-Track High Priority"
        >
          <Flame size={11} />
          <span>{t('priority.fastTracked', 'Fast-Tracked (Community Escalated)')}</span>
        </span>
      )}
    </span>
  );
}
