import React, { createContext, useContext, useEffect, useState } from 'react';

export const THEMES = {
  'royal-indigo': {
    id: 'royal-indigo',
    name: 'Royal Indigo',
    shortName: 'Royal Indigo',
    mode: 'light',
    swatches: ['#1E3A8A', '#059669', '#D97706'],
    vars: {
      '--bg-canvas': '#F8FAFC',
      '--bg-surface': 'rgba(255, 255, 255, 0.94)',
      '--bg-surface-solid': '#FFFFFF',
      '--bg-muted': '#F1F5F9',
      '--bg-sidebar': '#1E3A8A',
      '--bg-sidebar-hover': 'rgba(255, 255, 255, 0.12)',
      '--bg-sidebar-active': 'rgba(255, 255, 255, 0.2)',
      '--text-sidebar': '#F8FAFC',
      '--text-sidebar-muted': 'rgba(248, 250, 252, 0.76)',
      '--text-primary': '#0F172A',
      '--text-secondary': '#475569',
      '--text-muted': '#64748B',
      '--border-color': 'rgba(148, 163, 184, 0.3)',
      '--primary': '#1E3A8A',
      '--primary-hover': '#172554',
      '--primary-soft': 'rgba(30, 58, 138, 0.1)',
      '--secondary': '#059669',
      '--secondary-soft': 'rgba(5, 150, 105, 0.12)',
      '--accent-amber': '#D97706',
      '--accent-amber-soft': 'rgba(217, 119, 6, 0.12)',
      '--accent-rose': '#E11D48',
      '--accent-rose-soft': 'rgba(225, 29, 72, 0.12)',
      '--accent-indigo': '#4F46E5',
      '--accent-indigo-soft': 'rgba(79, 70, 229, 0.12)',
      '--shadow-card': '0 10px 28px -10px rgba(15, 23, 42, 0.12)',
      '--header-bg': 'rgba(255, 255, 255, 0.9)',
    },
  },
  'teal-coral': {
    id: 'teal-coral',
    name: 'Teal & Coral',
    shortName: 'Teal & Coral',
    mode: 'light',
    swatches: ['#0F766E', '#F97316', '#059669'],
    vars: {
      '--bg-canvas': '#FFFBEB',
      '--bg-surface': 'rgba(255, 255, 255, 0.94)',
      '--bg-surface-solid': '#FFFFFF',
      '--bg-muted': '#FEF3C7',
      '--bg-sidebar': '#0F766E',
      '--bg-sidebar-hover': 'rgba(255, 255, 255, 0.13)',
      '--bg-sidebar-active': 'rgba(249, 115, 22, 0.3)',
      '--text-sidebar': '#FFFBEB',
      '--text-sidebar-muted': 'rgba(255, 251, 235, 0.8)',
      '--text-primary': '#134E4A',
      '--text-secondary': '#334155',
      '--text-muted': '#64748B',
      '--border-color': 'rgba(15, 118, 110, 0.2)',
      '--primary': '#F97316',
      '--primary-hover': '#EA580C',
      '--primary-soft': 'rgba(249, 115, 22, 0.14)',
      '--secondary': '#0F766E',
      '--secondary-soft': 'rgba(15, 118, 110, 0.12)',
      '--accent-amber': '#D97706',
      '--accent-amber-soft': 'rgba(217, 119, 6, 0.14)',
      '--accent-rose': '#E11D48',
      '--accent-rose-soft': 'rgba(225, 29, 72, 0.12)',
      '--accent-indigo': '#0D9488',
      '--accent-indigo-soft': 'rgba(13, 148, 136, 0.12)',
      '--shadow-card': '0 10px 28px -10px rgba(15, 118, 110, 0.14)',
      '--header-bg': 'rgba(255, 251, 235, 0.9)',
    },
  },
  'plum-gold': {
    id: 'plum-gold',
    name: 'Plum & Gold',
    shortName: 'Plum & Gold',
    mode: 'light',
    swatches: ['#581C87', '#CA8A04', '#059669'],
    vars: {
      '--bg-canvas': '#FAF5FF',
      '--bg-surface': 'rgba(255, 255, 255, 0.94)',
      '--bg-surface-solid': '#FFFFFF',
      '--bg-muted': '#F3E8FF',
      '--bg-sidebar': '#581C87',
      '--bg-sidebar-hover': 'rgba(255, 255, 255, 0.12)',
      '--bg-sidebar-active': 'rgba(202, 138, 4, 0.34)',
      '--text-sidebar': '#FAF5FF',
      '--text-sidebar-muted': 'rgba(250, 245, 255, 0.78)',
      '--text-primary': '#2E1065',
      '--text-secondary': '#475569',
      '--text-muted': '#6B7280',
      '--border-color': 'rgba(88, 28, 135, 0.2)',
      '--primary': '#581C87',
      '--primary-hover': '#3B0764',
      '--primary-soft': 'rgba(88, 28, 135, 0.12)',
      '--secondary': '#CA8A04',
      '--secondary-soft': 'rgba(202, 138, 4, 0.14)',
      '--accent-amber': '#CA8A04',
      '--accent-amber-soft': 'rgba(202, 138, 4, 0.15)',
      '--accent-rose': '#BE123C',
      '--accent-rose-soft': 'rgba(190, 18, 60, 0.12)',
      '--accent-indigo': '#7E22CE',
      '--accent-indigo-soft': 'rgba(126, 34, 206, 0.12)',
      '--shadow-card': '0 10px 28px -10px rgba(88, 28, 135, 0.14)',
      '--header-bg': 'rgba(250, 245, 255, 0.9)',
    },
  },
  'emerald-mint': {
    id: 'emerald-mint',
    name: 'Emerald Mint',
    shortName: 'Emerald Mint',
    mode: 'light',
    swatches: ['#065F46', '#10B981', '#0284C7'],
    vars: {
      '--bg-canvas': '#ECFDF5',
      '--bg-surface': 'rgba(255, 255, 255, 0.95)',
      '--bg-surface-solid': '#FFFFFF',
      '--bg-muted': '#D1FAE5',
      '--bg-sidebar': '#065F46',
      '--bg-sidebar-hover': 'rgba(255, 255, 255, 0.12)',
      '--bg-sidebar-active': 'rgba(16, 185, 129, 0.34)',
      '--text-sidebar': '#ECFDF5',
      '--text-sidebar-muted': 'rgba(236, 253, 245, 0.78)',
      '--text-primary': '#064E3B',
      '--text-secondary': '#334155',
      '--text-muted': '#475569',
      '--border-color': 'rgba(6, 95, 70, 0.18)',
      '--primary': '#059669',
      '--primary-hover': '#047857',
      '--primary-soft': 'rgba(5, 150, 105, 0.12)',
      '--secondary': '#0284C7',
      '--secondary-soft': 'rgba(2, 132, 199, 0.12)',
      '--accent-amber': '#D97706',
      '--accent-amber-soft': 'rgba(217, 119, 6, 0.14)',
      '--accent-rose': '#E11D48',
      '--accent-rose-soft': 'rgba(225, 29, 72, 0.12)',
      '--accent-indigo': '#0D9488',
      '--accent-indigo-soft': 'rgba(13, 148, 136, 0.12)',
      '--shadow-card': '0 10px 28px -10px rgba(6, 95, 70, 0.14)',
      '--header-bg': 'rgba(236, 253, 245, 0.9)',
    },
  },
  'sunset-amber': {
    id: 'sunset-amber',
    name: 'Sunset Amber',
    shortName: 'Sunset Amber',
    mode: 'light',
    swatches: ['#9A3412', '#EA580C', '#D97706'],
    vars: {
      '--bg-canvas': '#FFF7ED',
      '--bg-surface': 'rgba(255, 255, 255, 0.95)',
      '--bg-surface-solid': '#FFFFFF',
      '--bg-muted': '#FFEDD5',
      '--bg-sidebar': '#9A3412',
      '--bg-sidebar-hover': 'rgba(255, 255, 255, 0.13)',
      '--bg-sidebar-active': 'rgba(251, 146, 60, 0.34)',
      '--text-sidebar': '#FFF7ED',
      '--text-sidebar-muted': 'rgba(255, 247, 237, 0.78)',
      '--text-primary': '#431407',
      '--text-secondary': '#475569',
      '--text-muted': '#78716C',
      '--border-color': 'rgba(154, 52, 18, 0.2)',
      '--primary': '#EA580C',
      '--primary-hover': '#C2410C',
      '--primary-soft': 'rgba(234, 88, 12, 0.13)',
      '--secondary': '#059669',
      '--secondary-soft': 'rgba(5, 150, 105, 0.12)',
      '--accent-amber': '#D97706',
      '--accent-amber-soft': 'rgba(217, 119, 6, 0.14)',
      '--accent-rose': '#DC2626',
      '--accent-rose-soft': 'rgba(220, 38, 38, 0.12)',
      '--accent-indigo': '#9333EA',
      '--accent-indigo-soft': 'rgba(147, 51, 234, 0.12)',
      '--shadow-card': '0 10px 28px -10px rgba(154, 52, 18, 0.14)',
      '--header-bg': 'rgba(255, 247, 237, 0.9)',
    },
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    shortName: 'Midnight',
    mode: 'dark',
    swatches: ['#0F172A', '#06B6D4', '#8B5CF6'],
    vars: {
      '--bg-canvas': '#0B1120',
      '--bg-surface': 'rgba(15, 23, 42, 0.92)',
      '--bg-surface-solid': '#0F172A',
      '--bg-muted': '#1E293B',
      '--bg-sidebar': '#020617',
      '--bg-sidebar-hover': 'rgba(6, 182, 212, 0.14)',
      '--bg-sidebar-active': 'rgba(6, 182, 212, 0.24)',
      '--text-sidebar': '#F1F5F9',
      '--text-sidebar-muted': '#94A3B8',
      '--text-primary': '#F1F5F9',
      '--text-secondary': '#CBD5E1',
      '--text-muted': '#94A3B8',
      '--border-color': 'rgba(148, 163, 184, 0.22)',
      '--primary': '#06B6D4',
      '--primary-hover': '#0891B2',
      '--primary-soft': 'rgba(6, 182, 212, 0.18)',
      '--secondary': '#10B981',
      '--secondary-soft': 'rgba(16, 185, 129, 0.18)',
      '--accent-amber': '#F59E0B',
      '--accent-amber-soft': 'rgba(245, 158, 11, 0.18)',
      '--accent-rose': '#F43F5E',
      '--accent-rose-soft': 'rgba(244, 63, 94, 0.18)',
      '--accent-indigo': '#8B5CF6',
      '--accent-indigo-soft': 'rgba(139, 92, 246, 0.2)',
      '--shadow-card': '0 12px 32px -10px rgba(2, 6, 23, 0.7)',
      '--header-bg': 'rgba(15, 23, 42, 0.9)',
    },
  },
  frosted: {
    id: 'frosted',
    name: 'Frosted',
    shortName: 'Frosted',
    mode: 'dark',
    swatches: ['#1E293B', '#60A5FA', '#A78BFA'],
    vars: {
      '--bg-canvas': '#111827',
      '--bg-surface': 'rgba(30, 41, 59, 0.88)',
      '--bg-surface-solid': '#1E293B',
      '--bg-muted': '#293548',
      '--bg-sidebar': '#1E293B',
      '--bg-sidebar-hover': 'rgba(96, 165, 250, 0.16)',
      '--bg-sidebar-active': 'rgba(96, 165, 250, 0.26)',
      '--text-sidebar': '#F8FAFC',
      '--text-sidebar-muted': '#CBD5E1',
      '--text-primary': '#F8FAFC',
      '--text-secondary': '#CBD5E1',
      '--text-muted': '#94A3B8',
      '--border-color': 'rgba(203, 213, 225, 0.2)',
      '--primary': '#60A5FA',
      '--primary-hover': '#3B82F6',
      '--primary-soft': 'rgba(96, 165, 250, 0.18)',
      '--secondary': '#34D399',
      '--secondary-soft': 'rgba(52, 211, 153, 0.18)',
      '--accent-amber': '#FBBF24',
      '--accent-amber-soft': 'rgba(251, 191, 36, 0.18)',
      '--accent-rose': '#FB7185',
      '--accent-rose-soft': 'rgba(251, 113, 133, 0.18)',
      '--accent-indigo': '#A78BFA',
      '--accent-indigo-soft': 'rgba(167, 139, 250, 0.2)',
      '--shadow-card': '0 12px 32px -10px rgba(2, 6, 23, 0.65)',
      '--header-bg': 'rgba(30, 41, 59, 0.88)',
    },
  },
  aqua: {
    id: 'aqua',
    name: 'Aqua',
    shortName: 'Aqua',
    mode: 'dark',
    swatches: ['#042F2E', '#2DD4BF', '#38BDF8'],
    vars: {
      '--bg-canvas': '#042F2E',
      '--bg-surface': 'rgba(17, 62, 60, 0.92)',
      '--bg-surface-solid': '#113E3C',
      '--bg-muted': '#134E4A',
      '--bg-sidebar': '#022221',
      '--bg-sidebar-hover': 'rgba(45, 212, 191, 0.16)',
      '--bg-sidebar-active': 'rgba(45, 212, 191, 0.25)',
      '--text-sidebar': '#F0FDFA',
      '--text-sidebar-muted': '#99F6E4',
      '--text-primary': '#F0FDFA',
      '--text-secondary': '#CCFBF1',
      '--text-muted': '#99F6E4',
      '--border-color': 'rgba(94, 234, 212, 0.22)',
      '--primary': '#2DD4BF',
      '--primary-hover': '#14B8A6',
      '--primary-soft': 'rgba(45, 212, 191, 0.18)',
      '--secondary': '#38BDF8',
      '--secondary-soft': 'rgba(56, 189, 248, 0.18)',
      '--accent-amber': '#FBBF24',
      '--accent-amber-soft': 'rgba(251, 191, 36, 0.18)',
      '--accent-rose': '#FB7185',
      '--accent-rose-soft': 'rgba(251, 113, 133, 0.18)',
      '--accent-indigo': '#818CF8',
      '--accent-indigo-soft': 'rgba(129, 140, 248, 0.2)',
      '--shadow-card': '0 12px 32px -10px rgba(2, 20, 20, 0.72)',
      '--header-bg': 'rgba(17, 62, 60, 0.9)',
    },
  },
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian',
    shortName: 'Obsidian',
    mode: 'dark',
    swatches: ['#09090B', '#A855F7', '#F43F5E'],
    vars: {
      '--bg-canvas': '#09090B',
      '--bg-surface': 'rgba(24, 24, 27, 0.94)',
      '--bg-surface-solid': '#18181B',
      '--bg-muted': '#27272A',
      '--bg-sidebar': '#050507',
      '--bg-sidebar-hover': 'rgba(168, 85, 247, 0.16)',
      '--bg-sidebar-active': 'rgba(168, 85, 247, 0.26)',
      '--text-sidebar': '#FAFAFA',
      '--text-sidebar-muted': '#A1A1AA',
      '--text-primary': '#FAFAFA',
      '--text-secondary': '#D4D4D8',
      '--text-muted': '#A1A1AA',
      '--border-color': 'rgba(161, 161, 170, 0.22)',
      '--primary': '#A855F7',
      '--primary-hover': '#9333EA',
      '--primary-soft': 'rgba(168, 85, 247, 0.18)',
      '--secondary': '#10B981',
      '--secondary-soft': 'rgba(16, 185, 129, 0.18)',
      '--accent-amber': '#F59E0B',
      '--accent-amber-soft': 'rgba(245, 158, 11, 0.18)',
      '--accent-rose': '#F43F5E',
      '--accent-rose-soft': 'rgba(244, 63, 94, 0.18)',
      '--accent-indigo': '#6366F1',
      '--accent-indigo-soft': 'rgba(99, 102, 241, 0.2)',
      '--shadow-card': '0 12px 32px -10px rgba(0, 0, 0, 0.78)',
      '--header-bg': 'rgba(24, 24, 27, 0.9)',
    },
  },
};

