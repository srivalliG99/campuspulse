import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  BarChart3,
  Calendar,
  Bell,
  UserCircle,
  Palette,
  Image as ImageIcon,
  Settings,
  CheckCircle2,
  Eye,
  AlertTriangle,
  UserCheck,
  XCircle,
  Search,
  MapPin,
  X,
  Loader2,
  Star,
  RotateCcw,
  MessageSquare,
  MessageSquarePlus,
  ArrowUpDown,
  ThumbsUp,
  Sparkles,
  AlertCircle,
  Wrench,
  Globe,
  Download,
  PauseCircle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { supabase } from '../supabaseClient';
import SidebarLayout from '../components/SidebarLayout';
import StatusBadge from '../components/StatusBadge';
import PriorityBadge from '../components/PriorityBadge';
import { EvidenceGrid } from '../components/MediaGallery';
import ComplaintTimeline from '../components/ComplaintTimeline';
import ComplaintComments from '../components/ComplaintComments';
import ConfirmModal from '../components/ConfirmModal';
import CalendarPage from './CalendarPage';
import NotificationsPage from './NotificationsPage';
import ProfilePage from './ProfilePage';
import AppearancePage from './AppearancePage';
import WallpaperPage from './WallpaperPage';
import SettingsPage from './SettingsPage';
import { CATEGORIES } from '../utils/categorizer';
import { formatDateTime, formatShortDate, formatComplaintId, sortByUrgencyAndLikes } from '../utils/uiHelpers';
import { useNotifications } from '../hooks/useNotifications';
import { useLanguage } from '../context/LanguageContext';
import { useNetwork } from '../context/NetworkContext';
import { useBackHandler } from '../utils/backButton';

function csvCell(val) {
  const str = String(val ?? '').replace(/\r?\n|\r/g, ' ');
  return `"${str.replace(/"/g, '""')}"`;
}

const CHART_COLORS = ['#1E3A8A', '#059669', '#D97706', '#E11D48', '#8B5CF6', '#06B6D4', '#F97316'];

const ACTIVE_WORKLOAD_STATUSES = new Set([
  'Assigned',
  'In Progress',
  'Reopened',
  'Verification Pending',
]);

function getMatchedWorkersForComplaint(category, workers, workloadMap) {
  const catLower = (category || '').trim().toLowerCase();
  const isAcademicFallback = catLower === 'academic & faculty';

  const sortByLoad = (list) =>
    [...list].sort((a, b) => {
      const diff = (workloadMap[a.id] || 0) - (workloadMap[b.id] || 0);
      if (diff !== 0) return diff;
      return (a.full_name || '').localeCompare(b.full_name || '');
    });

  const exactSpecialists = sortByLoad(
    workers.filter((w) => (w.department || '').trim().toLowerCase() === catLower)
  );
  const generalSpecialists = sortByLoad(
    workers.filter((w) => (w.department || '').trim().toLowerCase() === 'general maintenance')
  );

  let recommended = [];
  let hasExactSpecialist = false;
  let recommendedGroupLabel = `Recommended Specialists (${category})`;

  if (isAcademicFallback) {
    recommended = generalSpecialists;
    hasExactSpecialist = generalSpecialists.length > 0;
    recommendedGroupLabel = 'Recommended Specialists (General Maintenance)';
  } else if (exactSpecialists.length > 0) {
    recommended = exactSpecialists;
    hasExactSpecialist = true;
  } else {
    recommended = generalSpecialists;
    hasExactSpecialist = false;
    recommendedGroupLabel = 'Fallback Specialists (General Maintenance)';
  }

  const recIds = new Set(recommended.map((w) => w.id));
  const others = sortByLoad(workers.filter((w) => !recIds.has(w.id)));
  const bestMatch = recommended[0] || others[0] || null;

  return {
    exactSpecialists,
    recommended,
    others,
    hasExactSpecialist,
    recommendedGroupLabel,
    bestMatch,
  };
}

