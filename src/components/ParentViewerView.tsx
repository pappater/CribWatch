import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  BatteryLow,
  Bell,
  BellOff,
  Camera,
  EyeOff,
  Flashlight,
  Maximize2,
  Mic,
  MicOff,
  Moon,
  PictureInPicture2,
  RefreshCw,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  STREAM_PROFILES,
  type DeviceInfo,
  type LullabyTrack,
  type NightVisionPreset,
  type RemoteCommand,
  type RtcSignalPayload,
  type StabilitySettings,
  type StreamProfileId,
} from '../types';
import { playAlertChime } from '../utils/audioEngine';
import { captureVideoSnapshot, getNightVisionCssFilter } from '../utils/nightVision';

interface ParentViewerViewProps {
  roomCode: string;
  cameras: DeviceInfo[];
  stability: StabilitySettings;
  wsStatus: 'disconnected' | 'connecting' | 'connected';
  alarmArmed: boolean;
  onToggleAlarm: () => void;
  onSendSignal: (targetId: string, signal: RtcSignalPayload) => void;
  onSendCommand: (targetId: string, command: RemoteCommand) => void;
  registerSignalHandler: (handler: (fromId: string, signal: RtcSignalPayload) => void) => void;
  onLeaveViewer: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  iceCandidatePoolSize: 4,
};

interface CameraFeedCardProps {
  camera: DeviceInfo;
  stream: MediaStream | null;
  rtcState: RTCPeerConnectionState | 'connecting';
  stalled: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onReconnect: () => void;
  onSendCommand: (cmd: RemoteCommand) => void;
  onToggleTalk: (active: boolean) => void;
  isTalking: boolean;
}