export const WALLPAPER_PRESETS = [
  {
    id: 'preset:forest',
    label: 'Forest & Trees',
    subtitle: 'Sunlit pines & mossy woods',
    url: 'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=1920&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=640&q=75',
  },
  {
    id: 'preset:ocean',
    label: 'Ocean Beach',
    subtitle: 'Turquoise waves & sandy shore',
    url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1920&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=640&q=75',
  },
  {
    id: 'preset:sunset',
    label: 'Golden Sunset',
    subtitle: 'Glowing ocean dusk & clouds',
    url: 'https://images.unsplash.com/photo-1503803548695-c2a7b4a5b875?auto=format&fit=crop&w=1920&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1503803548695-c2a7b4a5b875?auto=format&fit=crop&w=640&q=75',
  },
  {
    id: 'preset:marble',
    label: 'Luxury Marble',
    subtitle: 'Polished white marble slab',
    url: 'https://images.unsplash.com/photo-1566041510394-cf7c8fe21800?auto=format&fit=crop&w=1920&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1566041510394-cf7c8fe21800?auto=format&fit=crop&w=640&q=75',
  },
  {
    id: 'preset:mountains',
    label: 'Mountain Peaks',
    subtitle: 'Snow-capped alpine ridge',
    url: 'https://images.unsplash.com/photo-1553600842-dc436cacbab4?auto=format&fit=crop&w=1920&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1553600842-dc436cacbab4?auto=format&fit=crop&w=640&q=75',
  },
  {
    id: 'preset:desert',
    label: 'Desert Dunes',
    subtitle: 'Warm golden sand dunes',
    url: 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?auto=format&fit=crop&w=1920&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?auto=format&fit=crop&w=640&q=75',
  },
  {
    id: 'preset:aurora',
    label: 'Northern Lights',
    subtitle: 'Green aurora over night waters',
    url: 'https://images.unsplash.com/photo-1488415032361-b7e238421f1b?auto=format&fit=crop&w=1920&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1488415032361-b7e238421f1b?auto=format&fit=crop&w=640&q=75',
  },
  {
    id: 'preset:blossoms',
    label: 'Cherry Blossoms',
    subtitle: 'Blooming pink sakura trees',
    url: 'https://images.unsplash.com/photo-1463043254199-7a3efd782ad1?auto=format&fit=crop&w=1920&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1463043254199-7a3efd782ad1?auto=format&fit=crop&w=640&q=75',
  },
  {
    id: 'preset:autumn',
    label: 'Autumn Canopy',
    subtitle: 'Golden-orange foliage road',
    url: 'https://images.unsplash.com/photo-1476820865390-c52aeebb9891?auto=format&fit=crop&w=1920&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1476820865390-c52aeebb9891?auto=format&fit=crop&w=640&q=75',
  },
  {
    id: 'preset:tropical',
    label: 'Tropical Coast',
    subtitle: 'Azure lagoon & island palms',
    url: 'https://images.unsplash.com/photo-1506929562872-bb421503ef21?auto=format&fit=crop&w=1920&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1506929562872-bb421503ef21?auto=format&fit=crop&w=640&q=75',
  },
  {
    id: 'preset:campus-dusk',
    label: 'Campus Quad',
    subtitle: 'Historic brick halls & lawn',
    url: 'https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1920&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=640&q=75',
  },
];

