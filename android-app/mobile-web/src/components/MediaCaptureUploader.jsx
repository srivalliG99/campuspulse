import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Upload,
  Camera,
  Video,
  Image as ImageIcon,
  MapPin,
  Clock,
  RefreshCw,
  X,
  Circle,
  Square,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { isVideoFile } from '../utils/uiHelpers';
import { useLanguage } from '../context/LanguageContext';
import { useBackHandler } from '../utils/backButton';

const MAX_COMPRESS_THRESHOLD_BYTES = 1024 * 1024; // ~1 MB
const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_IMAGE_WIDTH = 1600;
const JPEG_QUALITY = 0.8;

function isCompressibleImage(file) {
  const mime = (file?.type || '').toLowerCase();
  const name = (file?.name || '').toLowerCase();
  return (
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/png' ||
    mime === 'image/webp' ||
    /\.(jpe?g|png|webp)$/.test(name)
  );
}

function compressImageFile(file) {
  return new Promise((resolve) => {
    if (!file || !isCompressibleImage(file) || file.size <= MAX_COMPRESS_THRESHOLD_BYTES) {
      resolve(file);
      return;
    }

    const imgUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        URL.revokeObjectURL(imgUrl);
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;
        if (!origW || !origH) {
          resolve(file);
          return;
        }
        const scale = origW > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / origW : 1;
        const targetW = Math.round(origW * scale);
        const targetH = Math.round(origH * scale);

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size >= file.size) {
              resolve(file);
              return;
            }
            const nextName = (file.name || `photo_${Date.now()}.jpg`).replace(
              /\.(png|webp|jpe?g)$/i,
              '.jpg'
            );
            const compressed = new File([blob], nextName, {
              type: 'image/jpeg',
              lastModified: Date.now(),
            });
            if (file._geoTagged) compressed._geoTagged = true;
            resolve(compressed);
          },
          'image/jpeg',
          JPEG_QUALITY
        );
      } catch {
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(imgUrl);
      resolve(file);
    };
    img.src = imgUrl;
  });
}

function formatLiveTimestamp(date) {
  const datePart = date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  return `${datePart}, ${timePart}`;
}

