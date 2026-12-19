import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import {
  LayoutDashboard,
  PlusCircle,
  FileText,
  Globe,
  Calendar,
  Bell,
  UserCircle,
  Palette,
  Image as ImageIcon,
  Settings,
  ThumbsUp,
  Sparkles,
  EyeOff,
  Star,
  RotateCcw,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Search,
  MapPin,
  X,
  Loader2,
  Shield,
  MessageSquare,
  Wand2,
  Check,
  Pencil,
  Trash2,
  Share2,
  Flame,
} from 'lucide-react';
import { supabase, MEDIA_BUCKET } from '../supabaseClient';
import SidebarLayout from '../components/SidebarLayout';
import StatusBadge from '../components/StatusBadge';
import PriorityBadge from '../components/PriorityBadge';
import PrioritySelector from '../components/PrioritySelector';
import { EvidenceGrid } from '../components/MediaGallery';
import MediaCaptureUploader from '../components/MediaCaptureUploader';
import ComplaintTimeline from '../components/ComplaintTimeline';
import ComplaintComments from '../components/ComplaintComments';
import CalendarPage from './CalendarPage';
import NotificationsPage from './NotificationsPage';
import ProfilePage from './ProfilePage';
import AppearancePage from './AppearancePage';
import WallpaperPage from './WallpaperPage';
import SettingsPage from './SettingsPage';
import { CATEGORIES, categorizeGrievance } from '../utils/categorizer';
import { polishGrievanceScript } from '../utils/grammarPolisher';
import { formatDateTime, formatShortDate, formatComplaintId, isVideoFile, sanitizeFileName } from '../utils/uiHelpers';
import { useNotifications } from '../hooks/useNotifications';
import { useLanguage } from '../context/LanguageContext';
import { useNetwork } from '../context/NetworkContext';

function extractStoragePath(fileUrl) {
  if (!fileUrl) return null;
  const marker = `/storage/v1/object/public/${MEDIA_BUCKET}/`;
  const idx = fileUrl.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(fileUrl.slice(idx + marker.length));
}

