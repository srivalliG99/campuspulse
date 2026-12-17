import React, { useState } from 'react';
import {
  User,
  Lock,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Trash2,
  AlertTriangle,
  X,
  Globe,
  Check,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { useLanguage } from '../context/LanguageContext';
import { useNetwork } from '../context/NetworkContext';
import { useBackHandler } from '../utils/backButton';
import { TRANSLATIONS } from '../utils/translations';
import PasswordInput from '../components/PasswordInput';
import { getInitials } from '../utils/uiHelpers';

export default function SettingsPage({ profile, onAccountDeleted }) {
  const { language, setLanguage, languages, t } = useLanguage();
  const { requireOnline } = useNetwork();
  const isStudent = profile?.role === 'student';

  // Portal Language toast
  const [languageFeedback, setLanguageFeedback] = useState('');

  // Security — Change Password
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState({ type: '', text: '' });

  // Danger Zone — Delete Account
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useBackHandler(deleteModalOpen && !deleting, () => setDeleteModalOpen(false), 35);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (passwordSaving) return;
    setPasswordFeedback({ type: '', text: '' });

    if (newPassword.length < 6) {
      setPasswordFeedback({ type: 'error', text: 'Password must be at least 6 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }
    if (!requireOnline((msg) => setPasswordFeedback({ type: 'error', text: msg }))) return;

    setPasswordSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback({ type: 'success', text: 'Password changed successfully!' });
    } catch (err) {
      setPasswordFeedback({ type: 'error', text: err.message || 'Failed to update password.' });
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    if (deleting) return;
    if (deleteConfirmText.trim() !== 'DELETE') {
      setDeleteError('Please type DELETE in uppercase to confirm.');
      return;
    }
    if (!requireOnline((msg) => setDeleteError(msg))) return;

    setDeleting(true);
    setDeleteError('');
    try {
      const { error } = await supabase.rpc('delete_own_account');
      if (error) throw error;

      try {
        sessionStorage.removeItem('campuspulse_pending_complaint');
        sessionStorage.setItem(
          'campuspulse_account_deleted_msg',
          'Your account has been permanently deleted'
        );
      } catch {
        // ignore storage errors
      }

      await supabase.auth.signOut();
      setDeleteModalOpen(false);
      if (onAccountDeleted) {
        await onAccountDeleted();
      }
    } catch (err) {
      setDeleteError(err.message || 'Could not delete account. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  const rawDob = profile?.date_of_birth || profile?.dob;
  const formattedDob = rawDob ? String(rawDob).slice(0, 10) : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '860px', margin: '0 auto' }}>
      {/* Card 1: Read-Only Account Summary */}
      <section className="glass-card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
          <div
            className="kpi-icon-box"
            style={{ background: 'var(--primary-soft)', color: 'var(--primary)', width: '40px', height: '40px' }}
          >
            <User size={20} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 style={{ fontSize: '1.08rem', fontWeight: 700 }}>{t('label.accountSummary')}</h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Essential personal details synced from My Profile (read-only).
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '16px' }}>
          {profile?.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={profile.full_name}
              style={{
                width: '56px',
                height: '56px',
                minWidth: '56px',
                minHeight: '56px',
                aspectRatio: '1 / 1',
                flexShrink: 0,
                borderRadius: '9999px',
                objectFit: 'cover',
                border: '3px solid var(--primary)',
              }}
            />
          ) : (
            <div
              style={{
                width: '56px',
                height: '56px',
                minWidth: '56px',
                minHeight: '56px',
                aspectRatio: '1 / 1',
                flexShrink: 0,
                borderRadius: '9999px',
                background: 'linear-gradient(135deg, var(--primary), var(--secondary))',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.15rem',
                fontWeight: 800,
              }}
            >
              {getInitials(profile?.full_name)}
            </div>
          )}

          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: '1.02rem', color: 'var(--text-primary)', overflowWrap: 'anywhere' }}>
              {profile?.full_name || 'Campus User'}
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              Edit personal or academic details anytime in My Profile.
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
          <div>
            <label className="label">Full Name</label>
            <input
              type="text"
              className="input"
              value={profile?.full_name || '—'}
              readOnly
              disabled
              style={{ opacity: 0.85 }}
            />
          </div>

          <div>
            <label className="label">Email Address</label>
            <input
              type="email"
              className="input"
              value={profile?.email || '—'}
              readOnly
              disabled
              style={{ opacity: 0.85 }}
            />
          </div>

          {isStudent && (
            <div>
              <label className="label">Register Number</label>
              <input
                type="text"
                className="input"
                value={profile?.register_number || '—'}
                readOnly
                disabled
                style={{ opacity: 0.85 }}
              />
            </div>
          )}

          <div>
            <label className="label">Mobile Number</label>
            <input
              type="text"
              className="input"
              value={profile?.phone_number || 'Not set'}
              readOnly
              disabled
              style={{ opacity: 0.85 }}
            />
          </div>

          <div>
            <label className="label">Date of Birth (DOB)</label>
            <input
              type="text"
              className="input"
              value={formattedDob || 'Not set'}
              readOnly
              disabled
              style={{ opacity: 0.85 }}
            />
          </div>
        </div>
      </section>

      {/* Card 2: Portal Language Selector */}
      <section className="glass-card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '18px' }}>
          <div
            className="kpi-icon-box"
            style={{ background: 'var(--primary-soft)', color: 'var(--primary)', width: '40px', height: '40px' }}
          >
            <Globe size={20} />
          </div>
          <div>
            <h2 style={{ fontSize: '1.08rem', fontWeight: 700 }}>{t('label.portalLanguage')}</h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              {t('label.portalLanguageSubtitle')}
            </p>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: '12px',
          }}
        >
          {languages.map((lang) => {
            const active = language === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => {
                  setLanguage(lang.code);
                  setLanguageFeedback(
                    TRANSLATIONS[lang.code]?.['msg.languageChanged'] || 'Language updated!'
                  );
                }}
                style={{
                  padding: '14px 16px',
                  borderRadius: '13px',
                  border: active ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                  background: active ? 'var(--primary-soft)' : 'var(--bg-surface-solid)',
                  color: active ? 'var(--primary)' : 'var(--text-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.16s ease',
                }}
              >
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.96rem' }}>{lang.nativeLabel}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {lang.englishLabel}
                  </div>
                </div>
                {active && (
                  <span
                    style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      background: 'var(--primary)',
                      color: '#FFFFFF',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Check size={13} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {languageFeedback && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 14px',
              borderRadius: '10px',
              background: 'var(--secondary-soft)',
              color: 'var(--secondary)',
              fontSize: '0.84rem',
              fontWeight: 600,
              marginTop: '14px',
            }}
          >
            <CheckCircle2 size={16} />
            <span>{languageFeedback}</span>
          </div>
        )}
      </section>

      {/* Card 3: Security — Change Password */}
      <section className="glass-card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
          <div
            className="kpi-icon-box"
            style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)', width: '40px', height: '40px' }}
          >
            <Lock size={20} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 style={{ fontSize: '1.08rem', fontWeight: 700 }}>{t('label.securityChangePassword')}</h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Choose a strong password of at least 6 characters to protect your account.
            </p>
          </div>
        </div>

        <form onSubmit={handleChangePassword} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', alignItems: 'end' }}>
          <div>
            <label className="label">New Password</label>
            <PasswordInput
              placeholder="Minimum 6 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              autoComplete="new-password"
            />
          </div>

          <div>
            <label className="label">Confirm New Password</label>
            <PasswordInput
              placeholder="Re-enter password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              autoComplete="new-password"
            />
          </div>

          <div>
            <button type="submit" className="btn btn-amber" style={{ width: '100%' }} disabled={passwordSaving}>
              {passwordSaving ? <Loader2 size={16} className="spin" /> : <Lock size={16} />}
              <span>{passwordSaving ? 'Updating...' : t('action.updatePassword')}</span>
            </button>
          </div>
        </form>

        {passwordFeedback.text && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 14px',
              borderRadius: '10px',
              background:
                passwordFeedback.type === 'error' ? 'var(--accent-rose-soft)' : 'var(--secondary-soft)',
              color: passwordFeedback.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)',
              fontSize: '0.84rem',
              fontWeight: 600,
              marginTop: '14px',
            }}
          >
            {passwordFeedback.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
            <span>{passwordFeedback.text}</span>
          </div>
        )}
      </section>

      {/* Card 3: Danger Zone — Delete Account */}
      <section
        className="glass-card"
        style={{
          padding: '16px',
          border: '1px solid color-mix(in srgb, var(--accent-rose) 38%, transparent)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', maxWidth: '580px' }}>
            <div
              className="kpi-icon-box"
              style={{ background: 'var(--accent-rose-soft)', color: 'var(--accent-rose)', width: '40px', height: '40px' }}
            >
              <AlertTriangle size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.08rem', fontWeight: 700, color: 'var(--accent-rose)' }}>
                {t('label.dangerZoneDeleteAccount')}
              </h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '4px', lineHeight: 1.5 }}>
                Deleting your account permanently removes your CampusPulse profile, personal details, and login credentials. This action cannot be undone.
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              setDeleteConfirmText('');
              setDeleteError('');
              setDeleteModalOpen(true);
            }}
          >
            <Trash2 size={16} />
            <span>{t('action.deleteAccount')}</span>
          </button>
        </div>
      </section>

      {/* About Footer */}
      <footer
        className="glass-card"
        style={{
          padding: '14px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          fontSize: '0.8rem',
          color: 'var(--text-muted)',
        }}
      >
        <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
          About CampusPulse
        </span>
        <span>
          CampusPulse v1.0 · Build 2026
        </span>
      </footer>

      {/* Delete Account Confirmation Modal */}
      {deleteModalOpen && (
        <div className="modal-backdrop" onClick={() => !deleting && setDeleteModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '470px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  className="kpi-icon-box"
                  style={{ background: 'var(--accent-rose-soft)', color: 'var(--accent-rose)', width: '40px', height: '40px' }}
                >
                  <Trash2 size={19} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.12rem', fontWeight: 800 }}>Confirm Account Deletion</h3>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{profile?.email}</p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={deleting}
                onClick={() => setDeleteModalOpen(false)}
                aria-label="Close confirmation"
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: '14px' }}>
              This will permanently erase your profile and authentication credentials from CampusPulse. Type{' '}
              <strong style={{ color: 'var(--accent-rose)' }}>DELETE</strong> below to confirm.
            </p>

            <form onSubmit={handleDeleteAccount} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label className="label">Type DELETE to confirm</label>
                <input
                  type="text"
                  className="input"
                  placeholder="DELETE"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  disabled={deleting}
                  autoFocus
                />
              </div>

              {deleteError && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '9px 12px',
                    borderRadius: '9px',
                    background: 'var(--accent-rose-soft)',
                    color: 'var(--accent-rose)',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                  }}
                >
                  <AlertCircle size={15} />
                  <span>{deleteError}</span>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={deleting}
                  onClick={() => setDeleteModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-danger btn-sm"
                  disabled={deleting || deleteConfirmText.trim() !== 'DELETE'}
                >
                  {deleting ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
                  <span>{deleting ? 'Deleting Account...' : 'Confirm Delete Account'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
