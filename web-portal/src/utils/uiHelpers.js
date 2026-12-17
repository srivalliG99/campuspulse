export function getInitials(name) {
  if (!name) return 'CP';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getStatusStyle(status) {
  switch (status) {
    case 'Resolved':
      return {
        bg: 'var(--secondary-soft)',
        color: 'var(--secondary)',
        border: 'color-mix(in srgb, var(--secondary) 32%, transparent)',
      };
    case 'Pending Approval':
    case 'Verification Pending':
      return {
        bg: 'var(--accent-amber-soft)',
        color: 'var(--accent-amber)',
        border: 'color-mix(in srgb, var(--accent-amber) 32%, transparent)',
      };
    case 'Reopened':
    case 'Rejected':
      return {
        bg: 'var(--accent-rose-soft)',
        color: 'var(--accent-rose)',
        border: 'color-mix(in srgb, var(--accent-rose) 32%, transparent)',
      };
    case 'Assigned':
    case 'Approved':
      return {
        bg: 'var(--primary-soft)',
        color: 'var(--primary)',
        border: 'color-mix(in srgb, var(--primary) 32%, transparent)',
      };
    case 'In Progress':
      return {
        bg: 'var(--accent-indigo-soft)',
        color: 'var(--accent-indigo)',
        border: 'color-mix(in srgb, var(--accent-indigo) 32%, transparent)',
      };
    default:
      return {
        bg: 'var(--bg-muted)',
        color: 'var(--text-secondary)',
        border: 'var(--border-color)',
      };
  }
}

export function getRoleBadgeInfo(profile) {
  if (!profile) return { label: 'USER', bg: 'rgba(255,255,255,0.2)', color: '#FFF' };
  if (profile.role === 'principal') {
    return { label: 'PRINCIPAL', bg: '#CA8A04', color: '#FFFFFF' };
  }
  if (profile.role === 'worker') {
    return {
      label: profile.department ? `WORKER · ${profile.department.toUpperCase()}` : 'WORKER',
      bg: '#06B6D4',
      color: '#0F172A',
    };
  }
  if (profile.student_type === 'hosteller') {
    return { label: 'STUDENT - HOSTELLER', bg: '#10B981', color: '#FFFFFF' };
  }
  return { label: 'STUDENT - DAY SCHOLAR', bg: '#6366F1', color: '#FFFFFF' };
}

export function isVideoFile(file) {
  return file?.type?.startsWith('video/');
}

export function sanitizeFileName(name = 'file') {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function formatComplaintId(id) {
  if (!id) return '#CP-00000000';
  return `#CP-${String(id).slice(0, 8).toUpperCase()}`;
}

const PRIORITY_WEIGHT = {
  High: 3,
  Medium: 2,
  Low: 1,
};

export function sortByUrgencyAndLikes(a, b) {
  const aUpvotes = a?.upvote_count || 0;
  const bUpvotes = b?.upvote_count || 0;

  // 5+ Likes auto-escalates complaint urgency to High + community fast-track boost
  const aWeight = aUpvotes >= 5 ? 4 : PRIORITY_WEIGHT[a?.priority] || 2;
  const bWeight = bUpvotes >= 5 ? 4 : PRIORITY_WEIGHT[b?.priority] || 2;

  if (bWeight !== aWeight) return bWeight - aWeight;
  if (bUpvotes !== aUpvotes) return bUpvotes - aUpvotes;
  return new Date(b?.created_at || 0) - new Date(a?.created_at || 0);
}

export function validateBatchAndGraduationYear(batchVal, gradYearVal) {
  const b = String(batchVal || '').trim();
  const g = String(gradYearVal || '').trim();
  const yearPattern = /^\d{4}$/;

  if (!yearPattern.test(b) || !yearPattern.test(g)) {
    return 'Batch must be the 4-digit joining year, and Graduation Year must be after the joining year.';
  }

  const batchNum = Number(b);
  const gradNum = Number(g);

  if (batchNum < 2000 || batchNum > 2099 || gradNum < 2000 || gradNum > 2099 || gradNum <= batchNum) {
    return 'Batch must be the 4-digit joining year, and Graduation Year must be after the joining year.';
  }

  return null;
}
