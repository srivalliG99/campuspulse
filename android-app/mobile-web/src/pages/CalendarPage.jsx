import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Clock,
  ArrowRight,
  Loader2,
  Calendar as CalendarIcon,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { useLanguage } from '../context/LanguageContext';
import StatusBadge from '../components/StatusBadge';
import { formatComplaintId } from '../utils/uiHelpers';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const AMBER_EVENT_STATUSES = new Set(['Pending Approval', 'Reopened']);
const BLUE_EVENT_STATUSES = new Set(['Assigned', 'In Progress', 'Verification Pending', 'Approved']);
const GREEN_EVENT_STATUSES = new Set(['Resolved']);

function toLocalDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDisplayDate(dateObj) {
  return dateObj.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatTimeOnly(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDayActionSummary(latestEvent, totalEventsOnDay) {
  const timeStr = formatTimeOnly(latestEvent?.created_at);
  const status = latestEvent?.status || 'Pending Approval';
  const remarksLower = (latestEvent?.remarks || '').toLowerCase();

  let label = status;
  if (status === 'Pending Approval') {
    label = remarksLower.includes('edited')
      ? 'Edited before approval'
      : 'Submitted by student';
  } else if (status === 'Assigned') {
    label = 'Principal Approved & Assigned';
  } else if (status === 'In Progress') {
    label = 'Work Started (In Progress)';
  } else if (status === 'Verification Pending') {
    label = 'Before & After Proof Uploaded';
  } else if (status === 'Resolved') {
    label = 'Marked Resolved';
  } else if (status === 'Reopened') {
    label = 'Reopened for Rework';
  } else if (status === 'Rejected') {
    label = 'Marked Rejected';
  }

  const base = `${label} • ${timeStr}`;
  return totalEventsOnDay > 1 ? `${base} (${totalEventsOnDay} updates)` : base;
}

export default function CalendarPage({ profile, onViewComplaintDetails }) {
  const { t } = useLanguage();
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toLocalDateKey(today), [today]);

  const [viewYear, setViewYear] = useState(() => today.getFullYear());
  const [viewMonth, setViewMonth] = useState(() => today.getMonth()); // 0-indexed
  const [selectedDateKey, setSelectedDateKey] = useState(() => todayKey);

  const [complaints, setComplaints] = useState([]);
  const [timelineMap, setTimelineMap] = useState({});
  const [loading, setLoading] = useState(true);

  const fetchCalendarData = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);
    try {
      let query = supabase
        .from('complaints')
        .select('*, student:profiles!student_id(id, full_name, student_type, gender)')
        .order('created_at', { ascending: false });

      if (profile.role === 'student') {
        query = query.eq('student_id', profile.id);
      } else if (profile.role === 'worker') {
        query = query.eq('assigned_worker_id', profile.id);
      }

      const { data: cData, error: cErr } = await query;
      if (cErr) throw cErr;

      // Enforce strict role privacy on calendar entries
      const visible = (cData || []).filter((c) => {
        if (profile.role === 'student') return c.student_id === profile.id;
        if (profile.role === 'worker') return c.assigned_worker_id === profile.id;
        return true;
      });

      setComplaints(visible);

      const visibleIds = visible.map((c) => c.id);
      if (visibleIds.length === 0) {
        setTimelineMap({});
        return;
      }

      const { data: tlData } = await supabase
        .from('status_timeline')
        .select('id, complaint_id, status, remarks, created_at')
        .in('complaint_id', visibleIds)
        .order('created_at', { ascending: true });

      const tMap = {};
      (tlData || []).forEach((tl) => {
        if (!tMap[tl.complaint_id]) tMap[tl.complaint_id] = [];
        tMap[tl.complaint_id].push(tl);
      });
      setTimelineMap(tMap);
    } catch (err) {
      console.error('Error loading calendar data:', err);
    } finally {
      setLoading(false);
    }
  }, [profile?.id, profile?.role]);

  useEffect(() => {
    fetchCalendarData();

    const channel = supabase
      .channel(`calendar-sync-${profile?.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'complaints' }, () => {
        fetchCalendarData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'status_timeline' }, () => {
        fetchCalendarData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchCalendarData, profile?.id]);

  // Index every timeline event (plus submission fallback) strictly by local YYYY-MM-DD
  const activityByDate = useMemo(() => {
    const dateMap = {};

    const ensureDayEvent = (dateKey, complaint, eventObj) => {
      if (!dateMap[dateKey]) {
        dateMap[dateKey] = new Map();
      }
      const byComplaint = dateMap[dateKey];
      if (!byComplaint.has(complaint.id)) {
        byComplaint.set(complaint.id, {
          complaint,
          events: [],
        });
      }
      byComplaint.get(complaint.id).events.push(eventObj);
    };

    complaints.forEach((c) => {
      const createdKey = c.created_at ? toLocalDateKey(new Date(c.created_at)) : null;
      const rawTimeline = timelineMap[c.id] || [];

      const hasTimelineOnCreatedDate =
        Boolean(createdKey) &&
        rawTimeline.some(
          (entry) => entry.created_at && toLocalDateKey(new Date(entry.created_at)) === createdKey
        );

      const combinedEvents = [...rawTimeline];
      if (createdKey && !hasTimelineOnCreatedDate) {
        combinedEvents.unshift({
          id: `submitted-${c.id}`,
          complaint_id: c.id,
          status: 'Pending Approval',
          remarks: 'Grievance submitted by student for Principal review.',
          created_at: c.created_at,
        });
      }

      combinedEvents.sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));

      combinedEvents.forEach((ev) => {
        if (!ev.created_at) return;
        const evKey = toLocalDateKey(new Date(ev.created_at));
        ensureDayEvent(evKey, c, ev);
      });
    });

    const finalized = {};
    Object.entries(dateMap).forEach(([dateKey, byComplaint]) => {
      const dayBuckets = Array.from(byComplaint.values()).map((bucket) => {
        const sortedEvents = [...bucket.events].sort(
          (a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0)
        );
        const latestEvent = sortedEvents[sortedEvents.length - 1];
        return {
          complaint: bucket.complaint,
          events: sortedEvents,
          latestEvent,
          latestStatusOnDay: latestEvent?.status || bucket.complaint.status,
          latestTimeOnDay: latestEvent?.created_at || bucket.complaint.created_at,
        };
      });

      dayBuckets.sort(
        (a, b) => new Date(b.latestTimeOnDay || 0) - new Date(a.latestTimeOnDay || 0)
      );
      finalized[dateKey] = dayBuckets;
    });

    return finalized;
  }, [complaints, timelineMap]);

  // Calendar Grid cells (leading blanks + days in month)
  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ empty: true, key: `empty-${i}` });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateObj = new Date(viewYear, viewMonth, day);
      const dateKey = toLocalDateKey(dateObj);
      cells.push({
        empty: false,
        day,
        dateObj,
        dateKey,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthTitle = useMemo(
    () =>
      new Date(viewYear, viewMonth, 1).toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
      }),
    [viewYear, viewMonth]
  );

  const selectedDateObj = useMemo(() => {
    const [y, m, d] = selectedDateKey.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }, [selectedDateKey]);

  const selectedDayBuckets = activityByDate[selectedDateKey] || [];

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDateKey(todayKey);
  };

  return (
    <div className="calendar-layout">
      {/* Left: Monthly Calendar Grid */}
      <section className="glass-card" style={{ padding: '18px' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '18px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              className="kpi-icon-box"
              style={{ background: 'var(--primary-soft)', color: 'var(--primary)', width: '40px', height: '40px' }}
            >
              <CalendarDays size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.12rem', fontWeight: 800 }}>{monthTitle}</h2>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {t('label.calendarSubtitle')}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handlePrevMonth}
              aria-label="Previous Month"
            >
              <ChevronLeft size={16} />
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleJumpToday}>
              {t('action.today')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleNextMonth}
              aria-label="Next Month"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {/* Day-of-week header */}
        <div className="calendar-grid-7" style={{ marginBottom: '8px' }}>
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              style={{
                textAlign: 'center',
                fontSize: '0.72rem',
                fontWeight: 700,
                color: 'var(--text-muted)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                padding: '4px 0',
              }}
            >
              {day}
            </div>
          ))}
        </div>

        {/* 7-Column Calendar Cells */}
        <div className="calendar-grid-7">
          {calendarCells.map((cell) => {
            if (cell.empty) {
              return <div key={cell.key} style={{ minHeight: '60px' }} />;
            }

            const dayBuckets = activityByDate[cell.dateKey] || [];
            const dayEvents = dayBuckets.flatMap((b) => b.events);
            const isToday = cell.dateKey === todayKey;
            const isSelected = cell.dateKey === selectedDateKey;

            const hasAmber = dayEvents.some((ev) => AMBER_EVENT_STATUSES.has(ev.status));
            const hasBlue = dayEvents.some((ev) => BLUE_EVENT_STATUSES.has(ev.status));
            const hasGreen = dayEvents.some((ev) => GREEN_EVENT_STATUSES.has(ev.status));

            const badgeBg = hasAmber
              ? '#D97706'
              : hasBlue
                ? '#2563EB'
                : hasGreen
                  ? '#059669'
                  : 'var(--text-muted)';

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => setSelectedDateKey(cell.dateKey)}
                className={`calendar-day-cell ${isSelected ? 'selected' : ''} ${isToday ? 'today' : ''}`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '3px' }}>
                  <span
                    style={{
                      fontWeight: isToday || isSelected ? 800 : 600,
                      fontSize: '0.82rem',
                      color: isToday ? 'var(--secondary)' : isSelected ? 'var(--primary)' : 'var(--text-primary)',
                    }}
                  >
                    {cell.day}
                  </span>

                  {dayBuckets.length > 0 && (
                    <span
                      title={`${dayBuckets.length} distinct ${dayBuckets.length === 1 ? 'complaint' : 'complaints'} active on this date`}
                      style={{
                        minWidth: '18px',
                        height: '16px',
                        padding: '0 4px',
                        borderRadius: '999px',
                        background: badgeBg,
                        color: '#FFFFFF',
                        fontSize: '0.65rem',
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {dayBuckets.length}
                    </span>
                  )}
                </div>

                {/* Mini status dots strictly for statuses logged ON THIS DATE */}
                {dayBuckets.length > 0 ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '3px', marginTop: '4px', flexWrap: 'wrap' }}>
                    {hasAmber && (
                      <span
                        title="Pending Approval / Reopened logged on this date"
                        style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#D97706' }}
                      />
                    )}
                    {hasBlue && (
                      <span
                        title="Assigned / In Progress / Verification Pending logged on this date"
                        style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#2563EB' }}
                      />
                    )}
                    {hasGreen && (
                      <span
                        title="Resolved logged on this date"
                        style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#059669' }}
                      />
                    )}
                  </div>
                ) : (
                  <span style={{ fontSize: '0.68rem', color: 'transparent' }}>·</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Status Legend */}
        <div
          style={{
            marginTop: '16px',
            paddingTop: '12px',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '14px',
            fontSize: '0.74rem',
            color: 'var(--text-secondary)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: '#D97706' }} />
            Pending / Reopened
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: '#2563EB' }} />
            Assigned / In Progress / Verification
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: '#059669' }} />
            Resolved
          </span>
        </div>
      </section>

      {/* Right: Compact Selected Date Panel */}
      <section className="glass-card" style={{ padding: '18px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            marginBottom: '16px',
            paddingBottom: '12px',
            borderBottom: '1px solid var(--border-color)',
          }}
        >
          <div>
            <h2 style={{ fontSize: '1.08rem', fontWeight: 800 }}>
              {t('label.activityOn')} {formatDisplayDate(selectedDateObj)}
            </h2>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              {selectedDateKey === todayKey ? `${t('action.today')} · ` : ''}
              {selectedDayBuckets.length} {selectedDayBuckets.length === 1 ? 'complaint' : 'complaints'} with activity
            </p>
          </div>
          <span
            className="badge"
            style={{
              background: 'var(--primary-soft)',
              color: 'var(--primary)',
              fontSize: '0.78rem',
            }}
          >
            {selectedDayBuckets.length}
          </span>
        </div>

        {loading ? (
          <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <Loader2 size={18} className="spin" />
            <span>Loading calendar activity...</span>
          </div>
        ) : selectedDayBuckets.length === 0 ? (
          <div style={{ padding: '42px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <CalendarIcon size={34} style={{ opacity: 0.45, marginBottom: '10px' }} />
            <div style={{ fontWeight: 600, fontSize: '0.92rem', color: 'var(--text-secondary)' }}>
              {t('label.noCalendarActivity')}
            </div>
            <div style={{ fontSize: '0.78rem', marginTop: '4px' }}>
              Select another highlighted date on the calendar to inspect that day&apos;s activity.
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {selectedDayBuckets.map((bucket) => {
              const { complaint: c, events, latestEvent, latestStatusOnDay, latestTimeOnDay } = bucket;
              const summaryText = formatDayActionSummary(latestEvent, events.length);

              return (
                <div
                  key={c.id}
                  style={{
                    padding: '14px 15px',
                    borderRadius: '12px',
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  {/* Top Row: Status badge for that specific date, #CP ID, and exact time */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <StatusBadge status={latestStatusOnDay} />
                      <span
                        className="badge"
                        style={{
                          background: 'var(--bg-surface-solid)',
                          color: 'var(--text-secondary)',
                          fontFamily: 'monospace',
                          fontSize: '0.7rem',
                        }}
                      >
                        {formatComplaintId(c.id)}
                      </span>
                    </div>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <Clock size={12} /> {formatTimeOnly(latestTimeOnDay)}
                    </span>
                  </div>

                  {/* Middle Row: 1-line Title + Concise action summary + Category tag */}
                  <div style={{ minWidth: 0 }}>
                    <h3
                      title={c.title}
                      style={{
                        fontSize: '0.95rem',
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        marginBottom: '6px',
                      }}
                    >
                      {c.title}
                    </h3>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                        {summaryText}
                      </span>
                      <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                        {c.category}
                      </span>
                    </div>
                  </div>

                  {/* Bottom Row: Single View Details navigation button */}
                  {onViewComplaintDetails && (
                    <div style={{ paddingTop: '6px', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => onViewComplaintDetails(c)}
                      >
                        <span>{t('action.viewDetails')}</span>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
