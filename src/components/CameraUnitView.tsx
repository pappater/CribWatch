import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  BatteryLow,
  Camera,
  Eye,
  EyeOff,
  Flashlight,
  Mic,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  STREAM_PROFILES,
  type DeviceInfo,
  type LullabyTrack,
  type MonitorAlert,
  type NightVisionPreset,
  type RemoteCommand,
  type RtcSignalPayload,
  type StabilitySettings,
  type StreamProfileId,
} from '../types';
import { LullabySynthesizer } from '../utils/audioEngine';
import { captureVideoSnapshot, getNightVisionCssFilter } from '../utils/nightVision';

interface CameraUnitViewProps {
  roomCode: string;
  device: DeviceInfo;
  devices: DeviceInfo[];
  stability: StabilitySettings;
  wsStatus: 'disconnected' | 'connecting' | 'connected';
  onUpdateDevice: (patch: Partial<DeviceInfo>, lightweight?: boolean) => void;
  onSendSignal: (targetId: string, signal: RtcSignalPayload) => void;
  onTriggerAlert: (alert: MonitorAlert) => void;
  registerSignalHandler: (handler: (fromId: string, signal: RtcSignalPayload) => void) => void;
  registerCommandHandler: (handler: (fromId: string, command: RemoteCommand) => void) => void;
  onLeaveCamera: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  iceCandidatePoolSize: 4,
};

