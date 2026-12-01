export type DeviceRole = 'camera' | 'viewer';

export type SignalingTransport = 'mqtt' | 'ws';

export type ThemePreference = 'system' | 'light' | 'dark';

export type NightVisionPreset = 'off' | 'ir-green' | 'ir-mono' | 'low-light';

export type LullabyTrack = 'off' | 'pink-noise' | 'rain' | 'shush';

export type StreamProfileId = 'night-saver' | 'balanced' | 'hd';

export interface StreamProfile {
  id: StreamProfileId;
  label: string;
  width: number;
  height: number;
  frameRate: number;
  maxBitrateKbps: number;
  description: string;
}

export const STREAM_PROFILES: Record<StreamProfileId, StreamProfile> = {
  'night-saver': {
    id: 'night-saver',
    label: 'Night Saver · 480p 15fps',
    width: 854,
    height: 480,
    frameRate: 15,
    maxBitrateKbps: 550,
    description: 'Lowest CPU heat & battery draw for 8–10 hr overnight streaming.',
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced · 720p 24fps',
    width: 1280,
    height: 720,
    frameRate: 24,
    maxBitrateKbps: 1100,
    description: 'Crisp nursery detail with moderate power usage on wall charger.',
  },
  hd: {
    id: 'hd',
    label: 'Clear HD · 1080p 30fps',
    width: 1920,
    height: 1080,
    frameRate: 30,
    maxBitrateKbps: 2000,
    description: 'Full resolution for close crib inspection on strong 5GHz Wi-Fi.',
  },
};

export interface DeviceInfo {
  id: string;
  name: string;
  role: DeviceRole;
  joinedAt: number;
  lastSeen: number;
  batteryLevel: number | null;
  isCharging: boolean | null;
  torchOn: boolean;
  torchSupported: boolean;
  screenGlow: boolean;
  nightVision: NightVisionPreset;
  irGain: number; // 1.0 to 3.5
  lullaby: LullabyTrack;
  streamProfile: StreamProfileId;
  motionEnabled: boolean;
  motionSensitivity: number; // 1 to 100
  audioAlertEnabled: boolean;
  audioThresholdDb: number; // -60 to -10
  blackoutActive: boolean;
  motionScore: number; // 0 to 100
  audioDb: number; // -80 to 0
  facingMode: 'environment' | 'user';
}

export type AlertType = 'motion' | 'sound' | 'battery' | 'connection';
export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface MonitorAlert {
  id: string;
  cameraId: string;
  cameraName: string;
  type: AlertType;
  severity: AlertSeverity;
  message: string;
  value?: string;
  timestamp: number;
  snapshotDataUrl?: string;
}

export type RemoteCommand =
  | { type: 'toggle-torch'; value?: boolean }
  | { type: 'toggle-screen-glow'; value?: boolean }
  | { type: 'set-night-vision'; preset: NightVisionPreset; irGain?: number }
  | { type: 'set-lullaby'; track: LullabyTrack }
  | { type: 'set-profile'; profile: StreamProfileId }
  | { type: 'toggle-blackout'; value?: boolean }
  | { type: 'set-motion'; enabled: boolean; sensitivity?: number }
  | { type: 'set-audio-alert'; enabled: boolean; thresholdDb?: number }
  | { type: 'switch-camera' }
  | { type: 'request-snapshot' };

export interface RtcSignalPayload {
  type: 'offer' | 'answer' | 'ice-candidate' | 'request-offer';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export interface StabilitySettings {
  autoReconnect: boolean;
  iceRestartOnStall: boolean;
  keepWakeLock: boolean;
  audioFirstFallback: boolean;
  batteryUnplugAlarm: boolean;
  nightFpsCap: boolean;
}
