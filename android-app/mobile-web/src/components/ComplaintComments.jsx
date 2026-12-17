import React, { useState } from 'react';
import { Send, Loader2, MessageSquare } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { formatDateTime } from '../utils/uiHelpers';
import { useNetwork } from '../context/NetworkContext';

function getCommentRoleBadge(role) {
  switch (role) {
    case 'principal':
      return { label: 'PRINCIPAL', bg: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' };
    case 'worker':
      return { label: 'WORKER', bg: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' };
    default:
      return { label: 'STUDENT', bg: 'var(--secondary-soft)', color: 'var(--secondary)' };
  }
}

export default function ComplaintComments({
  complaintId,
  profile,
  comments = [],
  onCommentAdded,
  compact = false,
  isAnonymous = false,
  complaintStudentId = null,
}) {
  const [text, setText] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');
  const { requireOnline } = useNetwork();

  const handlePost = async (e) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || !profile?.id || posting) return;
    if (!requireOnline((msg) => setError(msg))) return;

    setPosting(true);
    setError('');
    try {
      const { data, error: insertErr } = await supabase
        .from('complaint_comments')
        .insert({
          complaint_id: complaintId,
          user_id: profile.id,
          comment_text: clean,
        })
        .select('*, author:profiles!user_id(full_name, role)')
        .single();

      if (insertErr) throw insertErr;
      setText('');
      if (onCommentAdded) onCommentAdded(data);
    } catch (err) {
      setError(err.message || 'Could not post comment.');
    } finally {
      setPosting(false);
    }
  };

  return (
    <div
      style={{
        marginTop: compact ? '12px' : '18px',
        padding: compact ? '12px' : '16px',
        borderRadius: '12px',
        background: 'var(--bg-muted)',
        border: '1px solid var(--border-color)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '7px',
          fontSize: '0.82rem',
          fontWeight: 700,
          color: 'var(--text-primary)',
          marginBottom: '10px',
        }}
      >
        <MessageSquare size={14} style={{ color: 'var(--primary)' }} />
        <span>Discussion & Comments ({comments.length})</span>
      </div>

      {comments.length === 0 ? (
        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '10px' }}>
          No comments yet. Start the discussion below.
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            maxHeight: compact ? '200px' : '260px',
            overflowY: 'auto',
            marginBottom: '10px',
          }}
        >
          {comments.map((c) => {
            const roleBadge = getCommentRoleBadge(c.author?.role);
            const maskAuthor =
              isAnonymous &&
              profile?.role !== 'principal' &&
              c.user_id === complaintStudentId;
            const displayName = maskAuthor
              ? 'Anonymous Student'
              : c.author?.full_name || 'Campus Member';

            return (
              <div
                key={c.id}
                style={{
                  padding: '9px 12px',
                  borderRadius: '10px',
                  background: 'var(--bg-surface-solid)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--text-primary)' }}>
                      {displayName}
                    </span>
                    <span
                      className="badge"
                      style={{
                        background: roleBadge.bg,
                        color: roleBadge.color,
                        fontSize: '0.62rem',
                        padding: '1px 7px',
                      }}
                    >
                      {roleBadge.label}
                    </span>
                  </div>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                    {formatDateTime(c.created_at)}
                  </span>
                </div>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '5px', lineHeight: 1.45 }}>
                  {c.comment_text}
                </p>
              </div>
            );
          })}
        </div>
      )}

      <form onSubmit={handlePost} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <input
          type="text"
          className="input"
          style={{ padding: '8px 12px', fontSize: '0.82rem' }}
          placeholder="Write a comment..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={posting}
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={posting || !text.trim()}
        >
          {posting ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
          <span>Send</span>
        </button>
      </form>

      {error && (
        <div style={{ fontSize: '0.76rem', color: 'var(--accent-rose)', marginTop: '6px', fontWeight: 600 }}>
          {error}
        </div>
      )}
    </div>
  );
}
