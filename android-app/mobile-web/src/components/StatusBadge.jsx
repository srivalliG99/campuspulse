import React from 'react';
import {
  Clock,
  CheckCircle2,
  UserCheck,
  Wrench,
  Eye,
  RotateCcw,
  XCircle,
  ShieldCheck,
} from 'lucide-react';
import { getStatusStyle } from '../utils/uiHelpers';
import { useLanguage } from '../context/LanguageContext';

const STATUS_ICONS = {
  'Pending Approval': Clock,
  Approved: ShieldCheck,
  Assigned: UserCheck,
  'In Progress': Wrench,
  'Verification Pending': Eye,
  Resolved: CheckCircle2,
  Reopened: RotateCcw,
  Rejected: XCircle,
};

export default function StatusBadge({ status }) {
  const { t } = useLanguage();
  const style = getStatusStyle(status);
  const Icon = STATUS_ICONS[status] || Clock;

  return (
    <span
      className="badge"
      style={{
        backgroundColor: style.bg,
        color: style.color,
        border: `1px solid ${style.border}`,
      }}
    >
      <Icon size={12} />
      <span>{t(`status.${status}`, status)}</span>
    </span>
  );
}
