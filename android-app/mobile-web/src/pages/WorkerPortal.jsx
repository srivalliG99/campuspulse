import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  LayoutDashboard,
  Wrench,
  History,
  Calendar,
  Bell,
  UserCircle,
  Palette,
  Image as ImageIcon,
  Settings,
  CheckCircle2,
  Clock,
  Play,
  Eye,
  AlertTriangle,
  MapPin,
  X,
  Loader2,
  Camera,
  MessageSquare,
  MessageSquarePlus,
  ArrowUpDown,
  ThumbsUp,
  BadgeCheck,
  Save,
  Trash2,
  PauseCircle,
  RotateCcw,
} from 'lucide-react';
import { supabase, MEDIA_BUCKET } from '../supabaseClient';
import SidebarLayout from '../components/SidebarLayout';
import StatusBadge from '../components/StatusBadge';
import PriorityBadge from '../components/PriorityBadge';
import { EvidenceGrid } from '../components/MediaGallery';
import MediaCaptureUploader from '../components/MediaCaptureUploader';
import ComplaintTimeline from '../components/ComplaintTimeline';
import ComplaintComments from '../components/ComplaintComments';
import WorkerFeedbackSection from '../components/WorkerFeedbackSection';
import CalendarPage from './CalendarPage';
import NotificationsPage from './NotificationsPage';
import ProfilePage from './ProfilePage';
import AppearancePage from './AppearancePage';
import WallpaperPage from './WallpaperPage';
import SettingsPage from './SettingsPage';
import { formatDateTime, formatShortDate, formatComplaintId, isVideoFile, sanitizeFileName, sortByUrgencyAndLikes } from '../utils/uiHelpers';
import { useNotifications } from '../hooks/useNotifications';
import { useLanguage } from '../context/LanguageContext';
import { useNetwork } from '../context/NetworkContext';
import { useBackHandler } from '../utils/backButton';

const HOLD_QUICK_REASONS = [
  'Wrong department',
  'Waiting for spare parts',
  'Requires specialist vendor',
  'Access unavailable at site',
];

