import React, { useEffect, useState, useCallback } from 'react';
import { Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { App as CapacitorApp } from '@capacitor/app';
import { supabase } from './supabaseClient';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
import { NetworkProvider } from './context/NetworkContext';
import { runTopBackHandler } from './utils/backButton';
import ConfirmModal from './components/ConfirmModal';
import AuthPage from './pages/AuthPage';
import StudentPortal from './pages/StudentPortal';
import PrincipalPortal from './pages/PrincipalPortal';
import WorkerPortal from './pages/WorkerPortal';
import AppLogo from './components/AppLogo';

function detectInitialRecoveryUrl() {
  const hash = window.location.hash || '';
  const searchParams = new URLSearchParams(window.location.search);
  return (
    hash.includes('type=recovery') ||
    searchParams.get('type') === 'recovery' ||
    searchParams.has('code')
  );
}

function AppRouter() {
  const { setBackgroundUrl } = useTheme();
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState('');
  const [exitPromptOpen, setExitPromptOpen] = useState(false);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(() =>
    detectInitialRecoveryUrl()
  );
  const [initialComplaintId] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const urlComplaint = params.get('complaint');
    if (urlComplaint) {
      try {
        sessionStorage.setItem('campuspulse_pending_complaint', urlComplaint);
      } catch {
        // ignore storage restrictions
      }
      return urlComplaint;
    }
    try {
      return sessionStorage.getItem('campuspulse_pending_complaint') || null;
    } catch {
      return null;
    }
  });

  const loadProfile = useCallback(
    async (userOrId) => {
      const userObj = typeof userOrId === 'object' && userOrId !== null ? userOrId : null;
      const userId = userObj ? userObj.id : userOrId;

      if (!userId) {
        setProfile(null);
        setLoading(false);
        return;
      }

      setProfileError('');
      try {
        let fetched = null;
        let lastError = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', userId)
            .maybeSingle();

          if (error) {
            lastError = error;
            break;
          }
          if (data) {
            fetched = data;
            break;
          }
          await new Promise((r) => setTimeout(r, 450));
        }

        if (lastError) throw lastError;

        // If trigger hasn't created a row yet and we have auth metadata, recover cleanly
        if (!fetched && userObj) {
          const meta = userObj.user_metadata || {};
          const fallbackRole = (meta.role || 'student').toLowerCase();
          const { data: created, error: createErr } = await supabase
            .from('profiles')
            .upsert({
              id: userId,
              email: userObj.email || '',
              full_name: meta.full_name || userObj.email?.split('@')[0] || 'Campus User',
              role: fallbackRole,
              register_number: meta.register_number || null,
              gender: meta.gender || null,
              student_type: meta.student_type || null,
              department: meta.department || null,
            })
            .select()
            .maybeSingle();

          if (!createErr && created) {
            fetched = created;
          } else if (fallbackRole === 'principal') {
            // Allow immediate routing to PrincipalPortal if metadata confirms principal
            fetched = {
              id: userId,
              email: userObj.email || '',
              full_name: meta.full_name || 'Principal',
              role: 'principal',
            };
          }
        }

        if (!fetched) {
          throw new Error('User profile row was not found. Please contact administrator or register again.');
        }

        const normalizedRole = (
          fetched.role ||
          userObj?.user_metadata?.role ||
          'student'
        )
          .trim()
          .toLowerCase();

        const savedLocalBg = localStorage.getItem('campuspulse_bg_url') || '';
        const normalizedProfile = {
          ...fetched,
          role: normalizedRole,
          bg_image_url: fetched.bg_image_url || savedLocalBg || null,
        };

        setProfile(normalizedProfile);
        if (fetched.bg_image_url) {
          setBackgroundUrl(fetched.bg_image_url);
        }
      } catch (err) {
        console.error('Error fetching profile:', err);
        setProfileError(err.message || 'Could not load user profile.');
      } finally {
        setLoading(false);
      }
    },
    [setBackgroundUrl]
  );

  useEffect(() => {
    let mounted = true;

    async function initAuth() {
      const hash = window.location.hash || '';
      const searchParams = new URLSearchParams(window.location.search);
      const isRecoveryUrl =
        hash.includes('type=recovery') ||
        searchParams.get('type') === 'recovery' ||
        searchParams.has('code');

      if (isRecoveryUrl && mounted) {
        setPasswordRecoveryMode(true);
      }

      // Handle PKCE ?code=... recovery links explicitly if no session yet
      if (searchParams.has('code')) {
        try {
          const { data: existing } = await supabase.auth.getSession();
          if (!existing?.session) {
            await supabase.auth.exchangeCodeForSession(window.location.href);
          }
        } catch (err) {
          console.warn('Recovery code exchange note:', err?.message || err);
        }
      }

      const {
        data: { session: initialSession },
      } = await supabase.auth.getSession();

      if (!mounted) return;
      setSession(initialSession);

      if (isRecoveryUrl) {
        setLoading(false);
        return;
      }

      if (initialSession?.user) {
        loadProfile(initialSession.user);
      } else {
        setLoading(false);
      }
    }

    initAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;

      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryMode(true);
        setSession(nextSession);
        setLoading(false);
        return;
      }

      setSession(nextSession);

      if (event === 'SIGNED_OUT') {
        setProfile(null);
        setPasswordRecoveryMode(false);
        setLoading(false);
        return;
      }

      if (nextSession?.user) {
        // Keep recovery screen active until user finishes setting new password
        setPasswordRecoveryMode((prevRecovery) => {
          if (prevRecovery) {
            setLoading(false);
            return true;
          }
          setLoading(true);
          loadProfile(nextSession.user);
          return false;
        });
      } else {
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  useEffect(() => {
    let listenerHandle = null;
    let active = true;

    CapacitorApp.addListener('backButton', () => {
      if (runTopBackHandler()) return;
      setExitPromptOpen(true);
    })
      .then((handle) => {
        if (!active) {
          handle?.remove?.();
        } else {
          listenerHandle = handle;
        }
      })
      .catch(() => {
        // Not running inside native Capacitor container
      });

    return () => {
      active = false;
      listenerHandle?.remove?.();
    };
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  };

  if (passwordRecoveryMode) {
    return (
      <AuthPage
        recoveryMode
        onRecoveryComplete={async () => {
          window.history.replaceState(null, '', window.location.pathname);
          setPasswordRecoveryMode(false);
          const { data } = await supabase.auth.getSession();
          const currentSession = data?.session || session;
          setSession(currentSession);
          if (currentSession?.user) {
            setLoading(true);
            loadProfile(currentSession.user);
          }
        }}
      />
    );
  }

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '16px',
          background: 'var(--bg-canvas)',
        }}
      >
        <AppLogo size={54} />
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
          <Loader2 size={18} className="spin" style={{ color: 'var(--primary)' }} />
          <span>Loading CampusPulse workspace...</span>
        </div>
      </div>
    );
  }

  if (!session) {
    return <AuthPage />;
  }

  if (profileError || !profile) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          background: 'var(--bg-canvas)',
        }}
      >
        <div className="glass-card" style={{ maxWidth: '460px', width: '100%', padding: '28px', textAlign: 'center' }}>
          <AlertCircle size={38} style={{ color: 'var(--accent-rose)', marginBottom: '12px' }} />
          <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '8px' }}>Profile Unavailable</h2>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: '20px' }}>
            {profileError || 'Unable to load your profile record.'}
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '10px' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setLoading(true);
                loadProfile(session.user);
              }}
            >
              <RefreshCw size={15} /> Retry
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleLogout}>
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleProfileUpdate = (updatedProfile) => {
    setProfile(updatedProfile);
  };

  const activePortal = !profile ? null : profile.role === 'principal' ? (
    <PrincipalPortal
      profile={profile}
      onProfileUpdate={handleProfileUpdate}
      onLogout={handleLogout}
    />
  ) : profile.role === 'worker' ? (
    <WorkerPortal
      profile={profile}
      onProfileUpdate={handleProfileUpdate}
      onLogout={handleLogout}
    />
  ) : (
    <StudentPortal
      profile={profile}
      onProfileUpdate={handleProfileUpdate}
      onLogout={handleLogout}
      initialComplaintId={initialComplaintId}
    />
  );

  return (
    <>
      {activePortal}
      <ConfirmModal
        open={exitPromptOpen}
        title="Exit CampusPulse?"
        message="Do you want to close CampusPulse?"
        confirmLabel="Exit App"
        cancelLabel="Stay"
        tone="primary"
        onConfirm={() => {
          setExitPromptOpen(false);
          CapacitorApp.exitApp().catch(() => {});
        }}
        onCancel={() => setExitPromptOpen(false)}
      />
    </>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <ThemeProvider>
        <NetworkProvider>
          <AppRouter />
        </NetworkProvider>
      </ThemeProvider>
    </LanguageProvider>
  );
}
