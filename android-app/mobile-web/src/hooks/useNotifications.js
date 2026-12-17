import { useEffect, useState, useCallback, useMemo } from 'react';
import { supabase } from '../supabaseClient';

export function useNotifications(profile) {
  const [rawItems, setRawItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const [readIds, setReadIds] = useState(() => {
    try {
      const saved = localStorage.getItem(`campuspulse_read_notifs_${profile?.id}`);
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  const [clearedIds, setClearedIds] = useState(() => {
    try {
      const saved = localStorage.getItem(`campuspulse_cleared_notifs_${profile?.id}`);
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  // Reload per-user read/cleared sets if profile changes
  useEffect(() => {
    if (!profile?.id) return;
    try {
      const r = localStorage.getItem(`campuspulse_read_notifs_${profile.id}`);
      setReadIds(r ? new Set(JSON.parse(r)) : new Set());
    } catch {
      setReadIds(new Set());
    }
    try {
      const c = localStorage.getItem(`campuspulse_cleared_notifs_${profile.id}`);
      setClearedIds(c ? new Set(JSON.parse(c)) : new Set());
    } catch {
      setClearedIds(new Set());
    }
  }, [profile?.id]);

  const persistReadIds = useCallback(
    (nextSet) => {
      setReadIds(nextSet);
      if (!profile?.id) return;
      try {
        localStorage.setItem(
          `campuspulse_read_notifs_${profile.id}`,
          JSON.stringify(Array.from(nextSet).slice(-250))
        );
      } catch {
        // ignore storage quota errors
      }
    },
    [profile?.id]
  );

  const persistClearedIds = useCallback(
    (nextSet) => {
      setClearedIds(nextSet);
      if (!profile?.id) return;
      try {
        localStorage.setItem(
          `campuspulse_cleared_notifs_${profile.id}`,
          JSON.stringify(Array.from(nextSet).slice(-250))
        );
      } catch {
        // ignore storage quota errors
      }
    },
    [profile?.id]
  );

  const fetchNotifications = useCallback(async () => {
    if (!profile?.id) return;
    try {
      const [{ data: tlData }, { data: cmData }] = await Promise.all([
        supabase
          .from('status_timeline')
          .select(
            'id, complaint_id, status, remarks, changed_by, created_at, complaint:complaints!complaint_id(id, title, student_id, assigned_worker_id, is_anonymous), changer:profiles!changed_by(full_name, role)'
          )
          .order('created_at', { ascending: false })
          .limit(40),
        supabase
          .from('complaint_comments')
          .select(
            'id, complaint_id, user_id, comment_text, created_at, complaint:complaints!complaint_id(id, title, student_id, assigned_worker_id, is_anonymous), author:profiles!user_id(full_name, role)'
          )
          .order('created_at', { ascending: false })
          .limit(40),
      ]);

      const items = [];

      (tlData || []).forEach((t) => {
        if (!t.complaint || t.changed_by === profile.id) return;

        let relevant = false;
        if (profile.role === 'student' && t.complaint.student_id === profile.id) relevant = true;
        if (profile.role === 'principal') relevant = true;
        if (profile.role === 'worker' && t.complaint.assigned_worker_id === profile.id) relevant = true;
        if (!relevant) return;

        const maskTimelineChanger =
          t.complaint.is_anonymous &&
          profile.role !== 'principal' &&
          (t.changed_by === t.complaint.student_id || t.changer?.role === 'student');

        const changerLabel = maskTimelineChanger
          ? 'Anonymous Student'
          : t.changer?.full_name;

        const isHoldRequest = (t.remarks || '').startsWith('[HOLD_REQUESTED]');
        const cleanRemarks = isHoldRequest
          ? (t.remarks || '').replace(/^\[HOLD_REQUESTED\]\s*/i, '')
          : t.remarks || '';

        const kind =
          isHoldRequest || t.status === 'Reopened'
            ? 'escalation'
            : t.status === 'Assigned'
              ? 'assignment'
              : 'status';

        items.push({
          id: `tl_${t.id}`,
          kind,
          status: t.status,
          complaintId: t.complaint_id,
          title: t.complaint.title,
          subtitle: isHoldRequest
            ? `Reassignment / Hold Requested${changerLabel ? ` by ${changerLabel}` : ''}`
            : `Status changed to ${t.status}${changerLabel ? ` by ${changerLabel}` : ''}`,
          detail: cleanRemarks,
          createdAt: t.created_at,
        });
      });

      (cmData || []).forEach((c) => {
        if (!c.complaint || c.user_id === profile.id) return;

        let relevant = false;
        if (profile.role === 'student' && c.complaint.student_id === profile.id) relevant = true;
        if (profile.role === 'principal') relevant = true;
        if (profile.role === 'worker' && c.complaint.assigned_worker_id === profile.id) relevant = true;
        if (!relevant) return;

        const maskCommentAuthor =
          c.complaint.is_anonymous &&
          profile.role !== 'principal' &&
          c.user_id === c.complaint.student_id;

        items.push({
          id: `cm_${c.id}`,
          kind: 'comment',
          complaintId: c.complaint_id,
          title: c.complaint.title,
          subtitle: `${maskCommentAuthor ? 'Anonymous Student' : c.author?.full_name || 'Someone'} commented`,
          detail: c.comment_text,
          createdAt: c.created_at,
        });
      });

      items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      setRawItems(items.slice(0, 50));
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
    } finally {
      setLoading(false);
    }
  }, [profile?.id, profile?.role]);

  useEffect(() => {
    fetchNotifications();

    const channel = supabase
      .channel(`notifications-${profile?.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'status_timeline' }, () => {
        fetchNotifications();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'complaint_comments' }, () => {
        fetchNotifications();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchNotifications, profile?.id]);

  const notifications = useMemo(
    () =>
      rawItems
        .filter((n) => !clearedIds.has(n.id))
        .map((n) => ({
          ...n,
          isRead: readIds.has(n.id),
        })),
    [rawItems, readIds, clearedIds]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const readCount = useMemo(
    () => notifications.filter((n) => n.isRead).length,
    [notifications]
  );

  const markAsRead = useCallback(
    (id) => {
      if (!id) return;
      const next = new Set(readIds);
      next.add(id);
      persistReadIds(next);
    },
    [readIds, persistReadIds]
  );

  const markAllAsRead = useCallback(() => {
    const next = new Set(readIds);
    notifications.forEach((n) => next.add(n.id));
    persistReadIds(next);
  }, [notifications, readIds, persistReadIds]);

  const clearReadHistory = useCallback(() => {
    const nextCleared = new Set(clearedIds);
    notifications.forEach((n) => {
      if (n.isRead) nextCleared.add(n.id);
    });
    persistClearedIds(nextCleared);
  }, [notifications, clearedIds, persistClearedIds]);

  const deleteNotifications = useCallback(
    (ids) => {
      if (!ids) return;
      const list = Array.isArray(ids) ? ids : Array.from(ids);
      if (list.length === 0) return;
      const nextCleared = new Set(clearedIds);
      list.forEach((id) => {
        if (id) nextCleared.add(id);
      });
      persistClearedIds(nextCleared);
    },
    [clearedIds, persistClearedIds]
  );

  return {
    notifications,
    unreadCount,
    readCount,
    loading,
    markAsRead,
    markAllAsRead,
    clearReadHistory,
    deleteNotifications,
    refreshNotifications: fetchNotifications,
  };
}