export default function StudentPortal({ profile, onProfileUpdate, onLogout, initialComplaintId = null }) {
  const [activeTab, setActiveTab] = useState('overview');
  const { t } = useLanguage();
  const notificationState = useNotifications(profile);

  // Data state
  const [complaints, setComplaints] = useState([]);
  const [mediaMap, setMediaMap] = useState({});
  const [upvotedIds, setUpvotedIds] = useState(new Set());
  const [feedbackMap, setFeedbackMap] = useState({});
  const [commentsMap, setCommentsMap] = useState({});
  const [expandedComments, setExpandedComments] = useState(new Set());
  const [loading, setLoading] = useState(true);

  // Submit form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [locationType, setLocationType] = useState('Classroom');
  const [category, setCategory] = useState('General Maintenance');
  const [priority, setPriority] = useState('');
  const [isCategoryManuallySet, setIsCategoryManuallySet] = useState(false);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitAlert, setSubmitAlert] = useState({ type: '', text: '' });
  const [scriptAppliedBanner, setScriptAppliedBanner] = useState(false);

  // Filters
  const [myStatusFilter, setMyStatusFilter] = useState('All');
  const [feedScopeFilter, setFeedScopeFilter] = useState('all'); // 'all' | 'campus' | 'hostel'
  const [feedCategoryFilter, setFeedCategoryFilter] = useState('All');
  const [feedSearch, setFeedSearch] = useState('');

  // Detail modal state
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [timelineItems, setTimelineItems] = useState([]);
  const [timelineLoading, setTimelineLoading] = useState(false);

  // Feedback / Reopen state inside modal
  const [rating, setRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [showReopenBox, setShowReopenBox] = useState(false);
  const [modalNotice, setModalNotice] = useState({ type: '', text: '' });
  const { requireOnline } = useNetwork();

  // Action Toast
  const [actionToast, setActionToast] = useState({ type: '', text: '' });

  // Edit Pending Complaint Modal state
  const [editingComplaint, setEditingComplaint] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editLocationType, setEditLocationType] = useState('Classroom');
  const [editCategory, setEditCategory] = useState('General Maintenance');
  const [editPriority, setEditPriority] = useState('Medium');
  const [editIsCategoryManual, setEditIsCategoryManual] = useState(true);
  const [editIsAnonymous, setEditIsAnonymous] = useState(false);
  const [editExistingMedia, setEditExistingMedia] = useState([]);
  const [removedMediaList, setRemovedMediaList] = useState([]);
  const [editNewFiles, setEditNewFiles] = useState([]);
  const [editShowPolisher, setEditShowPolisher] = useState(false);
  const [editAppliedBanner, setEditAppliedBanner] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  // Delete Pending Complaint Confirmation state
  const [deletingComplaint, setDeletingComplaint] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const isHosteller = profile?.student_type === 'hosteller';
  const hostelLabel = profile?.gender === 'Female' ? 'Girls Hostel' : 'Boys Hostel';

  const locationOptions = isHosteller
    ? ['Hostel', 'Classroom', 'Canteen', 'Campus']
    : ['Classroom', 'Canteen', 'Campus'];

  const smartPrediction = useMemo(
    () => categorizeGrievance(title, description, locationType),
    [title, description, locationType]
  );

  const polishedPreview = useMemo(
    () => polishGrievanceScript(description, title, locationType),
    [description, title, locationType]
  );

  useEffect(() => {
    if (!isCategoryManuallySet) {
      setCategory(smartPrediction.category);
    }
  }, [smartPrediction.category, isCategoryManuallySet]);

  const editSmartPrediction = useMemo(
    () => categorizeGrievance(editTitle, editDescription, editLocationType),
    [editTitle, editDescription, editLocationType]
  );

  const editPolishedPreview = useMemo(
    () => polishGrievanceScript(editDescription, editTitle, editLocationType),
    [editDescription, editTitle, editLocationType]
  );

  useEffect(() => {
    if (editingComplaint && !editIsCategoryManual) {
      setEditCategory(editSmartPrediction.category);
    }
  }, [editingComplaint, editIsCategoryManual, editSmartPrediction.category]);

  const showToast = (type, text) => {
    setActionToast({ type, text });
    setTimeout(() => {
      setActionToast((prev) => (prev.text === text ? { type: '', text: '' } : prev));
    }, 4000);
  };

  const deepLinkHandledRef = useRef(false);

  const canModifyPending = (c) =>
    Boolean(c && profile?.id && c.student_id === profile.id && c.status === 'Pending Approval');

  const handleShareComplaint = async (complaint) => {
    const shortId = formatComplaintId(complaint.id);
    const shareUrl = `${window.location.origin}/?complaint=${complaint.id}`;
    const shareText = `CampusPulse Grievance (${shortId}): ${complaint.title} — Support with a Like or Comment: ${shareUrl}`;

    let sharedOrCopied = false;
    let usedNativeShare = false;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${shortId} · ${complaint.title}`,
          text: shareText,
          url: shareUrl,
        });
        sharedOrCopied = true;
        usedNativeShare = true;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }

    if (!usedNativeShare) {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareText);
          sharedOrCopied = true;
        }
      } catch {
        // fallback below
      }

      if (!sharedOrCopied) {
        try {
          const ta = document.createElement('textarea');
          ta.value = shareText;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          sharedOrCopied = true;
        } catch {
          // ignore
        }
      }
    }

    showToast(
      sharedOrCopied ? 'success' : 'error',
      sharedOrCopied
        ? 'Complaint ID & clickable link copied! Anyone who opens it can like or comment.'
        : 'Unable to copy link automatically. Please copy the URL from your browser.'
    );
  };

  const fetchAllData = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);
    try {
      const [
        { data: complaintsData, error: cErr },
        { data: upvotesData },
        { data: mediaData },
        { data: fbData },
        { data: cmData },
      ] = await Promise.all([
        supabase
          .from('complaints')
          .select('*, student:profiles!student_id(id, full_name, student_type, gender, register_number)')
          .order('created_at', { ascending: false }),
        supabase
          .from('complaint_upvotes')
          .select('complaint_id')
          .eq('student_id', profile.id),
        supabase.from('complaint_media').select('*').order('created_at', { ascending: true }),
        supabase.from('complaint_feedback').select('*').order('created_at', { ascending: false }),
        supabase
          .from('complaint_comments')
          .select('*, author:profiles!user_id(full_name, role)')
          .order('created_at', { ascending: true }),
      ]);

      if (cErr) throw cErr;
      setComplaints(complaintsData || []);
      setUpvotedIds(new Set((upvotesData || []).map((u) => u.complaint_id)));

      const mMap = {};
      (mediaData || []).forEach((m) => {
        if (!mMap[m.complaint_id]) mMap[m.complaint_id] = [];
        mMap[m.complaint_id].push(m);
      });
      setMediaMap(mMap);

      const fMap = {};
      (fbData || []).forEach((f) => {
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
      console.error('Error fetching student portal data:', err);
    } finally {
      setLoading(false);
    }
  }, [profile?.id]);

  useEffect(() => {
    fetchAllData();

    const channel = supabase
      .channel('student-complaints-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'complaints' }, () => {
        fetchAllData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'complaint_comments' }, () => {
        fetchAllData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchAllData]);

  // Enforce Day Scholar vs Hosteller Visibility Rules on Public Campus Feed
  const visibleFeedComplaints = useMemo(() => {
    return complaints.filter((c) => {
      if (c.location_type === 'Hostel') {
        if (!isHosteller) return false;
        if (c.hostel_gender && profile?.gender && c.hostel_gender !== profile.gender) {
          return false;
        }
      }

      if (feedScopeFilter === 'campus' && c.location_type === 'Hostel') return false;
      if (feedScopeFilter === 'hostel' && c.location_type !== 'Hostel') return false;

      if (feedCategoryFilter !== 'All' && c.category !== feedCategoryFilter) return false;

      if (feedSearch.trim()) {
        const q = feedSearch.toLowerCase();
        const matchesText =
          c.title?.toLowerCase().includes(q) ||
          c.description?.toLowerCase().includes(q) ||
          c.category?.toLowerCase().includes(q);
        if (!matchesText) return false;
      }

      return true;
    });
  }, [complaints, isHosteller, profile?.gender, feedScopeFilter, feedCategoryFilter, feedSearch]);

  const myComplaints = useMemo(
    () => complaints.filter((c) => c.student_id === profile?.id),
    [complaints, profile?.id]
  );

  const filteredMyComplaints = useMemo(() => {
    if (myStatusFilter === 'All') return myComplaints;
    return myComplaints.filter((c) => c.status === myStatusFilter);
  }, [myComplaints, myStatusFilter]);

  const stats = useMemo(() => {
    const total = myComplaints.length;
    const active = myComplaints.filter((c) =>
      ['Pending Approval', 'Approved', 'Assigned', 'In Progress', 'Verification Pending'].includes(c.status)
    ).length;
    const resolved = myComplaints.filter((c) => c.status === 'Resolved').length;
    const reopened = myComplaints.filter((c) => c.status === 'Reopened').length;
    return { total, active, resolved, reopened };
  }, [myComplaints]);

  const openDetailModal = async (complaint) => {
    setSelectedComplaint(complaint);
    setModalNotice({ type: '', text: '' });
    setRating(5);
    setFeedbackComment('');
    setShowReopenBox(false);
    setTimelineLoading(true);
    try {
      const { data, error } = await supabase
        .from('status_timeline')
        .select('*, changer:profiles!changed_by(full_name, role)')
        .eq('complaint_id', complaint.id)
        .order('created_at', { ascending: true });

      if (error) throw error;
      setTimelineItems(data || []);
    } catch (err) {
      console.error('Failed to load timeline:', err);
      setTimelineItems([]);
    } finally {
      setTimelineLoading(false);
    }
  };

  // Handle ?complaint=<id> deep link (including persisted sessionStorage target after login)
  useEffect(() => {
    if (loading || deepLinkHandledRef.current) return;
    let storedId = null;
    try {
      storedId = sessionStorage.getItem('campuspulse_pending_complaint');
    } catch {
      // ignore
    }
    const urlId =
      new URLSearchParams(window.location.search).get('complaint') ||
      initialComplaintId ||
      storedId;
    if (!urlId) return;

    deepLinkHandledRef.current = true;
    const inPublicFeed = visibleFeedComplaints.find((c) => c.id === urlId);
    const inMine = myComplaints.find((c) => c.id === urlId);
    const target = inPublicFeed || inMine;

    if (target) {
      setActiveTab(inPublicFeed ? 'public-feed' : 'my-complaints');
      openDetailModal(target);
    } else {
      showToast('error', 'Shared complaint is restricted or unavailable for your account.');
    }

    try {
      sessionStorage.removeItem('campuspulse_pending_complaint');
    } catch {
      // ignore
    }
    if (window.location.search.includes('complaint=')) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [loading, initialComplaintId, visibleFeedComplaints, myComplaints]);

  const handleNotificationSelect = (complaintId) => {
    const found = complaints.find((c) => c.id === complaintId);
    if (found) {
      setActiveTab(found.student_id === profile.id ? 'my-complaints' : 'public-feed');
      openDetailModal(found);
    } else {
      setActiveTab('my-complaints');
    }
  };

  const toggleCardComments = (complaintId) => {
    setExpandedComments((prev) => {
      const next = new Set(prev);
      if (next.has(complaintId)) next.delete(complaintId);
      else next.add(complaintId);
      return next;
    });
  };

  const handleCommentAdded = (complaintId, newComment) => {
    setCommentsMap((prev) => ({
      ...prev,
      [complaintId]: [...(prev[complaintId] || []), newComment],
    }));
  };

  const handleApplyPolishedScript = () => {
    if (!polishedPreview.formalScript) return;
    setDescription(polishedPreview.formalScript);
    setScriptAppliedBanner(true);
    setTimeout(() => setScriptAppliedBanner(false), 2600);
  };

  const openEditModal = (complaint) => {
    if (!canModifyPending(complaint)) return;
    setEditingComplaint(complaint);
    setEditTitle(complaint.title || '');
    setEditDescription(complaint.description || '');
    setEditLocationType(
      complaint.location_type === 'Hostel' && !isHosteller
        ? 'Classroom'
        : complaint.location_type || 'Classroom'
    );
    setEditCategory(complaint.category || 'General Maintenance');
    setEditPriority(complaint.priority || 'Medium');
    setEditIsCategoryManual(true);
    setEditIsAnonymous(Boolean(complaint.is_anonymous));
    const existing = (mediaMap[complaint.id] || []).filter(
      (m) => m.stage === 'student_evidence'
    );
    setEditExistingMedia(existing);
    setRemovedMediaList([]);
    setEditNewFiles([]);
    setEditShowPolisher(false);
    setEditAppliedBanner(false);
    setEditError('');
  };

  const handleRemoveExistingEditMedia = (mediaRow) => {
    setEditExistingMedia((prev) => prev.filter((m) => m.id !== mediaRow.id));
    setRemovedMediaList((prev) => [...prev, mediaRow]);
  };

  const handleApplyEditPolishedScript = () => {
    if (!editPolishedPreview.formalScript) return;
    setEditDescription(editPolishedPreview.formalScript);
    setEditAppliedBanner(true);
    setTimeout(() => setEditAppliedBanner(false), 2600);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (editSaving) return;
    if (!editingComplaint || !canModifyPending(editingComplaint)) return;
    setEditError('');
    if (!requireOnline(setEditError)) return;

    if (!editTitle.trim() || !editDescription.trim()) {
      setEditError('Please fill in both title and description.');
      return;
    }

    if (editLocationType === 'Hostel' && !isHosteller) {
      setEditError('Only Hosteller students can select Hostel.');
      return;
    }

    setEditSaving(true);
    try {
      const hostelGender = editLocationType === 'Hostel' ? profile.gender : null;

      const { data: updatedRow, error: updErr } = await supabase
        .from('complaints')
        .update({
          title: editTitle.trim(),
          description: editDescription.trim(),
          category: editCategory,
          priority: editPriority,
          location_type: editLocationType,
          hostel_gender: hostelGender,
          is_anonymous: editIsAnonymous,
        })
        .eq('id', editingComplaint.id)
        .eq('student_id', profile.id)
        .eq('status', 'Pending Approval')
        .select('*, student:profiles!student_id(id, full_name, student_type, gender, register_number)')
        .single();

      if (updErr) throw updErr;

      // Remove deleted media rows & storage objects
      if (removedMediaList.length > 0) {
        const storagePaths = removedMediaList
          .map((m) => extractStoragePath(m.file_url))
          .filter(Boolean);
        if (storagePaths.length > 0) {
          await supabase.storage.from(MEDIA_BUCKET).remove(storagePaths);
        }
        const idsToDelete = removedMediaList.map((m) => m.id).filter(Boolean);
        if (idsToDelete.length > 0) {
          await supabase.from('complaint_media').delete().in('id', idsToDelete);
        }
      }

      // Upload newly added files
      const newlyInsertedMedia = [];
      if (editNewFiles.length > 0) {
        for (const file of editNewFiles) {
          const storagePath = `complaints/${editingComplaint.id}/student_evidence/${Date.now()}_${sanitizeFileName(file.name)}`;
          const { error: upErr } = await supabase.storage
            .from(MEDIA_BUCKET)
            .upload(storagePath, file, { upsert: true });

          if (upErr) throw upErr;

          const { data: pubData } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(storagePath);
          const { data: mediaRow, error: mediaErr } = await supabase
            .from('complaint_media')
            .insert({
              complaint_id: editingComplaint.id,
              uploaded_by: profile.id,
              stage: 'student_evidence',
              file_url: pubData.publicUrl,
              media_type: isVideoFile(file) ? 'video' : 'image',
            })
            .select()
            .single();

          if (mediaErr) throw mediaErr;
          if (mediaRow) newlyInsertedMedia.push(mediaRow);
        }
      }

      // Log timeline entry
      const { data: tlEntry } = await supabase
        .from('status_timeline')
        .insert({
          complaint_id: editingComplaint.id,
          status: 'Pending Approval',
          changed_by: profile.id,
          remarks: 'Complaint details edited by student before approval',
        })
        .select('*, changer:profiles!changed_by(full_name, role)')
        .single();

      // Update local UI state immediately
      setComplaints((prev) =>
        prev.map((c) => (c.id === editingComplaint.id ? updatedRow : c))
      );

      setMediaMap((prev) => {
        const current = prev[editingComplaint.id] || [];
        const removedSet = new Set(removedMediaList.map((m) => m.id));
        const kept = current.filter((m) => !removedSet.has(m.id));
        return {
          ...prev,
          [editingComplaint.id]: [...kept, ...newlyInsertedMedia],
        };
      });

      if (selectedComplaint?.id === editingComplaint.id) {
        setSelectedComplaint(updatedRow);
        if (tlEntry) {
          setTimelineItems((prev) => [...prev, tlEntry]);
        }
      }

      setEditingComplaint(null);
      showToast('success', 'Pending complaint updated successfully.');
    } catch (err) {
      setEditError(err.message || 'Could not update complaint.');
    } finally {
      setEditSaving(false);
    }
  };

  const openDeletePrompt = (complaint) => {
    if (!canModifyPending(complaint)) return;
    setDeletingComplaint(complaint);
    setDeleteError('');
  };

  const handleConfirmDelete = async () => {
    if (deleteBusy) return;
    if (!deletingComplaint || !canModifyPending(deletingComplaint)) return;
    if (!requireOnline(setDeleteError)) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      const targetId = deletingComplaint.id;
      const attachedMedia = mediaMap[targetId] || [];
      const storagePaths = attachedMedia
        .map((m) => extractStoragePath(m.file_url))
        .filter(Boolean);

      if (storagePaths.length > 0) {
        await supabase.storage.from(MEDIA_BUCKET).remove(storagePaths);
      }

      const { error: delErr } = await supabase
        .from('complaints')
        .delete()
        .eq('id', targetId)
        .eq('student_id', profile.id)
        .eq('status', 'Pending Approval');

      if (delErr) throw delErr;

      // Immediately remove from local UI state
      setComplaints((prev) => prev.filter((c) => c.id !== targetId));
      setMediaMap((prev) => {
        const copy = { ...prev };
        delete copy[targetId];
        return copy;
      });

      if (selectedComplaint?.id === targetId) {
        setSelectedComplaint(null);
      }
      setDeletingComplaint(null);
      showToast('success', 'Pending complaint deleted permanently.');
    } catch (err) {
      setDeleteError(err.message || 'Could not delete complaint.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleSubmitGrievance = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitAlert({ type: '', text: '' });

    if (!requireOnline((msg) => setSubmitAlert({ type: 'error', text: msg }))) return;

    if (!title.trim() || !description.trim()) {
      setSubmitAlert({ type: 'error', text: 'Please fill in both title and description.' });
      return;
    }

    if (!priority) {
      setSubmitAlert({ type: 'error', text: 'Please select an urgency level (High, Medium, or Low).' });
      return;
    }

    if (locationType === 'Hostel' && !isHosteller) {
      setSubmitAlert({ type: 'error', text: 'Only Hosteller students can submit Hostel complaints.' });
      return;
    }

    if (selectedFiles.length < 1) {
      const msg = 'Please attach at least one photo or video as evidence before submitting your grievance.';
      setSubmitAlert({ type: 'error', text: msg });
      showToast('error', msg);
      return;
    }

    setSubmitting(true);
    try {
      const hostelGender = locationType === 'Hostel' ? profile.gender : null;

      const { data: inserted, error: insertErr } = await supabase
        .from('complaints')
        .insert({
          student_id: profile.id,
          title: title.trim(),
          description: description.trim(),
          category,
          priority,
          location_type: locationType,
          hostel_gender: hostelGender,
          is_anonymous: isAnonymous,
          status: 'Pending Approval',
          assigned_worker_id: null,
        })
        .select()
        .single();

      if (insertErr) throw insertErr;

      if (selectedFiles.length > 0) {
        for (const file of selectedFiles) {
          const storagePath = `complaints/${inserted.id}/student_evidence/${Date.now()}_${sanitizeFileName(file.name)}`;
          const { error: upErr } = await supabase.storage
            .from(MEDIA_BUCKET)
            .upload(storagePath, file, { upsert: true });

          if (upErr) throw upErr;

          const { data: pubData } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(storagePath);
          const { error: mediaErr } = await supabase.from('complaint_media').insert({
            complaint_id: inserted.id,
            uploaded_by: profile.id,
            stage: 'student_evidence',
            file_url: pubData.publicUrl,
            media_type: isVideoFile(file) ? 'video' : 'image',
          });

          if (mediaErr) throw mediaErr;
        }
      }

      await supabase.from('status_timeline').insert({
        complaint_id: inserted.id,
        status: 'Pending Approval',
        changed_by: profile.id,
        remarks: 'Grievance submitted by student for Principal review.',
      });

      setTitle('');
      setDescription('');
      setLocationType('Classroom');
      setPriority('');
      setIsCategoryManuallySet(false);
      setIsAnonymous(false);
      setSelectedFiles([]);
      setSubmitAlert({
        type: 'success',
        text: 'Grievance submitted for Principal approval! You can track live status updates under My Complaints.',
      });
      await fetchAllData();
    } catch (err) {
      setSubmitAlert({ type: 'error', text: err.message || 'Failed to submit grievance.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleUpvote = async (complaint) => {
    if (!requireOnline((msg) => showToast('error', msg))) return;
    const hasUpvoted = upvotedIds.has(complaint.id);
    const nextSet = new Set(upvotedIds);
    if (hasUpvoted) nextSet.delete(complaint.id);
    else nextSet.add(complaint.id);
    setUpvotedIds(nextSet);

    const nextUpvoteCount = Math.max(0, (complaint.upvote_count || 0) + (hasUpvoted ? -1 : 1));
    setComplaints((prev) =>
      prev.map((c) =>
        c.id === complaint.id
          ? { ...c, upvote_count: nextUpvoteCount }
          : c
      )
    );
    setSelectedComplaint((prev) =>
      prev && prev.id === complaint.id
        ? { ...prev, upvote_count: nextUpvoteCount }
        : prev
    );

    try {
      if (hasUpvoted) {
        const { error } = await supabase
          .from('complaint_upvotes')
          .delete()
          .eq('complaint_id', complaint.id)
          .eq('student_id', profile.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('complaint_upvotes')
          .insert({ complaint_id: complaint.id, student_id: profile.id });
        if (error) throw error;
      }
    } catch (err) {
      console.error('Upvote toggle failed:', err);
      fetchAllData();
    }
  };

  const handleSubmitFeedback = async (reopen) => {
    if (feedbackSubmitting || !selectedComplaint) return;
    setModalNotice({ type: '', text: '' });
    if (!requireOnline((msg) => setModalNotice({ type: 'error', text: msg }))) return;

    if (reopen && !feedbackComment.trim()) {
      setModalNotice({
        type: 'error',
        text: 'Please describe what is still not fixed before reopening the complaint.',
      });
      return;
    }

    setFeedbackSubmitting(true);
    try {
      const finalRating = reopen ? Math.min(rating, 2) : rating;
      const finalComment =
        feedbackComment.trim() || (reopen ? 'Issue reopened by student.' : 'Resolved satisfactorily.');

      const { error: fbErr } = await supabase.from('complaint_feedback').insert({
        complaint_id: selectedComplaint.id,
        rating: finalRating,
        comment: finalComment,
        reopened: reopen,
      });

      if (fbErr) throw fbErr;

      // Best-effort sync to complaints.student_rating & complaints.student_feedback
      const complaintUpdates = {
        student_rating: finalRating,
        student_feedback: finalComment,
        ...(reopen ? { status: 'Reopened' } : {}),
      };

      const { error: statusErr } = await supabase
        .from('complaints')
        .update(complaintUpdates)
        .eq('id', selectedComplaint.id);

      if (reopen) {
        if (statusErr) throw statusErr;

        await supabase.from('status_timeline').insert({
          complaint_id: selectedComplaint.id,
          status: 'Reopened',
          changed_by: profile.id,
          remarks: `Student reopened complaint: ${feedbackComment.trim()}`,
        });

        setSelectedComplaint((prev) => ({
          ...prev,
          status: 'Reopened',
          student_rating: finalRating,
          student_feedback: finalComment,
        }));
        setShowReopenBox(false);
        setFeedbackComment('');
        setModalNotice({
          type: 'success',
          text: 'Complaint marked as Reopened and sent back for immediate attention.',
        });
      } else {
        if (!statusErr) {
          setSelectedComplaint((prev) => ({
            ...prev,
            student_rating: finalRating,
            student_feedback: finalComment,
          }));
        }
        setModalNotice({
          type: 'success',
          text: 'Thank you! Your rating and feedback have been recorded.',
        });
      }

      await fetchAllData();
      const { data: tl } = await supabase
        .from('status_timeline')
        .select('*, changer:profiles!changed_by(full_name, role)')
        .eq('complaint_id', selectedComplaint.id)
        .order('created_at', { ascending: true });
      setTimelineItems(tl || []);
    } catch (err) {
      setModalNotice({ type: 'error', text: err.message || 'Could not submit feedback.' });
    } finally {
      setFeedbackSubmitting(false);
    }
  };

  const navItems = [
    { id: 'overview', label: t('nav.overview'), icon: LayoutDashboard },
    { id: 'submit', label: t('nav.submit'), icon: PlusCircle },
    { id: 'my-complaints', label: t('nav.myComplaints'), icon: FileText, badge: stats.active },
    { id: 'public-feed', label: t('nav.publicFeed'), icon: Globe },
    { id: 'calendar', label: t('nav.calendar'), icon: Calendar },
    { id: 'notifications', label: t('nav.notifications'), icon: Bell, badge: notificationState.unreadCount },
    { id: 'profile', label: t('nav.profile'), icon: UserCircle, sectionLabel: t('nav.accountWorkspace') },
    { id: 'appearance', label: t('nav.appearance'), icon: Palette },
    { id: 'wallpaper', label: t('nav.wallpaper'), icon: ImageIcon },
    { id: 'settings', label: t('nav.settings'), icon: Settings },
  ];

  const headerTitles = {
    overview: [t('header.student.overview.title'), t('header.student.overview.sub')],
    submit: [t('header.student.submit.title'), t('header.student.submit.sub')],
    'my-complaints': [t('header.student.myComplaints.title'), t('header.student.myComplaints.sub')],
    'public-feed': [
      t('header.student.publicFeed.title'),
      isHosteller
        ? `Showing Campus & ${hostelLabel} issues (other hostel wing hidden for privacy)`
        : 'Showing Campus & Academic issues (Hostel wing hidden for Day Scholars)',
    ],
    calendar: [t('header.student.calendar.title'), t('header.student.calendar.sub')],
    notifications: [t('header.student.notifications.title'), t('header.student.notifications.sub')],
    profile: [t('header.student.profile.title'), t('header.student.profile.sub')],
    appearance: [t('header.common.appearance.title'), t('header.common.appearance.sub')],
    wallpaper: [t('header.common.wallpaper.title'), t('header.common.wallpaper.sub')],
    settings: [t('header.common.settings.title'), t('header.common.settings.sub')],
  };

  return (
    <SidebarLayout
      profile={profile}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onLogout={onLogout}
      onNotificationSelect={handleNotificationSelect}
      notificationState={notificationState}
      headerTitle={headerTitles[activeTab]?.[0]}
      headerSubtitle={headerTitles[activeTab]?.[1]}
      rightHeaderExtra={
        <span
          className="badge"
          style={{
            background: isHosteller ? 'var(--secondary-soft)' : 'var(--primary-soft)',
            color: isHosteller ? 'var(--secondary)' : 'var(--primary)',
          }}
        >
          {isHosteller ? `Hosteller · ${hostelLabel}` : 'Day Scholar'}
        </span>
      }
    >
      {/* OVERVIEW TAB (No Submit Grievance CTA Banner here) */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <div className="kpi-grid">
            <div className="glass-card kpi-card">
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)' }}>{t('label.totalSubmitted')}</div>
                <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: '6px' }}>{stats.total}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>All-time grievances</div>
              </div>
              <div className="kpi-icon-box" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                <FileText size={22} />
              </div>
            </div>

            <div className="glass-card kpi-card">
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)' }}>{t('label.activeInProgress')}</div>
                <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: '6px', color: 'var(--accent-amber)' }}>{stats.active}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>Awaiting fix or approval</div>
              </div>
              <div className="kpi-icon-box" style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}>
                <Clock size={22} />
              </div>
            </div>

            <div className="glass-card kpi-card">
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)' }}>{t('label.resolved')}</div>
                <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: '6px', color: 'var(--secondary)' }}>{stats.resolved}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>Verified & completed</div>
              </div>
              <div className="kpi-icon-box" style={{ background: 'var(--secondary-soft)', color: 'var(--secondary)' }}>
                <CheckCircle2 size={22} />
              </div>
            </div>

            <div className="glass-card kpi-card">
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)' }}>Reopened Alerts</div>
                <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: '6px', color: 'var(--accent-rose)' }}>{stats.reopened}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>Escalated follow-ups</div>
              </div>
              <div className="kpi-icon-box" style={{ background: 'var(--accent-rose-soft)', color: 'var(--accent-rose)' }}>
                <AlertTriangle size={22} />
              </div>
            </div>
          </div>

          {/* Recent Activity */}
          <div className="glass-card" style={{ padding: '22px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Recent Activity</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveTab('my-complaints')}>
                View all
              </button>
            </div>

            {loading ? (
              <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading activity...</div>
            ) : myComplaints.length === 0 ? (
              <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
                You haven&apos;t submitted any grievances yet. Use <strong>Submit Grievance</strong> in the left sidebar to report an issue.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {myComplaints.slice(0, 5).map((c) => (
                  <div
                    key={c.id}
                    onClick={() => openDetailModal(c)}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '14px 16px',
                      borderRadius: '12px',
                      background: 'var(--bg-muted)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.94rem' }}>{c.title}</span>
                        <PriorityBadge priority={c.priority} upvoteCount={c.upvote_count} />
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {c.category} · {c.location_type}
                        {c.hostel_gender ? ` (${c.hostel_gender === 'Female' ? 'Girls Hostel' : 'Boys Hostel'})` : ''} · {formatShortDate(c.created_at)}
                      </div>
                    </div>
                    <StatusBadge status={c.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBMIT GRIEVANCE TAB */}
      {activeTab === 'submit' && (
        <div className="glass-card" style={{ padding: '32px', maxWidth: '820px' }}>
          <form onSubmit={handleSubmitGrievance} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Issue Title */}
            <div>
              <label className="label">{t('label.issueTitle')}</label>
              <input
                type="text"
                className="input"
                placeholder="Enter a short title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            {/* Description with compact Polish Grammar text button */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px' }}>
                <label className="label" style={{ marginBottom: 0 }}>{t('label.description')}</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  {scriptAppliedBanner && (
                    <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--secondary)' }}>
                      ✓ {t('action.polished')}
                    </span>
                  )}
                  <button
                    type="button"
                    className="btn-polish"
                    disabled={!description.trim()}
                    onClick={handleApplyPolishedScript}
                  >
                    <Sparkles size={14} />
                    <span>{t('action.polishGrammar')}</span>
                  </button>
                </div>
              </div>

              <textarea
                className="textarea"
                rows={4}
                style={{ minHeight: '104px' }}
                placeholder="Describe the issue clearly..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </div>

            {/* Category & Location (2-Column Grid) */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <label className="label" style={{ marginBottom: 0 }}>{t('label.category')}</label>
                    {!isCategoryManuallySet && smartPrediction.matchedKeywords.length > 0 && (
                      <span
                        className="badge"
                        style={{
                          background: 'var(--primary-soft)',
                          color: 'var(--primary)',
                          fontSize: '0.66rem',
                          padding: '1px 7px',
                        }}
                      >
                        {t('label.autoDetected')}
                      </span>
                    )}
                  </div>
                  {isCategoryManuallySet && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCategoryManuallySet(false);
                        setCategory(smartPrediction.category);
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        color: 'var(--primary)',
                        cursor: 'pointer',
                      }}
                    >
                      {t('label.autoDetect')}
                    </button>
                  )}
                </div>
                <select
                  className="select"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setIsCategoryManuallySet(true);
                  }}
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="label">{t('label.location')}</label>
                <select
                  className="select"
                  value={locationType}
                  onChange={(e) => setLocationType(e.target.value)}
                >
                  {locationOptions.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {locationType === 'Hostel' && isHosteller && (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: '10px',
                  background: 'var(--secondary-soft)',
                  color: 'var(--secondary)',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                }}
              >
                <Shield size={14} />
                <span>Private to {hostelLabel} only.</span>
              </div>
            )}

            {/* Urgency & Post Anonymously (2-Column Row) */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', alignItems: 'end' }}>
              <PrioritySelector label={t('label.urgency')} value={priority} onChange={setPriority} />

              <div>
                <label className="label">{t('label.privacy')}</label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '9px 14px',
                    borderRadius: '10px',
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border-color)',
                    cursor: 'pointer',
                    gap: '10px',
                    minHeight: '42px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <EyeOff size={16} style={{ color: 'var(--text-secondary)' }} />
                    <span style={{ fontWeight: 600, fontSize: '0.84rem' }}>{t('label.postAnonymously')}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={isAnonymous}
                    onChange={(e) => setIsAnonymous(e.target.checked)}
                    style={{ width: '17px', height: '17px', accentColor: 'var(--primary)' }}
                  />
                </label>
              </div>
            </div>

            {/* Compact Single-Row Attachments Bar */}
            <MediaCaptureUploader
              slim
              files={selectedFiles}
              onChange={setSelectedFiles}
              maxFiles={5}
              label={t('label.attachments')}
            />

            {submitAlert.text && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: submitAlert.type === 'error' ? 'var(--accent-rose-soft)' : 'var(--secondary-soft)',
                  color: submitAlert.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                }}
              >
                {submitAlert.text}
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={submitting} style={{ alignSelf: 'flex-start', padding: '12px 26px' }}>
              {submitting ? <Loader2 size={17} className="spin" /> : <PlusCircle size={17} />}
              <span>{submitting ? t('action.submittingGrievance') : t('action.submitGrievance')}</span>
            </button>
          </form>
        </div>
      )}

      {/* MY COMPLAINTS TAB */}
      {activeTab === 'my-complaints' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div className="pill-group">
            {['All', 'Pending Approval', 'Assigned', 'In Progress', 'Verification Pending', 'Resolved', 'Reopened', 'Rejected'].map((st) => (
              <button
                key={st}
                type="button"
                className={`pill ${myStatusFilter === st ? 'active' : ''}`}
                onClick={() => setMyStatusFilter(st)}
              >
                {st}
              </button>
            ))}
          </div>

          {filteredMyComplaints.length === 0 ? (
            <div className="glass-card" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
              No complaints match the selected filter.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '16px', alignItems: 'start' }}>
              {filteredMyComplaints.map((c) => {
                const cMedia = mediaMap[c.id] || [];
                const cComments = commentsMap[c.id] || [];
                const isCommentsOpen = expandedComments.has(c.id);
                const hasFb = Boolean(feedbackMap[c.id]);
                const upvoted = upvotedIds.has(c.id);

                return (
                  <div
                    key={c.id}
                    className="glass-card glass-card-hover"
                    style={{ padding: '20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '12px' }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '10px' }}>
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
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {formatShortDate(c.created_at)}
                        </span>
                      </div>

                      <h3 style={{ fontSize: '1.02rem', fontWeight: 700, marginBottom: '6px' }}>{c.title}</h3>
                      <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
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
                        {cMedia.length > 0 && (
                          <span className="badge" style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}>
                            {cMedia.length} media
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px', paddingTop: '12px', borderTop: '1px solid var(--border-color)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => handleToggleUpvote(c)}
                          className={`btn btn-sm ${upvoted ? 'btn-primary' : 'btn-outline'}`}
                        >
                          <ThumbsUp size={13} />
                          <span>{c.upvote_count || 0}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleCardComments(c.id)}
                          className={`btn btn-sm ${isCommentsOpen ? 'btn-secondary' : 'btn-outline'}`}
                        >
                          <MessageSquare size={13} />
                          <span>{cComments.length}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleShareComplaint(c)}
                          className="btn btn-outline btn-sm"
                          title="Share complaint to gather upvotes"
                        >
                          <Share2 size={13} />
                          <span>Share</span>
                        </button>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        {canModifyPending(c) && (
                          <>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => openEditModal(c)}
                              title="Edit pending complaint"
                            >
                              <Pencil size={13} />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => openDeletePrompt(c)}
                              title="Delete pending complaint"
                            >
                              <Trash2 size={13} />
                              <span>Delete</span>
                            </button>
                          </>
                        )}
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => openDetailModal(c)}>
                          {c.status === 'Resolved' && !hasFb ? 'Rate / Inspect' : 'Timeline & Details'}
                        </button>
                      </div>
                    </div>

                    {isCommentsOpen && (
                      <ComplaintComments
                        complaintId={c.id}
                        profile={profile}
                        comments={cComments}
                        compact
                        isAnonymous={c.is_anonymous}
                        complaintStudentId={c.student_id}
                        onCommentAdded={(newCm) => handleCommentAdded(c.id, newCm)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PUBLIC CAMPUS FEED TAB */}
      {activeTab === 'public-feed' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
            <div className="pill-group">
              <button
                type="button"
                className={`pill ${feedScopeFilter === 'all' ? 'active' : ''}`}
                onClick={() => setFeedScopeFilter('all')}
              >
                All Visible
              </button>
              <button
                type="button"
                className={`pill ${feedScopeFilter === 'campus' ? 'active' : ''}`}
                onClick={() => setFeedScopeFilter('campus')}
              >
                Campus & Academic
              </button>
              {isHosteller && (
                <button
                  type="button"
                  className={`pill ${feedScopeFilter === 'hostel' ? 'active' : ''}`}
                  onClick={() => setFeedScopeFilter('hostel')}
                >
                  {hostelLabel}
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 260px' }}>
              <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="input"
                style={{ paddingLeft: '36px' }}
                placeholder="Search public campus grievances..."
                value={feedSearch}
                onChange={(e) => setFeedSearch(e.target.value)}
              />
            </div>

            <select
              className="select"
              style={{ width: '220px' }}
              value={feedCategoryFilter}
              onChange={(e) => setFeedCategoryFilter(e.target.value)}
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          {visibleFeedComplaints.length === 0 ? (
            <div className="glass-card" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
              No public grievances found for the active filters.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '16px', alignItems: 'start' }}>
              {visibleFeedComplaints.map((c) => {
                const upvoted = upvotedIds.has(c.id);
                const cComments = commentsMap[c.id] || [];
                const isCommentsOpen = expandedComments.has(c.id);
                const authorType = c.student?.student_type === 'hosteller' ? 'Hosteller' : 'Day Scholar';
                return (
                  <div
                    key={c.id}
                    className="glass-card glass-card-hover"
                    style={{ padding: '20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '12px' }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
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

                      <h3 style={{ fontSize: '1.02rem', fontWeight: 700, marginBottom: '6px' }}>{c.title}</h3>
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

                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px', paddingTop: '12px', borderTop: '1px solid var(--border-color)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => handleToggleUpvote(c)}
                          className={`btn btn-sm ${upvoted ? 'btn-primary' : 'btn-outline'}`}
                        >
                          <ThumbsUp size={13} />
                          <span>{upvoted ? 'Upvoted' : 'Upvote'} ({c.upvote_count || 0})</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleCardComments(c.id)}
                          className={`btn btn-sm ${isCommentsOpen ? 'btn-secondary' : 'btn-outline'}`}
                        >
                          <MessageSquare size={13} />
                          <span>{cComments.length}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleShareComplaint(c)}
                          className="btn btn-outline btn-sm"
                          title="Share complaint to gather upvotes"
                        >
                          <Share2 size={13} />
                          <span>{t('action.share')}</span>
                        </button>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        {canModifyPending(c) && (
                          <>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => openEditModal(c)}
                              title="Edit pending complaint"
                            >
                              <Pencil size={13} />
                              <span>{t('action.edit')}</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => openDeletePrompt(c)}
                              title="Delete pending complaint"
                            >
                              <Trash2 size={13} />
                              <span>{t('action.delete')}</span>
                            </button>
                          </>
                        )}
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => openDetailModal(c)}>
                          {t('action.viewDetails')}
                        </button>
                      </div>
                    </div>

                    {isCommentsOpen && (
                      <ComplaintComments
                        complaintId={c.id}
                        profile={profile}
                        comments={cComments}
                        compact
                        isAnonymous={c.is_anonymous}
                        complaintStudentId={c.student_id}
                        onCommentAdded={(newCm) => handleCommentAdded(c.id, newCm)}
                      />
                    )}
                  </div>
                );
              })}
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
            setActiveTab('my-complaints');
            openDetailModal(found);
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

      {/* DETAIL / TIMELINE / COMMENTS / RATING MODAL */}
      {selectedComplaint && (
        <div className="modal-backdrop" onClick={() => setSelectedComplaint(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '14px' }}>
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginBottom: '8px' }}>
                  <StatusBadge status={selectedComplaint.status} />
                  <span
                    className="badge"
                    style={{
                      background: 'var(--bg-muted)',
                      color: 'var(--text-secondary)',
                      fontFamily: 'monospace',
                      fontSize: '0.72rem',
                    }}
                  >
                    {formatComplaintId(selectedComplaint.id)}
                  </span>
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
                <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>{selectedComplaint.title}</h2>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Submitted on {formatDateTime(selectedComplaint.created_at)} ·{' '}
                  {selectedComplaint.is_anonymous ? 'Anonymous Student' : selectedComplaint.student?.full_name || 'Student'}
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${upvotedIds.has(selectedComplaint.id) ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => handleToggleUpvote(selectedComplaint)}
                  title="Upvote / Like this complaint"
                >
                  <ThumbsUp size={14} />
                  <span>{upvotedIds.has(selectedComplaint.id) ? 'Upvoted' : 'Upvote'} ({selectedComplaint.upvote_count || 0})</span>
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => handleShareComplaint(selectedComplaint)}
                  title="Share complaint to gather upvotes"
                >
                  <Share2 size={14} /> Share
                </button>
                {canModifyPending(selectedComplaint) && (
                  <>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => openEditModal(selectedComplaint)}
                    >
                      <Pencil size={14} /> Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => openDeletePrompt(selectedComplaint)}
                    >
                      <Trash2 size={14} /> Delete
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setSelectedComplaint(null)}
                  aria-label="Close modal"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            <p style={{ fontSize: '0.9rem', lineHeight: 1.55, color: 'var(--text-primary)', marginBottom: '12px' }}>
              {selectedComplaint.description}
            </p>

            <EvidenceGrid mediaList={mediaMap[selectedComplaint.id]} />

            <div style={{ marginTop: '16px' }}>
              <h3 style={{ fontSize: '0.9rem', fontWeight: 700, marginBottom: '8px' }}>{t('label.statusTimeline')}</h3>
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

            {selectedComplaint.student_id === profile?.id && selectedComplaint.status === 'Resolved' && (
              <div
                style={{
                  marginTop: '22px',
                  padding: '18px',
                  borderRadius: '14px',
                  background: 'var(--secondary-soft)',
                  border: '1px solid color-mix(in srgb, var(--secondary) 30%, transparent)',
                }}
              >
                {feedbackMap[selectedComplaint.id] && !feedbackMap[selectedComplaint.id].reopened ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--secondary)', marginBottom: '6px' }}>
                        Your Resolution Feedback ({feedbackMap[selectedComplaint.id].rating}/5 Stars)
                      </div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                        {feedbackMap[selectedComplaint.id].comment}
                      </p>
                    </div>

                    {!showReopenBox ? (
                      <div>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => {
                            setFeedbackComment('');
                            setModalNotice({ type: '', text: '' });
                            setShowReopenBox(true);
                          }}
                        >
                          <RotateCcw size={14} />
                          <span>Reopen Issue</span>
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: '8px', borderTop: '1px solid color-mix(in srgb, var(--border-color) 60%, transparent)' }}>
                        <label className="label" style={{ marginBottom: 0 }}>Reason for Reopening</label>
                        <textarea
                          className="textarea"
                          style={{ minHeight: '72px' }}
                          placeholder="Explain why the issue has recurred or was not resolved..."
                          value={feedbackComment}
                          onChange={(e) => setFeedbackComment(e.target.value)}
                        />
                        {modalNotice.text && (
                          <div
                            style={{
                              padding: '9px 12px',
                              borderRadius: '8px',
                              background: modalNotice.type === 'error' ? 'var(--accent-rose-soft)' : 'var(--bg-surface-solid)',
                              color: modalNotice.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)',
                              fontSize: '0.82rem',
                              fontWeight: 600,
                            }}
                          >
                            {modalNotice.text}
                          </div>
                        )}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={feedbackSubmitting}
                            onClick={() => handleSubmitFeedback(true)}
                          >
                            {feedbackSubmitting ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />}
                            <span>{feedbackSubmitting ? 'Reopening...' : 'Confirm Reopen Issue'}</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={feedbackSubmitting}
                            onClick={() => {
                              setShowReopenBox(false);
                              setModalNotice({ type: '', text: '' });
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '0.95rem' }}>
                      <MessageSquare size={17} style={{ color: 'var(--secondary)' }} />
                      <span>Verify Resolution: Rate Fix or Reopen</span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          style={{
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            padding: '2px',
                            color: star <= rating ? '#F59E0B' : 'var(--text-muted)',
                          }}
                          aria-label={`Rate ${star} stars`}
                        >
                          <Star size={24} fill={star <= rating ? '#F59E0B' : 'none'} />
                        </button>
                      ))}
                      <span style={{ fontSize: '0.82rem', fontWeight: 600, marginLeft: '6px' }}>{rating} / 5</span>
                    </div>

                    <textarea
                      className="textarea"
                      style={{ minHeight: '72px' }}
                      placeholder="Share your feedback or explain why the issue needs to be reopened..."
                      value={feedbackComment}
                      onChange={(e) => setFeedbackComment(e.target.value)}
                    />

                    {modalNotice.text && (
                      <div
                        style={{
                          padding: '9px 12px',
                          borderRadius: '8px',
                          background: modalNotice.type === 'error' ? 'var(--accent-rose-soft)' : 'var(--bg-surface-solid)',
                          color: modalNotice.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                        }}
                      >
                        {modalNotice.text}
                      </div>
                    )}

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={feedbackSubmitting}
                        onClick={() => handleSubmitFeedback(false)}
                      >
                        {feedbackSubmitting ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                        <span>Submit Rating</span>
                      </button>

                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={feedbackSubmitting}
                        onClick={() => handleSubmitFeedback(true)}
                      >
                        <RotateCcw size={14} />
                        <span>Not Fixed — Reopen Complaint</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* EDIT PENDING GRIEVANCE MODAL */}
      {editingComplaint && (
        <div className="modal-backdrop" onClick={() => !editSaving && setEditingComplaint(null)}>
          <div className="modal-card" style={{ maxWidth: '720px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '18px' }}>
              <div>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Edit Pending Grievance</h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                  Available strictly while status is Pending Approval.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={editSaving}
                onClick={() => setEditingComplaint(null)}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label className="label">Grievance Title</label>
                <input
                  type="text"
                  className="input"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px', flexWrap: 'wrap' }}>
                  <label className="label" style={{ marginBottom: 0 }}>Detailed Description</label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setEditShowPolisher((v) => !v)}
                    >
                      <Wand2 size={14} style={{ color: 'var(--secondary)' }} />
                      <span>{editShowPolisher ? 'Hide Script Helper' : 'Fix Grammar & Format Script'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!editDescription.trim()}
                      onClick={handleApplyEditPolishedScript}
                    >
                      <Sparkles size={14} />
                      <span>Polish & Apply Script</span>
                    </button>
                  </div>
                </div>

                <textarea
                  className="textarea"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  required
                />

                {editShowPolisher && (
                  <div
                    style={{
                      marginTop: '10px',
                      padding: '12px 14px',
                      borderRadius: '11px',
                      background: 'var(--secondary-soft)',
                      border: '1px solid color-mix(in srgb, var(--secondary) 28%, transparent)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--secondary)' }}>
                        Suggested Formal Script
                      </span>
                      {editPolishedPreview.formalScript && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={handleApplyEditPolishedScript}
                        >
                          <Check size={13} /> Apply to Description
                        </button>
                      )}
                    </div>
                    <p style={{ fontSize: '0.82rem', lineHeight: 1.5, color: 'var(--text-primary)' }}>
                      {editPolishedPreview.formalScript || 'Enter description text to preview formal script.'}
                    </p>
                    {editAppliedBanner && (
                      <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--secondary)', marginTop: '6px' }}>
                        ✓ Formal script applied!
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: '11px',
                  background: 'var(--primary-soft)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--primary)' }}>
                  Smart Keyword Categorizer: {editSmartPrediction.category}
                  {editSmartPrediction.matchedKeywords.length > 0 && editSmartPrediction.matchedSource
                    ? ` (Matched from ${editSmartPrediction.matchedSource}: "${editSmartPrediction.matchedKeywords[0]}")`
                    : ''}
                </div>
                {editIsCategoryManual && editCategory !== editSmartPrediction.category && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setEditIsCategoryManual(false);
                      setEditCategory(editSmartPrediction.category);
                    }}
                  >
                    Auto-Detect
                  </button>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label className="label" style={{ marginBottom: 0 }}>Category</label>
                    {editIsCategoryManual && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditIsCategoryManual(false);
                          setEditCategory(editSmartPrediction.category);
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          color: 'var(--primary)',
                          cursor: 'pointer',
                        }}
                      >
                        Auto-Detect
                      </button>
                    )}
                  </div>
                  <select
                    className="select"
                    value={editCategory}
                    onChange={(e) => {
                      setEditCategory(e.target.value);
                      setEditIsCategoryManual(true);
                    }}
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="label">Location Area</label>
                  <select
                    className="select"
                    value={editLocationType}
                    onChange={(e) => setEditLocationType(e.target.value)}
                  >
                    {locationOptions.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <PrioritySelector value={editPriority} onChange={setEditPriority} />

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: '11px',
                  background: 'var(--bg-muted)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <EyeOff size={17} style={{ color: 'var(--text-secondary)' }} />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>Submit Anonymously</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      Hide your name & register number on the public campus feed.
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={editIsAnonymous}
                  onChange={(e) => setEditIsAnonymous(e.target.checked)}
                  style={{ width: '18px', height: '18px', accentColor: 'var(--primary)' }}
                />
              </label>

              {/* Existing Evidence Attachments */}
              {editExistingMedia.length > 0 && (
                <div>
                  <label className="label">Existing Attached Evidence ({editExistingMedia.length})</label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '10px' }}>
                    {editExistingMedia.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          position: 'relative',
                          borderRadius: '10px',
                          overflow: 'hidden',
                          border: '1px solid var(--border-color)',
                          background: 'var(--bg-muted)',
                        }}
                      >
                        {m.media_type === 'video' ? (
                          <video src={m.file_url} controls style={{ width: '100%', height: '95px', objectFit: 'cover', display: 'block' }} />
                        ) : (
                          <img src={m.file_url} alt="Attached evidence" style={{ width: '100%', height: '95px', objectFit: 'cover', display: 'block' }} />
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveExistingEditMedia(m)}
                          title="Remove attachment"
                          style={{
                            position: 'absolute',
                            top: '5px',
                            right: '5px',
                            width: '24px',
                            height: '24px',
                            borderRadius: '50%',
                            border: 'none',
                            background: 'rgba(225, 29, 72, 0.9)',
                            color: '#FFFFFF',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Add New Evidence */}
              <MediaCaptureUploader
                files={editNewFiles}
                onChange={setEditNewFiles}
                maxFiles={Math.max(1, 5 - editExistingMedia.length)}
                label="Add Additional Photo / Video Evidence"
              />

              {editError && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: '10px',
                    background: 'var(--accent-rose-soft)',
                    color: 'var(--accent-rose)',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                  }}
                >
                  {editError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '6px' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={editSaving}
                  onClick={() => setEditingComplaint(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={editSaving}>
                  {editSaving ? <Loader2 size={16} className="spin" /> : <Check size={16} />}
                  <span>{editSaving ? 'Saving Changes...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE PENDING COMPLAINT CONFIRMATION MODAL */}
      {deletingComplaint && (
        <div className="modal-backdrop" onClick={() => !deleteBusy && setDeletingComplaint(null)}>
          <div className="modal-card" style={{ maxWidth: '460px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
              <div
                className="kpi-icon-box"
                style={{ background: 'var(--accent-rose-soft)', color: 'var(--accent-rose)', width: '42px', height: '42px' }}
              >
                <Trash2 size={20} />
              </div>
              <div>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Delete Pending Complaint</h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{deletingComplaint.title}</p>
              </div>
            </div>

            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: '16px' }}>
              Delete this pending complaint? Once deleted, it cannot be recovered.
            </p>

            {deleteError && (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: '9px',
                  background: 'var(--accent-rose-soft)',
                  color: 'var(--accent-rose)',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  marginBottom: '14px',
                }}
              >
                {deleteError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={deleteBusy}
                onClick={() => setDeletingComplaint(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={deleteBusy}
                onClick={handleConfirmDelete}
              >
                {deleteBusy ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
                <span>{deleteBusy ? 'Deleting...' : 'Confirm Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FLOATING ACTION TOAST */}
      {actionToast.text && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 80,
            padding: '12px 18px',
            borderRadius: '12px',
            background: actionToast.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)',
            color: '#FFFFFF',
            fontWeight: 700,
            fontSize: '0.86rem',
            boxShadow: '0 12px 28px rgba(15, 23, 42, 0.25)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <CheckCircle2 size={17} />
          <span>{actionToast.text}</span>
        </div>
      )}
    </SidebarLayout>
  );
}
