import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { WifiOff, Wifi } from 'lucide-react';

const OFFLINE_MSG = 'No internet connection — please check your network and try again';

const NetworkContext = createContext({
  isOnline: true,
  requireOnline: () => true,
  showOfflineToast: () => {},
});

export function NetworkProvider({ children }) {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [toastMsg, setToastMsg] = useState('');
  const [reconnectedNotice, setReconnectedNotice] = useState(false);
  const timerRef = useRef(null);

  const showOfflineToast = useCallback((msg = OFFLINE_MSG) => {
    setToastMsg(msg);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setToastMsg('');
    }, 3800);
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setToastMsg('');
      setReconnectedNotice(true);
      setTimeout(() => setReconnectedNotice(false), 2400);
    };
    const handleOffline = () => {
      setIsOnline(false);
      showOfflineToast(OFFLINE_MSG);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [showOfflineToast]);

  const requireOnline = useCallback(
    (onError) => {
      const onlineNow = typeof navigator !== 'undefined' ? navigator.onLine !== false : isOnline;
      if (!onlineNow) {
        setIsOnline(false);
        showOfflineToast(OFFLINE_MSG);
        if (typeof onError === 'function') {
          onError(OFFLINE_MSG);
        }
        return false;
      }
      return true;
    },
    [isOnline, showOfflineToast]
  );

  return (
    <NetworkContext.Provider value={{ isOnline, requireOnline, showOfflineToast }}>
      {children}

      {(!isOnline || toastMsg || reconnectedNotice) && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            top: 'calc(12px + env(safe-area-inset-top, 0px))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 120,
            width: 'min(92vw, 440px)',
            padding: '10px 14px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '9px',
            fontSize: '0.8rem',
            fontWeight: 700,
            boxShadow: '0 10px 26px rgba(2, 6, 23, 0.25)',
            background: reconnectedNotice && isOnline ? 'var(--secondary)' : '#DC2626',
            color: '#FFFFFF',
            pointerEvents: 'none',
          }}
        >
          {reconnectedNotice && isOnline ? (
            <Wifi size={16} style={{ flexShrink: 0 }} />
          ) : (
            <WifiOff size={16} style={{ flexShrink: 0 }} />
          )}
          <span>
            {reconnectedNotice && isOnline
              ? 'Back online'
              : toastMsg || OFFLINE_MSG}
          </span>
        </div>
      )}
    </NetworkContext.Provider>
  );
}

export function useNetwork() {
  return useContext(NetworkContext);
}

export { OFFLINE_MSG };