export default function WorkerPortal({ profile, onProfileUpdate, onLogout }) {
  const [activeTab, setActiveTab] = useState('overview');
  const { t } = useLanguage();
  const { requireOnline } = useNetwork();
  const notificationState = useNotifications(profile);

  const [tasks, setTasks] = useState([]);
  const [mediaMap, setMediaMap] = useState({});
  const [commentsMap, setCommentsMap] = useState({});
  const [receivedFeedbackMap, setReceivedFeedbackMap] = useState({});
  const [principalReviewNotes, setPrincipalReviewNotes] = useState([]);
  const [allTaskTimeline, setAllTaskTimeline] = useState([]);
  const [sortByUrgency, setSortByUrgency] = useState(true);
  const [loading, setLoading] = useState(true);

  // Separate Modals state
  const [detailsTask, setDetailsTask] = useState(null);
  const [timelineItems, setTimelineItems] = useState([]);
  const [timelineLoading, setTimelineLoading] = useState(false);

  const [uploadTask, setUploadTask] = useState(null);
  const [beforeFiles, setBeforeFiles] = useState([]);
  const [afterFiles, setAfterFiles] = useState([]);
  const [workRemarks, setWorkRemarks] = useState('');
  const [holdTask, setHoldTask] = useState(null);
  const [holdReason, setHoldReason] = useState('');
  const [holdNotice, setHoldNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [detailsNotice, setDetailsNotice] = useState({ type: '', text: '' });
  const [uploadNotice, setUploadNotice] = useState({ type: '', text: '' });
  const [actionToast, setActionToast] = useState({ type: '', text: '' });

  useBackHandler(Boolean(holdTask) && !busy, () => setHoldTask(null), 32);
  useBackHandler(Boolean(uploadTask) && !busy, () => setUploadTask(null), 31);
  useBackHandler(Boolean(detailsTask), () => setDetailsTask(null), 30);

  const showToast = (type, text) => {
    setActionToast({ type, text });
    setTimeout(() => {
      setActionToast((prev) => (prev.text === text ? { type: '', text: '' } : prev));
    }, 4500);
  };

  const fetchWorkerTasks = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);
    try {
      const [
        { data: tData, error: tErr },
        { data: mData },
        { data: cmData },
        { data: cfData },
        { data: tlData },
      ] = await Promise.all([
        supabase
          .from('complaints')
          .select('*, student:profiles!student_id(id, full_name, student_type, gender)')
          .or(`assigned_worker_id.eq.${profile.id},status.eq.Pending Approval`)
          .order('created_at', { ascending: false }),
        supabase.from('complaint_media').select('*').order('created_at', { ascending: true }),
        supabase
          .from('complaint_comments')
          .select('*, author:profiles!user_id(full_name, role)')
          .order('created_at', { ascending: true }),
        supabase.from('complaint_feedback').select('*').order('created_at', { ascending: false }),
        supabase
          .from('status_timeline')
          .select('*, changer:profiles!changed_by(full_name, role)')
          .order('created_at', { ascending: false }),
      ]);

      if (tErr) throw tErr;
      const workerDeptLower = (profile.department || '').trim().toLowerCase();
      const strictlyMatched = (tData || []).filter((taskItem) => {
        const matchesDept = (taskItem.category || '').trim().toLowerCase() === workerDeptLower;
        if (!matchesDept) return false;
        return taskItem.status === 'Pending Approval' || taskItem.assigned_worker_id === profile.id;
      });
      setTasks(strictlyMatched);
      const matchedIdSet = new Set(strictlyMatched.map((taskItem) => taskItem.id));

      const mMap = {};
      (mData || []).forEach((m) => {
        if (!mMap[m.complaint_id]) mMap[m.complaint_id] = [];
        mMap[m.complaint_id].push(m);
      });
      setMediaMap(mMap);

      const cMap = {};
      (cmData || []).forEach((cm) => {
        if (!cMap[cm.complaint_id]) cMap[cm.complaint_id] = [];
        cMap[cm.complaint_id].push(cm);
      });
      setCommentsMap(cMap);

      const rfMap = {};
      (cfData || []).forEach((cf) => {
        if (matchedIdSet.has(cf.complaint_id) && !rfMap[cf.complaint_id]) {
          rfMap[cf.complaint_id] = cf;
        }
      });
      setReceivedFeedbackMap(rfMap);

      const matchedTimeline = (tlData || []).filter((item) => matchedIdSet.has(item.complaint_id));
      setAllTaskTimeline(matchedTimeline);
      setPrincipalReviewNotes(
        matchedTimeline.filter(
          (item) =>
            ['Resolved', 'In Progress'].includes(item.status) &&
            item.changer?.role === 'principal'
        )
      );
    } catch (err) {
      console.error('Error loading worker tasks:', err);
    } finally {
      setLoading(false);
    }
  }, [profile?.id, profile?.department]);

  useEffect(() => {
    fetchWorkerTasks();

    const channel = supabase
      .channel(`worker-tasks-${profile?.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'complaints' }, () => {
        fetchWorkerTasks();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'complaint_media' }, () => {
        fetchWorkerTasks();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'complaint_comments' }, () => {
        fetchWorkerTasks();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'complaint_feedback' }, () => {
        fetchWorkerTasks();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchWorkerTasks, profile?.id]);

  const departmentTasks = useMemo(() => {
    const workerDeptLower = (profile?.department || '').trim().toLowerCase();
    return tasks.filter((taskItem) => {
      const matchesDept = (taskItem.category || '').trim().toLowerCase() === workerDeptLower;
      if (!matchesDept) return false;
      return taskItem.status === 'Pending Approval' || taskItem.assigned_worker_id === profile?.id;
    });
  }, [tasks, profile?.id, profile?.department]);

  const activeTasks = useMemo(() => {
    const base = departmentTasks.filter((taskItem) => taskItem.status !== 'Resolved' && taskItem.status !== 'Rejected');
    return sortByUrgency ? [...base].sort(sortByUrgencyAndLikes) : base;
  }, [departmentTasks, sortByUrgency]);

  const completedTasks = useMemo(
    () => departmentTasks.filter((taskItem) => taskItem.status === 'Resolved'),
    [departmentTasks]
  );

  const stats = useMemo(() => {
    const total = departmentTasks.length;
    const assigned = departmentTasks.filter((taskItem) => taskItem.status === 'Assigned' || taskItem.status === 'Reopened').length;
    const inProgress = departmentTasks.filter((taskItem) => taskItem.status === 'In Progress').length;
    const awaitingVerify = departmentTasks.filter((taskItem) => taskItem.status === 'Verification Pending').length;
    const resolved = completedTasks.length;
    return { total, assigned, inProgress, awaitingVerify, resolved };
  }, [departmentTasks, completedTasks.length]);

  const holdRequestMap = useMemo(() => {
    const map = {};
    allTaskTimeline.forEach((ev) => {
      if (map[ev.complaint_id] !== undefined) return;
      if ((ev.remarks || '').startsWith('[HOLD_REQUESTED]')) {
        map[ev.complaint_id] = {
          reason: (ev.remarks || '').replace(/^\[HOLD_REQUESTED\]\s*/i, ''),
          createdAt: ev.created_at,
        };
      } else if (['Assigned', 'Verification Pending', 'Resolved', 'Rejected'].includes(ev.status) && ev.changer?.role === 'principal') {
        map[ev.complaint_id] = null;
      }
    });
    return map;
  }, [allTaskTimeline]);

  const reopenReasonMap = useMemo(() => {
    const map = {};
    allTaskTimeline.forEach((ev) => {
      if (map[ev.complaint_id] !== undefined) return;
      if (ev.status === 'Reopened') {
        map[ev.complaint_id] = ev.remarks || 'Reopened by student.';
      }
    });
    return map;
  }, [allTaskTimeline]);

  const openDetailsModal = async (task) => {
    setUploadTask(null);
    setDetailsTask(task);
    setDetailsNotice({ type: '', text: '' });
    setTimelineLoading(true);
    try {
      const { data } = await supabase
        .from('status_timeline')
        .select('*, changer:profiles!changed_by(full_name, role)')
        .eq('complaint_id', task.id)
        .order('created_at', { ascending: true });
      setTimelineItems(data || []);
    } catch (err) {
      console.error('Failed to load timeline:', err);
      setTimelineItems([]);
    } finally {
      setTimelineLoading(false);
    }
  };

  const openUploadModal = (task) => {
    if (!task || task.status === 'Pending Approval') return;
    setDetailsTask(null);
    setUploadTask(task);
    setBeforeFiles([]);
    setAfterFiles([]);
    setWorkRemarks('');
    setUploadNotice({ type: '', text: '' });
  };

  const handleNotificationSelect = (complaintId) => {
    const found = tasks.find((taskItem) => taskItem.id === complaintId);
    if (found) {
      setActiveTab(found.status === 'Resolved' ? 'history' : 'assigned');
      openDetailsModal(found);
    } else {
      setActiveTab('assigned');
    }
  };

  const handleCommentAdded = (complaintId, newComment) => {
    setCommentsMap((prev) => ({
      ...prev,
      [complaintId]: [...(prev[complaintId] || []), newComment],
    }));
  };

  const refreshTimeline = async (taskId) => {
    const { data } = await supabase
      .from('status_timeline')
      .select('*, changer:profiles!changed_by(full_name, role)')
      .eq('complaint_id', taskId)
      .order('created_at', { ascending: true });
    setTimelineItems(data || []);
  };

  const openHoldModal = (task) => {
    if (!task || !['Assigned', 'In Progress', 'Reopened'].includes(task.status)) return;
    setDetailsTask(null);
    setUploadTask(null);
    setHoldTask(task);
    setHoldReason('');
    setHoldNotice('');
  };

  const handleRequestHold = async (e) => {
    e.preventDefault();
    if (!holdTask || busy) return;
    const cleanReason = holdReason.trim();
    if (!cleanReason) {
      setHoldNotice('Please select or enter a short reason before submitting.');
      return;
    }
    if (!requireOnline((msg) => setHoldNotice(msg))) return;

    setBusy(true);
    setHoldNotice('');
    try {
      const workerName = profile?.full_name || 'Maintenance Worker';
      const deptLabel = profile?.department || 'Maintenance';
      const { error } = await supabase.from('status_timeline').insert({
        complaint_id: holdTask.id,
        status: holdTask.status,
        changed_by: profile.id,
        remarks: `[HOLD_REQUESTED] ${workerName} (${deptLabel}): ${cleanReason}`,
      });
      if (error) throw error;

      setHoldTask(null);
      setHoldReason('');
      await fetchWorkerTasks();
      showToast('success', 'Reassignment / Hold request sent to Principal.');
    } catch (err) {
      setHoldNotice(err.message || 'Could not submit reassignment / hold request.');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkInProgress = async (task) => {
    if (busy) return;
    if (!requireOnline((msg) => showToast('error', msg))) return;
    setBusy(true);
    setDetailsNotice({ type: '', text: '' });
    try {
      const { data: updated, error } = await supabase
        .from('complaints')
        .update({ status: 'In Progress' })
        .eq('id', task.id)
        .select('*, student:profiles!student_id(id, full_name, student_type, gender)')
        .single();

      if (error) throw error;

      await supabase.from('status_timeline').insert({
        complaint_id: task.id,
        status: 'In Progress',
        changed_by: profile.id,
        remarks: `Work started by ${profile.full_name} (${profile.department || 'Maintenance'}).`,
      });

      if (detailsTask?.id === task.id) {
        setDetailsTask(updated);
        await refreshTimeline(task.id);
        setDetailsNotice({ type: 'success', text: 'Task marked as In Progress!' });
      }
      await fetchWorkerTasks();
    } catch (err) {
      setDetailsNotice({ type: 'error', text: err.message || 'Could not update task status.' });
    } finally {
      setBusy(false);
    }
  };

  const uploadStageFiles = async (complaintId, files, stage) => {
    for (const file of files) {
      const path = `complaints/${complaintId}/${stage}/${Date.now()}_${sanitizeFileName(file.name)}`;
      const { error: upErr } = await supabase.storage
        .from(MEDIA_BUCKET)
        .upload(path, file, { upsert: true });

      if (upErr) throw upErr;

      const { data: pubData } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path);
      const { error: dbErr } = await supabase.from('complaint_media').insert({
        complaint_id: complaintId,
        uploaded_by: profile.id,
        stage,
        file_url: pubData.publicUrl,
        media_type: isVideoFile(file) ? 'video' : 'image',
      });
      if (dbErr) throw dbErr;
    }
  };

  const handleDeleteSavedProof = async (mediaItem) => {
    if (!mediaItem || busy) return;
    if (!requireOnline((msg) => setUploadNotice({ type: 'error', text: msg }))) return;
    setBusy(true);
    setUploadNotice({ type: '', text: '' });
    try {
      const marker = `/storage/v1/object/public/${MEDIA_BUCKET}/`;
      const idx = (mediaItem.file_url || '').indexOf(marker);
      if (idx !== -1) {
        const storagePath = decodeURIComponent(mediaItem.file_url.slice(idx + marker.length));
        await supabase.storage.from(MEDIA_BUCKET).remove([storagePath]);
      }

      const { error } = await supabase
        .from('complaint_media')
        .delete()
        .eq('id', mediaItem.id);
      if (error) throw error;

      setMediaMap((prev) => ({
        ...prev,
        [mediaItem.complaint_id]: (prev[mediaItem.complaint_id] || []).filter(
          (m) => m.id !== mediaItem.id
        ),
      }));
    } catch (err) {
      setUploadNotice({ type: 'error', text: err.message || 'Could not remove saved media.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBeforeProof = async () => {
    if (!uploadTask || beforeFiles.length === 0 || busy) return;
    if (!requireOnline((msg) => setUploadNotice({ type: 'error', text: msg }))) return;
    setUploadNotice({ type: '', text: '' });
    setBusy(true);
    try {
      await uploadStageFiles(uploadTask.id, beforeFiles, 'worker_before');

      const shouldMoveInProgress =
        uploadTask.status === 'Assigned' || uploadTask.status === 'Reopened';
      const nextStatus = shouldMoveInProgress ? 'In Progress' : uploadTask.status;

      if (shouldMoveInProgress) {
        const { error: upErr } = await supabase
          .from('complaints')
          .update({ status: 'In Progress' })
          .eq('id', uploadTask.id);
        if (upErr) throw upErr;
      }

      await supabase.from('status_timeline').insert({
        complaint_id: uploadTask.id,
        status: nextStatus,
        changed_by: profile.id,
        remarks: `Before-work evidence uploaded by ${profile.full_name || 'Worker'}${
          workRemarks.trim() ? `: ${workRemarks.trim()}` : ''
        }`,
      });

      setBeforeFiles([]);
      setWorkRemarks('');
      await fetchWorkerTasks();
      setUploadTask(null);
      showToast('success', 'Before work proof saved! Upload After work proof once completed.');
    } catch (err) {
      setUploadNotice({ type: 'error', text: err.message || 'Failed to save Before work proof.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitVerification = async (e) => {
    e.preventDefault();
    if (!uploadTask || busy) return;
    if (!requireOnline((msg) => setUploadNotice({ type: 'error', text: msg }))) return;
    setUploadNotice({ type: '', text: '' });

    const existingMedia = mediaMap[uploadTask.id] || [];
    const hasExistingBefore = existingMedia.some((m) => m.stage === 'worker_before');
    const hasExistingAfter = existingMedia.some((m) => m.stage === 'worker_after');

    if (!hasExistingBefore && beforeFiles.length === 0) {
      setUploadNotice({
        type: 'error',
        text: 'Please attach at least one Before Work photo or video.',
      });
      return;
    }

    if (!hasExistingAfter && afterFiles.length === 0) {
      setUploadNotice({
        type: 'error',
        text: 'Please attach at least one After Work photo or video.',
      });
      return;
    }

    setBusy(true);
    try {
      if (beforeFiles.length > 0) {
        await uploadStageFiles(uploadTask.id, beforeFiles, 'worker_before');
      }
      if (afterFiles.length > 0) {
        await uploadStageFiles(uploadTask.id, afterFiles, 'worker_after');
      }

      const { error } = await supabase
        .from('complaints')
        .update({ status: 'Verification Pending' })
        .eq('id', uploadTask.id);

      if (error) throw error;

      await supabase.from('status_timeline').insert({
        complaint_id: uploadTask.id,
        status: 'Verification Pending',
        changed_by: profile.id,
        remarks:
          workRemarks.trim() ||
          'Worker uploaded Before & After proof media. Ready for Principal verification.',
      });

      setBeforeFiles([]);
      setAfterFiles([]);
      setWorkRemarks('');
      await fetchWorkerTasks();
      setUploadTask(null);
      showToast('success', 'Before & After proof submitted for Principal verification!');
    } catch (err) {
      setUploadNotice({ type: 'error', text: err.message || 'Failed to submit proof media.' });
    } finally {
      setBusy(false);
    }
  };

  // Native Mobile Bottom Nav (Exact 5 primary tabs)
  const bottomNavItems = [
    { id: 'overview', label: 'Home', icon: LayoutDashboard },
    {
      id: 'assigned',
      label: 'Tasks',
      icon: Wrench,
      badge: stats.assigned + stats.inProgress,
    },
    { id: 'history', label: 'History', icon: History },
    { id: 'calendar', label: 'Calendar', icon: Calendar },
    { id: 'profile', label: 'Profile', icon: UserCircle },
  ];

  // Top-Right Drawer Items
  const moreNavItems = [
    { id: 'feedback', label: 'Feedback & Ratings', icon: MessageSquarePlus },
    { id: 'notifications', label: t('nav.notifications'), icon: Bell, badge: notificationState.unreadCount },
    { id: 'appearance', label: t('nav.appearance'), icon: Palette },
    { id: 'wallpaper', label: t('nav.wallpaper'), icon: ImageIcon },
    { id: 'settings', label: t('nav.settings'), icon: Settings },
  ];

  const headerTitles = {
    overview: [t('header.worker.overview.title'), t('header.worker.overview.sub')],
    assigned: [t('header.worker.assigned.title'), t('header.worker.assigned.sub')],
    history: [t('header.worker.history.title'), t('header.worker.history.sub')],
    calendar: [t('header.worker.calendar.title'), t('header.worker.calendar.sub')],
    feedback: [t('header.worker.feedback.title'), t('header.worker.feedback.sub')],
    notifications: [t('header.worker.notifications.title'), t('header.worker.notifications.sub')],
    profile: [t('header.worker.profile.title'), t('header.worker.profile.sub')],
    appearance: [t('header.common.appearance.title'), t('header.common.appearance.sub')],
    wallpaper: [t('header.common.wallpaper.title'), t('header.common.wallpaper.sub')],
    settings: [t('header.common.settings.title'), t('header.common.settings.sub')],
  };

  return (
    <SidebarLayout
      profile={profile}
      bottomNavItems={bottomNavItems}
      moreNavItems={moreNavItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onLogout={onLogout}
      onNotificationSelect={handleNotificationSelect}
      notificationState={notificationState}
      headerTitle={headerTitles[activeTab]?.[0]}
      headerSubtitle={headerTitles[activeTab]?.[1]}
      rightHeaderExtra={
        <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
          {profile?.department || 'General Maintenance'}
        </span>
      }
    >
      {actionToast.text && (
        <div
          style={{
            marginBottom: '16px',
            padding: '12px 16px',
            borderRadius: '12px',
            background: actionToast.type === 'error' ? 'var(--accent-rose-soft)' : 'var(--secondary-soft)',
            color: actionToast.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)',
            border: `1px solid color-mix(in srgb, ${actionToast.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)'} 30%, transparent)`,
            fontSize: '0.86rem',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <span>{actionToast.text}</span>
          <button
            type="button"
            onClick={() => setActionToast({ type: '', text: '' })}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', display: 'inline-flex' }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="kpi-grid">
            <div className="glass-card kpi-card">
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>{t('label.readyToStart')}</div>
                <div style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '4px', color: 'var(--accent-rose)' }}>{stats.assigned}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>Assigned or Reopened</div>
              </div>
              <div className="kpi-icon-box" style={{ background: 'var(--accent-rose-soft)', color: 'var(--accent-rose)' }}>
                <AlertTriangle size={20} />
              </div>
            </div>

            <div className="glass-card kpi-card">
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>{t('label.inProgress')}</div>
                <div style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '4px', color: 'var(--accent-indigo)' }}>{stats.inProgress}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>Currently repairing</div>
              </div>
              <div className="kpi-icon-box" style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}>
                <Wrench size={20} />
              </div>
            </div>

            <div className="glass-card kpi-card">
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>{t('label.awaitingVerification')}</div>
                <div style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '4px', color: 'var(--accent-amber)' }}>{stats.awaitingVerify}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>Proof submitted</div>
              </div>
              <div className="kpi-icon-box" style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}>
                <Clock size={20} />
              </div>
            </div>

            <div className="glass-card kpi-card">
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>{t('label.completedTasks')}</div>
                <div style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '4px', color: 'var(--secondary)' }}>{stats.resolved}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>Verified by Principal</div>
              </div>
              <div className="kpi-icon-box" style={{ background: 'var(--secondary-soft)', color: 'var(--secondary)' }}>
                <CheckCircle2 size={20} />
              </div>
            </div>
          </div>

          <div className="glass-card" style={{ padding: '18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', gap: '8px', flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>{t('label.activeWorkQueue')}</h2>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setActiveTab('assigned')}>
                {t('action.openAssignedTasks')}
              </button>
            </div>

            {loading ? (
              <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading tasks...</div>
            ) : activeTasks.length === 0 ? (
              <div style={{ padding: '26px', textAlign: 'center', color: 'var(--text-muted)' }}>
                No pending work orders assigned to you right now.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {activeTasks.slice(0, 5).map((taskItem) => (
                  <div
                    key={taskItem.id}
                    onClick={() => openDetailsModal(taskItem)}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '13px 14px',
                      borderRadius: '12px',
                      background: 'var(--bg-muted)',
                      cursor: 'pointer',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.92rem' }}>{taskItem.title}</span>
                        <PriorityBadge priority={taskItem.priority} upvoteCount={taskItem.upvote_count} />
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        {taskItem.category} · {taskItem.location_type}
                        {taskItem.hostel_gender ? ` (${taskItem.hostel_gender === 'Female' ? 'Girls Hostel' : 'Boys Hostel'})` : ''} · {taskItem.upvote_count || 0} likes · {formatShortDate(taskItem.created_at)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                      {taskItem.status === 'Pending Approval' ? (
                        <span
                          className="badge"
                          style={{
                            background: 'var(--accent-amber-soft)',
                            color: 'var(--accent-amber)',
                            border: '1px solid color-mix(in srgb, var(--accent-amber) 36%, transparent)',
                          }}
                        >
                          <Clock size={11} /> {t('status.awaitingPrincipalApproval')}
                        </span>
                      ) : (
                        <>
                          <span
                            className="badge"
                            style={{
                              background: 'var(--secondary-soft)',
                              color: 'var(--secondary)',
                              border: '1px solid color-mix(in srgb, var(--secondary) 36%, transparent)',
                            }}
                          >
                            <BadgeCheck size={11} /> {t('status.principalApproved')}
                          </span>
                          <StatusBadge status={taskItem.status} />
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ASSIGNED TASKS TAB */}
      {activeTab === 'assigned' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              {activeTasks.length} active {activeTasks.length === 1 ? 'task' : 'tasks'} assigned
            </div>
            <button
              type="button"
              className={`btn btn-sm ${sortByUrgency ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setSortByUrgency((s) => !s)}
            >
              <ArrowUpDown size={14} />
              <span>{t('label.sortUrgencyLikes')} {sortByUrgency ? '(On)' : '(Off)'}</span>
            </button>
          </div>
          {activeTasks.length === 0 ? (
            <div className="glass-card" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
              You have no active assigned tasks.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))', gap: '14px' }}>
              {activeTasks.map((task) => {
                const taskMedia = mediaMap[task.id] || [];
                const mediaCount = taskMedia.length;
                const hasSavedBefore = taskMedia.some((m) => m.stage === 'worker_before');
                const commentCount = (commentsMap[task.id] || []).length;
                const isPendingApproval = task.status === 'Pending Approval';
                const isPrincipalApproved = !isPendingApproval;
                const holdReq = holdRequestMap[task.id];
                const reopenReason = task.status === 'Reopened' ? reopenReasonMap[task.id] : null;
                return (
                  <div
                    key={task.id}
                    className="glass-card glass-card-hover"
                    style={{ padding: '16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                          {isPendingApproval ? (
                            <span
                              className="badge"
                              style={{
                                background: 'var(--accent-amber-soft)',
                                color: 'var(--accent-amber)',
                                border: '1px solid color-mix(in srgb, var(--accent-amber) 36%, transparent)',
                              }}
                            >
                              <Clock size={11} /> {t('status.awaitingPrincipalApproval')}
                            </span>
                          ) : (
                            <>
                              <span
                                className="badge"
                                style={{
                                  background: 'var(--secondary-soft)',
                                  color: 'var(--secondary)',
                                  border: '1px solid color-mix(in srgb, var(--secondary) 36%, transparent)',
                                }}
                              >
                                <BadgeCheck size={11} /> {t('status.principalApproved')}
                              </span>
                              <StatusBadge status={task.status} />
                            </>
                          )}
                          {holdReq && (
                            <span
                              className="badge"
                              style={{
                                background: 'var(--accent-rose-soft)',
                                color: 'var(--accent-rose)',
                                border: '1px solid color-mix(in srgb, var(--accent-rose) 36%, transparent)',
                              }}
                            >
                              <PauseCircle size={11} /> Reassignment / Hold Requested
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{formatShortDate(task.created_at)}</span>
                      </div>

                      <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '6px' }}>{task.title}</h3>
                      <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                        {task.description}
                      </p>

                      {reopenReason && (
                        <div
                          style={{
                            marginTop: '10px',
                            padding: '8px 10px',
                            borderRadius: '8px',
                            background: 'var(--accent-rose-soft)',
                            color: 'var(--accent-rose)',
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '6px',
                          }}
                        >
                          <RotateCcw size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
                          <span>{reopenReason}</span>
                        </div>
                      )}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '12px' }}>
                        <PriorityBadge priority={task.priority} upvoteCount={task.upvote_count} />
                        {isPrincipalApproved && (
                          <span
                            className="badge"
                            style={{
                              background: 'var(--secondary-soft)',
                              color: 'var(--secondary)',
                              border: '1px solid color-mix(in srgb, var(--secondary) 32%, transparent)',
                            }}
                          >
                            <BadgeCheck size={11} /> {t('status.Assigned')} • {task.category} {t('status.specialistMatch')}
                          </span>
                        )}
                        <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                          {task.category}
                        </span>
                        <span className="badge" style={{ background: 'var(--bg-muted)', color: 'var(--text-secondary)' }}>
                          <MapPin size={11} /> {task.location_type}
                          {task.hostel_gender ? ` (${task.hostel_gender === 'Female' ? 'Girls Hostel' : 'Boys Hostel'})` : ''}
                        </span>
                        <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                          <ThumbsUp size={11} /> {task.upvote_count || 0}
                        </span>
                        {mediaCount > 0 && (
                          <span className="badge" style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}>
                            {mediaCount} attachments
                          </span>
                        )}
                        {isPrincipalApproved && hasSavedBefore && (
                          <span
                            className="badge"
                            style={{
                              background: 'var(--secondary-soft)',
                              color: 'var(--secondary)',
                              border: '1px solid color-mix(in srgb, var(--secondary) 36%, transparent)',
                            }}
                          >
                            ✓ {t('label.beforeProofUploaded')}
                          </span>
                        )}
                        <span className="badge" style={{ background: 'var(--secondary-soft)', color: 'var(--secondary)' }}>
                          <MessageSquare size={11} /> {commentCount}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', paddingTop: '12px', borderTop: '1px solid var(--border-color)' }}>
                      {isPrincipalApproved && (task.status === 'Assigned' || task.status === 'Reopened') && (
                        <button
                          type="button"
                          className="btn btn-amber btn-sm"
                          disabled={busy}
                          onClick={() => handleMarkInProgress(task)}
                        >
                          <Play size={14} /> {t('action.startWork')}
                        </button>
                      )}
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => openDetailsModal(task)}>
                        <Eye size={14} /> {t('action.viewDetails')}
                      </button>
                      {isPrincipalApproved && ['Assigned', 'In Progress', 'Reopened'].includes(task.status) && (
                        <>
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => openUploadModal(task)}>
                            <Camera size={14} />{' '}
                            {hasSavedBefore ? t('action.uploadAfterComplete') : t('action.uploadBeforeAfter')}
                          </button>
                          {['Assigned', 'In Progress'].includes(task.status) && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              style={{ color: 'var(--accent-rose)', borderColor: 'color-mix(in srgb, var(--accent-rose) 35%, transparent)' }}
                              onClick={() => openHoldModal(task)}
                            >
                              <PauseCircle size={14} /> Request Reassignment / Hold
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* COMPLETED HISTORY TAB */}
      {activeTab === 'history' && (
        <div>
          {completedTasks.length === 0 ? (
            <div className="glass-card" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
              No completed tasks yet.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))', gap: '14px' }}>
              {completedTasks.map((task) => (
                <div
                  key={task.id}
                  className="glass-card glass-card-hover"
                  style={{ padding: '18px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '12px' }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <StatusBadge status={task.status} />
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{formatShortDate(task.created_at)}</span>
                    </div>
                    <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '6px' }}>{task.title}</h3>
                    <div style={{ marginBottom: '8px' }}>
                      <PriorityBadge priority={task.priority} upvoteCount={task.upvote_count} />
                    </div>
                    <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{task.description}</p>
                  </div>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => openDetailsModal(task)}>
                    <Eye size={14} /> {t('action.viewDetails')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CALENDAR TAB */}
      {activeTab === 'calendar' && (
        <CalendarPage
          profile={profile}
          onViewComplaintDetails={(c) => {
            const found = tasks.find((taskItem) => taskItem.id === c.id) || c;
            setActiveTab(found.status === 'Resolved' ? 'history' : 'assigned');
            openDetailsModal(found);
          }}
        />
      )}

      {/* WORKER FEEDBACK TAB */}
      {activeTab === 'feedback' && (
        <WorkerFeedbackSection
          tasks={departmentTasks}
          completedTasks={completedTasks}
          receivedFeedbackMap={receivedFeedbackMap}
          principalTimelineNotes={principalReviewNotes}
          onOpenTaskDetails={openDetailsModal}
        />
      )}

      {/* NOTIFICATIONS TAB */}
      {activeTab === 'notifications' && (
        <NotificationsPage
          notifications={notificationState.notifications}
          unreadCount={notificationState.unreadCount}
          readCount={notificationState.readCount}
          loading={notificationState.loading}
          onMarkAsRead={notificationState.markAsRead}
          onMarkAllAsRead={notificationState.markAllAsRead}
          onClearReadHistory={notificationState.clearReadHistory}
          onDeleteNotifications={notificationState.deleteNotifications}
          onSelectComplaint={handleNotificationSelect}
        />
      )}

      {/* MY PROFILE TAB */}
      {activeTab === 'profile' && (
        <ProfilePage profile={profile} onProfileUpdate={onProfileUpdate} />
      )}

      {/* APPEARANCE TAB */}
      {activeTab === 'appearance' && <AppearancePage />}

      {/* WALLPAPER TAB */}
      {activeTab === 'wallpaper' && (
        <WallpaperPage profile={profile} onProfileUpdate={onProfileUpdate} />
      )}

      {/* SETTINGS TAB */}
      {activeTab === 'settings' && (
        <SettingsPage profile={profile} onProfileUpdate={onProfileUpdate} onAccountDeleted={onLogout} />
      )}

      {/* TASK & GRIEVANCE DETAILS MODAL */}
      {detailsTask && (
        <div className="modal-backdrop" onClick={() => setDetailsTask(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '14px' }}>
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                  {detailsTask.status === 'Pending Approval' ? (
                    <span
                      className="badge"
                      style={{
                        background: 'var(--accent-amber-soft)',
                        color: 'var(--accent-amber)',
                        border: '1px solid color-mix(in srgb, var(--accent-amber) 36%, transparent)',
                      }}
                    >
                      <Clock size={11} /> {t('status.awaitingPrincipalApproval')}
                    </span>
                  ) : (
                    <>
                      <span
                        className="badge"
                        style={{
                          background: 'var(--secondary-soft)',
                          color: 'var(--secondary)',
                          border: '1px solid color-mix(in srgb, var(--secondary) 36%, transparent)',
                        }}
                      >
                        <BadgeCheck size={11} /> {t('status.principalApproved')}
                      </span>
                      <StatusBadge status={detailsTask.status} />
                    </>
                  )}
                  <span
                    className="badge"
                    style={{
                      background: 'var(--bg-muted)',
                      color: 'var(--text-secondary)',
                      fontFamily: 'monospace',
                      fontSize: '0.72rem',
                    }}
                  >
                    {formatComplaintId(detailsTask.id)}
                  </span>
                  <PriorityBadge priority={detailsTask.priority} upvoteCount={detailsTask.upvote_count} />
                  {holdRequestMap[detailsTask.id] && (
                    <span
                      className="badge"
                      style={{
                        background: 'var(--accent-rose-soft)',
                        color: 'var(--accent-rose)',
                        border: '1px solid color-mix(in srgb, var(--accent-rose) 36%, transparent)',
                      }}
                    >
                      <PauseCircle size={11} /> Reassignment / Hold Requested
                    </span>
                  )}
                  {detailsTask.status !== 'Pending Approval' && (
                    <span
                      className="badge"
                      style={{
                        background: 'var(--secondary-soft)',
                        color: 'var(--secondary)',
                        border: '1px solid color-mix(in srgb, var(--secondary) 32%, transparent)',
                      }}
                    >
                      <BadgeCheck size={11} /> Assigned • {detailsTask.category} Specialist Match
                    </span>
                  )}
                  <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                    {detailsTask.category}
                  </span>
                  <span className="badge" style={{ background: 'var(--bg-muted)', color: 'var(--text-secondary)' }}>
                    {detailsTask.location_type}
                    {detailsTask.hostel_gender
                      ? ` (${detailsTask.hostel_gender === 'Female' ? 'Girls Hostel' : 'Boys Hostel'})`
                      : ''}
                  </span>
                </div>
                <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>{detailsTask.title}</h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {detailsTask.status === 'Pending Approval'
                    ? `Department preview · Reported ${formatDateTime(detailsTask.created_at)}`
                    : `Assigned work order · Reported ${formatDateTime(detailsTask.created_at)}`}
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDetailsTask(null)}>
                <X size={20} />
              </button>
            </div>

            <p style={{ fontSize: '0.9rem', lineHeight: 1.55, marginBottom: '12px' }}>{detailsTask.description}</p>

            <EvidenceGrid mediaList={mediaMap[detailsTask.id]} />

            {detailsTask.status === 'Pending Approval' && (
              <div
                style={{
                  marginTop: '16px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  background: 'var(--accent-amber-soft)',
                  color: 'var(--accent-amber)',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <Clock size={16} style={{ flexShrink: 0 }} />
                <span>
                  Read-only department preview: Awaiting Principal approval before work or proof upload can begin.
                </span>
              </div>
            )}

            {(detailsTask.status === 'Assigned' || detailsTask.status === 'Reopened') && (
              <div
                style={{
                  marginTop: '16px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  background: 'var(--accent-amber-soft)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                  Ready to begin repairs? Move this task to <strong>In Progress</strong>.
                </div>
                <button
                  type="button"
                  className="btn btn-amber btn-sm"
                  disabled={busy}
                  onClick={() => handleMarkInProgress(detailsTask)}
                >
                  {busy ? <Loader2 size={14} className="spin" /> : <Play size={14} />}
                  <span>{t('action.markInProgress')}</span>
                </button>
              </div>
            )}

            {['Assigned', 'In Progress'].includes(detailsTask.status) && (
              <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ color: 'var(--accent-rose)', borderColor: 'color-mix(in srgb, var(--accent-rose) 35%, transparent)' }}
                  onClick={() => openHoldModal(detailsTask)}
                >
                  <PauseCircle size={14} /> Request Reassignment / Hold
                </button>
              </div>
            )}

            {detailsNotice.text && (
              <div
                style={{
                  marginTop: '12px',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  background: detailsNotice.type === 'error' ? 'var(--accent-rose-soft)' : 'var(--secondary-soft)',
                  color: detailsNotice.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                }}
              >
                {detailsNotice.text}
              </div>
            )}

            <div style={{ marginTop: '20px' }}>
              <h3 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '12px' }}>{t('label.statusTimeline')}</h3>
              <ComplaintTimeline
                items={timelineItems}
                loading={timelineLoading}
                isAnonymous={detailsTask.is_anonymous}
                complaintStudentId={detailsTask.student_id}
                viewerRole={profile?.role}
              />
            </div>

            <ComplaintComments
              complaintId={detailsTask.id}
              profile={profile}
              comments={commentsMap[detailsTask.id] || []}
              isAnonymous={detailsTask.is_anonymous}
              complaintStudentId={detailsTask.student_id}
              onCommentAdded={(newCm) => handleCommentAdded(detailsTask.id, newCm)}
            />
          </div>
        </div>
      )}

      {/* FOCUSED UPLOAD BEFORE & AFTER WORK PROOF MODAL */}
      {uploadTask && (() => {
        const uploadExistingMedia = mediaMap[uploadTask.id] || [];
        const savedBeforeList = uploadExistingMedia.filter((m) => m.stage === 'worker_before');
        const savedAfterList = uploadExistingMedia.filter((m) => m.stage === 'worker_after');
        const canSaveBeforeOnly = beforeFiles.length > 0 && afterFiles.length === 0;

        const renderSavedMediaThumbnails = (items, stageLabel) => {
          if (!items.length) return null;
          return (
            <div style={{ marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span className="badge" style={{ background: 'var(--secondary-soft)', color: 'var(--secondary)', fontSize: '0.7rem' }}>
                  ✓ Saved {stageLabel} ({items.length})
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(105px, 1fr))', gap: '8px' }}>
                {items.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      position: 'relative',
                      height: '82px',
                      borderRadius: '10px',
                      overflow: 'hidden',
                      border: '1px solid var(--border-color)',
                      background: '#0F172A',
                    }}
                  >
                    {m.media_type === 'video' ? (
                      <video
                        src={m.file_url}
                        controls
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    ) : (
                      <img
                        src={m.file_url}
                        alt={stageLabel}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteSavedProof(m)}
                      title={`Remove saved ${stageLabel}`}
                      style={{
                        position: 'absolute',
                        top: '4px',
                        right: '4px',
                        width: '22px',
                        height: '22px',
                        borderRadius: '50%',
                        border: 'none',
                        background: 'rgba(15, 23, 42, 0.82)',
                        color: '#FFFFFF',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        };

        return (
          <div className="modal-backdrop" onClick={() => !busy && setUploadTask(null)}>
            <div className="modal-card" style={{ maxWidth: '700px' }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '18px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <span
                      className="badge"
                      style={{
                        background: 'var(--bg-muted)',
                        color: 'var(--text-secondary)',
                        fontFamily: 'monospace',
                        fontSize: '0.72rem',
                      }}
                    >
                      {formatComplaintId(uploadTask.id)}
                    </span>
                    <StatusBadge status={uploadTask.status} />
                  </div>
                  <h2 style={{ fontSize: '1.18rem', fontWeight: 800 }}>
                    {savedBeforeList.length > 0 ? 'Upload After Proof & Complete Work' : 'Upload Before & After Work Proof'}
                  </h2>
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                    {uploadTask.title}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => setUploadTask(null)}
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSubmitVerification} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
                  {/* Before Work Column */}
                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '12px',
                      background: 'var(--bg-muted)',
                      border: savedBeforeList.length > 0
                        ? '1px solid color-mix(in srgb, var(--secondary) 40%, transparent)'
                        : '1px solid var(--border-color)',
                    }}
                  >
                    {renderSavedMediaThumbnails(savedBeforeList, 'Before Proof')}
                    <MediaCaptureUploader
                      files={beforeFiles}
                      onChange={setBeforeFiles}
                      maxFiles={5}
                      label={savedBeforeList.length > 0 ? 'Add / Replace Before Photo' : 'Before Work Photo / Video'}
                      compact
                    />
                  </div>

                  {/* After Work Column */}
                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '12px',
                      background: 'var(--bg-muted)',
                      border: savedBeforeList.length > 0
                        ? '2px solid color-mix(in srgb, var(--primary) 45%, transparent)'
                        : '1px solid var(--border-color)',
                    }}
                  >
                    {renderSavedMediaThumbnails(savedAfterList, 'After Proof')}
                    <MediaCaptureUploader
                      files={afterFiles}
                      onChange={setAfterFiles}
                      maxFiles={5}
                      label="After Work Photo / Video"
                      compact
                    />
                  </div>
                </div>

                <div>
                  <label className="label">{t('label.completionRemarks')}</label>
                  <input
                    type="text"
                    className="input"
                    placeholder="Briefly describe the repair completed..."
                    value={workRemarks}
                    onChange={(e) => setWorkRemarks(e.target.value)}
                  />
                </div>

                {uploadNotice.text && (
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: '10px',
                      background: uploadNotice.type === 'error' ? 'var(--accent-rose-soft)' : 'var(--secondary-soft)',
                      color: uploadNotice.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)',
                      fontSize: '0.84rem',
                      fontWeight: 600,
                    }}
                  >
                    {uploadNotice.text}
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '10px', paddingTop: '4px' }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={busy}
                    onClick={() => setUploadTask(null)}
                  >
                    {t('action.cancel')}
                  </button>

                  {canSaveBeforeOnly && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={handleSaveBeforeProof}
                    >
                      {busy ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
                      <span>{busy ? 'Saving Before Proof...' : t('action.saveBeforeProof')}</span>
                    </button>
                  )}

                  <button type="submit" className="btn btn-secondary" disabled={busy}>
                    {busy ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
                    <span>{busy ? 'Submitting Proof...' : t('action.submitVerification')}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* REQUEST REASSIGNMENT / HOLD MODAL */}
      {holdTask && (
        <div className="modal-backdrop" onClick={() => !busy && setHoldTask(null)}>
          <div className="modal-card" style={{ maxWidth: '480px', padding: '18px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '12px' }}>
              <div>
                <h2 style={{ fontSize: '1.12rem', fontWeight: 800 }}>Request Reassignment / Hold</h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {formatComplaintId(holdTask.id)} · {holdTask.title}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={() => setHoldTask(null)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleRequestHold} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="label">Quick Reasons</label>
                <div className="pill-group">
                  {HOLD_QUICK_REASONS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`pill ${holdReason === preset ? 'active' : ''}`}
                      onClick={() => setHoldReason(preset)}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="label">Reason for Hold / Reassignment *</label>
                <textarea
                  className="textarea"
                  style={{ minHeight: '84px' }}
                  placeholder="Explain why this task needs reassignment or is temporarily on hold..."
                  value={holdReason}
                  onChange={(e) => setHoldReason(e.target.value)}
                  required
                />
              </div>

              {holdNotice && (
                <div
                  style={{
                    padding: '9px 12px',
                    borderRadius: '9px',
                    background: 'var(--accent-rose-soft)',
                    color: 'var(--accent-rose)',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                  }}
                >
                  {holdNotice}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '4px' }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={busy}
                  onClick={() => setHoldTask(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-danger btn-sm" disabled={busy}>
                  {busy ? <Loader2 size={14} className="spin" /> : <PauseCircle size={14} />}
                  <span>{busy ? 'Sending Request...' : 'Send Request to Principal'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </SidebarLayout>
  );
}