export default function PrincipalPortal({ profile, onProfileUpdate, onLogout }) {
  const [activeTab, setActiveTab] = useState('overview');
  const { t } = useLanguage();
  const { requireOnline } = useNetwork();
  const notificationState = useNotifications(profile);

  const [complaints, setComplaints] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [mediaMap, setMediaMap] = useState({});
  const [feedbackMap, setFeedbackMap] = useState({});
  const [commentsMap, setCommentsMap] = useState({});
  const [portalFeedbackList, setPortalFeedbackList] = useState([]);
  const [allTimeline, setAllTimeline] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dashboardToast, setDashboardToast] = useState({ type: '', text: '' });

  // Filters
  const [statusFilter, setStatusFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortByUrgency, setSortByUrgency] = useState(true);

  // Feed filters (for Principal Feed tab)
  const [feedSearch, setFeedSearch] = useState('');
  const [feedCategoryFilter, setFeedCategoryFilter] = useState('All');

  // Inspector Modal
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [timelineItems, setTimelineItems] = useState([]);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [selectedWorkerId, setSelectedWorkerId] = useState('');
  const [actionRemarks, setActionRemarks] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [quickAssignId, setQuickAssignId] = useState('');
  const [modalMessage, setModalMessage] = useState({ type: '', text: '' });
  const [confirmRejectOpen, setConfirmRejectOpen] = useState(false);

  useBackHandler(Boolean(selectedComplaint) && !confirmRejectOpen, () => setSelectedComplaint(null), 30);

  const showDashboardToast = (type, text) => {
    setDashboardToast({ type, text });
    setTimeout(() => {
      setDashboardToast((prev) => (prev.text === text ? { type: '', text: '' } : prev));
    }, 3500);
  };

  const fetchPrincipalData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        { data: cData, error: cErr },
        { data: wData },
        { data: mData },
        { data: fData },
        { data: cmData },
        { data: pfData },
        { data: tlData },
      ] = await Promise.all([
        supabase
          .from('complaints')
          .select(
            '*, student:profiles!student_id(id, full_name, email, register_number, student_type, gender), worker:profiles!assigned_worker_id(id, full_name, department, email)'
          )
          .order('created_at', { ascending: false }),
        supabase
          .from('profiles')
          .select('id, full_name, department, email')
          .eq('role', 'worker')
          .order('full_name', { ascending: true }),
        supabase.from('complaint_media').select('*').order('created_at', { ascending: true }),
        supabase.from('complaint_feedback').select('*').order('created_at', { ascending: false }),
        supabase
          .from('complaint_comments')
          .select('*, author:profiles!user_id(full_name, role)')
          .order('created_at', { ascending: true }),
        supabase
          .from('portal_feedback')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('status_timeline')
          .select('complaint_id, status, remarks, created_at, changed_by, changer:profiles!changed_by(full_name, role)')
          .order('created_at', { ascending: false }),
      ]);

      if (cErr) throw cErr;
      setComplaints(cData || []);
      setWorkers(wData || []);
      setPortalFeedbackList(pfData || []);
      setAllTimeline(tlData || []);

      const mMap = {};
      (mData || []).forEach((m) => {
        if (!mMap[m.complaint_id]) mMap[m.complaint_id] = [];
        mMap[m.complaint_id].push(m);
      });
      setMediaMap(mMap);

      const fMap = {};
      (fData || []).forEach((f) => {
        if (!fMap[f.complaint_id]) fMap[f.complaint_id] = f;
      });
      setFeedbackMap(fMap);

      const cMap = {};
      (cmData || []).forEach((cm) => {
        if (!cMap[cm.complaint_id]) cMap[cm.complaint_id] = [];
        cMap[cm.complaint_id].push(cm);
      });
      setCommentsMap(cMap);
    } catch (err) {
      console.error('Error loading Principal portal data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPrincipalData();

    const channel = supabase
      .channel('principal-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'complaints' }, () => {
        fetchPrincipalData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'complaint_media' }, () => {
        fetchPrincipalData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'complaint_comments' }, () => {
        fetchPrincipalData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'portal_feedback' }, () => {
        fetchPrincipalData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchPrincipalData]);

  const stats = useMemo(() => {
    const total = complaints.length;
    const pendingApproval = complaints.filter((c) => c.status === 'Pending Approval' || c.status === 'Reopened').length;
    const verificationPending = complaints.filter((c) => c.status === 'Verification Pending').length;
    const resolved = complaints.filter((c) => c.status === 'Resolved').length;
    const pending = complaints.filter((c) =>
      ['Pending Approval', 'Approved', 'Assigned', 'Verification Pending'].includes(c.status)
    ).length;
    const inProgress = complaints.filter((c) => c.status === 'In Progress').length;
    const reopened = complaints.filter((c) => c.status === 'Reopened').length;

    const ratings = Object.values(feedbackMap).filter((f) => typeof f.rating === 'number');
    const avgRating =
      ratings.length > 0
        ? (ratings.reduce((sum, f) => sum + f.rating, 0) / ratings.length).toFixed(1)
        : '—';

    return { total, pendingApproval, verificationPending, resolved, pending, inProgress, reopened, avgRating };
  }, [complaints, feedbackMap]);

  const holdRequestMap = useMemo(() => {
    const map = {};
    allTimeline.forEach((ev) => {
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
  }, [allTimeline]);

  const resolvedDateMap = useMemo(() => {
    const map = {};
    allTimeline.forEach((ev) => {
      if (ev.status === 'Resolved' && !map[ev.complaint_id]) {
        map[ev.complaint_id] = ev.created_at;
      }
    });
    return map;
  }, [allTimeline]);

  const handleExportCsv = () => {
    if (complaints.length === 0) {
      showDashboardToast('error', 'No complaints available to export.');
      return;
    }
    const headers = [
      'ID',
      'Title',
      'Category',
      'Priority',
      'Status',
      'Assigned Worker',
      'Created Date',
      'Resolved Date',
    ];
    const rows = complaints.map((c) => [
      formatComplaintId(c.id),
      c.title || '',
      c.category || '',
      c.priority || '',
      c.status || '',
      c.worker?.full_name || 'Unassigned',
      formatDateTime(c.created_at),
      c.status === 'Resolved' && resolvedDateMap[c.id]
        ? formatDateTime(resolvedDateMap[c.id])
        : '—',
    ]);
    const csvContent =
      '\uFEFF' +
      [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.setAttribute('download', `CampusPulse_Grievances_${dateStamp}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showDashboardToast('success', `Exported ${complaints.length} complaints to CSV report.`);
  };

  const workerWorkloadMap = useMemo(() => {
    const map = {};
    complaints.forEach((c) => {
      if (c.assigned_worker_id && ACTIVE_WORKLOAD_STATUSES.has(c.status)) {
        map[c.assigned_worker_id] = (map[c.assigned_worker_id] || 0) + 1;
      }
    });
    return map;
  }, [complaints]);

  const workerFeedbackItems = useMemo(() => {
    const workerById = {};
    workers.forEach((w) => {
      workerById[w.id] = w;
    });
    const complaintById = {};
    complaints.forEach((c) => {
      complaintById[c.id] = c;
    });

    const items = [];
    const seenComplaintIds = new Set();

    portalFeedbackList
      .filter((pf) => !pf.role || pf.role === 'worker')
      .forEach((pf) => {
        const linkedComplaint = pf.complaint_id ? complaintById[pf.complaint_id] || null : null;
        if (linkedComplaint) seenComplaintIds.add(linkedComplaint.id);
        items.push({
          id: pf.id,
          worker: workerById[pf.user_id] || linkedComplaint?.worker || null,
          complaint: linkedComplaint,
          complaintId: pf.complaint_id,
          category: pf.category || 'Worker Feedback',
          rating: pf.rating,
          message: pf.message,
          createdAt: pf.created_at,
        });
      });

    complaints.forEach((c) => {
      if (c.worker_feedback && !seenComplaintIds.has(c.id)) {
        items.push({
          id: `complaint-wf-${c.id}`,
          worker: c.worker || null,
          complaint: c,
          complaintId: c.id,
          category: 'Task Feedback',
          rating: null,
          message: c.worker_feedback,
          createdAt: c.created_at,
        });
      }
    });

    items.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return items;
  }, [portalFeedbackList, workers, complaints]);

  const workerFeedbackByComplaint = useMemo(() => {
    const map = {};
    workerFeedbackItems.forEach((item) => {
      if (!item.complaintId) return;
      if (!map[item.complaintId]) map[item.complaintId] = [];
      map[item.complaintId].push(item);
    });
    return map;
  }, [workerFeedbackItems]);

  const selectedMatchInfo = useMemo(() => {
    if (!selectedComplaint) return null;
    return getMatchedWorkersForComplaint(selectedComplaint.category, workers, workerWorkloadMap);
  }, [selectedComplaint, workers, workerWorkloadMap]);

  const filteredComplaints = useMemo(() => {
    const base = complaints.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (categoryFilter !== 'All' && c.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hit =
          c.title?.toLowerCase().includes(q) ||
          c.description?.toLowerCase().includes(q) ||
          c.student?.full_name?.toLowerCase().includes(q) ||
          c.student?.register_number?.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
    return sortByUrgency ? [...base].sort(sortByUrgencyAndLikes) : base;
  }, [complaints, statusFilter, categoryFilter, searchQuery, sortByUrgency]);

  const feedComplaints = useMemo(() => {
    return complaints.filter((c) => {
      if (feedCategoryFilter !== 'All' && c.category !== feedCategoryFilter) return false;
      if (feedSearch.trim()) {
        const q = feedSearch.toLowerCase();
        const hit =
          c.title?.toLowerCase().includes(q) ||
          c.description?.toLowerCase().includes(q) ||
          c.category?.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [complaints, feedCategoryFilter, feedSearch]);

  const categoryChartData = useMemo(() => {
    const counts = {};
    CATEGORIES.forEach((cat) => {
      counts[cat] = 0;
    });
    complaints.forEach((c) => {
      counts[c.category] = (counts[c.category] || 0) + 1;
    });
    return Object.entries(counts).map(([name, count]) => ({
      name: name.replace(' & ', ' / '),
      count,
    }));
  }, [complaints]);

  const statusChartData = useMemo(() => {
    const counts = {};
    complaints.forEach((c) => {
      counts[c.status] = (counts[c.status] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [complaints]);

  const locationChartData = useMemo(() => {
    const locs = ['Campus', 'Classroom', 'Canteen', 'Hostel'];
    return locs.map((loc) => ({
      name: loc,
      total: complaints.filter((c) => c.location_type === loc).length,
      resolved: complaints.filter((c) => c.location_type === loc && c.status === 'Resolved').length,
    }));
  }, [complaints]);

  const openInspector = async (complaint) => {
    setSelectedComplaint(complaint);
    setModalMessage({ type: '', text: '' });
    setActionRemarks('');
    if (complaint.assigned_worker_id) {
      setSelectedWorkerId(complaint.assigned_worker_id);
    } else {
      const matchInfo = getMatchedWorkersForComplaint(complaint.category, workers, workerWorkloadMap);
      setSelectedWorkerId(matchInfo.bestMatch?.id || '');
    }

    setTimelineLoading(true);
    try {
      const { data } = await supabase
        .from('status_timeline')
        .select('*, changer:profiles!changed_by(full_name, role)')
        .eq('complaint_id', complaint.id)
        .order('created_at', { ascending: true });
      setTimelineItems(data || []);
    } catch (err) {
      console.error('Timeline fetch error:', err);
      setTimelineItems([]);
    } finally {
      setTimelineLoading(false);
    }
  };

  const handleNotificationSelect = (complaintId) => {
    setActiveTab('manage');
    const found = complaints.find((c) => c.id === complaintId);
    if (found) {
      openInspector(found);
    }
  };

  const handleCommentAdded = (complaintId, newComment) => {
    setCommentsMap((prev) => ({
      ...prev,
      [complaintId]: [...(prev[complaintId] || []), newComment],
    }));
  };

  const refreshSelectedTimeline = async (complaintId) => {
    const { data } = await supabase
      .from('status_timeline')
      .select('*, changer:profiles!changed_by(full_name, role)')
      .eq('complaint_id', complaintId)
      .order('created_at', { ascending: true });
    setTimelineItems(data || []);
  };

  const handleApproveAndAssign = async (
    targetComplaint = selectedComplaint,
    workerId = selectedWorkerId,
    isAutoAssign = false
  ) => {
    if (!targetComplaint || actionBusy) return;
    if (!workerId) {
      setModalMessage({ type: 'error', text: 'Please select a registered worker to assign this task.' });
      return;
    }
    if (!requireOnline((msg) => (isAutoAssign ? showDashboardToast('error', msg) : setModalMessage({ type: 'error', text: msg })))) {
      return;
    }

    setActionBusy(true);
    if (isAutoAssign) setQuickAssignId(targetComplaint.id);
    setModalMessage({ type: '', text: '' });
    try {
      const worker = workers.find((w) => w.id === workerId);
      const specLabel = worker?.department || 'General Maintenance';
      const { data: updated, error } = await supabase
        .from('complaints')
        .update({
          status: 'Assigned',
          assigned_worker_id: workerId,
        })
        .eq('id', targetComplaint.id)
        .select(
          '*, student:profiles!student_id(id, full_name, email, register_number, student_type, gender), worker:profiles!assigned_worker_id(id, full_name, department, email)'
        )
        .single();

      if (error) throw error;

      const remarks = actionRemarks.trim()
        ? `Principal Approved and assigned to ${worker?.full_name || 'Maintenance Worker'} (${specLabel}). Note: ${actionRemarks.trim()}`
        : `Principal Approved and assigned to ${worker?.full_name || 'Maintenance Worker'} (${specLabel}).`;

      await supabase.from('status_timeline').insert({
        complaint_id: targetComplaint.id,
        status: 'Assigned',
        changed_by: profile.id,
        remarks,
      });

      if (selectedComplaint?.id === targetComplaint.id) {
        setSelectedComplaint(updated);
        await refreshSelectedTimeline(targetComplaint.id);
        setModalMessage({
          type: 'success',
          text: `Principal Approved and assigned to ${worker?.full_name || 'Worker'} (${specLabel})!`,
        });
      }
      await fetchPrincipalData();
    } catch (err) {
      setModalMessage({ type: 'error', text: err.message || 'Failed to assign worker.' });
    } finally {
      setActionBusy(false);
      setQuickAssignId('');
    }
  };

  const requestRejectComplaint = () => {
    if (!selectedComplaint || actionBusy) return;
    if (!actionRemarks.trim()) {
      setModalMessage({ type: 'error', text: 'Please enter remarks explaining why this grievance is rejected.' });
      return;
    }
    if (!requireOnline((msg) => setModalMessage({ type: 'error', text: msg }))) return;
    setConfirmRejectOpen(true);
  };

  const handleRejectComplaint = async () => {
    if (!selectedComplaint || actionBusy) return;
    if (!actionRemarks.trim()) {
      setConfirmRejectOpen(false);
      setModalMessage({ type: 'error', text: 'Please enter remarks explaining why this grievance is rejected.' });
      return;
    }
    if (!requireOnline((msg) => {
      setConfirmRejectOpen(false);
      setModalMessage({ type: 'error', text: msg });
    })) {
      return;
    }

    setConfirmRejectOpen(false);
    setActionBusy(true);
    setModalMessage({ type: '', text: '' });
    try {
      const { data: updated, error } = await supabase
        .from('complaints')
        .update({ status: 'Rejected' })
        .eq('id', selectedComplaint.id)
        .select(
          '*, student:profiles!student_id(id, full_name, email, register_number, student_type, gender), worker:profiles!assigned_worker_id(id, full_name, department, email)'
        )
        .single();

      if (error) throw error;

      await supabase.from('status_timeline').insert({
        complaint_id: selectedComplaint.id,
        status: 'Rejected',
        changed_by: profile.id,
        remarks: actionRemarks.trim(),
      });

      setSelectedComplaint(updated);
      await refreshSelectedTimeline(selectedComplaint.id);
      await fetchPrincipalData();
      setModalMessage({ type: 'success', text: 'Complaint marked as Rejected.' });
    } catch (err) {
      setModalMessage({ type: 'error', text: err.message || 'Could not reject complaint.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleVerifyResolution = async (approveResolution) => {
    if (!selectedComplaint || actionBusy) return;
    if (!approveResolution && !actionRemarks.trim()) {
      setModalMessage({ type: 'error', text: 'Provide rework instructions before sending back to the worker.' });
      return;
    }
    if (!requireOnline((msg) => setModalMessage({ type: 'error', text: msg }))) return;

    setActionBusy(true);
    setModalMessage({ type: '', text: '' });
    try {
      const nextStatus = approveResolution ? 'Resolved' : 'In Progress';
      const { data: updated, error } = await supabase
        .from('complaints')
        .update({ status: nextStatus })
        .eq('id', selectedComplaint.id)
        .select(
          '*, student:profiles!student_id(id, full_name, email, register_number, student_type, gender), worker:profiles!assigned_worker_id(id, full_name, department, email)'
        )
        .single();

      if (error) throw error;

      await supabase.from('status_timeline').insert({
        complaint_id: selectedComplaint.id,
        status: nextStatus,
        changed_by: profile.id,
        remarks: approveResolution
          ? actionRemarks.trim() || 'Before & After proof verified by Principal. Marked Resolved.'
          : `Rework requested by Principal: ${actionRemarks.trim()}`,
      });

      setSelectedComplaint(updated);
      await refreshSelectedTimeline(selectedComplaint.id);
      await fetchPrincipalData();
      setModalMessage({
        type: 'success',
        text: approveResolution ? 'Proof verified! Grievance marked as Resolved.' : 'Returned to worker as In Progress.',
      });
    } catch (err) {
      setModalMessage({ type: 'error', text: err.message || 'Verification update failed.' });
    } finally {
      setActionBusy(false);
    }
  };

  // Native Mobile Bottom Nav (Exact 5 primary tabs)
  const bottomNavItems = [
    { id: 'overview', label: 'Home', icon: LayoutDashboard },
    {
      id: 'manage',
      label: 'Grievances',
      icon: ClipboardList,
      badge: stats.pendingApproval + stats.verificationPending,
    },
    { id: 'feed', label: 'Feed', icon: Globe },
    { id: 'calendar', label: 'Calendar', icon: Calendar },
    { id: 'profile', label: 'Profile', icon: UserCircle },
  ];

  // Top-Right Drawer Items
  const moreNavItems = [
    { id: 'notifications', label: t('nav.notifications'), icon: Bell, badge: notificationState.unreadCount },
    { id: 'appearance', label: t('nav.appearance'), icon: Palette },
    { id: 'wallpaper', label: t('nav.wallpaper'), icon: ImageIcon },
    { id: 'settings', label: t('nav.settings'), icon: Settings },
  ];

  const headerTitles = {
    overview: [t('header.principal.overview.title'), t('header.principal.overview.sub')],
    manage: [t('header.principal.manage.title'), t('header.principal.manage.sub')],
    feed: [t('nav.publicFeed'), 'Browse campus-wide grievances, upvotes, and live discussions'],
    analytics: [t('header.principal.analytics.title'), t('header.principal.analytics.sub')],
    calendar: [t('header.principal.calendar.title'), t('header.principal.calendar.sub')],
    notifications: [t('header.principal.notifications.title'), t('header.principal.notifications.sub')],
    profile: [t('header.principal.profile.title'), t('header.principal.profile.sub')],
    appearance: [t('header.common.appearance.title'), t('header.common.appearance.sub')],
    wallpaper: [t('header.common.wallpaper.title'), t('header.common.wallpaper.sub')],
    settings: [t('header.common.settings.title'), t('header.common.settings.sub')],
  };

  const urgentQueue = useMemo(
    () =>
      complaints
        .filter((c) =>
          ['Pending Approval', 'Verification Pending', 'Reopened'].includes(c.status) ||
          Boolean(holdRequestMap[c.id])
        )
        .sort(sortByUrgencyAndLikes),
    [complaints, holdRequestMap]
  );

  return (
    <SidebarLayout
      profile={profile}
      bottomNavItems={bottomNavItems}
      moreNavItems={moreNavItems}
      activeTab={activeTab === 'analytics' ? 'feed' : activeTab}
      onTabChange={setActiveTab}
      onLogout={onLogout}
      onNotificationSelect={handleNotificationSelect}
      notificationState={notificationState}
      headerTitle={headerTitles[activeTab]?.[0]}
      headerSubtitle={headerTitles[activeTab]?.[1]}
      rightHeaderExtra={
        <span className="badge" style={{ background: 'var(--secondary-soft)', color: 'var(--secondary)' }}>
          <span className="live-dot" /> Realtime Sync
        </span>
      }
    >
      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {dashboardToast.text && (
            <div
              role="status"
              style={{
                padding: '10px 14px',
                borderRadius: '12px',
                background: dashboardToast.type === 'error' ? 'var(--accent-rose-soft)' : 'var(--secondary-soft)',
                color: dashboardToast.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)',
                fontSize: '0.84rem',
                fontWeight: 700,
              }}
            >
              {dashboardToast.text}
            </div>
          )}

          {/* Compact Summary Strip + Export CSV */}
          <div
            className="glass-card"
            style={{
              padding: '14px 16px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
              <span className="badge" style={{ background: 'var(--bg-muted)', color: 'var(--text-primary)' }}>
                Total: {stats.total}
              </span>
              <span className="badge" style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}>
                Pending: {stats.pending}
              </span>
              <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                In Progress: {stats.inProgress}
              </span>
              <span className="badge" style={{ background: 'var(--secondary-soft)', color: 'var(--secondary)' }}>
                Resolved: {stats.resolved}
              </span>
              <span className="badge" style={{ background: 'var(--accent-rose-soft)', color: 'var(--accent-rose)' }}>
                Reopened: {stats.reopened}
              </span>
            </div>

            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleExportCsv}
              disabled={loading || complaints.length === 0}
            >
              <Download size={14} style={{ color: 'var(--primary)' }} />
              <span>Export CSV Report</span>
            </button>
          </div>

          <div className="kpi-grid">
            <div className="glass-card kpi-card">
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>{t('label.totalGrievances')}</div>
                <div style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '4px' }}>{stats.total}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>Across all campus zones</div>
              </div>
              <div className="kpi-icon-box" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                <ClipboardList size={20} />
              </div>
            </div>

            <div className="glass-card kpi-card">
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>{t('label.needsAssignment')}</div>
                <div style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '4px', color: 'var(--accent-rose)' }}>
                  {stats.pendingApproval}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>Pending or Reopened</div>
              </div>
              <div className="kpi-icon-box" style={{ background: 'var(--accent-rose-soft)', color: 'var(--accent-rose)' }}>
                <AlertTriangle size={20} />
              </div>
            </div>

            <div className="glass-card kpi-card">
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>{t('label.verificationPending')}</div>
                <div style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '4px', color: 'var(--accent-amber)' }}>
                  {stats.verificationPending}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>Before/After proof ready</div>
              </div>
              <div className="kpi-icon-box" style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}>
                <Eye size={20} />
              </div>
            </div>

            <div className="glass-card kpi-card">
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>{t('label.resolvedAvgRating')}</div>
                <div style={{ fontSize: '1.65rem', fontWeight: 800, marginTop: '4px', color: 'var(--secondary)' }}>
                  {stats.resolved} <span style={{ fontSize: '0.95rem', color: 'var(--accent-amber)' }}>★ {stats.avgRating}</span>
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>Student-verified fixes</div>
              </div>
              <div className="kpi-icon-box" style={{ background: 'var(--secondary-soft)', color: 'var(--secondary)' }}>
                <CheckCircle2 size={20} />
              </div>
            </div>
          </div>

          <div className="glass-card" style={{ padding: '18px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
              <div>
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>{t('label.priorityActionQueue')}</h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Submissions awaiting approval, worker proof verification, or reopened escalation
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setActiveTab('manage')}>
                  {t('action.manageAll')}
                </button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setActiveTab('analytics')}>
                  {t('action.viewCharts')}
                </button>
              </div>
            </div>

            {loading ? (
              <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading live queue...</div>
            ) : urgentQueue.length === 0 ? (
              <div style={{ padding: '26px', textAlign: 'center', color: 'var(--text-muted)' }}>
                All caught up! No pending approvals or proof verifications right now.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {urgentQueue.slice(0, 6).map((c) => (
                  <div
                    key={c.id}
                    onClick={() => openInspector(c)}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '13px 14px',
                      borderRadius: '12px',
                      background: 'var(--bg-muted)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.92rem' }}>{c.title}</span>
                        <PriorityBadge priority={c.priority} upvoteCount={c.upvote_count} />
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        {c.category} · {c.location_type} · {c.is_anonymous ? 'Anonymous' : c.student?.full_name || 'Student'} · {c.upvote_count || 0} likes · {formatShortDate(c.created_at)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <StatusBadge status={c.status} />
                      <span className="btn btn-outline btn-sm">{t('action.inspect')}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* COMPACT WORKER FEEDBACK FEED */}
          <div className="glass-card" style={{ padding: '18px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
              <div>
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <MessageSquarePlus size={18} style={{ color: 'var(--primary)' }} />
                  <span>Worker Feedback &amp; Equipment Notes</span>
                </h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Latest field updates, equipment requests, and portal suggestions submitted by maintenance staff
                </p>
              </div>
              <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                {workerFeedbackItems.length} {workerFeedbackItems.length === 1 ? 'note' : 'notes'}
              </span>
            </div>

            {workerFeedbackItems.length === 0 ? (
              <div style={{ padding: '22px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.86rem' }}>
                No worker feedback or equipment notes submitted yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {workerFeedbackItems.slice(0, 6).map((item) => (
                  <div
                    key={item.id}
                    style={{
                      padding: '13px 14px',
                      borderRadius: '12px',
                      background: 'var(--bg-muted)',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                    }}
                  >
                    <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                        <span className="badge" style={{ background: 'var(--secondary-soft)', color: 'var(--secondary)' }}>
                          <Wrench size={11} /> {item.worker?.full_name || 'Maintenance Worker'}
                          {item.worker?.department ? ` (${item.worker.department})` : ''}
                        </span>
                        <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                          {item.category}
                        </span>
                        {item.rating ? (
                          <span className="badge" style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}>
                            <Star size={11} fill="currentColor" /> {item.rating}/5
                          </span>
                        ) : null}
                        <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                          {formatDateTime(item.createdAt)}
                        </span>
                      </div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>{item.message}</p>
                      {item.complaint && (
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                          Linked Grievance: <span style={{ fontFamily: 'monospace' }}>{formatComplaintId(item.complaint.id)}</span> · {item.complaint.title}
                        </div>
                      )}
                    </div>

                    {item.complaint && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => openInspector(item.complaint)}
                      >
                        Inspect Task
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MANAGE GRIEVANCES TAB */}
      {activeTab === 'manage' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="pill-group">
            {['All', 'Pending Approval', 'Verification Pending', 'Reopened', 'Assigned', 'In Progress', 'Resolved', 'Rejected'].map((st) => (
              <button
                key={st}
                type="button"
                className={`pill ${statusFilter === st ? 'active' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {st}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ position: 'relative', flex: '1 1 220px', minWidth: 0 }}>
              <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="input"
                style={{ paddingLeft: '36px' }}
                placeholder="Search title, student, or reg no..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <select
              className="select"
              style={{ flex: '1 1 180px', minWidth: 0 }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>

            <button
              type="button"
              className={`btn btn-sm ${sortByUrgency ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setSortByUrgency((s) => !s)}
            >
              <ArrowUpDown size={14} />
              <span>{t('label.sortUrgencyLikes')} {sortByUrgency ? '(On)' : '(Off)'}</span>
            </button>
          </div>

          {filteredComplaints.length === 0 ? (
            <div className="glass-card" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
              No grievances match the current filter criteria.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))', gap: '14px' }}>
              {filteredComplaints.map((c) => {
                const cMedia = mediaMap[c.id] || [];
                const cComments = commentsMap[c.id] || [];
                const fb = feedbackMap[c.id];
                const canAssignCard =
                  ['Pending Approval', 'Approved', 'Reopened'].includes(c.status) ||
                  Boolean(holdRequestMap[c.id]);
                const holdReq = holdRequestMap[c.id];
                const cardMatch = canAssignCard
                  ? getMatchedWorkersForComplaint(c.category, workers, workerWorkloadMap)
                  : null;

                return (
                  <div
                    key={c.id}
                    className="glass-card glass-card-hover"
                    style={{ padding: '18px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                          <StatusBadge status={c.status} />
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
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{formatShortDate(c.created_at)}</span>
                      </div>

                      <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '6px' }}>{c.title}</h3>
                      <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {c.description}
                      </p>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '12px' }}>
                        <PriorityBadge priority={c.priority} upvoteCount={c.upvote_count} />
                        <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                          {c.category}
                        </span>
                        <span className="badge" style={{ background: 'var(--bg-muted)', color: 'var(--text-secondary)' }}>
                          <MapPin size={11} /> {c.location_type}
                          {c.hostel_gender ? ` (${c.hostel_gender === 'Female' ? 'Girls Hostel' : 'Boys Hostel'})` : ''}
                        </span>
                        <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                          <ThumbsUp size={11} /> {c.upvote_count || 0}
                        </span>
                        {cMedia.length > 0 && (
                          <span className="badge" style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}>
                            {cMedia.length} media
                          </span>
                        )}
                        <span className="badge" style={{ background: 'var(--secondary-soft)', color: 'var(--secondary)' }}>
                          <MessageSquare size={11} /> {cComments.length}
                        </span>
                      </div>

                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '10px' }}>
                        <div>
                          Reporter:{' '}
                          <strong>
                            {c.is_anonymous
                              ? 'Anonymous Submission'
                              : `${c.student?.full_name || 'Student'} (${c.student?.register_number || 'N/A'})`}
                          </strong>
                        </div>
                        {c.worker && (
                          <div style={{ marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span
                              className="badge"
                              style={{
                                background: 'var(--secondary-soft)',
                                color: 'var(--secondary)',
                                fontSize: '0.72rem',
                              }}
                            >
                              <UserCheck size={11} />
                              {c.worker.full_name} ({c.worker.department || 'General Maintenance'} Specialist)
                            </span>
                          </div>
                        )}
                        {fb && (
                          <div style={{ marginTop: '4px', color: 'var(--accent-amber)', fontWeight: 600 }}>
                            Student Rating: ★ {fb.rating}/5
                          </div>
                        )}
                        {(c.worker_feedback || (workerFeedbackByComplaint[c.id] || []).length > 0) && (
                          <div style={{ marginTop: '4px', color: 'var(--primary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <MessageSquarePlus size={12} /> Worker Feedback Attached
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {canAssignCard && cardMatch?.exactSpecialists[0] && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={actionBusy}
                          onClick={() => handleApproveAndAssign(c, cardMatch.exactSpecialists[0].id, true)}
                          title={`Assign to ${cardMatch.exactSpecialists[0].full_name} (${cardMatch.exactSpecialists[0].department})`}
                        >
                          {quickAssignId === c.id ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
                          <span>Assign to {c.category} Worker</span>
                        </button>
                      )}

                      <button type="button" className="btn btn-primary btn-sm" onClick={() => openInspector(c)}>
                        {c.status === 'Verification Pending'
                          ? 'Inspect Before/After & Verify'
                          : c.status === 'Pending Approval' || c.status === 'Reopened'
                          ? 'Review & Assign Worker'
                          : 'Inspect Details & Comments'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* FEED & ANALYTICS TAB */}
      {(activeTab === 'feed' || activeTab === 'analytics') && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="pill-group">
            <button
              type="button"
              className={`pill ${activeTab === 'feed' ? 'active' : ''}`}
              onClick={() => setActiveTab('feed')}
            >
              <Globe size={14} />
              <span>{t('nav.publicFeed')}</span>
            </button>
            <button
              type="button"
              className={`pill ${activeTab === 'analytics' ? 'active' : ''}`}
              onClick={() => setActiveTab('analytics')}
            >
              <BarChart3 size={14} />
              <span>{t('nav.analytics')}</span>
            </button>
          </div>

          {activeTab === 'feed' && (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                <div style={{ position: 'relative', flex: '1 1 220px', minWidth: 0 }}>
                  <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    className="input"
                    style={{ paddingLeft: '36px' }}
                    placeholder="Search campus grievances..."
                    value={feedSearch}
                    onChange={(e) => setFeedSearch(e.target.value)}
                  />
                </div>

                <select
                  className="select"
                  style={{ flex: '1 1 180px', minWidth: 0 }}
                  value={feedCategoryFilter}
                  onChange={(e) => setFeedCategoryFilter(e.target.value)}
                >
                  <option value="All">All Categories</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              {feedComplaints.length === 0 ? (
                <div className="glass-card" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  No campus grievances found for the active filters.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))', gap: '14px' }}>
                  {feedComplaints.map((c) => {
                    const cComments = commentsMap[c.id] || [];
                    const authorType = c.student?.student_type === 'hosteller' ? 'Hosteller' : 'Day Scholar';
                    return (
                      <div
                        key={c.id}
                        className="glass-card glass-card-hover"
                        style={{ padding: '18px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '12px' }}
                      >
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                              <StatusBadge status={c.status} />
                              <span
                                className="badge"
                                style={{
                                  background: 'var(--bg-muted)',
                                  color: 'var(--text-muted)',
                                  fontFamily: 'monospace',
                                  fontSize: '0.7rem',
                                }}
                              >
                                {formatComplaintId(c.id)}
                              </span>
                            </div>
                            <span className="badge" style={{ background: 'var(--bg-muted)', color: 'var(--text-secondary)' }}>
                              {c.is_anonymous ? 'Anonymous' : authorType}
                            </span>
                          </div>

                          <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '6px' }}>{c.title}</h3>
                          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                            {c.description}
                          </p>

                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '12px' }}>
                            <PriorityBadge priority={c.priority} upvoteCount={c.upvote_count} />
                            <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                              {c.category}
                            </span>
                            <span className="badge" style={{ background: c.location_type === 'Hostel' ? 'var(--secondary-soft)' : 'var(--bg-muted)', color: c.location_type === 'Hostel' ? 'var(--secondary)' : 'var(--text-secondary)' }}>
                              {c.location_type === 'Hostel'
                                ? c.hostel_gender === 'Female'
                                  ? 'Girls Hostel'
                                  : 'Boys Hostel'
                                : c.location_type}
                            </span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', paddingTop: '12px', borderTop: '1px solid var(--border-color)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                              <ThumbsUp size={11} /> {c.upvote_count || 0}
                            </span>
                            <span className="badge" style={{ background: 'var(--secondary-soft)', color: 'var(--secondary)' }}>
                              <MessageSquare size={11} /> {cComments.length}
                            </span>
                          </div>
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => openInspector(c)}>
                            {t('action.inspect')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {activeTab === 'analytics' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '16px' }}>
                <div className="glass-card" style={{ padding: '18px' }}>
                  <h3 style={{ fontSize: '1.02rem', fontWeight: 700, marginBottom: '14px' }}>Grievances by Category</h3>
                  <div style={{ width: '100%', height: '270px' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={categoryChartData} margin={{ top: 10, right: 12, left: -16, bottom: 24 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                        <XAxis dataKey="name" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} angle={-18} textAnchor="end" interval={0} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--bg-surface-solid)',
                            borderColor: 'var(--border-color)',
                            borderRadius: '10px',
                          }}
                        />
                        <Bar dataKey="count" name="Complaints" radius={[8, 8, 0, 0]}>
                          {categoryChartData.map((_, idx) => (
                            <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="glass-card" style={{ padding: '18px' }}>
                  <h3 style={{ fontSize: '1.02rem', fontWeight: 700, marginBottom: '14px' }}>Status Distribution</h3>
                  <div style={{ width: '100%', height: '270px' }}>
                    {statusChartData.length === 0 ? (
                      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
                        No complaints recorded yet.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={statusChartData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="46%"
                            innerRadius={52}
                            outerRadius={86}
                            paddingAngle={3}
                          >
                            {statusChartData.map((_, idx) => (
                              <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'var(--bg-surface-solid)',
                              borderColor: 'var(--border-color)',
                              borderRadius: '10px',
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: '11px' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              </div>

              <div className="glass-card" style={{ padding: '18px' }}>
                <h3 style={{ fontSize: '1.02rem', fontWeight: 700, marginBottom: '14px' }}>Location Area Breakdown (Total vs Resolved)</h3>
                <div style={{ width: '100%', height: '250px' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={locationChartData} margin={{ top: 10, right: 16, left: -16, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--bg-surface-solid)',
                          borderColor: 'var(--border-color)',
                          borderRadius: '10px',
                        }}
                      />
                      <Legend />
                      <Bar dataKey="total" name="Total Reported" fill="var(--primary)" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="resolved" name="Resolved" fill="var(--secondary)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* CALENDAR TAB */}
      {activeTab === 'calendar' && (
        <CalendarPage
          profile={profile}
          onViewComplaintDetails={(c) => {
            const found = complaints.find((item) => item.id === c.id) || c;
            setActiveTab('manage');
            openInspector(found);
          }}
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

      {/* PRINCIPAL INSPECTOR MODAL */}
      {selectedComplaint && (
        <div className="modal-backdrop" onClick={() => setSelectedComplaint(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '14px' }}>
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                  <StatusBadge status={selectedComplaint.status} />
                  {holdRequestMap[selectedComplaint.id] && (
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
                  <PriorityBadge priority={selectedComplaint.priority} upvoteCount={selectedComplaint.upvote_count} />
                  <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                    {selectedComplaint.category}
                  </span>
                  <span className="badge" style={{ background: 'var(--bg-muted)', color: 'var(--text-secondary)' }}>
                    {selectedComplaint.location_type}
                    {selectedComplaint.hostel_gender
                      ? ` (${selectedComplaint.hostel_gender === 'Female' ? 'Girls Hostel' : 'Boys Hostel'})`
                      : ''}
                  </span>
                </div>
                <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>{selectedComplaint.title}</h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Reported {formatDateTime(selectedComplaint.created_at)} ·{' '}
                  {`${selectedComplaint.student?.full_name || 'Student'} (${selectedComplaint.student?.register_number || 'N/A'})`}
                  {selectedComplaint.is_anonymous ? ' · Anonymous on Public Feed' : ''}
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedComplaint(null)}>
                <X size={20} />
              </button>
            </div>

            <p style={{ fontSize: '0.9rem', lineHeight: 1.55, marginBottom: '12px' }}>
              {selectedComplaint.description}
            </p>

            <EvidenceGrid mediaList={mediaMap[selectedComplaint.id]} />

            {holdRequestMap[selectedComplaint.id] && (
              <div
                style={{
                  marginTop: '14px',
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: 'var(--accent-rose-soft)',
                  border: '1px solid color-mix(in srgb, var(--accent-rose) 35%, transparent)',
                  color: 'var(--accent-rose)',
                  fontSize: '0.83rem',
                  fontWeight: 600,
                }}
              >
                Reassignment / Hold Requested: {holdRequestMap[selectedComplaint.id].reason}
              </div>
            )}

            {(['Pending Approval', 'Approved', 'Reopened'].includes(selectedComplaint.status) || Boolean(holdRequestMap[selectedComplaint.id])) && (() => {
              const matchInfo =
                selectedMatchInfo ||
                getMatchedWorkersForComplaint(selectedComplaint.category, workers, workerWorkloadMap);
              const specialistLabel =
                selectedComplaint.category === 'Academic & Faculty'
                  ? 'General Maintenance'
                  : selectedComplaint.category;

              const formatWorkerOption = (w) => {
                const count = workerWorkloadMap[w.id] || 0;
                return `${w.full_name} — ${w.department || 'General Maintenance'} (${count} ${count === 1 ? 'active task' : 'active tasks'})`;
              };

              return (
                <div
                  style={{
                    marginTop: '18px',
                    padding: '16px',
                    borderRadius: '14px',
                    background: 'var(--primary-soft)',
                    border: '1px solid color-mix(in srgb, var(--primary) 26%, transparent)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--primary)' }}>
                    Principal Action: Approve & Assign Maintenance Worker
                  </div>

                  {!matchInfo.hasExactSpecialist ? (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: 'var(--accent-amber-soft)',
                        color: 'var(--accent-amber)',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                      }}
                    >
                      <AlertCircle size={16} style={{ flexShrink: 0 }} />
                      <span>
                        No {specialistLabel} specialist registered yet — select from available maintenance staff below.
                      </span>
                    </div>
                  ) : (
                    matchInfo.recommended[0] && (
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          padding: '11px 13px',
                          borderRadius: '10px',
                          background: 'var(--secondary-soft)',
                          border: '1px solid color-mix(in srgb, var(--secondary) 28%, transparent)',
                        }}
                      >
                        <div style={{ fontSize: '0.8rem', color: 'var(--secondary)', fontWeight: 600 }}>
                          Recommended Match: <strong>{matchInfo.recommended[0].full_name}</strong> ({matchInfo.recommended[0].department} · {workerWorkloadMap[matchInfo.recommended[0].id] || 0} active)
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={actionBusy}
                          onClick={() =>
                            handleApproveAndAssign(selectedComplaint, matchInfo.recommended[0].id, true)
                          }
                        >
                          {actionBusy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
                          <span>
                            {matchInfo.exactSpecialists[0]
                              ? `Assign to ${selectedComplaint.category} Worker`
                              : `Approve & Auto-Assign ${specialistLabel} Specialist`}
                          </span>
                        </button>
                      </div>
                    )
                  )}

                  <div>
                    <label className="label">Assign Registered Worker</label>
                    <select
                      className="select"
                      value={selectedWorkerId}
                      onChange={(e) => setSelectedWorkerId(e.target.value)}
                    >
                      {workers.length === 0 ? (
                        <option value="">No registered workers found</option>
                      ) : (
                        <>
                          {matchInfo.recommended.length > 0 && (
                            <optgroup label={matchInfo.recommendedGroupLabel}>
                              {matchInfo.recommended.map((w) => (
                                <option key={w.id} value={w.id}>
                                  {formatWorkerOption(w)}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {matchInfo.others.length > 0 && (
                            <optgroup label="Other Maintenance Workers">
                              {matchInfo.others.map((w) => (
                                <option key={w.id} value={w.id}>
                                  {formatWorkerOption(w)}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="label">Remarks (required if rejecting)</label>
                    <textarea
                      className="textarea"
                      style={{ minHeight: '68px' }}
                      placeholder="Instructions for the worker or reason for rejection..."
                      value={actionRemarks}
                      onChange={(e) => setActionRemarks(e.target.value)}
                    />
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={actionBusy || workers.length === 0}
                      onClick={() => handleApproveAndAssign(selectedComplaint, selectedWorkerId, false)}
                    >
                      {actionBusy ? <Loader2 size={15} className="spin" /> : <UserCheck size={15} />}
                      <span>{t('action.approveAssign')}</span>
                    </button>

                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={actionBusy}
                      onClick={requestRejectComplaint}
                    >
                      <XCircle size={15} />
                      <span>{t('action.reject')}</span>
                    </button>
                  </div>
                </div>
              );
            })()}

            {selectedComplaint.status === 'Verification Pending' && (
              <div
                style={{
                  marginTop: '18px',
                  padding: '16px',
                  borderRadius: '14px',
                  background: 'var(--secondary-soft)',
                  border: '1px solid color-mix(in srgb, var(--secondary) 30%, transparent)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--secondary)' }}>
                  Verify Worker Proof & Close Grievance
                </div>
                <textarea
                  className="textarea"
                  style={{ minHeight: '68px' }}
                  placeholder="Optional verification remarks (or rework notes if sending back)..."
                  value={actionRemarks}
                  onChange={(e) => setActionRemarks(e.target.value)}
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={actionBusy}
                    onClick={() => handleVerifyResolution(true)}
                  >
                    {actionBusy ? <Loader2 size={15} className="spin" /> : <CheckCircle2 size={15} />}
                    <span>{t('action.verifyResolve')}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-amber btn-sm"
                    disabled={actionBusy}
                    onClick={() => handleVerifyResolution(false)}
                  >
                    <RotateCcw size={15} />
                    <span>{t('action.requestRework')}</span>
                  </button>
                </div>
              </div>
            )}

            {modalMessage.text && (
              <div
                style={{
                  marginTop: '12px',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  background: modalMessage.type === 'error' ? 'var(--accent-rose-soft)' : 'var(--secondary-soft)',
                  color: modalMessage.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                }}
              >
                {modalMessage.text}
              </div>
            )}

            {feedbackMap[selectedComplaint.id] && (
              <div
                style={{
                  marginTop: '16px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  background: 'var(--accent-amber-soft)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--accent-amber)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Star size={15} fill="currentColor" /> Student Rating: {feedbackMap[selectedComplaint.id].rating}/5
                  </div>
                  <p style={{ fontSize: '0.82rem', marginTop: '4px' }}>{feedbackMap[selectedComplaint.id].comment}</p>
                </div>
              </div>
            )}

            {(selectedComplaint.worker_feedback || (workerFeedbackByComplaint[selectedComplaint.id] || []).length > 0) && (
              <div
                style={{
                  marginTop: '16px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  background: 'var(--primary-soft)',
                  border: '1px solid color-mix(in srgb, var(--primary) 26%, transparent)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <MessageSquarePlus size={15} /> Worker Feedback &amp; Site Notes
                </div>

                {(workerFeedbackByComplaint[selectedComplaint.id] || []).length > 0 ? (
                  (workerFeedbackByComplaint[selectedComplaint.id] || []).map((wf) => (
                    <div
                      key={wf.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: 'var(--bg-surface-solid)',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '4px' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                            {wf.worker?.full_name || 'Assigned Worker'}
                          </span>
                          <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)', fontSize: '0.7rem' }}>
                            {wf.category}
                          </span>
                          {wf.rating ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '0.76rem', fontWeight: 700, color: 'var(--accent-amber)' }}>
                              <Star size={12} fill="currentColor" /> {wf.rating}/5
                            </span>
                          ) : null}
                        </div>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          {formatDateTime(wf.createdAt)}
                        </span>
                      </div>
                      <p style={{ fontSize: '0.83rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>{wf.message}</p>
                    </div>
                  ))
                ) : (
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>
                    {selectedComplaint.worker_feedback}
                  </p>
                )}
              </div>
            )}

            <div style={{ marginTop: '20px' }}>
              <h3 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '12px' }}>{t('label.statusTimeline')}</h3>
              <ComplaintTimeline
                items={timelineItems}
                loading={timelineLoading}
                isAnonymous={selectedComplaint.is_anonymous}
                complaintStudentId={selectedComplaint.student_id}
                viewerRole={profile?.role}
              />
            </div>

            <ComplaintComments
              complaintId={selectedComplaint.id}
              profile={profile}
              comments={commentsMap[selectedComplaint.id] || []}
              isAnonymous={selectedComplaint.is_anonymous}
              complaintStudentId={selectedComplaint.student_id}
              onCommentAdded={(newCm) => handleCommentAdded(selectedComplaint.id, newCm)}
            />
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmRejectOpen}
        title="Reject This Grievance?"
        message={`Reject "${selectedComplaint?.title || 'this grievance'}" (${selectedComplaint ? formatComplaintId(selectedComplaint.id) : ''}) with your entered remarks?`}
        confirmLabel="Confirm Reject"
        cancelLabel="Cancel"
        tone="danger"
        loading={actionBusy}
        onConfirm={handleRejectComplaint}
        onCancel={() => setConfirmRejectOpen(false)}
      />
    </SidebarLayout>
  );
}
