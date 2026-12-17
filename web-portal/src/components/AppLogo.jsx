import React from 'react';

export default function AppLogo({
  size = 40,
  showText = true,
  inverted = false,
  subtitle = 'Campus Grievance & Resolution Portal',
}) {
  const gradId = React.useId();

  return (
    <div className="app-logo" style={{ display: 'inline-flex', alignItems: 'center', gap: '12px' }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="CampusPulse Shield Logo"
        style={{ flexShrink: 0, filter: 'drop-shadow(0 4px 10px rgba(15, 23, 42, 0.18))' }}
      >
        <defs>
          <linearGradient id={gradId} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--primary, #1E3A8A)" />
            <stop offset="100%" stopColor="var(--secondary, #059669)" />
          </linearGradient>
        </defs>
        <path
          d="M32 4L10 13.5V30.5C10 44.8 19.4 56.9 32 60C44.6 56.9 54 44.8 54 30.5V13.5L32 4Z"
          fill={`url(#${gradId})`}
          stroke={inverted ? 'rgba(255,255,255,0.85)' : '#FFFFFF'}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        {/* Subtle inner university crest chevron */}
        <path
          d="M22 17L32 13L42 17"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Pulse wave transitioning into crisp resolution checkmark */}
        <path
          d="M16 33H23L27.5 23.5L33 41L38.5 28L42 33L48 25"
          stroke="#FFFFFF"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="48" cy="18" r="4.2" fill="#34D399" stroke="#FFFFFF" strokeWidth="1.5" />
      </svg>

      {showText && (
        <div style={{ lineHeight: 1.15 }}>
          <div
            style={{
              fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif",
              fontWeight: 800,
              fontSize: size >= 44 ? '1.35rem' : '1.12rem',
              letterSpacing: '-0.02em',
              color: inverted ? '#FFFFFF' : 'var(--text-primary)',
            }}
          >
            Campus<span style={{ color: inverted ? '#34D399' : 'var(--secondary)' }}>Pulse</span>
          </div>
          {subtitle && (
            <div
              style={{
                fontSize: '0.7rem',
                fontWeight: 500,
                color: inverted ? 'rgba(255,255,255,0.75)' : 'var(--text-muted)',
                marginTop: '2px',
                letterSpacing: '0.01em',
              }}
            >
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