function formatRecTimer(seconds) {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function drawWatermarkBanner(ctx, width, height, { timestampText, coordsText, placeText }) {
  const bannerHeight = Math.max(76, Math.round(height * 0.14));
  const y = height - bannerHeight;

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fillRect(0, y, width, bannerHeight);

  // Top accent line on watermark banner
  ctx.fillStyle = '#10B981';
  ctx.fillRect(0, y, width, 3);

  const padX = Math.max(16, Math.round(width * 0.024));
  const baseFont = Math.max(13, Math.round(bannerHeight * 0.21));

  // Brand tag
  ctx.font = `700 ${baseFont}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = '#34D399';
  ctx.fillText('CampusPulse Geo-Tagged Evidence', padX, y + Math.round(bannerHeight * 0.34));

  // Timestamp & Coordinates
  ctx.font = `600 ${Math.max(12, Math.round(baseFont * 0.92))}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(`Time: ${timestampText}`, padX, y + Math.round(bannerHeight * 0.62));

  const locLine = placeText ? `${coordsText}  •  ${placeText}` : coordsText;
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText(locLine, padX, y + Math.round(bannerHeight * 0.87));
  ctx.restore();
}

export default function MediaCaptureUploader({
  files = [],
  onChange,
  maxFiles = 5,
  label = 'Photo / Video Evidence',
  compact = false,
  slim = false,
}) {
  const { t } = useLanguage();
  const fileInputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const rafRef = useRef(null);
  const watermarkStateRef = useRef({
    timestampText: formatLiveTimestamp(new Date()),
    coordsText: 'Locating GPS...',
    placeText: '',
  });

  // Object URL previews
  const [previews, setPreviews] = useState([]);
  const [mediaError, setMediaError] = useState('');
  const [processingMedia, setProcessingMedia] = useState(false);

  // Camera modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraMode, setCameraMode] = useState('photo'); // 'photo' | 'video'
  const [facingMode, setFacingMode] = useState('environment');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);

  // Live HUD state
  const [now, setNow] = useState(() => new Date());
  const [gpsStatus, setGpsStatus] = useState('locating'); // 'locating' | 'ready' | 'unavailable'
  const [coords, setCoords] = useState(null);
  const [placeName, setPlaceName] = useState('');

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);

  // Generate & clean up thumbnail object URLs
  useEffect(() => {
    const next = files.map((file) => ({
      file,
      url: URL.createObjectURL(file),
      isVideo: isVideoFile(file),
      isGeoTagged: Boolean(file._geoTagged || file.name?.startsWith('CampusPulse_Geo_')),
    }));
    setPreviews(next);

    return () => {
      next.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, [files]);

  const stopCameraResources = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore stop errors
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsRecording(false);
    setRecSeconds(0);
    setCameraReady(false);
  }, []);

  const startCameraStream = useCallback(
    async (requestedFacing) => {
      stopCameraResources();
      setCameraError('');
      setCameraReady(false);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Live camera is not supported in this browser. Please use "Upload from Device".');
        return;
      }

      try {
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: requestedFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: true,
          });
        } catch {
          // Graceful fallback if microphone permission is unavailable/blocked
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: requestedFacing },
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);

        if (navigator.mediaDevices.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = devices.filter((d) => d.kind === 'videoinput');
          setHasMultipleCameras(videoInputs.length > 1);
        }
      } catch (err) {
        setCameraError(
          err?.message || 'Unable to access camera. Please allow camera permission or upload from device.'
        );
      }
    },
    [stopCameraResources]
  );

  // Live 1-second clock & GPS capture while modal is open
  useEffect(() => {
    if (!cameraOpen) return undefined;

    const clockId = setInterval(() => {
      setNow(new Date());
    }, 1000);

    let active = true;
    setGpsStatus('locating');
    setPlaceName('');

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          if (!active) return;
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setCoords({ lat, lng });
          setGpsStatus('ready');

          // Free OpenStreetMap Nominatim reverse geocode with graceful fallback
          try {
            const ctrl = new AbortController();
            const timeout = setTimeout(() => ctrl.abort(), 5000);
            const res = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`,
              { signal: ctrl.signal }
            );
            clearTimeout(timeout);
            if (res.ok) {
              const json = await res.json();
              const addr = json?.address || {};
              const shortPlace =
                addr.university ||
                addr.college ||
                addr.suburb ||
                addr.neighbourhood ||
                addr.city ||
                addr.town ||
                '';
              if (active && shortPlace) setPlaceName(shortPlace);
            }
          } catch {
            // Silent graceful fallback to coordinates
          }
        },
        () => {
          if (active) setGpsStatus('unavailable');
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    } else {
      setGpsStatus('unavailable');
    }

    startCameraStream(facingMode);

    return () => {
      active = false;
      clearInterval(clockId);
      stopCameraResources();
    };
  }, [cameraOpen, facingMode, startCameraStream, stopCameraResources]);

  // Keep watermark ref updated every tick for canvas video recording
  const timestampText = formatLiveTimestamp(now);
  const coordsText = coords
    ? `Lat: ${coords.lat.toFixed(6)}, Lng: ${coords.lng.toFixed(6)}`
    : gpsStatus === 'locating'
      ? 'GPS: Acquiring high-accuracy location...'
      : 'GPS: Location permission unavailable';

  useEffect(() => {
    watermarkStateRef.current = {
      timestampText,
      coordsText,
      placeText: placeName,
    };
  }, [timestampText, coordsText, placeName]);

  // Recording duration counter
  useEffect(() => {
    if (!isRecording) return undefined;
    const id = setInterval(() => {
      setRecSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [isRecording]);

  const appendFiles = async (incoming) => {
    setMediaError('');
    const slotsLeft = Math.max(0, maxFiles - files.length);
    const candidates = incoming.slice(0, slotsLeft || maxFiles);
    const errors = [];
    const valid = [];

    for (const file of candidates) {
      if (isVideoFile(file) && file.size > MAX_VIDEO_BYTES) {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
        errors.push(`"${file.name}" (${sizeMb} MB) exceeds the 25 MB video limit.`);
        continue;
      }
      valid.push(file);
    }

    if (errors.length > 0) {
      setMediaError(errors.join(' '));
    }
    if (valid.length === 0) return;

    setProcessingMedia(true);
    try {
      const optimized = await Promise.all(valid.map((f) => compressImageFile(f)));
      const merged = [...files, ...optimized].slice(0, maxFiles);
      onChange(merged);
    } finally {
      setProcessingMedia(false);
    }
  };

  const handleDeviceFilePick = async (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (picked.length) {
      await appendFiles(picked);
    }
  };

  const handleRemoveFile = (idx) => {
    setMediaError('');
    onChange(files.filter((_, i) => i !== idx));
  };

  const handleCloseCamera = useCallback(() => {
    stopCameraResources();
    setCameraOpen(false);
  }, [stopCameraResources]);

  useBackHandler(cameraOpen, handleCloseCamera, 35);

  const handleSwitchCamera = () => {
    if (isRecording) return;
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleCapturePhoto = () => {
    const videoEl = videoRef.current;
    if (!videoEl || !cameraReady) return;

    const width = videoEl.videoWidth || 1280;
    const height = videoEl.videoHeight || 720;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoEl, 0, 0, width, height);

    drawWatermarkBanner(ctx, width, height, watermarkStateRef.current);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const captured = new File([blob], `CampusPulse_Geo_${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        captured._geoTagged = true;
        appendFiles([captured]);
        handleCloseCamera();
      },
      'image/jpeg',
      0.92
    );
  };

  const handleStartRecording = () => {
    const videoEl = videoRef.current;
    const liveStream = streamRef.current;
    if (!videoEl || !liveStream || !cameraReady) return;

    const width = videoEl.videoWidth || 1280;
    const height = videoEl.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    const renderFrame = () => {
      if (videoEl.readyState >= 2) {
        ctx.drawImage(videoEl, 0, 0, width, height);
        drawWatermarkBanner(ctx, width, height, watermarkStateRef.current);
      }
      rafRef.current = requestAnimationFrame(renderFrame);
    };
    renderFrame();

    const canvasStream = canvas.captureStream(30);
    // Attach audio tracks from microphone if available
    liveStream.getAudioTracks().forEach((track) => canvasStream.addTrack(track));

    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
    ];
    const chosenMime =
      mimeCandidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || '';

    recordedChunksRef.current = [];
    const recorder = chosenMime
      ? new MediaRecorder(canvasStream, { mimeType: chosenMime })
      : new MediaRecorder(canvasStream);

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        recordedChunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      const finalType = recorder.mimeType || chosenMime || 'video/webm';
      const ext = finalType.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(recordedChunksRef.current, { type: finalType });
      if (blob.size > 0) {
        const videoFile = new File([blob], `CampusPulse_Geo_${Date.now()}.${ext}`, {
          type: finalType,
        });
        videoFile._geoTagged = true;
        appendFiles([videoFile]);
      }
      handleCloseCamera();
    };

    mediaRecorderRef.current = recorder;
    recorder.start(250);
    setRecSeconds(0);
    setIsRecording(true);
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const remainingSlots = maxFiles - files.length;

  return (
    <div>
      {slim ? (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            padding: '10px 14px',
            borderRadius: '12px',
            background: 'var(--bg-muted)',
            border: '1px solid var(--border-color)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              {label}
            </span>
            {files.length > 0 && (
              <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)', fontSize: '0.7rem' }}>
                {files.length}/{maxFiles} attached
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={remainingSlots <= 0 || processingMedia}
              onClick={() => fileInputRef.current?.click()}
            >
              {processingMedia ? <Loader2 size={14} className="spin" /> : <Upload size={14} style={{ color: 'var(--primary)' }} />}
              <span>{processingMedia ? 'Optimizing...' : t('action.uploadFile')}</span>
            </button>

            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={remainingSlots <= 0 || processingMedia}
              onClick={() => setCameraOpen(true)}
            >
              <Camera size={14} />
              <span>{t('action.liveCamera')}</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {label && <label className="label">{label}</label>}

          {/* Two Clear Side-by-Side Evidence Options */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: compact ? '1fr' : 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '10px',
            }}
          >
            {/* Option 1: Upload from Device */}
            <button
              type="button"
              className="btn btn-outline"
              disabled={remainingSlots <= 0 || processingMedia}
              onClick={() => fileInputRef.current?.click()}
              style={{
                padding: compact ? '10px 12px' : '13px 16px',
                justifyContent: 'center',
                fontSize: compact ? '0.82rem' : '0.88rem',
              }}
            >
              {processingMedia ? <Loader2 size={16} className="spin" /> : <Upload size={16} style={{ color: 'var(--primary)' }} />}
              <span>{processingMedia ? 'Optimizing image...' : t('action.uploadDevice')}</span>
            </button>

            {/* Option 2: Open Live Camera (Photo / Video) */}
            <button
              type="button"
              className="btn btn-primary"
              disabled={remainingSlots <= 0 || processingMedia}
              onClick={() => setCameraOpen(true)}
              style={{
                padding: compact ? '10px 12px' : '13px 16px',
                justifyContent: 'center',
                fontSize: compact ? '0.82rem' : '0.88rem',
              }}
            >
              <Camera size={16} />
              <span>{t('action.openCameraFull')}</span>
            </button>
          </div>
        </>
      )}

      {mediaError && (
        <div
          style={{
            marginTop: '8px',
            padding: '9px 12px',
            borderRadius: '9px',
            background: 'var(--accent-rose-soft)',
            color: 'var(--accent-rose)',
            fontSize: '0.8rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '7px',
          }}
        >
          <AlertCircle size={15} style={{ flexShrink: 0 }} />
          <span>{mediaError}</span>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        onChange={handleDeviceFilePick}
        style={{ display: 'none' }}
      />

      {!slim && (
        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '6px' }}>
          Supports PNG, JPG, WEBP (&gt;1 MB auto-compressed), MP4/MOV (max 25 MB) · {files.length}/{maxFiles} attached
        </div>
      )}

      {/* Clean Preview Gallery */}
      {previews.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
            gap: '10px',
            marginTop: '12px',
          }}
        >
          {previews.map((item, idx) => (
            <div
              key={`${item.file.name}-${idx}`}
              style={{
                borderRadius: '11px',
                overflow: 'hidden',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-surface-solid)',
                position: 'relative',
              }}
            >
              <div style={{ position: 'relative', height: '105px', background: '#0F172A' }}>
                {item.isVideo ? (
                  <video
                    src={item.url}
                    controls
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  <img
                    src={item.url}
                    alt={item.file.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                )}

                <button
                  type="button"
                  onClick={() => handleRemoveFile(idx)}
                  aria-label="Remove attachment"
                  style={{
                    position: 'absolute',
                    top: '6px',
                    right: '6px',
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    border: 'none',
                    background: 'rgba(15, 23, 42, 0.8)',
                    color: '#FFFFFF',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <X size={13} />
                </button>
              </div>

              <div style={{ padding: '7px 8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                  <span
                    className="badge"
                    style={{
                      background: 'var(--primary-soft)',
                      color: 'var(--primary)',
                      fontSize: '0.64rem',
                      padding: '1px 6px',
                    }}
                  >
                    {item.isVideo ? <Video size={10} /> : <ImageIcon size={10} />}
                    {item.isVideo ? 'Video' : 'Photo'}
                  </span>

                  {item.isGeoTagged && (
                    <span
                      className="badge"
                      style={{
                        background: 'var(--secondary-soft)',
                        color: 'var(--secondary)',
                        fontSize: '0.64rem',
                        padding: '1px 6px',
                      }}
                    >
                      <MapPin size={10} /> Geo-Tagged
                    </span>
                  )}
                </div>

                <div
                  style={{
                    fontSize: '0.7rem',
                    color: 'var(--text-muted)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                  title={item.file.name}
                >
                  {item.file.name}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* LIVE GPS CAMERA MODAL */}
      {cameraOpen && (
        <div className="modal-backdrop" onClick={handleCloseCamera}>
          <div
            className="modal-card"
            style={{ maxWidth: '720px', padding: '20px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  className="kpi-icon-box"
                  style={{ background: 'var(--secondary-soft)', color: 'var(--secondary)', width: '36px', height: '36px' }}
                >
                  <Camera size={18} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.08rem', fontWeight: 800 }}>Live Geo-Tagged Evidence Camera</h3>
                  <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    GPS coordinates & timestamp are burned permanently into captured photos and videos
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {hasMultipleCameras && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={isRecording}
                    onClick={handleSwitchCamera}
                    title="Switch Front / Back Camera"
                  >
                    <RefreshCw size={14} /> Switch
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleCloseCamera}
                  aria-label="Close camera"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {cameraError ? (
              <div
                style={{
                  padding: '28px 20px',
                  borderRadius: '14px',
                  background: 'var(--accent-rose-soft)',
                  color: 'var(--accent-rose)',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                <AlertCircle size={32} />
                <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>Camera Unavailable</div>
                <p style={{ fontSize: '0.84rem', maxWidth: '420px' }}>{cameraError}</p>
                <button type="button" className="btn btn-outline btn-sm" onClick={handleCloseCamera}>
                  Close & Use Device Upload
                </button>
              </div>
            ) : (
              <>
                {/* Mode Toggle */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '6px',
                    background: 'var(--bg-muted)',
                    padding: '4px',
                    borderRadius: '11px',
                    marginBottom: '12px',
                  }}
                >
                  <button
                    type="button"
                    disabled={isRecording}
                    onClick={() => setCameraMode('photo')}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: 'none',
                      fontWeight: 700,
                      fontSize: '0.84rem',
                      cursor: isRecording ? 'not-allowed' : 'pointer',
                      background: cameraMode === 'photo' ? 'var(--bg-surface-solid)' : 'transparent',
                      color: cameraMode === 'photo' ? 'var(--primary)' : 'var(--text-muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                    }}
                  >
                    <Camera size={15} /> Photo Mode
                  </button>
                  <button
                    type="button"
                    disabled={isRecording}
                    onClick={() => setCameraMode('video')}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: 'none',
                      fontWeight: 700,
                      fontSize: '0.84rem',
                      cursor: isRecording ? 'not-allowed' : 'pointer',
                      background: cameraMode === 'video' ? 'var(--bg-surface-solid)' : 'transparent',
                      color: cameraMode === 'video' ? 'var(--accent-rose)' : 'var(--text-muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                    }}
                  >
                    <Video size={15} /> Video Mode
                  </button>
                </div>

                {/* Camera Preview + Live GPS & Timestamp HUD Overlay */}
                <div
                  style={{
                    position: 'relative',
                    borderRadius: '14px',
                    overflow: 'hidden',
                    background: '#020617',
                    aspectRatio: '16 / 9',
                    width: '100%',
                  }}
                >
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />

                  {/* REC Timer Badge */}
                  {isRecording && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '12px',
                        left: '12px',
                        padding: '5px 12px',
                        borderRadius: '999px',
                        background: 'rgba(225, 29, 72, 0.92)',
                        color: '#FFFFFF',
                        fontWeight: 800,
                        fontSize: '0.78rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Circle size={10} fill="#FFFFFF" />
                      <span>REC {formatRecTimer(recSeconds)}</span>
                    </div>
                  )}

                  {/* GPS & Timestamp HUD Overlay */}
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: 0,
                      padding: '10px 14px',
                      background: 'rgba(15, 23, 42, 0.78)',
                      borderTop: '2px solid #10B981',
                      color: '#F8FAFC',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '3px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.76rem', fontWeight: 700, color: '#34D399' }}>
                      <Sparkles size={13} />
                      <span>CampusPulse Geo-Tagged Evidence</span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', fontSize: '0.74rem' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <Clock size={12} /> {timestampText}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#CBD5E1' }}>
                        <MapPin size={12} />
                        {coordsText}
                        {placeName ? ` • ${placeName}` : ''}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action Footer */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginTop: '14px', flexWrap: 'wrap' }}>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    {gpsStatus === 'ready' ? (
                      <>
                        <CheckCircle2 size={14} style={{ color: 'var(--secondary)' }} />
                        <span>High-accuracy GPS locked</span>
                      </>
                    ) : gpsStatus === 'locating' ? (
                      <span>Acquiring GPS coordinates...</span>
                    ) : (
                      <span>GPS unavailable (timestamp watermark still applied)</span>
                    )}
                  </div>

                  {cameraMode === 'photo' ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={!cameraReady}
                      onClick={handleCapturePhoto}
                    >
                      <Camera size={16} />
                      <span>Capture Photo</span>
                    </button>
                  ) : !isRecording ? (
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={!cameraReady}
                      onClick={handleStartRecording}
                    >
                      <Circle size={15} fill="#FFFFFF" />
                      <span>Start Recording</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleStopRecording}
                    >
                      <Square size={15} fill="#FFFFFF" />
                      <span>Stop & Save Video</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
