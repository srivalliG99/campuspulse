import React, { useMemo } from 'react';
import {
  Star,
  Eye,
  Sparkles,
  Award,
  MessageSquare,
} from 'lucide-react';
import { formatComplaintId, formatShortDate } from '../utils/uiHelpers';
import { useLanguage } from '../context/LanguageContext';

function StarDisplay({ rating = 0, size = 14 }) {
  const num = Number(rating) || 0;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', color: 'var(--accent-amber)' }}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Star
          key={s}
          size={size}
          fill={s <= Math.round(num) ? 'currentColor' : 'none'}
          strokeWidth={2}
          style={{ opacity: s <= Math.round(num) ? 1 : 0.35 }}
        />
      ))}
    </span>
  );
}

export default function WorkerFeedbackSection({
  tasks = [],
  completedTasks = [],
  receivedFeedbackMap = {},
  principalTimelineNotes = [],
  onOpenTaskDetails,
}) {
  const { t } = useLanguage();
  const taskById = useMemo(() => {
    const map = {};
    tasks.forEach((t) => {
      map[t.id] = t;
    });
    return map;
  }, [tasks]);

  const receivedReviewData = useMemo(() => {
    const items = [];
    const ratings = [];

    completedTasks.forEach((task) => {
      const cf = receivedFeedbackMap[task.id];
      const numericRating =
        typeof task.student_rating === 'number'
          ? task.student_rating
          : typeof cf?.rating === 'number'
          ? cf.rating
          : null;

      if (numericRating !== null && numericRating > 0) {
        ratings.push(numericRating);
      }

      const commentText = task.student_feedback || cf?.comment || '';
      if (numericRating !== null || commentText) {
        items.push({
          id: `student-${task.id}`,
          source: 'Student Review',
          task,
          rating: numericRating,
          comment: commentText || 'Resolved and rated by student.',
          reopened: Boolean(cf?.reopened),
          date: cf?.created_at || task.created_at,
        });
      }
    });

    principalTimelineNotes.forEach((note) => {
      const linkedTask = taskById[note.complaint_id];
      if (!linkedTask) return;
      items.push({
        id: `principal-${note.id}`,
        source: `Principal Review (${note.changer?.full_name || 'Principal'})`,
        task: linkedTask,
        rating: null,
        comment: note.remarks,
        status: note.status,
        reopened: note.status === 'In Progress',
        date: note.created_at,
      });
    });

    items.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

    const avgRating =
      ratings.length > 0
        ? (ratings.reduce((sum, r) => sum + r, 0) / ratings.length).toFixed(1)
        : null;

    return {
      items,
      avgRating,
      ratedCount: ratings.length,
    };
  }, [completedTasks, receivedFeedbackMap, principalTimelineNotes, taskById]);

  return (
    <div className="glass-card" style={{ padding: '24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '18px' }}>
        <div
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '10px',
            background: 'var(--accent-amber-soft)',
            color: 'var(--accent-amber)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Award size={19} />
        </div>
        <div>
          <h2 style={{ fontSize: '1.08rem', fontWeight: 800 }}>{t('label.ratingsReceivedHeading')}</h2>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {t('label.ratingsReceivedSub')}
          </p>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '14px',
          marginBottom: '22px',
        }}
      >
        <div
          style={{
            padding: '16px',
            borderRadius: '14px',
            background: 'var(--accent-amber-soft)',
            border: '1px solid color-mix(in srgb, var(--accent-amber) 28%, transparent)',
          }}
        >
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-amber)' }}>{t('label.averageStarRating')}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px' }}>
            <span style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--accent-amber)' }}>
              {receivedReviewData.avgRating ? receivedReviewData.avgRating : '—'}
            </span>
            {receivedReviewData.avgRating && (
              <StarDisplay rating={Number(receivedReviewData.avgRating)} size={16} />
            )}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Across resolved tasks
          </div>
        </div>

        <div
          style={{
            padding: '16px',
            borderRadius: '14px',
            background: 'var(--primary-soft)',
            border: '1px solid color-mix(in srgb, var(--primary) 28%, transparent)',
          }}
        >
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--primary)' }}>{t('label.totalRatedTasks')}</div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--primary)', marginTop: '6px' }}>
            {receivedReviewData.ratedCount}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Out of {completedTasks.length} completed {completedTasks.length === 1 ? 'task' : 'tasks'}
          </div>
        </div>

        <div
          style={{
            padding: '16px',
            borderRadius: '14px',
            background: 'var(--secondary-soft)',
            border: '1px solid color-mix(in srgb, var(--secondary) 28%, transparent)',
          }}
        >
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--secondary)' }}>{t('label.feedbackEntries')}</div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--secondary)', marginTop: '6px' }}>
            {receivedReviewData.items.length}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Student &amp; Principal notes
          </div>
        </div>
      </div>

      {/* Feedback & Ratings List */}
      {receivedReviewData.items.length === 0 ? (
        <div
          style={{
            padding: '36px 24px',
            borderRadius: '12px',
            background: 'var(--bg-muted)',
            textAlign: 'center',
            color: 'var(--text-muted)',
          }}
        >
          <Star size={28} style={{ opacity: 0.4, marginBottom: '8px' }} />
          <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
            No completed tasks have been rated yet
          </div>
          <div style={{ fontSize: '0.82rem' }}>
            Student star ratings and Principal verification comments on your resolved work orders will appear here.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {receivedReviewData.items.map((item) => (
            <div
              key={item.id}
              style={{
                padding: '16px',
                borderRadius: '12px',
                background: 'var(--bg-muted)',
                border: '1px solid var(--border-color)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                  <span
                    className="badge"
                    style={{
                      background: 'var(--bg-surface-solid)',
                      color: 'var(--text-secondary)',
                      fontFamily: 'monospace',
                      fontSize: '0.72rem',
                    }}
                  >
                    {formatComplaintId(item.task.id)}
                  </span>
                  <span
                    className="badge"
                    style={{
                      background: item.source.startsWith('Principal') ? 'var(--secondary-soft)' : 'var(--accent-amber-soft)',
                      color: item.source.startsWith('Principal') ? 'var(--secondary)' : 'var(--accent-amber)',
                    }}
                  >
                    {item.source.startsWith('Principal') ? <Sparkles size={11} /> : <MessageSquare size={11} />}
                    <span>{item.source}</span>
                  </span>
                  {item.reopened && (
                    <span className="badge" style={{ background: 'var(--accent-rose-soft)', color: 'var(--accent-rose)' }}>
                      Rework / Reopened
                    </span>
                  )}
                  {item.rating ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 700, fontSize: '0.82rem', color: 'var(--accent-amber)' }}>
                      <StarDisplay rating={item.rating} size={13} />
                      <span>({item.rating}/5)</span>
                    </span>
                  ) : null}
                </div>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  Completed {formatShortDate(item.date)}
                </span>
              </div>

              <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{item.task.title}</div>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                &ldquo;{item.comment}&rdquo;
              </p>

              {onOpenTaskDetails && (
                <div>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => onOpenTaskDetails(item.task)}
                  >
                    <Eye size={13} /> {t('action.viewDetails')}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
