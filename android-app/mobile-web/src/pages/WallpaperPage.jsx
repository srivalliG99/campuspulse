import React, { useState } from 'react';
import { Image as ImageIcon, Check, Plus, Loader2, CheckCircle2, AlertCircle, Sparkles } from 'lucide-react';
import { supabase, MEDIA_BUCKET } from '../supabaseClient';
import { useTheme, WALLPAPER_PRESETS } from '../context/ThemeContext';
import { sanitizeFileName } from '../utils/uiHelpers';

export default function WallpaperPage({ profile, onProfileUpdate }) {
  const { localBgUrl, setBackgroundUrl } = useTheme();
  const [uploading, setUploading] = useState(false);
  const [savingId, setSavingId] = useState('');
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const activeWallpaper = profile?.bg_image_url || localBgUrl || '';

  const isCustomUrl =
    Boolean(activeWallpaper) &&
    !WALLPAPER_PRESETS.some((p) => p.id === activeWallpaper || p.url === activeWallpaper);

  const handleSelectWallpaper = async (bgVal, label) => {
    setFeedback({ type: '', text: '' });
    setSavingId(bgVal || 'default');
    setBackgroundUrl(bgVal || '');

    try {
      const { data: updated, error } = await supabase
        .from('profiles')
        .update({ bg_image_url: bgVal || null })
        .eq('id', profile.id)
        .select()
        .single();

      if (error) throw error;
      onProfileUpdate(updated);
      setFeedback({
        type: 'success',
        text: bgVal ? `Applied "${label}" workspace wallpaper.` : 'Switched to Default Clean canvas.',
      });
    } catch (err) {
      // Keep localStorage selection active even if Supabase profile sync fails
      onProfileUpdate({ ...profile, bg_image_url: bgVal || null });
      setFeedback({
        type: 'success',
        text: bgVal
          ? `Applied "${label}" workspace wallpaper (saved locally).`
          : 'Switched to Default Clean canvas.',
      });
      console.warn('Supabase wallpaper sync warning:', err);
    } finally {
      setSavingId('');
    }
  };

  const handleCustomUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback({ type: '', text: '' });
    setUploading(true);
    try {
      const path = `backgrounds/${profile.id}/${Date.now()}_${sanitizeFileName(file.name)}`;
      const { error: upErr } = await supabase.storage
        .from(MEDIA_BUCKET)
        .upload(path, file, { upsert: true });

      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path);
      const url = pub?.publicUrl;

      const { data: updated, error: dbErr } = await supabase
        .from('profiles')
        .update({ bg_image_url: url })
        .eq('id', profile.id)
        .select()
        .single();

      if (dbErr) throw dbErr;
      setBackgroundUrl(url);
      onProfileUpdate(updated);
      setFeedback({ type: 'success', text: 'Custom wallpaper uploaded and applied!' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to upload wallpaper image.' });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '22px', maxWidth: '1080px' }}>
      <section className="glass-card" style={{ padding: '22px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              className="kpi-icon-box"
              style={{ background: 'var(--primary-soft)', color: 'var(--primary)', width: '42px', height: '42px' }}
            >
              <ImageIcon size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.12rem', fontWeight: 700 }}>Workspace Wallpapers</h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                Choose a vivid photographic landscape or upload your own custom workspace background.
              </p>
            </div>
          </div>

          {activeWallpaper && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => handleSelectWallpaper(null, 'Default Clean')}
              disabled={Boolean(savingId)}
            >
              Clear Wallpaper
            </button>
          )}
        </div>

        {/* 4-Column Visual Thumbnail Grid */}
        <div className="wallpaper-grid-4">
          {/* Default Clean Tile */}
          <button
            type="button"
            onClick={() => handleSelectWallpaper(null, 'Default Clean')}
            disabled={Boolean(savingId)}
            style={{
              padding: '10px',
              borderRadius: '14px',
              border: !activeWallpaper ? '2px solid var(--primary)' : '1px solid var(--border-color)',
              background: 'var(--bg-surface-solid)',
              color: 'var(--text-primary)',
              textAlign: 'left',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div
              style={{
                height: '104px',
                borderRadius: '10px',
                background: 'var(--bg-canvas)',
                border: '1px dashed var(--border-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
                color: 'var(--text-muted)',
                fontSize: '0.78rem',
                fontWeight: 600,
              }}
            >
              <span>Theme Canvas</span>
              {!activeWallpaper && (
                <span
                  style={{
                    position: 'absolute',
                    top: '8px',
                    right: '8px',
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
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>Default Clean</div>
              <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Solid theme background</div>
            </div>
          </button>

          {/* Photographic Landscape Presets */}
          {WALLPAPER_PRESETS.map((wp) => {
            const active = activeWallpaper === wp.url || activeWallpaper === wp.id;
            const isSaving = savingId === wp.url || savingId === wp.id;
            return (
              <button
                key={wp.id}
                type="button"
                onClick={() => handleSelectWallpaper(wp.url, wp.label)}
                disabled={Boolean(savingId)}
                style={{
                  padding: '10px',
                  borderRadius: '14px',
                  border: active ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                  background: active ? 'var(--primary-soft)' : 'var(--bg-surface-solid)',
                  color: 'var(--text-primary)',
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div
                  style={{
                    height: '104px',
                    borderRadius: '10px',
                    backgroundColor: '#1E293B',
                    position: 'relative',
                    overflow: 'hidden',
                    border: '1px solid rgba(15, 23, 42, 0.14)',
                  }}
                >
                  <img
                    src={wp.thumbUrl || wp.url}
                    alt={wp.label}
                    loading="lazy"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      display: 'block',
                    }}
                  />
                  {(active || isSaving) && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '8px',
                        right: '8px',
                        width: '22px',
                        height: '22px',
                        borderRadius: '50%',
                        background: 'var(--primary)',
                        color: '#FFFFFF',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: '0 2px 6px rgba(0,0,0,0.32)',
                      }}
                    >
                      {isSaving ? <Loader2 size={12} className="spin" /> : <Check size={13} />}
                    </span>
                  )}
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>{wp.label}</div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{wp.subtitle}</div>
                </div>
              </button>
            );
          })}

          {/* Active Custom Wallpaper Tile (if custom uploaded URL is currently active) */}
          {isCustomUrl && (
            <div
              style={{
                padding: '10px',
                borderRadius: '14px',
                border: '2px solid var(--primary)',
                background: 'var(--primary-soft)',
                color: 'var(--text-primary)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div
                style={{
                  height: '104px',
                  borderRadius: '10px',
                  backgroundImage: `url("${activeWallpaper}")`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  position: 'relative',
                }}
              >
                <span
                  style={{
                    position: 'absolute',
                    top: '8px',
                    right: '8px',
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
                  <Sparkles size={12} />
                </span>
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>Custom Upload</div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Active user wallpaper</div>
              </div>
            </div>
          )}

          {/* + Upload Tile at end of grid */}
          <label
            style={{
              padding: '10px',
              borderRadius: '14px',
              border: '2px dashed var(--border-color)',
              background: 'var(--bg-muted)',
              color: 'var(--text-primary)',
              cursor: uploading ? 'wait' : 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div
              style={{
                height: '104px',
                borderRadius: '10px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                color: 'var(--primary)',
              }}
            >
              {uploading ? <Loader2 size={24} className="spin" /> : <Plus size={26} />}
              <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                {uploading ? 'Uploading...' : '+ Upload Custom'}
              </span>
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>Upload Custom</div>
              <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>JPG, PNG or WEBP</div>
            </div>
            <input
              type="file"
              accept="image/*"
              onChange={handleCustomUpload}
              style={{ display: 'none' }}
              disabled={uploading}
            />
          </label>
        </div>

        {feedback.text && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 14px',
              borderRadius: '10px',
              background: feedback.type === 'error' ? 'var(--accent-rose-soft)' : 'var(--secondary-soft)',
              color: feedback.type === 'error' ? 'var(--accent-rose)' : 'var(--secondary)',
              fontSize: '0.84rem',
              fontWeight: 600,
              marginTop: '16px',
            }}
          >
            {feedback.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
            <span>{feedback.text}</span>
          </div>
        )}
      </section>
    </div>
  );
}