const CameraFeedCard: React.FC<CameraFeedCardProps> = ({
  camera,
  stream,
  rtcState,
  stalled,
  expanded,
  onToggleExpand,
  onReconnect,
  onSendCommand,
  onToggleTalk,
  isTalking,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const pipTimerRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [muted, setMuted] = useState(false);
  const [localPreset, setLocalPreset] = useState<NightVisionPreset | null>(null);
  const [localGain, setLocalGain] = useState<number | null>(null);
  const [showControls, setShowControls] = useState(true);
  const [pipActive, setPipActive] = useState(false);

  const effectivePreset = localPreset ?? camera.nightVision;
  const effectiveGain = localGain ?? camera.irGain;
  const cssFilter = getNightVisionCssFilter(effectivePreset, effectiveGain);
  const cssFilterRef = useRef(cssFilter);
  cssFilterRef.current = cssFilter;

  const stopPipLoop = useCallback(() => {
    if (pipTimerRef.current) {
      window.clearInterval(pipTimerRef.current);
      pipTimerRef.current = null;
    }
    if (pipVideoRef.current) {
      pipVideoRef.current.srcObject = null;
    }
    setPipActive(false);
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (stream) {
      v.srcObject = stream;
      void v.play().catch(() => {});
    } else {
      v.srcObject = null;
    }
  }, [stream]);

  useEffect(() => {
    return () => {
      stopPipLoop();
    };
  }, [stopPipLoop]);

  const handleTogglePip = async () => {
    if (!('pictureInPictureEnabled' in document) || !document.pictureInPictureEnabled) {
      return;
    }

    if (document.pictureInPictureElement) {
      try {
        await document.exitPictureInPicture();
      } catch {
        // Ignore
      }
      stopPipLoop();
      return;
    }

    const srcVideo = videoRef.current;
    const pipVideo = pipVideoRef.current;
    if (!srcVideo || !stream) return;

    try {
      if (pipVideo && typeof HTMLCanvasElement.prototype.captureStream === 'function') {
        const w = srcVideo.videoWidth ? Math.min(640, srcVideo.videoWidth) : 640;
        const h =
          srcVideo.videoWidth && srcVideo.videoHeight
            ? Math.round((w * srcVideo.videoHeight) / srcVideo.videoWidth)
            : 360;

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');

        if (ctx) {
          const drawFrame = () => {
            if (srcVideo.readyState >= 2) {
              ctx.filter = cssFilterRef.current;
              ctx.drawImage(srcVideo, 0, 0, w, h);
              ctx.filter = 'none';
            }
          };
          drawFrame();
          if (pipTimerRef.current) window.clearInterval(pipTimerRef.current);
          pipTimerRef.current = window.setInterval(drawFrame, 1000 / 15);

          const canvasStream = canvas.captureStream(15);
          pipVideo.srcObject = canvasStream;
          await pipVideo.play();

          const onLeave = () => {
            pipVideo.removeEventListener('leavepictureinpicture', onLeave);
            stopPipLoop();
          };
          pipVideo.addEventListener('leavepictureinpicture', onLeave);

          await pipVideo.requestPictureInPicture();
          setPipActive(true);
          return;
        }
      }

      // Direct video element fallback
      const onLeaveDirect = () => {
        srcVideo.removeEventListener('leavepictureinpicture', onLeaveDirect);
        setPipActive(false);
      };
      srcVideo.addEventListener('leavepictureinpicture', onLeaveDirect);
      await srcVideo.requestPictureInPicture();
      setPipActive(true);
    } catch {
      stopPipLoop();
    }
  };

  const handleDownloadSnapshot = () => {
    if (!videoRef.current) return;
    const dataUrl = captureVideoSnapshot(videoRef.current, effectivePreset, effectiveGain, 960);
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${camera.name.replace(/\s+/g, '_').toLowerCase()}_${Date.now()}.jpg`;
    a.click();
    onSendCommand({ type: 'request-snapshot' });
  };

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else if (el.requestFullscreen) {
      void el.requestFullscreen();
    }
  };

  return (
    <div
      ref={containerRef}
      className={`rounded-3xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#12161B] p-3 sm:p-4 flex flex-col gap-3 ${
        expanded ? 'lg:col-span-2' : ''
      }`}
    >
      <video ref={pipVideoRef} muted playsInline className="sr-only pointer-events-none" />
      <div className="relative aspect-video rounded-2xl bg-stone-950 flex items-center justify-center overflow-hidden">
        {stream ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={muted}
            className="w-full h-full object-cover transition-[filter] duration-200"
            style={{ filter: cssFilter }}
          />
        ) : (
          <div className="text-center p-6">
            <RefreshCw className="w-6 h-6 text-emerald-400 animate-spin mx-auto mb-2" />
            <p className="text-xs font-medium text-stone-300">
              Connecting to {camera.name}...
            </p>
          </div>
        )}

        <div className="absolute top-0 inset-x-0 p-3 bg-gradient-to-b from-black/80 via-black/35 to-transparent flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2 text-xs">
            <span
              className={`font-semibold ${
                stalled
                  ? 'text-amber-300'
                  : rtcState === 'connected'
                    ? 'text-emerald-300'
                    : 'text-amber-300'
              }`}
            >
              {stalled ? 'Recovering' : rtcState === 'connected' ? 'Live' : 'Connecting'}
            </span>
            <span aria-hidden="true" className="text-stone-400">·</span>
            <span className="text-white font-semibold truncate">{camera.name}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!stream}
              onClick={() => void handleTogglePip()}
              className={`min-h-[36px] px-2.5 flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap ${
                pipActive
                  ? 'bg-emerald-400 text-stone-950'
                  : 'bg-black/55 text-stone-100 hover:bg-black/80'
              }`}
              title="Pop out floating window"
              aria-label="Pop out video window"
            >
              <PictureInPicture2 className="w-4 h-4" />
              <span className="hidden sm:inline">{pipActive ? 'Popped Out' : 'Pop Out'}</span>
            </button>
            <button
              type="button"
              onClick={onReconnect}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-black/55 text-stone-100 hover:bg-black/80 cursor-pointer"
              title="Reconnect"
              aria-label="Reconnect stream"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleFullscreen}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-black/55 text-stone-100 hover:bg-black/80 cursor-pointer"
              title="Fullscreen"
              aria-label="Fullscreen camera feed"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="absolute bottom-0 inset-x-0 p-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-stone-100 tabular-nums">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <Activity className="w-3.5 h-3.5 text-emerald-300" />
              {camera.motionScore}%
            </span>
            <span aria-hidden="true" className="text-stone-400">·</span>
            <span>{camera.audioDb} dB</span>
          </div>

          {camera.batteryLevel !== null && (
            <span
              className={`inline-flex items-center gap-1 ${
                !camera.isCharging && camera.batteryLevel <= 20 ? 'text-rose-300' : 'text-stone-100'
              }`}
            >
              {camera.isCharging ? (
                <BatteryCharging className="w-3.5 h-3.5 text-emerald-300" />
              ) : (
                <BatteryLow className="w-3.5 h-3.5 text-amber-300" />
              )}
              {camera.batteryLevel}%
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className={`min-h-[44px] px-2 rounded-2xl border text-xs font-semibold flex flex-col sm:flex-row items-center justify-center gap-1.5 cursor-pointer ${
            muted
              ? 'border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 text-stone-500'
              : 'border-emerald-700/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          <span>{muted ? 'Muted' : 'Listen'}</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleTalk(!isTalking)}
          className={`min-h-[44px] px-2 rounded-2xl border text-xs font-semibold flex flex-col sm:flex-row items-center justify-center gap-1.5 cursor-pointer ${
            isTalking
              ? 'border-rose-600 bg-rose-600 text-white'
              : 'border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800'
          }`}
        >
          {isTalking ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4 text-stone-400" />}
          <span>{isTalking ? 'Talking' : 'Talk'}</span>
        </button>

        <button
          type="button"
          onClick={handleDownloadSnapshot}
          className="min-h-[44px] px-2 rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200 flex flex-col sm:flex-row items-center justify-center gap-1.5 cursor-pointer"
        >
          <Camera className="w-4 h-4 text-stone-500" />
          <span>Snap</span>
        </button>

        <button
          type="button"
          onClick={() => setShowControls((s) => !s)}
          className="min-h-[44px] px-2 rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200 flex flex-col sm:flex-row items-center justify-center gap-1.5 cursor-pointer"
        >
          <Moon className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          <span>{showControls ? 'Hide' : 'Controls'}</span>
        </button>
      </div>

      {showControls && (
        <div className="pt-3 space-y-3 border-t border-stone-100 dark:border-stone-800">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-stone-600 dark:text-stone-400 font-medium">Night vision</span>
              <span className="font-mono font-semibold text-emerald-800 dark:text-emerald-400 tabular-nums">
                {effectiveGain.toFixed(1)}x
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl bg-stone-100 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800">
              {(
                [
                  { id: 'ir-green', label: 'IR Green' },
                  { id: 'ir-mono', label: 'IR Mono' },
                  { id: 'low-light', label: 'Boost' },
                  { id: 'off', label: 'Natural' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setLocalPreset(p.id);
                    onSendCommand({ type: 'set-night-vision', preset: p.id });
                  }}
                  className={`min-h-[36px] rounded-xl text-[11px] font-semibold cursor-pointer transition ${
                    effectivePreset === p.id
                      ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-white shadow-xs'
                      : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <input
              type="range"
              min={1}
              max={3.5}
              step={0.1}
              value={effectiveGain}
              onChange={(e) => {
                const g = Number(e.target.value);
                setLocalGain(g);
                onSendCommand({ type: 'set-night-vision', preset: effectivePreset, irGain: g });
              }}
              className="w-full accent-emerald-800 dark:accent-emerald-400 cursor-pointer"
              aria-label="Viewer night vision digital gain"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            <button
              type="button"
              disabled={!camera.torchSupported}
              onClick={() => onSendCommand({ type: 'toggle-torch' })}
              className={`min-h-[40px] px-2.5 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                camera.torchOn
                  ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                  : 'border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300'
              }`}
            >
              <Flashlight className="w-3.5 h-3.5" />
              <span>{camera.torchOn ? 'Torch On' : 'Torch'}</span>
            </button>

            <button
              type="button"
              onClick={() => onSendCommand({ type: 'toggle-screen-glow' })}
              className={`min-h-[40px] px-2.5 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                camera.screenGlow
                  ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                  : 'border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Nightlight</span>
            </button>

            <button
              type="button"
              onClick={() => onSendCommand({ type: 'toggle-blackout' })}
              className={`min-h-[40px] px-2.5 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                camera.blackoutActive
                  ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                  : 'border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>{camera.blackoutActive ? 'Screen Off' : 'Blackout'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleExpand}
              className="min-h-[40px] px-2.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 text-[11px] font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              {expanded ? 'Grid' : 'Expand'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'off', label: 'Quiet' },
                  { id: 'pink-noise', label: 'Pink' },
                  { id: 'rain', label: 'Rain' },
                  { id: 'shush', label: 'Shush' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSendCommand({ type: 'set-lullaby', track: t.id as LullabyTrack })}
                  className={`min-h-[34px] px-2.5 rounded-xl text-[11px] font-semibold border cursor-pointer ${
                    camera.lullaby === t.id
                      ? 'border-emerald-700 bg-emerald-800 text-white dark:bg-emerald-400 dark:text-stone-950'
                      : 'border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 text-stone-600 dark:text-stone-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <select
              value={camera.streamProfile}
              onChange={(e) =>
                onSendCommand({
                  type: 'set-profile',
                  profile: e.target.value as StreamProfileId,
                })
              }
              aria-label="Remote camera quality profile"
              className="min-h-[34px] rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 px-2.5 text-[11px] font-medium text-stone-700 dark:text-stone-200 cursor-pointer"
            >
              {(Object.keys(STREAM_PROFILES) as StreamProfileId[]).map((pid) => (
                <option key={pid} value={pid}>
                  {STREAM_PROFILES[pid].label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </div>
  );
};

export const ParentViewerView: React.FC<ParentViewerViewProps> = ({
  roomCode,
  cameras,
  stability,
  wsStatus,
  alarmArmed,
  onToggleAlarm,
  onSendSignal,
  onSendCommand,
  registerSignalHandler,
  onLeaveViewer,
}) => {
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const talkStreamRef = useRef<MediaStream | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const [streams, setStreams] = useState<Record<string, MediaStream>>({});
  const [rtcStates, setRtcStates] = useState<Record<string, RTCPeerConnectionState | 'connecting'>>({});
  const [stalledMap, setStalledMap] = useState<Record<string, boolean>>({});
  const [expandedCameraId, setExpandedCameraId] = useState<string | null>(null);
  const [talkingToId, setTalkingToId] = useState<string | null>(null);

  const stabilityRef = useRef(stability);
  stabilityRef.current = stability;

  const ensurePeerForCamera = useCallback(
    (cameraId: string) => {
      const existing = peersRef.current.get(cameraId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peersRef.current.set(cameraId, pc);
      setRtcStates((prev) => ({ ...prev, [cameraId]: 'connecting' }));

      pc.ontrack = (e) => {
        const remoteStream = e.streams[0] || new MediaStream([e.track]);
        setStreams((prev) => ({ ...prev, [cameraId]: remoteStream }));
        setStalledMap((prev) => ({ ...prev, [cameraId]: false }));
      };

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          onSendSignal(cameraId, {
            type: 'ice-candidate',
            candidate: e.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        setRtcStates((prev) => ({ ...prev, [cameraId]: state }));
        if (state === 'connected') {
          setStalledMap((prev) => ({ ...prev, [cameraId]: false }));
        } else if (
          (state === 'disconnected' || state === 'failed') &&
          stabilityRef.current.iceRestartOnStall
        ) {
          setStalledMap((prev) => ({ ...prev, [cameraId]: true }));
          window.setTimeout(() => {
            if (peersRef.current.get(cameraId) === pc && pc.connectionState !== 'connected') {
              onSendSignal(cameraId, { type: 'request-offer' });
            }
          }, 2500);
        }
      };

      return pc;
    },
    [onSendSignal],
  );

  useEffect(() => {
    const activeIds = new Set(cameras.map((c) => c.id));

    for (const [peerId, pc] of peersRef.current.entries()) {
      if (!activeIds.has(peerId)) {
        pc.close();
        peersRef.current.delete(peerId);
        setStreams((prev) => {
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
      }
    }

    for (const cam of cameras) {
      if (!peersRef.current.has(cam.id)) {
        ensurePeerForCamera(cam.id);
        onSendSignal(cam.id, { type: 'request-offer' });
      }
    }
  }, [cameras, ensurePeerForCamera, onSendSignal]);

  useEffect(() => {
    return () => {
      for (const pc of peersRef.current.values()) {
        pc.close();
      }
      peersRef.current.clear();
      if (talkStreamRef.current) {
        for (const t of talkStreamRef.current.getTracks()) t.stop();
      }
    };
  }, []);

  useEffect(() => {
    registerSignalHandler(async (fromId, signal) => {
      const pc = ensurePeerForCamera(fromId);

      if (signal.type === 'offer' && signal.sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        onSendSignal(fromId, { type: 'answer', sdp: answer });

        const queued = pendingIceRef.current.get(fromId) || [];
        pendingIceRef.current.delete(fromId);
        for (const cand of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        }
        return;
      }

      if (signal.type === 'answer' && signal.sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        return;
      }

      if (signal.type === 'ice-candidate' && signal.candidate) {
        if (pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        } else {
          const list = pendingIceRef.current.get(fromId) || [];
          list.push(signal.candidate);
          pendingIceRef.current.set(fromId, list);
        }
      }
    });
  }, [ensurePeerForCamera, onSendSignal, registerSignalHandler]);

  useEffect(() => {
    if (!stability.keepWakeLock || !('wakeLock' in navigator)) return;
    let active = true;
    const req = async () => {
      try {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      } catch {
        // Ignore
      }
    };
    void req();
    const onVis = () => {
      if (active && document.visibilityState === 'visible') void req();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
      void wakeLockRef.current?.release().catch(() => {});
    };
  }, [stability.keepWakeLock]);

  const handleToggleTalk = async (cameraId: string, enable: boolean) => {
    const pc = peersRef.current.get(cameraId);
    if (!pc) return;

    if (!enable) {
      if (talkStreamRef.current) {
        for (const t of talkStreamRef.current.getTracks()) t.stop();
        talkStreamRef.current = null;
      }
      for (const sender of pc.getSenders()) {
        if (sender.track?.kind === 'audio') {
          pc.removeTrack(sender);
        }
      }
      setTalkingToId(null);
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        onSendSignal(cameraId, { type: 'offer', sdp: offer });
      } catch {
        // Ignore
      }
      return;
    }

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      talkStreamRef.current = micStream;
      for (const track of micStream.getAudioTracks()) {
        pc.addTrack(track, micStream);
      }
      setTalkingToId(cameraId);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      onSendSignal(cameraId, { type: 'offer', sdp: offer });
    } catch {
      setTalkingToId(null);
    }
  };

  const handleForceReconnect = (cameraId: string) => {
    const existing = peersRef.current.get(cameraId);
    if (existing) {
      existing.close();
      peersRef.current.delete(cameraId);
    }
    ensurePeerForCamera(cameraId);
    onSendSignal(cameraId, { type: 'request-offer' });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#12161B] p-4 sm:p-5">
        <div>
          <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
            <span className={wsStatus === 'connected' ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
              {wsStatus === 'connected' ? 'Connected' : 'Reconnecting'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Room {roomCode}</span>
            <span aria-hidden="true">·</span>
            <span>
              {cameras.length} camera{cameras.length === 1 ? '' : 's'}
            </span>
          </div>
          <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-white mt-0.5">
            Parent Viewer
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => playAlertChime('warning')}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
          >
            Test Chime
          </button>

          <button
            type="button"
            onClick={onToggleAlarm}
            className={`inline-flex items-center gap-2 min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
              alarmArmed
                ? 'border-rose-600 bg-rose-600 text-white'
                : 'border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-stone-500'
            }`}
          >
            {alarmArmed ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
            <span>{alarmArmed ? 'Alarm On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={onLeaveViewer}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
          >
            Leave
          </button>
        </div>
      </div>

      {cameras.length === 0 ? (
        <div className="rounded-3xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#12161B] p-10 text-center max-w-md mx-auto">
          <Camera className="w-6 h-6 text-stone-400 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-stone-900 dark:text-white">
            Waiting for camera in Room {roomCode}
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1.5 leading-relaxed">
            Start <strong className="text-stone-800 dark:text-stone-200">Baby Camera</strong> on your other phone with Room <strong className="font-mono text-stone-800 dark:text-stone-200">{roomCode}</strong>.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {cameras.map((cam) => (
            <CameraFeedCard
              key={cam.id}
              camera={cam}
              stream={streams[cam.id] || null}
              rtcState={rtcStates[cam.id] || 'connecting'}
              stalled={Boolean(stalledMap[cam.id])}
              expanded={expandedCameraId === cam.id}
              onToggleExpand={() =>
                setExpandedCameraId((prev) => (prev === cam.id ? null : cam.id))
              }
              onReconnect={() => handleForceReconnect(cam.id)}
              onSendCommand={(cmd) => onSendCommand(cam.id, cmd)}
              onToggleTalk={(active) => void handleToggleTalk(cam.id, active)}
              isTalking={talkingToId === cam.id}
            />
          ))}
        </div>
      )}
    </div>
  );
};
