import React from 'react';
import { Palette, Check, Minus, Plus, RotateCcw, Monitor } from 'lucide-react';
import { useTheme, ZOOM_OPTIONS } from '../context/ThemeContext';

export default function AppearancePage() {
  const { themeId, themes, setThemeId, zoomScale, setZoomScale } = useTheme();

  const currentIdx = ZOOM_OPTIONS.indexOf(zoomScale);
  const canZoomOut = currentIdx > 0;
  const canZoomIn = currentIdx < ZOOM_OPTIONS.length - 1;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '1040px' }}>
      {/* Zoom / Interface Scale Section */}
      <section className="glass-card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              className="kpi-icon-box"
              style={{ background: 'var(--primary-soft)', color: 'var(--primary)', width: '42px', height: '42px' }}
            >
              <Monitor size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.12rem', fontWeight: 700 }}>Interface Zoom & Scale</h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                Adjust workspace density and text scaling from 80% to 120%.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={!canZoomOut}
              onClick={() => canZoomOut && setZoomScale(ZOOM_OPTIONS[currentIdx - 1])}
              aria-label="Zoom out"
            >
              <Minus size={15} />
            </button>

            <div className="pill-group">
              {ZOOM_OPTIONS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  className={`pill ${zoomScale === pct ? 'active' : ''}`}
                  onClick={() => setZoomScale(pct)}
                  style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                >
                  {pct}%
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={!canZoomIn}
              onClick={() => canZoomIn && setZoomScale(ZOOM_OPTIONS[currentIdx + 1])}
              aria-label="Zoom in"
            >
              <Plus size={15} />
            </button>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setZoomScale(100)}
              disabled={zoomScale === 100}
            >
              <RotateCcw size={14} /> Reset
            </button>
          </div>
        </div>
      </section>

      {/* 3-Column Theme Grid Section */}
      <section className="glass-card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
          <div
            className="kpi-icon-box"
            style={{ background: 'var(--secondary-soft)', color: 'var(--secondary)', width: '42px', height: '42px' }}
          >
            <Palette size={20} />
          </div>
          <div>
            <h2 style={{ fontSize: '1.12rem', fontWeight: 700 }}>Color Themes</h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              Select a light or dark theme palette. Changes apply across the entire portal immediately.
            </p>
          </div>
        </div>

        <div className="theme-grid-3">
          {Object.values(themes).map((t) => {
            const active = t.id === themeId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setThemeId(t.id)}
                style={{
                  padding: '16px',
                  borderRadius: '14px',
                  border: active ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                  background: active ? 'var(--primary-soft)' : 'var(--bg-surface-solid)',
                  color: 'var(--text-primary)',
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  transition: 'transform 0.15s ease, border-color 0.15s ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {t.swatches.map((hex) => (
                      <span
                        key={hex}
                        style={{
                          width: '16px',
                          height: '16px',
                          borderRadius: '50%',
                          background: hex,
                          border: '1px solid rgba(15, 23, 42, 0.18)',
                        }}
                      />
                    ))}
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
                      }}
                    >
                      <Check size={13} />
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>{t.name}</div>
                  <span
                    className="badge"
                    style={{
                      background: t.mode === 'dark' ? '#0F172A' : '#E2E8F0',
                      color: t.mode === 'dark' ? '#F8FAFC' : '#334155',
                      fontSize: '0.68rem',
                      padding: '2px 8px',
                    }}
                  >
                    {t.mode === 'dark' ? 'Dark' : 'Light'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