export const CameraUnitView: React.FC<CameraUnitViewProps> = ({
  roomCode,
  device,
  devices,
  stability,
  wsStatus,
  onUpdateDevice,
  onSendSignal,
  onTriggerAlert,
  registerSignalHandler,
  registerCommandHandler,
  onLeaveCamera,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const talkAudioRef = useRef<HTMLAudioElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const lullabyRef = useRef<LullabySynthesizer | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const lastMotionAlertRef = useRef<number>(0);
  const lastSoundAlertRef = useRef<number>(0);
  const lastBatteryAlertRef = useRef<number>(0);
  const wasChargingRef = useRef<boolean | null>(null);
  const prevLumaRef = useRef<Uint8Array | null>(null);
  const syntheticTimerRef = useRef<number | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isTestPattern, setIsTestPattern] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [motionZoneCribOnly, setMotionZoneCribOnly] = useState(true);
  const [talkIncoming, setTalkIncoming] = useState(false);
  const [blackoutHoldProgress, setBlackoutHoldProgress] = useState(false);
  const [motionPct, setMotionPct] = useState(0);
  const [audioDb, setAudioDb] = useState(-70);
  const [viewerCount, setViewerCount] = useState(0);

  const deviceRef = useRef(device);
  deviceRef.current = device;

  const stabilityRef = useRef(stability);
  stabilityRef.current = stability;

  const viewers = devices.filter((d) => d.role === 'viewer');

  useEffect(() => {
    setViewerCount(viewers.length);
  }, [viewers.length]);

  // Apply bitrate cap to peer senders
  const applyStreamBitrate = useCallback(async (pc: RTCPeerConnection, profileId: StreamProfileId) => {
    const profile = STREAM_PROFILES[profileId];
    for (const sender of pc.getSenders()) {
      if (sender.track?.kind === 'video') {
        try {
          const params = sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) {
            params.encodings = [{}];
          }
          params.encodings[0].maxBitrate = profile.maxBitrateKbps * 1000;
          params.encodings[0].maxFramerate = profile.frameRate;
          await sender.setParameters(params);
        } catch {
          // Some browsers restrict setParameters before negotiation completes
        }
      }
    }
  }, []);

  // Create or replace WebRTC PeerConnection to a specific Parent Viewer
  const createPeerForViewer = useCallback(
    async (viewerId: string, sendOfferNow: boolean) => {
      const existing = peersRef.current.get(viewerId);
      if (existing) {
        existing.close();
        peersRef.current.delete(viewerId);
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peersRef.current.set(viewerId, pc);

      const stream = streamRef.current;
      if (stream) {
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          onSendSignal(viewerId, {
            type: 'ice-candidate',
            candidate: e.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (e) => {
        if (e.track.kind === 'audio' && talkAudioRef.current) {
          const remoteStream = e.streams[0] || new MediaStream([e.track]);
          talkAudioRef.current.srcObject = remoteStream;
          void talkAudioRef.current.play().catch(() => {});
          setTalkIncoming(true);
          e.track.onended = () => setTalkIncoming(false);
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          void applyStreamBitrate(pc, deviceRef.current.streamProfile);
        }
        if (
          (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') &&
          stabilityRef.current.iceRestartOnStall
        ) {
          window.setTimeout(async () => {
            if (peersRef.current.get(viewerId) !== pc) return;
            if (pc.connectionState === 'connected') return;
            try {
              const offer = await pc.createOffer({ iceRestart: true });
              await pc.setLocalDescription(offer);
              onSendSignal(viewerId, { type: 'offer', sdp: offer });
            } catch {
              // Ignore if closed
            }
          }, 2200);
        }
      };

      if (sendOfferNow && stream) {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          onSendSignal(viewerId, { type: 'offer', sdp: offer });
        } catch {
          // Ignore negotiation error
        }
      }

      return pc;
    },
    [applyStreamBitrate, onSendSignal],
  );

  // Stop active camera tracks cleanly
  const stopCurrentStream = useCallback(() => {
    if (syntheticTimerRef.current) {
      window.clearInterval(syntheticTimerRef.current);
      syntheticTimerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  // Start physical camera or fallback test stream
  const startCamera = useCallback(
    async (
      profileId: StreamProfileId,
      facingMode: 'environment' | 'user',
      useTestPattern = false,
    ) => {
      stopCurrentStream();
      setCameraError(null);
      setIsTestPattern(useTestPattern);

      try {
        let mediaStream: MediaStream;
        const profile = STREAM_PROFILES[profileId];
        const effectiveFps = stabilityRef.current.nightFpsCap
          ? Math.min(profile.frameRate, 15)
          : profile.frameRate;

        if (useTestPattern) {
          const canvas = document.createElement('canvas');
          canvas.width = 640;
          canvas.height = 360;
          const ctx = canvas.getContext('2d')!;
          let tick = 0;
          syntheticTimerRef.current = window.setInterval(() => {
            tick += 1;
            ctx.fillStyle = '#070A0E';
            ctx.fillRect(0, 0, 640, 360);

            // Subtle crib outline & breathing sleeper silhouette for testing night-vision & motion
            ctx.strokeStyle = '#1E293B';
            ctx.lineWidth = 4;
            ctx.strokeRect(120, 60, 400, 240);
            for (let x = 160; x < 500; x += 44) {
              ctx.beginPath();
              ctx.moveTo(x, 60);
              ctx.lineTo(x, 300);
              ctx.stroke();
            }

            const pulse = Math.sin(tick * 0.08) * 6;
            ctx.fillStyle = '#1E293B';
            ctx.beginPath();
            ctx.ellipse(320 + pulse * 0.4, 185, 72 + pulse * 0.5, 42 + pulse * 0.3, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#475569';
            ctx.font = '14px monospace';
            ctx.fillText(`TEST NURSERY FEED · ${new Date().toLocaleTimeString()}`, 24, 34);
          }, 1000 / effectiveFps);

          mediaStream = canvas.captureStream(effectiveFps);
        } else {
          mediaStream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facingMode },
              width: { ideal: profile.width },
              height: { ideal: profile.height },
              frameRate: { ideal: effectiveFps, max: effectiveFps },
            },
            audio: {
              echoCancellation: true,
              noiseSuppression: false,
              autoGainControl: true,
            },
          });
        }

        streamRef.current = mediaStream;
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
          void videoRef.current.play().catch(() => {});
        }

        // Check hardware torch capability
        const vTrack = mediaStream.getVideoTracks()[0];
        let torchSupported = false;
        if (vTrack && typeof vTrack.getCapabilities === 'function') {
          const caps = vTrack.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          torchSupported = Boolean(caps.torch);
        }
        onUpdateDevice({ torchSupported, torchOn: false });

        // Replace tracks on existing peer connections or renegotiate
        for (const [viewerId, pc] of peersRef.current.entries()) {
          const senders = pc.getSenders();
          for (const track of mediaStream.getTracks()) {
            const matchingSender = senders.find((s) => s.track?.kind === track.kind);
            if (matchingSender) {
              await matchingSender.replaceTrack(track);
            } else {
              pc.addTrack(track, mediaStream);
            }
          }
          await applyStreamBitrate(pc, profileId);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          onSendSignal(viewerId, { type: 'offer', sdp: offer });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to access camera or microphone.';
        setCameraError(msg);
      }
    },
    [applyStreamBitrate, onSendSignal, onUpdateDevice, stopCurrentStream],
  );

  // Initial camera startup
  useEffect(() => {
    void startCamera(device.streamProfile, device.facingMode, false);
    return () => {
      stopCurrentStream();
      for (const pc of peersRef.current.values()) {
        pc.close();
      }
      peersRef.current.clear();
    };
  }, []);

  // Connect to newly joined viewers automatically
  useEffect(() => {
    if (!streamRef.current) return;
    const activeViewerIds = new Set(viewers.map((v) => v.id));

    for (const [peerId, pc] of peersRef.current.entries()) {
      if (!activeViewerIds.has(peerId)) {
        pc.close();
        peersRef.current.delete(peerId);
      }
    }

    for (const viewer of viewers) {
      if (!peersRef.current.has(viewer.id)) {
        void createPeerForViewer(viewer.id, true);
      }
    }
  }, [viewers, createPeerForViewer]);

  // Register WebRTC signal handler
  useEffect(() => {
    registerSignalHandler(async (fromId, signal) => {
      if (signal.type === 'request-offer') {
        await createPeerForViewer(fromId, true);
        return;
      }

      const pc = peersRef.current.get(fromId);
      if (!pc) return;

      if (signal.type === 'answer' && signal.sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        const queued = pendingIceRef.current.get(fromId) || [];
        pendingIceRef.current.delete(fromId);
        for (const cand of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        }
        return;
      }

      if (signal.type === 'offer' && signal.sdp) {
        // Viewer sent renegotiation offer (e.g. enabling 2-way talk mic)
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        onSendSignal(fromId, { type: 'answer', sdp: answer });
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
  }, [createPeerForViewer, onSendSignal, registerSignalHandler]);

  // Apply Torch constraint
  const applyTorch = useCallback(
    async (enable: boolean) => {
      const vTrack = streamRef.current?.getVideoTracks()[0];
      if (!vTrack) return;
      try {
        await vTrack.applyConstraints({
          advanced: [{ torch: enable } as MediaTrackConstraintSet],
        });
        onUpdateDevice({ torchOn: enable });
      } catch {
        onUpdateDevice({ torchOn: false });
      }
    },
    [onUpdateDevice],
  );

  // Remote command handler from Parent Viewers
  useEffect(() => {
    registerCommandHandler((_fromId, command) => {
      const cur = deviceRef.current;
      switch (command.type) {
        case 'toggle-torch': {
          const next = command.value !== undefined ? command.value : !cur.torchOn;
          void applyTorch(next);
          break;
        }
        case 'toggle-screen-glow': {
          const next = command.value !== undefined ? command.value : !cur.screenGlow;
          onUpdateDevice({ screenGlow: next });
          break;
        }
        case 'set-night-vision': {
          onUpdateDevice({
            nightVision: command.preset,
            ...(command.irGain !== undefined ? { irGain: command.irGain } : {}),
          });
          break;
        }
        case 'set-lullaby': {
          if (!lullabyRef.current) {
            lullabyRef.current = new LullabySynthesizer();
          }
          lullabyRef.current.setTrack(command.track);
          onUpdateDevice({ lullaby: command.track });
          break;
        }
        case 'set-profile': {
          onUpdateDevice({ streamProfile: command.profile });
          void startCamera(command.profile, cur.facingMode, isTestPattern);
          break;
        }
        case 'toggle-blackout': {
          const next = command.value !== undefined ? command.value : !cur.blackoutActive;
          onUpdateDevice({ blackoutActive: next });
          break;
        }
        case 'set-motion': {
          onUpdateDevice({
            motionEnabled: command.enabled,
            ...(command.sensitivity !== undefined ? { motionSensitivity: command.sensitivity } : {}),
          });
          break;
        }
        case 'set-audio-alert': {
          onUpdateDevice({
            audioAlertEnabled: command.enabled,
            ...(command.thresholdDb !== undefined ? { audioThresholdDb: command.thresholdDb } : {}),
          });
          break;
        }
        case 'switch-camera': {
          const nextFacing = cur.facingMode === 'environment' ? 'user' : 'environment';
          onUpdateDevice({ facingMode: nextFacing });
          void startCamera(cur.streamProfile, nextFacing, false);
          break;
        }
        case 'request-snapshot': {
          if (videoRef.current) {
            const snap = captureVideoSnapshot(videoRef.current, cur.nightVision, cur.irGain);
            if (snap) {
              onTriggerAlert({
                id: `snap-${cur.id}-${Date.now()}`,
                cameraId: cur.id,
                cameraName: cur.name,
                type: 'motion',
                severity: 'info',
                message: `Manual snapshot captured from ${cur.name}`,
                timestamp: Date.now(),
                snapshotDataUrl: snap,
              });
            }
          }
          break;
        }
      }
    });
  }, [applyTorch, isTestPattern, onTriggerAlert, onUpdateDevice, registerCommandHandler, startCamera]);

  // Cleanup lullaby on unmount
  useEffect(() => {
    return () => {
      lullabyRef.current?.stop();
    };
  }, []);

  // Screen Wake Lock (prevents Android from sleeping overnight)
  useEffect(() => {
    if (!stability.keepWakeLock || !('wakeLock' in navigator)) {
      void wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
      setWakeLockActive(false);
      return;
    }

    let cancelled = false;
    const requestLock = async () => {
      try {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
        if (!cancelled) setWakeLockActive(true);
        wakeLockRef.current.addEventListener('release', () => {
          if (!cancelled) setWakeLockActive(false);
        });
      } catch {
        if (!cancelled) setWakeLockActive(false);
      }
    };

    void requestLock();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && stabilityRef.current.keepWakeLock) {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
    };
  }, [stability.keepWakeLock]);

  // Battery & Charger Unplug Monitor (Android Chrome Battery Status API)
  useEffect(() => {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{
        level: number;
        charging: boolean;
        addEventListener: (ev: string, fn: () => void) => void;
        removeEventListener: (ev: string, fn: () => void) => void;
      }>;
    };
    if (!nav.getBattery) return;

    let batteryObj: Awaited<ReturnType<NonNullable<typeof nav.getBattery>>> | null = null;
    const syncBattery = () => {
      if (!batteryObj) return;
      const pct = Math.round(batteryObj.level * 100);
      const charging = batteryObj.charging;
      onUpdateDevice({ batteryLevel: pct, isCharging: charging }, true);

      const now = Date.now();
      if (
        stabilityRef.current.batteryUnplugAlarm &&
        wasChargingRef.current === true &&
        charging === false &&
        now - lastBatteryAlertRef.current > 60000
      ) {
        lastBatteryAlertRef.current = now;
        onTriggerAlert({
          id: `bat-unplug-${deviceRef.current.id}-${now}`,
          cameraId: deviceRef.current.id,
          cameraName: deviceRef.current.name,
          type: 'battery',
          severity: 'warning',
          message: `Charger unplugged on ${deviceRef.current.name} (${pct}% remaining).`,
          value: `${pct}%`,
          timestamp: now,
        });
      } else if (pct <= 15 && !charging && now - lastBatteryAlertRef.current > 120000) {
        lastBatteryAlertRef.current = now;
        onTriggerAlert({
          id: `bat-low-${deviceRef.current.id}-${now}`,
          cameraId: deviceRef.current.id,
          cameraName: deviceRef.current.name,
          type: 'battery',
          severity: 'critical',
          message: `Critical battery (${pct}%) on ${deviceRef.current.name}. Plug in charger.`,
          value: `${pct}%`,
          timestamp: now,
        });
      }
      wasChargingRef.current = charging;
    };

    void nav.getBattery().then((bat) => {
      batteryObj = bat;
      wasChargingRef.current = bat.charging;
      syncBattery();
      bat.addEventListener('levelchange', syncBattery);
      bat.addEventListener('chargingchange', syncBattery);
    });

    return () => {
      if (batteryObj) {
        batteryObj.removeEventListener('levelchange', syncBattery);
        batteryObj.removeEventListener('chargingchange', syncBattery);
      }
    };
  }, [onTriggerAlert, onUpdateDevice]);

  // Real-Time Motion Detection + Audio Cry Level Loop
  useEffect(() => {
    const analysisCanvas = document.createElement('canvas');
    analysisCanvas.width = 160;
    analysisCanvas.height = 120;
    const ctx = analysisCanvas.getContext('2d', { willReadFrequently: true });

    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let dataArray: Float32Array<ArrayBuffer> | null = null;

    const setupAudioAnalyser = () => {
      const stream = streamRef.current;
      if (!stream || stream.getAudioTracks().length === 0) return;
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtx = new AudioCtx();
        const src = audioCtx.createMediaStreamSource(stream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        dataArray = new Float32Array(analyser.fftSize);
      } catch {
        // Ignore audio setup failures
      }
    };

    setupAudioAnalyser();

    let telemetryTick = 0;
    const timer = window.setInterval(() => {
      const cur = deviceRef.current;
      const video = videoRef.current;
      let nextMotion = 0;

      // 1. Motion frame differencing
      if (ctx && video && video.readyState >= 2 && video.videoWidth > 0) {
        ctx.drawImage(video, 0, 0, 160, 120);
        const frame = ctx.getImageData(0, 0, 160, 120).data;
        const currLuma = new Uint8Array(160 * 120);

        const xMin = motionZoneCribOnly ? 24 : 0;
        const xMax = motionZoneCribOnly ? 136 : 160;
        const yMin = motionZoneCribOnly ? 18 : 0;
        const yMax = motionZoneCribOnly ? 102 : 120;

        let changedPixels = 0;
        let sampledPixels = 0;
        const prev = prevLumaRef.current;
        // Sensitivity maps 1..100 -> pixel delta threshold 55..10
        const pixelDiffThreshold = Math.max(10, Math.round(58 - cur.motionSensitivity * 0.48));

        for (let y = yMin; y < yMax; y++) {
          for (let x = xMin; x < xMax; x++) {
            const pIdx = y * 160 + x;
            const dIdx = pIdx * 4;
            const luma = (frame[dIdx] * 77 + frame[dIdx + 1] * 150 + frame[dIdx + 2] * 29) >> 8;
            currLuma[pIdx] = luma;
            if (prev) {
              if (Math.abs(luma - prev[pIdx]) > pixelDiffThreshold) {
                changedPixels += 1;
              }
              sampledPixels += 1;
            }
          }
        }
        prevLumaRef.current = currLuma;

        if (sampledPixels > 0) {
          // Scale raw % changed pixels into intuitive 0-100 motion index
          const rawRatio = (changedPixels / sampledPixels) * 100;
          nextMotion = Math.min(100, Math.round(rawRatio * 4.5));
        }

        setMotionPct(nextMotion);

        // Trigger Motion Alert with 8s cooldown
        const triggerRatioThreshold = Math.max(8, 42 - Math.round(cur.motionSensitivity * 0.34));
        const now = Date.now();
        if (
          cur.motionEnabled &&
          nextMotion >= triggerRatioThreshold &&
          now - lastMotionAlertRef.current > 8000
        ) {
          lastMotionAlertRef.current = now;
          const snap = captureVideoSnapshot(video, cur.nightVision, cur.irGain, 420);
          onTriggerAlert({
            id: `mot-${cur.id}-${now}`,
            cameraId: cur.id,
            cameraName: cur.name,
            type: 'motion',
            severity: nextMotion > 65 ? 'critical' : 'warning',
            message: `Motion detected on ${cur.name}`,
            value: `${nextMotion}% activity`,
            timestamp: now,
            snapshotDataUrl: snap,
          });
        }
      }

      // 2. Audio dB analysis
      let nextDb = -72;
      if (analyser && dataArray) {
        analyser.getFloatTimeDomainData(dataArray);
        let sumSq = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sumSq += dataArray[i] * dataArray[i];
        }
        const rms = Math.sqrt(sumSq / dataArray.length);
        nextDb = Math.max(-75, Math.min(0, Math.round(20 * Math.log10(Math.max(rms, 0.0001)))));
        setAudioDb(nextDb);

        const now = Date.now();
        if (
          cur.audioAlertEnabled &&
          nextDb >= cur.audioThresholdDb &&
          now - lastSoundAlertRef.current > 9000
        ) {
          lastSoundAlertRef.current = now;
          const snap = video ? captureVideoSnapshot(video, cur.nightVision, cur.irGain, 420) : undefined;
          onTriggerAlert({
            id: `snd-${cur.id}-${now}`,
            cameraId: cur.id,
            cameraName: cur.name,
            type: 'sound',
            severity: nextDb > -22 ? 'critical' : 'warning',
            message: `Cry / noise detected on ${cur.name}`,
            value: `${nextDb} dB`,
            timestamp: now,
            snapshotDataUrl: snap,
          });
        }
      }

      telemetryTick += 1;
      if (telemetryTick % 4 === 0) {
        onUpdateDevice({ motionScore: nextMotion, audioDb: nextDb }, true);
      }
    }, 250);

    return () => {
      window.clearInterval(timer);
      void audioCtx?.close();
    };
  }, [motionZoneCribOnly, onTriggerAlert, onUpdateDevice, isTestPattern]);

  const handleSetLullaby = (track: LullabyTrack) => {
    if (!lullabyRef.current) {
      lullabyRef.current = new LullabySynthesizer();
    }
    lullabyRef.current.setTrack(track);
    onUpdateDevice({ lullaby: track });
  };

  const handleSetNightVision = (preset: NightVisionPreset) => {
    onUpdateDevice({ nightVision: preset });
  };

  const cssFilter = getNightVisionCssFilter(device.nightVision, device.irGain);

  return (
    <div className="space-y-4">
      {/* Screen Glow Warm Nightlight Mode */}
      {device.screenGlow && !device.blackoutActive && (
        <div
          className="fixed inset-0 z-30 pointer-events-none bg-amber-400/25 mix-blend-screen"
          aria-hidden="true"
        />
      )}

      {/* OLED Blackout Dimmer Overlay (saves battery & emits zero light in baby room) */}
      {device.blackoutActive && (
        <div
          className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center p-6 text-center select-none"
          onDoubleClick={() => onUpdateDevice({ blackoutActive: false })}
        >
          <Moon className="w-8 h-8 text-slate-800 mb-3" />
          <p className="text-sm font-medium text-slate-600">
            OLED Night Blackout Active
          </p>
          <p className="text-xs text-slate-700 mt-1 max-w-xs">
            Camera, night vision &amp; alerts stay running with zero screen glow.
          </p>
          <div className="mt-6 font-mono text-xs text-slate-700">
            {device.name} · Room {roomCode} · {viewerCount} Viewer{viewerCount === 1 ? '' : 's'}
          </div>
          <button
            type="button"
            onMouseDown={() => setBlackoutHoldProgress(true)}
            onMouseUp={() => {
              setBlackoutHoldProgress(false);
              onUpdateDevice({ blackoutActive: false });
            }}
            onTouchStart={() => setBlackoutHoldProgress(true)}
            onTouchEnd={() => {
              setBlackoutHoldProgress(false);
              onUpdateDevice({ blackoutActive: false });
            }}
            className={`mt-10 min-h-[48px] px-6 py-3 rounded-xl border text-xs font-medium transition cursor-pointer ${
              blackoutHoldProgress
                ? 'border-amber-500/60 text-amber-400 bg-amber-500/10'
                : 'border-slate-800 text-slate-600 hover:text-slate-400'
            }`}
          >
            Tap or Double-Tap to Wake Screen
          </button>
        </div>
      )}

      <audio ref={talkAudioRef} autoPlay playsInline className="hidden" />

      {/* Camera Header Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-[#11161D] p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-400 font-mono">
            <span className={wsStatus === 'connected' ? 'text-emerald-400' : 'text-amber-400'}>
              {wsStatus === 'connected' ? 'BROADCASTING' : 'RECONNECTING'}
            </span>
            <span aria-hidden="true">·</span>
            <span>ROOM {roomCode}</span>
            <span aria-hidden="true">·</span>
            <span>{viewerCount} VIEWER{viewerCount === 1 ? '' : 'S'}</span>
          </div>
          <h2 className="text-lg font-semibold text-white truncate mt-0.5">{device.name}</h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdateDevice({ blackoutActive: true })}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-950 hover:bg-amber-400 active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <EyeOff className="w-4 h-4" />
            <span>Blackout Screen</span>
          </button>
          <button
            type="button"
            onClick={onLeaveCamera}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 min-h-[44px] text-xs font-medium text-slate-300 hover:bg-slate-800 transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            Switch Role
          </button>
        </div>
      </div>

      {/* Camera Error Recovery Banner */}
      {cameraError && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3">
          <div className="text-sm font-medium text-amber-200">
            Camera access paused: {cameraError}
          </div>
          <p className="text-xs text-amber-200/80">
            On Android, verify Chrome has Camera &amp; Microphone permission enabled and you are visiting over HTTPS. If testing on a device without a webcam, you can stream a simulated nursery test signal.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void startCamera(device.streamProfile, device.facingMode, false)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 cursor-pointer"
            >
              Retry Real Camera
            </button>
            <button
              type="button"
              onClick={() => void startCamera(device.streamProfile, device.facingMode, true)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-amber-400/40 text-amber-200 text-xs font-medium hover:bg-amber-500/20 cursor-pointer"
            >
              Use Test Nursery Feed
            </button>
          </div>
        </div>
      )}

      {/* Main Split Grid: Preview + Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Live Camera Viewport */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-800/80 bg-[#11161D] overflow-hidden">
          <div className="relative aspect-video bg-black flex items-center justify-center overflow-hidden">
            <video
              ref={videoRef}
              muted
              autoPlay
              playsInline
              className="w-full h-full object-cover transition-[filter] duration-200"
              style={{ filter: cssFilter }}
            />

            {/* Crib Motion Detection Zone Overlay */}
            {device.motionEnabled && motionZoneCribOnly && (
              <div
                className="pointer-events-none absolute inset-[15%] rounded-xl border border-dashed border-emerald-400/50"
                aria-hidden="true"
              >
                <span className="absolute -top-5 left-1 font-mono text-[10px] text-emerald-400/90">
                  CRIB MOTION ZONE
                </span>
              </div>
            )}

            {/* Top HUD Overlay */}
            <div className="absolute top-0 inset-x-0 p-3 bg-gradient-to-b from-black/75 to-transparent flex items-center justify-between gap-2 text-xs font-mono">
              <div className="flex items-center gap-2 text-slate-200">
                <span className="text-emerald-400 font-semibold">
                  {device.nightVision === 'off' ? 'CAM' : device.nightVision.toUpperCase()}
                </span>
                <span aria-hidden="true">·</span>
                <span>{STREAM_PROFILES[device.streamProfile].frameRate} FPS</span>
                {wakeLockActive && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-300 inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      WAKE LOCK
                    </span>
                  </>
                )}
              </div>
              {talkIncoming && (
                <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-semibold">
                  PARENT SPEAKING
                </span>
              )}
            </div>

            {/* Bottom Telemetry Scrim */}
            <div className="absolute bottom-0 inset-x-0 p-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-slate-200">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-emerald-400" />
                  Motion {motionPct}%
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-amber-400" />
                  {audioDb} dB
                </span>
              </div>
              {device.batteryLevel !== null && (
                <span className="inline-flex items-center gap-1.5">
                  {device.isCharging ? (
                    <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <BatteryLow className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  {device.batteryLevel}% {device.isCharging ? 'Charging' : 'On Battery'}
                </span>
              )}
            </div>
          </div>

          {/* Quick Hardware Action Row */}
          <div className="p-3 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => {
                const next = device.facingMode === 'environment' ? 'user' : 'environment';
                onUpdateDevice({ facingMode: next });
                void startCamera(device.streamProfile, next, false);
              }}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-800 bg-slate-900/70 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 text-slate-400" />
              <span>Flip Camera</span>
            </button>

            <button
              type="button"
              disabled={!device.torchSupported}
              onClick={() => void applyTorch(!device.torchOn)}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                device.torchOn
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                  : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Flashlight className="w-4 h-4" />
              <span>{device.torchSupported ? (device.torchOn ? 'Torch On' : 'Torch Off') : 'No Torch'}</span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateDevice({ screenGlow: !device.screenGlow })}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer ${
                device.screenGlow
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                  : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Sun className="w-4 h-4" />
              <span>{device.screenGlow ? 'Glow On' : 'Nightlight'}</span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateDevice({ blackoutActive: true })}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-800 bg-slate-900/70 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Eye className="w-4 h-4 text-slate-400" />
              <span>Dim OLED</span>
            </button>
          </div>
        </div>

        {/* Camera Night-Vision, Detection & Stability Controls */}
        <div className="lg:col-span-5 space-y-4">
          {/* Night Vision Card */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#11161D] p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Night Vision Enhancement</h3>
              <span className="font-mono text-xs text-emerald-400">Gain {device.irGain.toFixed(1)}x</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800">
              {(
                [
                  { id: 'ir-green', label: 'IR Green' },
                  { id: 'ir-mono', label: 'IR Mono' },
                  { id: 'low-light', label: 'Low-Light' },
                  { id: 'off', label: 'Natural' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSetNightVision(preset.id)}
                  className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap cursor-pointer ${
                    device.nightVision === preset.id
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1.5">
                <span>Low-Light Digital Gain</span>
                <span className="font-mono">{Math.round(device.irGain * 100)}%</span>
              </div>
              <input
                type="range"
                min={1}
                max={3.5}
                step={0.1}
                value={device.irGain}
                onChange={(e) => onUpdateDevice({ irGain: Number(e.target.value) })}
                className="w-full accent-emerald-500 cursor-pointer"
              />
              <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                Android cameras have built-in IR-cut filters. Leave a tiny warm nightlight or hallway crack, or toggle Screen Nightlight above for pitch-black rooms.
              </p>
            </div>
          </div>

          {/* Motion & Cry Detection Card */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#11161D] p-4 space-y-4">
            <h3 className="text-sm font-semibold text-white">Motion &amp; Sound Alerts</h3>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-slate-200">Motion Detection</div>
                  <div className="text-[11px] text-slate-400">
                    Activity: <span className="font-mono text-emerald-400">{motionPct}%</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMotionZoneCribOnly((v) => !v)}
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-700 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    {motionZoneCribOnly ? 'Crib Zone' : 'Full Frame'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateDevice({ motionEnabled: !device.motionEnabled })}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                      device.motionEnabled
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {device.motionEnabled ? 'Armed' : 'Off'}
                  </button>
                </div>
              </div>

              <input
                type="range"
                min={10}
                max={95}
                value={device.motionSensitivity}
                onChange={(e) => onUpdateDevice({ motionSensitivity: Number(e.target.value) })}
                className="w-full accent-emerald-500 cursor-pointer"
                aria-label="Motion detection sensitivity"
              />
            </div>

            <div className="pt-3 border-t border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-slate-200">Cry &amp; Noise Trigger</div>
                  <div className="text-[11px] text-slate-400">
                    Current: <span className="font-mono text-amber-400">{audioDb} dB</span> · Trigger ≥{' '}
                    <span className="font-mono">{device.audioThresholdDb} dB</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateDevice({ audioAlertEnabled: !device.audioAlertEnabled })}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                    device.audioAlertEnabled
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {device.audioAlertEnabled ? 'Armed' : 'Off'}
                </button>
              </div>

              <input
                type="range"
                min={-55}
                max={-12}
                value={device.audioThresholdDb}
                onChange={(e) => onUpdateDevice({ audioThresholdDb: Number(e.target.value) })}
                className="w-full accent-amber-500 cursor-pointer"
                aria-label="Audio alert decibel threshold"
              />
            </div>
          </div>

          {/* Overnight Stream Profile & Lullaby */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#11161D] p-4 space-y-4">
            <h3 className="text-sm font-semibold text-white">Overnight Stream &amp; Lullaby</h3>

            <div className="space-y-1.5">
              <label className="text-xs text-slate-400 block">Video Quality &amp; Thermal Cap</label>
              <div className="grid grid-cols-1 gap-1.5">
                {(Object.keys(STREAM_PROFILES) as StreamProfileId[]).map((pid) => {
                  const prof = STREAM_PROFILES[pid];
                  const active = device.streamProfile === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => {
                        onUpdateDevice({ streamProfile: pid });
                        void startCamera(pid, device.facingMode, isTestPattern);
                      }}
                      className={`text-left px-3 py-2.5 rounded-xl border transition cursor-pointer ${
                        active
                          ? 'border-amber-500/60 bg-amber-500/10 text-white'
                          : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:bg-slate-900'
                      }`}
                    >
                      <div className="text-xs font-semibold">{prof.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{prof.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800/80">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-slate-300 font-medium inline-flex items-center gap-1.5">
                  {device.lullaby === 'off' ? (
                    <VolumeX className="w-3.5 h-3.5 text-slate-500" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  Room White Noise
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {device.lullaby === 'off' ? 'Silent' : device.lullaby}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'off', label: 'Off' },
                    { id: 'pink-noise', label: 'Pink' },
                    { id: 'rain', label: 'Rain' },
                    { id: 'shush', label: 'Shush' },
                  ] as const
                ).map((track) => (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => handleSetLullaby(track.id)}
                    className={`min-h-[40px] rounded-xl text-xs font-medium border cursor-pointer ${
                      device.lullaby === track.id
                        ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {track.label}
                  </button>
                ))}
              </div>
            </div>

            {!isTestPattern && (
              <div className="pt-2 flex items-center justify-between text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Camera className="w-3.5 h-3.5" /> Hardware camera active
                </span>
                <button
                  type="button"
                  onClick={() => void startCamera(device.streamProfile, device.facingMode, true)}
                  className="text-slate-400 hover:text-slate-200 underline cursor-pointer"
                >
                  Switch to Test Pattern
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
