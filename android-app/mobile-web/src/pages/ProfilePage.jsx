import React, { useEffect, useState } from 'react';
import {
  UserCircle,
  Upload,
  Pencil,
  X,
  Check,
  CheckCircle2,
  AlertCircle,
  Loader2,
  BadgeCheck,
  Mail,
  Phone,
  Calendar,
  GraduationCap,
  Building2,
  Home,
} from 'lucide-react';
import { supabase, MEDIA_BUCKET } from '../supabaseClient';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { useNetwork } from '../context/NetworkContext';
import { WORKER_DEPARTMENTS } from '../utils/categorizer';
import { getInitials, getRoleBadgeInfo, sanitizeFileName, validateBatchAndGraduationYear } from '../utils/uiHelpers';

const ACADEMIC_DEPARTMENTS = [
  'CSE (Cybersecurity)',
  'CSE',
  'ECE',
  'EEE',
  'MECH',
  'IT',
  'AI & DS',
  'CIVIL',
  'Administration',
];

export default function ProfilePage({ profile, onProfileUpdate }) {
  const { theme } = useTheme();
  const { t } = useLanguage();
  const isStudent = profile?.role === 'student';
  const isWorker = profile?.role === 'worker';
  const roleBadge = getRoleBadgeInfo(profile);

  const extractDob = (src) => {
    const raw = src?.date_of_birth || src?.dob;
    return raw ? String(raw).slice(0, 10) : '';
  };

  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [phoneNumber, setPhoneNumber] = useState(profile?.phone_number || '');
  const [dateOfBirth, setDateOfBirth] = useState(() => extractDob(profile));
  const [registerNumber, setRegisterNumber] = useState(profile?.register_number || '');
  const [gender, setGender] = useState(profile?.gender || 'Female');
  const [studentType, setStudentType] = useState(profile?.student_type || 'hosteller');
  const [academicDepartment, setAcademicDepartment] = useState(profile?.academic_department || '');
  const [department, setDepartment] = useState(profile?.department || WORKER_DEPARTMENTS[0]);
  const [batch, setBatch] = useState(profile?.batch || '');
  const [graduationYear, setGraduationYear] = useState(profile?.graduation_year || '');

  const [avatarUploading, setAvatarUploading] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const { requireOnline } = useNetwork();

  const syncFieldsFromProfile = (src) => {
    setFullName(src?.full_name || '');
    setPhoneNumber(src?.phone_number || '');
    setDateOfBirth(extractDob(src));
    setRegisterNumber(src?.register_number || '');
    setGender(src?.gender || 'Female');
    setStudentType(src?.student_type || 'hosteller');
    setAcademicDepartment(src?.academic_department || '');
    setDepartment(src?.department || WORKER_DEPARTMENTS[0]);
    setBatch(src?.batch || '');
    setGraduationYear(src?.graduation_year || '');
  };

  useEffect(() => {
    syncFieldsFromProfile(profile);
  }, [profile]);

  const handleStartEditing = () => {
    setFeedback({ type: '', text: '' });
    setIsEditing(true);
  };

  const handleCancelEditing = () => {
    syncFieldsFromProfile(profile);
    setFeedback({ type: '', text: '' });
    setIsEditing(false);
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || avatarUploading) return;
    if (!requireOnline((msg) => setFeedback({ type: 'error', text: msg }))) {
      e.target.value = '';
      return;
    }
    setFeedback({ type: '', text: '' });
    setAvatarUploading(true);
    try {
      const path = `avatars/${profile.id}/${Date.now()}_${sanitizeFileName(file.name)}`;
      const { error: uploadErr } = await supabase.storage
        .from(MEDIA_BUCKET)
        .upload(path, file, { upsert: true });

      if (uploadErr) throw uploadErr;

      const { data: urlData } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path);
      const avatarUrl = urlData?.publicUrl;

      const { data: updated, error: dbErr } = await supabase
        .from('profiles')
        .update({ avatar_url: avatarUrl })
        .eq('id', profile.id)
        .select()
        .single();

      if (dbErr) throw dbErr;
      onProfileUpdate(updated);
      setFeedback({ type: 'success', text: 'Profile picture updated successfully!' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to upload profile picture.' });
    } finally {
      setAvatarUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveDetails = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFeedback({ type: '', text: '' });

    if (!fullName.trim()) {
      setFeedback({ type: 'error', text: 'Full Name is required.' });
      return;
    }

    if (isStudent && (batch.trim() || graduationYear.trim())) {
      const yearErr = validateBatchAndGraduationYear(batch, graduationYear);
      if (yearErr) {
        setFeedback({ type: 'error', text: yearErr });
        return;
      }
    }

    if (!requireOnline((msg) => setFeedback({ type: 'error', text: msg }))) return;

    setSaving(true);
    try {
      const formattedDob = dateOfBirth ? String(dateOfBirth).slice(0, 10) : null;
      const updates = {
        full_name: fullName.trim(),
        phone_number: phoneNumber.trim() || null,
        date_of_birth: formattedDob,
        dob: formattedDob,
        gender: gender || null,
      };

      if (isStudent) {
        updates.register_number = registerNumber.trim().toUpperCase() || null;
        updates.student_type = studentType;
        updates.academic_department = academicDepartment.trim() || null;
        updates.batch = batch.trim() || null;
        updates.graduation_year = graduationYear.trim() || null;
      } else if (isWorker) {
        updates.department = department;
      } else {
        updates.academic_department = academicDepartment.trim() || null;
      }

      const { data: updated, error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', profile.id)
        .select()
        .single();

      if (error) throw error;
      onProfileUpdate(updated);
      setIsEditing(false);
      setFeedback({ type: 'success', text: 'Profile updated successfully' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not save profile details.' });
    } finally {
      setSaving(false);
    }
  };

  const branchOptions =
    academicDepartment && !ACADEMIC_DEPARTMENTS.includes(academicDepartment)
      ? [academicDepartment, ...ACADEMIC_DEPARTMENTS]
      : ACADEMIC_DEPARTMENTS;

  const lockedFieldStyle = !isEditing
    ? {
        background: 'var(--bg-muted)',
        color: 'var(--text-primary)',
        cursor: 'default',
        opacity: 0.92,
      }
    : undefined;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '980px' }}>
      {/* Header Banner */}
      <section
        className="glass-card"
        style={{
          padding: '16px',
          background:
            'linear-gradient(135deg, var(--primary-soft) 0%, var(--bg-surface) 55%, var(--secondary-soft) 100%)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0, flex: '1 1 220px' }}>
            {profile?.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={profile.full_name}
                style={{
                  width: '72px',
                  height: '72px',
                  minWidth: '72px',
                  minHeight: '72px',
                  aspectRatio: '1 / 1',
                  flexShrink: 0,
                  borderRadius: '9999px',
                  objectFit: 'cover',
                  border: '3px solid var(--primary)',
                  boxShadow: '0 8px 20px rgba(15, 23, 42, 0.16)',
                }}
              />
            ) : (
              <div
                style={{
                  width: '72px',
                  height: '72px',
                  minWidth: '72px',
                  minHeight: '72px',
                  aspectRatio: '1 / 1',
                  flexShrink: 0,
                  borderRadius: '9999px',
                  background: 'linear-gradient(135deg, var(--primary), var(--secondary))',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.5rem',
                  fontWeight: 800,
                  border: '3px solid #FFFFFF',
                  boxShadow: '0 8px 20px rgba(15, 23, 42, 0.16)',
                }}
              >
                {getInitials(profile?.full_name)}
              </div>
            )}

            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                <h2 style={{ fontSize: '1.2rem', fontWeight: 800, overflowWrap: 'anywhere' }}>{profile?.full_name || 'Campus User'}</h2>
                <span
                  className="badge"
                  style={{
                    backgroundColor: roleBadge.bg,
                    color: roleBadge.color,
                    fontSize: '0.72rem',
                  }}
                >
                  {roleBadge.label}
                </span>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', fontSize: '0.82rem', color: 'var(--text-secondary)', overflowWrap: 'anywhere' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Mail size={14} style={{ color: 'var(--primary)' }} />
                  {profile?.email || 'No email'}
                </span>
                {profile?.register_number && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600 }}>
                    <GraduationCap size={14} style={{ color: 'var(--secondary)' }} />
                    {profile.register_number}
                  </span>
                )}
              </div>
            </div>
          </div>

          <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
            {avatarUploading ? <Loader2 size={15} className="spin" /> : <Upload size={15} />}
            <span>{avatarUploading ? 'Uploading...' : 'Profile Pic'}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleAvatarUpload}
              style={{ display: 'none' }}
              disabled={avatarUploading}
            />
          </label>
        </div>
      </section>

      {/* Personal & Academic / Role Details Card */}
      <section className="glass-card" style={{ padding: '16px' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '20px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              className="kpi-icon-box"
              style={{ background: 'var(--primary-soft)', color: 'var(--primary)', width: '40px', height: '40px' }}
            >
              <UserCircle size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.12rem', fontWeight: 700 }}>
                {isStudent ? t('label.personalAcademicDetails') : t('label.personalRoleDetails')}
              </h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                {isEditing
                  ? 'Update your details below and click Save Changes.'
                  : 'Your campus profile details are locked. Click Edit Profile to make changes.'}
              </p>
            </div>
          </div>

          {!isEditing && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleStartEditing}
            >
              <Pencil size={14} />
              <span>{t('action.editProfile')}</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSaveDetails} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
            {/* Full Name */}
            <div>
              <label className="label">Full Name</label>
              <input
                type="text"
                className="input"
                style={lockedFieldStyle}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={!isEditing}
                required
              />
            </div>

            {/* Email Address (Read-only + Verified badge) */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <label className="label" style={{ marginBottom: 0 }}>Email Address</label>
                <span
                  className="badge"
                  style={{
                    background: 'var(--secondary-soft)',
                    color: 'var(--secondary)',
                    fontSize: '0.68rem',
                    padding: '2px 8px',
                  }}
                >
                  <BadgeCheck size={12} /> Verified
                </span>
              </div>
              <input
                type="email"
                className="input"
                value={profile?.email || ''}
                readOnly
                disabled
                style={{ opacity: 0.78 }}
              />
            </div>

            {/* Mobile Number */}
            <div>
              <label className="label">Mobile Number</label>
              <div style={{ position: 'relative' }}>
                <Phone
                  size={15}
                  style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
                />
                <input
                  type="tel"
                  className="input"
                  style={{ paddingLeft: '36px', ...lockedFieldStyle }}
                  placeholder="+91 98765 43210"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  disabled={!isEditing}
                />
              </div>
            </div>

            {/* Date of Birth */}
            <div>
              <label className="label">Date of Birth</label>
              <div style={{ position: 'relative' }}>
                <Calendar
                  size={15}
                  style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }}
                />
                <input
                  type="date"
                  className="input"
                  style={{
                    paddingLeft: '36px',
                    colorScheme: theme?.mode === 'dark' ? 'dark' : 'light',
                    ...lockedFieldStyle,
                  }}
                  value={dateOfBirth || ''}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  disabled={!isEditing}
                />
              </div>
            </div>

            {/* Gender */}
            <div>
              <label className="label">Gender</label>
              <select
                className="select"
                style={lockedFieldStyle}
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                disabled={!isEditing}
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
              </select>
            </div>

            {/* Department / Branch OR Worker Specialization */}
            {isWorker ? (
              <div>
                <label className="label">Maintenance Specialization</label>
                <select
                  className="select"
                  style={lockedFieldStyle}
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  disabled={!isEditing}
                >
                  {WORKER_DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="label">Department / Branch</label>
                <select
                  className="select"
                  style={lockedFieldStyle}
                  value={academicDepartment}
                  onChange={(e) => setAcademicDepartment(e.target.value)}
                  disabled={!isEditing}
                >
                  <option value="">Select department / branch</option>
                  {branchOptions.map((br) => (
                    <option key={br} value={br}>
                      {br}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Student-only fields */}
            {isStudent && (
              <>
                <div>
                  <label className="label">Register Number</label>
                  <input
                    type="text"
                    className="input"
                    style={lockedFieldStyle}
                    placeholder="e.g., 23CSE042"
                    value={registerNumber}
                    onChange={(e) => setRegisterNumber(e.target.value)}
                    disabled={!isEditing}
                  />
                </div>

                <div>
                  <label className="label">Residence Type</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    {[
                      { id: 'day_scholar', label: 'Day Scholar', icon: Home },
                      { id: 'hosteller', label: 'Hosteller', icon: Building2 },
                    ].map((opt) => {
                      const Icon = opt.icon;
                      const active = studentType === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!isEditing}
                          onClick={() => isEditing && setStudentType(opt.id)}
                          style={{
                            padding: '9px 10px',
                            borderRadius: '10px',
                            border: active ? '2px solid var(--secondary)' : '1px solid var(--border-color)',
                            background: active ? 'var(--secondary-soft)' : 'var(--bg-surface-solid)',
                            color: active ? 'var(--secondary)' : 'var(--text-secondary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px',
                            fontWeight: 700,
                            fontSize: '0.8rem',
                            cursor: isEditing ? 'pointer' : 'default',
                            opacity: isEditing || active ? 1 : 0.65,
                          }}
                        >
                          <Icon size={15} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="label">Batch</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    className="input"
                    style={lockedFieldStyle}
                    placeholder=""
                    value={batch}
                    onChange={(e) => setBatch(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    disabled={!isEditing}
                  />
                </div>

                <div>
                  <label className="label">Graduation Year</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    className="input"
                    style={lockedFieldStyle}
                    placeholder=""
                    value={graduationYear}
                    onChange={(e) => setGraduationYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    disabled={!isEditing}
                  />
                </div>
              </>
            )}
          </div>

          {feedback.text && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '11px 14px',
                borderRadius: '10px',
                background: feedback.type === 'error' ? 'var(--accent-rose-soft)' : 'var(--secondary-soft)',
                color: feedback.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)',
                fontSize: '0.84rem',
                fontWeight: 600,
              }}
            >
              {feedback.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
              <span>{feedback.text}</span>
            </div>
          )}

          {isEditing && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? <Loader2 size={16} className="spin" /> : <Check size={16} />}
                <span>{saving ? 'Saving...' : t('action.saveChanges')}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                disabled={saving}
                onClick={handleCancelEditing}
              >
                <X size={16} />
                <span>{t('action.cancel')}</span>
              </button>
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