export const ZOOM_OPTIONS = [80, 90, 100, 110, 120];

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [themeId, setThemeId] = useState(() => {
    const saved = localStorage.getItem('campuspulse_theme');
    return saved && THEMES[saved] ? saved : 'royal-indigo';
  });

  const [zoomScale, setZoomScale] = useState(() => {
    const saved = parseInt(localStorage.getItem('campuspulse_zoom') || '100', 10);
    return ZOOM_OPTIONS.includes(saved) ? saved : 100;
  });

  const [localBgUrl, setLocalBgUrl] = useState(() => {
    return localStorage.getItem('campuspulse_bg_url') || '';
  });

  const theme = THEMES[themeId] || THEMES['royal-indigo'];

  useEffect(() => {
    localStorage.setItem('campuspulse_theme', themeId);
    const root = document.documentElement;
    root.setAttribute('data-theme', themeId);
    root.setAttribute('data-mode', theme.mode);
    Object.entries(theme.vars).forEach(([key, val]) => {
      root.style.setProperty(key, val);
    });
  }, [themeId, theme]);

  useEffect(() => {
    localStorage.setItem('campuspulse_zoom', String(zoomScale));
    document.documentElement.style.zoom = `${zoomScale}%`;
  }, [zoomScale]);

  const setBackgroundUrl = (url) => {
    setLocalBgUrl(url || '');
    if (url) {
      localStorage.setItem('campuspulse_bg_url', url);
    } else {
      localStorage.removeItem('campuspulse_bg_url');
    }
  };

  const cycleTheme = () => {
    const keys = Object.keys(THEMES);
    const idx = keys.indexOf(themeId);
    const next = keys[(idx + 1) % keys.length];
    setThemeId(next);
  };

  return (
    <ThemeContext.Provider
      value={{
        themeId,
        theme,
        themes: THEMES,
        setThemeId,
        cycleTheme,
        zoomScale,
        setZoomScale,
        localBgUrl,
        setBackgroundUrl,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
