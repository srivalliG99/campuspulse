import React, { useState } from 'react';
import {
  Mail,
  Lock,
  User,
  ShieldCheck,
  Wrench,
  GraduationCap,
  Palette,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  Sparkles,
  Home,
  Building2,
  Loader2,
  X,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import AppLogo from '../components/AppLogo';
import PasswordInput from '../components/PasswordInput';
import { useTheme } from '../context/ThemeContext';
import { useNetwork } from '../context/NetworkContext';
import { useBackHandler } from '../utils/backButton';
import { WORKER_DEPARTMENTS } from '../utils/categorizer';
import { validateBatchAndGraduationYear } from '../utils/uiHelpers';

const ACADEMIC_BRANCHES = [
  'CSE (Cybersecurity)',
  'CSE',
  'ECE',
  'EEE',
  'MECH',
  'IT',
  'AI & DS',
  'CIVIL',
];

export default function AuthPage({ recoveryMode = false, onRecoveryComplete }) {
  const { theme, cycleTheme } = useTheme();
  const { requireOnline } = useNetwork();

  const [mode, setMode] = useState(recoveryMode ? 'recovery' : 'login'); // 'login' | 'register' | 'recovery'
  const [role, setRole] = useState('student'); // 'student' | 'worker' | 'principal'
  const [forgotModalOpen, setForgotModalOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetFeedback, setResetFeedback] = useState({ type: '', text: '' });

  // Form fields (all start blank)
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [registerNumber, setRegisterNumber] = useState('');
  const [gender, setGender] = useState('');
  const [studentType, setStudentType] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [academicDepartment, setAcademicDepartment] = useState('');
  const [batch, setBatch] = useState('');
  const [graduationYear, setGraduationYear] = useState('');
  const [department, setDepartment] = useState('');
  const [adminCode, setAdminCode] = useState('');

  // Recovery / Reset fields
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  useBackHandler(forgotModalOpen && !loading, () => setForgotModalOpen(false), 35);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(() => {
    try {
      const deletedMsg = sessionStorage.getItem('campuspulse_account_deleted_msg');
      if (deletedMsg) {
        sessionStorage.removeItem('campuspulse_account_deleted_msg');
        return deletedMsg;
      }
    } catch {
      // ignore storage errors
    }
    return '';
  });

  const activeMode = recoveryMode ? 'recovery' : mode;

  const clearFeedback = () => {
    setError('');
    setMessage('');
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (loading) return;
    clearFeedback();
    if (!requireOnline((msg) => setError(msg))) return;
    setLoading(true);
    try {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInErr) throw signInErr;
    } catch (err) {
      setError(err.message || 'Unable to sign in. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (loading) return;
    clearFeedback();

    const missingCommon =
      !fullName.trim() ||
      !phoneNumber.trim() ||
      !email.trim() ||
      !password.trim();

    const missingRoleFields =
      (role === 'student' &&
        (!registerNumber.trim() ||
          !gender.trim() ||
          !studentType.trim() ||
          !academicDepartment.trim() ||
          !batch.trim() ||
          !graduationYear.trim())) ||
      (role === 'worker' && !department.trim()) ||
      (role === 'principal' && !adminCode.trim());

    if (missingCommon || missingRoleFields) {
      setError('Please fill in all required fields before creating your account.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (role === 'student') {
      const yearErr = validateBatchAndGraduationYear(batch, graduationYear);
      if (yearErr) {
        setError(yearErr);
        return;
      }
    }

    const cleanedCode = adminCode.trim().toUpperCase();
    if (role === 'principal' && cleanedCode !== 'PRINCIPAL2026') {
      setError('Invalid Principal Secret Admin Code. Enter PRINCIPAL2026.');
      return;
    }

    if (!requireOnline((msg) => setError(msg))) return;

    setLoading(true);
    try {
      const metadata = {
        full_name: fullName.trim(),
        role,
        phone_number: phoneNumber.trim(),
      };

      if (role === 'student') {
        metadata.register_number = registerNumber.trim().toUpperCase();
        metadata.gender = gender;
        metadata.student_type = studentType;
        metadata.academic_department = academicDepartment.trim();
        metadata.batch = batch.trim();
        metadata.graduation_year = graduationYear.trim();
      } else if (role === 'worker') {
        metadata.department = department;
      } else if (role === 'principal') {
        metadata.admin_code = cleanedCode;
        metadata.principal_code = cleanedCode;
      }

      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: metadata,
        },
      });

      if (signUpErr) throw signUpErr;

      if (data?.session) {
        setMessage('Account created and signed in! Loading your portal...');
      } else {
        setMessage(
          'Registration successful! Check your email inbox to confirm your address before signing in.'
        );
        setMode('login');
      }
    } catch (err) {
      setError(err.message || 'Registration failed. Please verify your details.');
    } finally {
      setLoading(false);
    }
  };

  const openForgotModal = () => {
    setResetEmail(email.trim());
    setResetFeedback({ type: '', text: '' });
    setForgotModalOpen(true);
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    if (loading) return;
    setResetFeedback({ type: '', text: '' });
    if (!resetEmail.trim()) {
      setResetFeedback({ type: 'error', text: 'Enter your registered email address.' });
      return;
    }
    if (!requireOnline((msg) => setResetFeedback({ type: 'error', text: msg }))) return;
    setLoading(true);
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(resetEmail.trim(), {
        redirectTo: window.location.origin,
      });
      if (resetErr) throw resetErr;
      setResetFeedback({
        type: 'success',
        text: 'Password reset link sent! Check your email inbox and follow the recovery link.',
      });
    } catch (err) {
      setResetFeedback({ type: 'error', text: err.message || 'Could not send reset email.' });
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordRecoveryUpdate = async (e) => {
    e.preventDefault();
    if (loading) return;
    clearFeedback();
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!requireOnline((msg) => setError(msg))) return;
    setLoading(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateErr) throw updateErr;

      window.history.replaceState(null, '', window.location.pathname);
      setMessage('Password updated successfully! Entering your CampusPulse dashboard...');
      setTimeout(() => {
        if (onRecoveryComplete) onRecoveryComplete();
      }, 900);
    } catch (err) {
      setError(err.message || 'Failed to update password. Please request a fresh recovery link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-split">
      {/* Left Hero Panel (hidden on mobile screens) */}
      <div
        className="auth-hero"
        style={{
          background:
            'linear-gradient(145deg, var(--bg-sidebar) 0%, color-mix(in srgb, var(--bg-sidebar) 75%, #059669) 100%)',
          color: '#FFFFFF',
          padding: '48px 52px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: '-90px',
            right: '-90px',
            width: '320px',
            height: '320px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(52, 211, 153, 0.25), transparent 70%)',
            pointerEvents: 'none',
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: '-110px',
            left: '-70px',
            width: '360px',
            height: '360px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(255, 255, 255, 0.14), transparent 70%)',
            pointerEvents: 'none',
          }}
        />

        <div style={{ position: 'relative', zIndex: 2 }}>
          <AppLogo size={50} inverted />
        </div>

        <div style={{ position: 'relative', zIndex: 2, maxWidth: '520px' }}>
          <div
            className="badge"
            style={{
              background: 'rgba(255,255,255,0.14)',
              color: '#A7F3D0',
              marginBottom: '18px',
              padding: '6px 14px',
            }}
          >
            <Sparkles size={14} /> Transparent Campus Operations
          </div>

          <h2 style={{ fontSize: '2.35rem', fontWeight: 800, lineHeight: 1.15, marginBottom: '18px' }}>
            Every campus issue tracked from report to verified fix.
          </h2>

          <p style={{ fontSize: '1rem', lineHeight: 1.65, color: 'rgba(255,255,255,0.82)', marginBottom: '28px' }}>
            CampusPulse connects students, maintenance teams, and university leadership with
            privacy-aware hostel visibility, smart issue routing, and photo-verified resolution.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
            <div
              style={{
                padding: '16px',
                borderRadius: '14px',
                background: 'rgba(255,255,255,0.1)',
                border: '1px solid rgba(255,255,255,0.16)',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '0.95rem', marginBottom: '4px' }}>
                Smart Categorization
              </div>
              <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.75)' }}>
                Instant keyword routing to Plumbing, Electrical, IT, Canteen & more.
              </div>
            </div>
            <div
              style={{
                padding: '16px',
                borderRadius: '14px',
                background: 'rgba(255,255,255,0.1)',
                border: '1px solid rgba(255,255,255,0.16)',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '0.95rem', marginBottom: '4px' }}>
                Before & After Proof
              </div>
              <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.75)' }}>
                Principal-verified media evidence & student satisfaction ratings.
              </div>
            </div>
          </div>
        </div>

        <div style={{ position: 'relative', zIndex: 2, fontSize: '0.8rem', color: 'rgba(255,255,255,0.68)' }}>
          Hostel & Campus Privacy Enforced · Real-time Status Timeline
        </div>
      </div>

      {/* Right Auth Card Panel */}
      <div
        className="auth-panel-mobile"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '18px 16px 32px',
          minHeight: '100vh',
          overflowY: 'auto',
        }}
      >
        <div style={{ width: '100%', maxWidth: '490px', display: 'flex', justifyContent: 'flex-end', marginBottom: '12px', flexShrink: 0 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={cycleTheme}>
            <Palette size={15} style={{ color: 'var(--primary)' }} />
            <span>{theme.shortName}</span>
          </button>
        </div>

        <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="glass-card" style={{ width: '100%', maxWidth: '490px', padding: '24px' }}>
            <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <AppLogo size={38} />
            </div>

            {activeMode !== 'recovery' && activeMode !== 'forgot' && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '6px',
                  background: 'var(--bg-muted)',
                  padding: '5px',
                  borderRadius: '12px',
                  marginBottom: '20px',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    clearFeedback();
                  }}
                  style={{
                    padding: '9px 12px',
                    borderRadius: '9px',
                    border: 'none',
                    fontWeight: 700,
                    fontSize: '0.86rem',
                    cursor: 'pointer',
                    background: activeMode === 'login' ? 'var(--bg-surface-solid)' : 'transparent',
                    color: activeMode === 'login' ? 'var(--primary)' : 'var(--text-muted)',
                    boxShadow: activeMode === 'login' ? '0 2px 8px rgba(15,23,42,0.08)' : 'none',
                  }}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    clearFeedback();
                  }}
                  style={{
                    padding: '9px 12px',
                    borderRadius: '9px',
                    border: 'none',
                    fontWeight: 700,
                    fontSize: '0.86rem',
                    cursor: 'pointer',
                    background: activeMode === 'register' ? 'var(--bg-surface-solid)' : 'transparent',
                    color: activeMode === 'register' ? 'var(--primary)' : 'var(--text-muted)',
                    boxShadow: activeMode === 'register' ? '0 2px 8px rgba(15,23,42,0.08)' : 'none',
                  }}
                >
                  Register by Category
                </button>
              </div>
            )}

            {error && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: 'var(--accent-rose-soft)',
                  color: 'var(--accent-rose)',
                  fontSize: '0.84rem',
                  fontWeight: 500,
                  marginBottom: '16px',
                }}
              >
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>{error}</span>
              </div>
            )}

            {message && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: 'var(--secondary-soft)',
                  color: 'var(--secondary)',
                  fontSize: '0.84rem',
                  fontWeight: 500,
                  marginBottom: '16px',
                }}
              >
                <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>{message}</span>
              </div>
            )}

            {/* LOGIN VIEW */}
            {activeMode === 'login' && (
              <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                <div>
                  <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Welcome back</h3>
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    Sign in with your university account to access your portal.
                  </p>
                </div>

                <div>
                  <label className="label">Email Address</label>
                  <div style={{ position: 'relative' }}>
                    <Mail
                      size={16}
                      style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
                    />
                    <input
                      type="email"
                      className="input"
                      style={{ paddingLeft: '38px' }}
                      placeholder=""
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label className="label" style={{ marginBottom: 0 }}>Password</label>
                    <button
                      type="button"
                      onClick={openForgotModal}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--primary)',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <PasswordInput
                    leftIcon={Lock}
                    placeholder=""
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                  />
                </div>

                <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '12px' }} disabled={loading}>
                  {loading && <Loader2 size={17} className="spin" />}
                  <span>{loading ? 'Signing in...' : 'Sign In to Portal'}</span>
                </button>
              </form>
            )}

            {/* REGISTER BY CATEGORY VIEW */}
            {activeMode === 'register' && (
              <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: '13px' }}>
                <div>
                  <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Create Account</h3>
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                    Select your campus category to configure your dashboard access.
                  </p>
                </div>

                {/* Role Selector Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  {[
                    { id: 'student', label: 'Student', icon: GraduationCap },
                    { id: 'worker', label: 'Worker', icon: Wrench },
                    { id: 'principal', label: 'Principal', icon: ShieldCheck },
                  ].map((item) => {
                    const Icon = item.icon;
                    const active = role === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setRole(item.id);
                          clearFeedback();
                        }}
                        style={{
                          padding: '10px 8px',
                          borderRadius: '11px',
                          border: active ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                          background: active ? 'var(--primary-soft)' : 'var(--bg-surface-solid)',
                          color: active ? 'var(--primary)' : 'var(--text-secondary)',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: '5px',
                          cursor: 'pointer',
                          fontWeight: 700,
                          fontSize: '0.8rem',
                        }}
                      >
                        <Icon size={19} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label className="label">Full Name</label>
                  <div style={{ position: 'relative' }}>
                    <User
                      size={16}
                      style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
                    />
                    <input
                      type="text"
                      className="input"
                      style={{ paddingLeft: '38px' }}
                      placeholder=""
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {/* Student-specific fields */}
                {role === 'student' && (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <label className="label">Register Number</label>
                        <input
                          type="text"
                          className="input"
                          placeholder=""
                          value={registerNumber}
                          onChange={(e) => setRegisterNumber(e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <label className="label">Gender</label>
                        <select
                          className="select"
                          value={gender}
                          onChange={(e) => setGender(e.target.value)}
                          required
                        >
                          <option value="">Select gender</option>
                          <option value="Female">Female</option>
                          <option value="Male">Male</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="label">Residence Type</label>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                        {[
                          { id: 'hosteller', label: 'Hosteller', icon: Building2 },
                          { id: 'day_scholar', label: 'Day Scholar', icon: Home },
                        ].map((opt) => {
                          const Icon = opt.icon;
                          const active = studentType === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setStudentType(opt.id)}
                              style={{
                                padding: '9px 12px',
                                borderRadius: '10px',
                                border: active ? '2px solid var(--secondary)' : '1px solid var(--border-color)',
                                background: active ? 'var(--secondary-soft)' : 'var(--bg-surface-solid)',
                                color: active ? 'var(--secondary)' : 'var(--text-secondary)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '7px',
                                fontWeight: 700,
                                fontSize: '0.82rem',
                                cursor: 'pointer',
                              }}
                            >
                              <Icon size={16} />
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <label className="label">Mobile Number</label>
                        <input
                          type="tel"
                          className="input"
                          placeholder=""
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <label className="label">Department / Branch</label>
                        <select
                          className="select"
                          value={academicDepartment}
                          onChange={(e) => setAcademicDepartment(e.target.value)}
                          required
                        >
                          <option value="">Select branch</option>
                          {ACADEMIC_BRANCHES.map((br) => (
                            <option key={br} value={br}>
                              {br}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <label className="label">Batch</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          className="input"
                          placeholder=""
                          value={batch}
                          onChange={(e) => setBatch(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          required
                        />
                      </div>
                      <div>
                        <label className="label">Graduation Year</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          className="input"
                          placeholder=""
                          value={graduationYear}
                          onChange={(e) => setGraduationYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          required
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* Worker-specific fields */}
                {role === 'worker' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label className="label">Specialization / Department</label>
                      <select
                        className="select"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        required
                      >
                        <option value="">Select specialization</option>
                        {WORKER_DEPARTMENTS.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="label">Mobile Number</label>
                      <input
                        type="tel"
                        className="input"
                        placeholder=""
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                )}

                {/* Principal-specific fields */}
                {role === 'principal' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label className="label">Principal Secret Admin Code</label>
                      <PasswordInput
                        leftIcon={KeyRound}
                        placeholder=""
                        value={adminCode}
                        onChange={(e) => setAdminCode(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="label">Mobile Number</label>
                      <input
                        type="tel"
                        className="input"
                        placeholder=""
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="label">Email Address</label>
                  <input
                    type="email"
                    className="input"
                    placeholder=""
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="label">Password</label>
                  <PasswordInput
                    placeholder=""
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                  />
                </div>

                <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '12px' }} disabled={loading}>
                  {loading && <Loader2 size={17} className="spin" />}
                  <span>{loading ? 'Creating Account...' : `Register as ${role.charAt(0).toUpperCase() + role.slice(1)}`}</span>
                </button>
              </form>
            )}

            {/* FORGOT PASSWORD VIEW */}
            {activeMode === 'forgot' && (
              <form onSubmit={handleForgotPassword} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ alignSelf: 'flex-start', paddingLeft: 0 }}
                  onClick={() => {
                    setMode('login');
                    clearFeedback();
                  }}
                >
                  <ArrowLeft size={16} /> Back to Sign In
                </button>

                <div>
                  <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Reset your password</h3>
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    Enter your registered email and we will send a recovery link. Open the link in this same browser to set a new password.
                  </p>
                </div>

                <div>
                  <label className="label">Registered Email Address</label>
                  <input
                    type="email"
                    className="input"
                    placeholder=""
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '12px' }} disabled={loading}>
                  {loading && <Loader2 size={17} className="spin" />}
                  <span>{loading ? 'Sending Link...' : 'Send Reset Link'}</span>
                </button>
              </form>
            )}

            {/* PASSWORD RECOVERY (SET NEW PASSWORD) VIEW */}
            {activeMode === 'recovery' && (
              <form onSubmit={handlePasswordRecoveryUpdate} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <div
                    className="badge"
                    style={{ background: 'var(--primary-soft)', color: 'var(--primary)', marginBottom: '8px' }}
                  >
                    <KeyRound size={13} /> Password Recovery Active
                  </div>
                  <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Set New Password</h3>
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    Choose a strong new password for your CampusPulse account.
                  </p>
                </div>

                <div>
                  <label className="label">New Password</label>
                  <PasswordInput
                    placeholder=""
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                  />
                </div>

                <div>
                  <label className="label">Confirm New Password</label>
                  <PasswordInput
                    placeholder="Re-enter new password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                  />
                </div>

                <button type="submit" className="btn btn-secondary" style={{ width: '100%', padding: '12px' }} disabled={loading}>
                  {loading && <Loader2 size={17} className="spin" />}
                  <span>{loading ? 'Updating Password...' : 'Save New Password'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* FORGOT PASSWORD EMAIL MODAL */}
      {forgotModalOpen && (
        <div className="modal-backdrop" onClick={() => !loading && setForgotModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '430px', padding: '20px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', marginBottom: '12px' }}>
              <div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Reset Your Password</h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                  Enter your registered email to receive a password reset link.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={loading}
                onClick={() => setForgotModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleForgotPassword} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label className="label">Registered Email Address</label>
                <input
                  type="email"
                  className="input"
                  placeholder="you@university.edu"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              {resetFeedback.text && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background:
                      resetFeedback.type === 'error' ? 'var(--accent-rose-soft)' : 'var(--secondary-soft)',
                    color: resetFeedback.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                  }}
                >
                  {resetFeedback.type === 'error' ? <AlertCircle size={16} style={{ flexShrink: 0 }} /> : <CheckCircle2 size={16} style={{ flexShrink: 0 }} />}
                  <span>{resetFeedback.text}</span>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={loading}
                  onClick={() => setForgotModalOpen(false)}
                >
                  Close
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={loading}>
                  {loading && <Loader2 size={15} className="spin" />}
                  <span>{loading ? 'Sending Link...' : 'Send Reset Link'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
