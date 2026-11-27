import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Camera,
  Eye,
  MonitorSmartphone,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { AlertsTimelineView } from './components/AlertsTimelineView';
import { CameraUnitView } from './components/CameraUnitView';
import { ParentViewerView } from './components/ParentViewerView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { StabilityAndSetupView } from './components/StabilityAndSetupView';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { useSignaling } from './hooks/useSignaling';
import type {
  DeviceInfo,
  DeviceRole,
  MonitorAlert,
  RemoteCommand,
  RtcSignalPayload,
  StabilitySettings,
} from './types';
import { playAlertChime } from './utils/audioEngine';

type AppTab = 'monitor' | 'alerts' | 'stability' | 'setup';

const STORAGE_KEYS = {
  deviceId: 'cribwatch_device_id',
  roomCode: 'cribwatch_room_code',
  deviceName: 'cribwatch_device_name',
  stability: 'cribwatch_stability',
  signalingUrl: 'cribwatch_signaling_url',
};

const DEFAULT_STABILITY: StabilitySettings = {
  autoReconnect: true,
  iceRestartOnStall: true,
  keepWakeLock: true,
  audioFirstFallback: true,
  batteryUnplugAlarm: true,
  nightFpsCap: true,
};

function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEYS.deviceId);
    if (existing) return existing;
    const created = `dev-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(STORAGE_KEYS.deviceId, created);
    return created;
  } catch {
    return `dev-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function loadStability(): StabilitySettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.stability);
    if (!raw) return DEFAULT_STABILITY;
    return { ...DEFAULT_STABILITY, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_STABILITY;
  }
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [activeTab, setActiveTab] = useState<AppTab>('monitor');

  const [roomCode, setRoomCode] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.roomCode) || '4829';
    } catch {
      return '4829';
    }
  });

  const [deviceName, setDeviceName] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.deviceName) || 'Nursery Phone';
    } catch {
      return 'Nursery Phone';
    }
  });

  const [activeRole, setActiveRole] = useState<DeviceRole | null>(null);
  const [alarmArmed, setAlarmArmed] = useState(true);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [stability, setStability] = useState<StabilitySettings>(() => loadStability());
  const [signalingUrl, setSignalingUrl] = useState<string>(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('signal');
      if (param) {
        localStorage.setItem(STORAGE_KEYS.signalingUrl, param);
        return param;
      }
      return localStorage.getItem(STORAGE_KEYS.signalingUrl) || '';
    } catch {
      return '';
    }
  });

  const handleChangeSignalingUrl = useCallback((nextUrl: string) => {
    setSignalingUrl(nextUrl);
    try {
      localStorage.setItem(STORAGE_KEYS.signalingUrl, nextUrl);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const [localDevice, setLocalDevice] = useState<DeviceInfo>(() => ({
    id: deviceId,
    name: deviceName,
    role: 'viewer',
    joinedAt: Date.now(),
    lastSeen: Date.now(),
    batteryLevel: null,
    isCharging: null,
    torchOn: false,
    torchSupported: false,
    screenGlow: false,
    nightVision: 'ir-green',
    irGain: 2.1,
    lullaby: 'off',
    streamProfile: 'night-saver',
    motionEnabled: true,
    motionSensitivity: 55,
    audioAlertEnabled: true,
    audioThresholdDb: -32,
    blackoutActive: false,
    motionScore: 0,
    audioDb: -70,
    facingMode: 'environment',
  }));

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.roomCode, roomCode);
    } catch {
      // Ignore storage errors
    }
  }, [roomCode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.deviceName, deviceName);
    } catch {
      // Ignore storage errors
    }
  }, [deviceName]);

  const handleChangeStability = useCallback((next: StabilitySettings) => {
    setStability(next);
    try {
      localStorage.setItem(STORAGE_KEYS.stability, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const signalHandlerRef = useRef<((fromId: string, signal: RtcSignalPayload) => void) | null>(null);
  const commandHandlerRef = useRef<((fromId: string, command: RemoteCommand) => void) | null>(null);

  const registerSignalHandler = useCallback(
    (handler: (fromId: string, signal: RtcSignalPayload) => void) => {
      signalHandlerRef.current = handler;
    },
    [],
  );

  const registerCommandHandler = useCallback(
    (handler: (fromId: string, command: RemoteCommand) => void) => {
      commandHandlerRef.current = handler;
    },
    [],
  );

  const activeRoleRef = useRef(activeRole);
  activeRoleRef.current = activeRole;

  const alarmArmedRef = useRef(alarmArmed);
  alarmArmedRef.current = alarmArmed;

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  const handleIncomingAlert = useCallback((alert: MonitorAlert) => {
    if (activeTabRef.current !== 'alerts') {
      setUnreadAlerts((c) => c + 1);
    }
    if (activeRoleRef.current === 'viewer' && alarmArmedRef.current && alert.severity !== 'info') {
      playAlertChime(alert.severity);
    }
  }, []);

  const {
    wsStatus,
    devices,
    alerts,
    updateDeviceState,
    sendSignal,
    sendRemoteCommand,
    triggerAlert,
    clearAlerts,
  } = useSignaling({
    roomCode,
    deviceInfo: activeRole ? localDevice : null,
    enabled: activeRole !== null && roomCode.trim().length >= 3,
    autoReconnect: stability.autoReconnect,
    signalingUrl,
    onSignal: (fromId, signal) => signalHandlerRef.current?.(fromId, signal),
    onRemoteCommand: (fromId, cmd) => commandHandlerRef.current?.(fromId, cmd),
    onNewAlert: handleIncomingAlert,
  });

  const handleUpdateLocalDevice = useCallback(
    (patch: Partial<DeviceInfo>, lightweight = false) => {
      setLocalDevice((prev) => ({ ...prev, ...patch }));
      updateDeviceState(patch, lightweight);
    },
    [updateDeviceState],
  );

  const launchRole = (role: DeviceRole) => {
    const cleanRoom = roomCode.trim().toUpperCase() || '4829';
    setRoomCode(cleanRoom);
    const defaultLabel =
      deviceName.trim() === 'Nursery Phone' || !deviceName.trim()
        ? role === 'camera'
          ? 'Crib Cam 1'
          : 'Parent Phone'
        : deviceName.trim();
    setDeviceName(defaultLabel);
    setLocalDevice((prev) => ({
      ...prev,
      name: defaultLabel,
      role,
      joinedAt: Date.now(),
      lastSeen: Date.now(),
    }));
    setActiveRole(role);
    setActiveTab('monitor');
  };

  const camerasInRoom = useMemo(
    () => devices.filter((d) => d.role === 'camera'),
    [devices],
  );

  const switchTab = (tab: AppTab) => {
    setActiveTab(tab);
    if (tab === 'alerts') setUnreadAlerts(0);
  };

  return (
    <div className="min-h-screen bg-[#090C10] text-slate-100 flex flex-col pb-20 md:pb-8">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-12 md:h-14 border-b border-slate-800/80 bg-[#090C10]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 flex items-center justify-between gap-8">
          <a
            href="#monitor"
            onClick={(e) => {
              e.preventDefault();
              switchTab('monitor');
            }}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            CribWatch
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <button
              type="button"
              onClick={() => switchTab('monitor')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'monitor' ? 'text-white underline underline-offset-8 decoration-amber-500' : ''
              }`}
            >
              Monitor
            </button>
            <button
              type="button"
              onClick={() => switchTab('alerts')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'alerts' ? 'text-white underline underline-offset-8 decoration-amber-500' : ''
              }`}
            >
              Alerts{unreadAlerts > 0 ? ` (${unreadAlerts})` : ''}
            </button>
            <button
              type="button"
              onClick={() => switchTab('stability')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'stability' ? 'text-white underline underline-offset-8 decoration-amber-500' : ''
              }`}
            >
              Night Stability
            </button>
            <button
              type="button"
              onClick={() => switchTab('setup')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'setup' ? 'text-white underline underline-offset-8 decoration-amber-500' : ''
              }`}
            >
              4-Phone Setup
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton compact />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-4 md:py-6">
        {activeTab === 'monitor' && activeRole === null && (
          <div className="space-y-6">
            {/* Hero / Pairing Panel */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-5 rounded-2xl border border-slate-800/80 bg-[#11161D] p-5 md:p-6 flex flex-col justify-between space-y-5">
                <div className="space-y-2.5">
                  <div className="text-xs font-mono text-amber-400">
                    LOCAL WI-FI NURSERY CCTV · ANDROID PWA
                  </div>
                  <h1 className="text-2xl md:text-3xl font-bold text-white leading-tight [text-wrap:balance]">
                    Turn Your 4 Phones Into a Night-Vision Baby Monitor
                  </h1>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Leave one or two phones in your child’s bedroom facing the crib, and watch live from your room with infrared-style low-light enhancement, motion &amp; cry alarms, and overnight stability guards.
                  </p>
                </div>

                {/* Room Code & Device Name Inputs */}
                <div className="space-y-3 pt-2 border-t border-slate-800/80">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="room-code-input" className="block text-xs font-medium text-slate-300 mb-1.5">
                        Nursery Room Code
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          id="room-code-input"
                          type="text"
                          maxLength={10}
                          value={roomCode}
                          onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                          placeholder="4829"
                          className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 font-mono text-sm font-semibold text-amber-300 tracking-wider focus:outline-none focus:border-amber-500"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setRoomCode(String(Math.floor(1000 + Math.random() * 9000)))
                          }
                          className="min-h-[44px] px-3 rounded-xl border border-slate-700 bg-slate-900 text-xs text-slate-300 hover:bg-slate-800 shrink-0 cursor-pointer"
                        >
                          New
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="device-name-input" className="block text-xs font-medium text-slate-300 mb-1.5">
                        This Phone’s Label
                      </label>
                      <input
                        id="device-name-input"
                        type="text"
                        maxLength={24}
                        value={deviceName}
                        onChange={(e) => setDeviceName(e.target.value)}
                        placeholder="e.g. Crib Cam 1"
                        className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Enter the same Room Code on all phones connected to your home Wi-Fi.
                  </p>
                </div>
              </div>

              {/* Role Selection Cards */}
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => launchRole('camera')}
                  className="group text-left rounded-2xl border border-slate-800 bg-[#11161D] hover:border-emerald-500/60 p-5 md:p-6 flex flex-col justify-between gap-5 transition cursor-pointer"
                >
                  <div className="space-y-3">
                    <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                      <Camera className="w-5 h-5 text-emerald-400" />
                    </div>
                    <div>
                      <div className="text-xs font-mono text-emerald-400">BABY BEDROOM UNIT</div>
                      <h2 className="text-xl font-bold text-white mt-1">
                        Start Baby Camera
                      </h2>
                      <p className="text-sm text-slate-400 mt-2 leading-relaxed">
                        Place this phone facing the sleeping baby on a charger. Streams video &amp; audio with Night-Vision Gain, Motion &amp; Cry detection, and OLED Blackout dimmer.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-slate-800/80 text-xs font-semibold text-emerald-300">
                    <span>Launch Camera Mode</span>
                    <span aria-hidden="true">→</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => launchRole('viewer')}
                  className="group text-left rounded-2xl border border-slate-800 bg-[#11161D] hover:border-amber-500/60 p-5 md:p-6 flex flex-col justify-between gap-5 transition cursor-pointer"
                >
                  <div className="space-y-3">
                    <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
                      <Eye className="w-5 h-5 text-amber-400" />
                    </div>
                    <div>
                      <div className="text-xs font-mono text-amber-400">YOUR BEDROOM STATION</div>
                      <h2 className="text-xl font-bold text-white mt-1">
                        Open Parent Viewer
                      </h2>
                      <p className="text-sm text-slate-400 mt-2 leading-relaxed">
                        Keep this phone in your room. View up to 3 camera phones at once, toggle IR filters, hear cry alarms, talk back, or trigger soothing white noise remotely.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-slate-800/80 text-xs font-semibold text-amber-300">
                    <span>Launch Parent Viewer</span>
                    <span aria-hidden="true">→</span>
                  </div>
                </button>
              </div>
            </div>

            {/* Concise Feature Highlights Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  label: 'Night Vision',
                  value: 'IR Green & 3.5x Gain',
                  detail: 'Real-time dark room boost + remote warm nightlight',
                },
                {
                  label: 'Motion & Cry Alerts',
                  value: 'Crib Zone + dB Trigger',
                  detail: 'Instant snapshots & audible parent alarm chime',
                },
                {
                  label: 'Overnight Stability',
                  value: 'Wake Lock + 15fps Cap',
                  detail: 'OLED blackout, charger-unplug alert & ICE auto-restart',
                },
                {
                  label: '4-Phone Network',
                  value: 'Direct Local WebRTC',
                  detail: 'Zero cloud video relay over your home Wi-Fi router',
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-slate-800/80 bg-[#11161D] p-4"
                >
                  <div className="text-[11px] font-mono text-slate-400">{stat.label}</div>
                  <div className="text-sm font-semibold text-white mt-1">{stat.value}</div>
                  <div className="text-xs text-slate-500 mt-1 leading-snug">{stat.detail}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'monitor' && activeRole === 'camera' && (
          <CameraUnitView
            roomCode={roomCode}
            device={localDevice}
            devices={devices}
            stability={stability}
            wsStatus={wsStatus}
            onUpdateDevice={handleUpdateLocalDevice}
            onSendSignal={sendSignal}
            onTriggerAlert={triggerAlert}
            registerSignalHandler={registerSignalHandler}
            registerCommandHandler={registerCommandHandler}
            onLeaveCamera={() => setActiveRole(null)}
          />
        )}

        {activeTab === 'monitor' && activeRole === 'viewer' && (
          <ParentViewerView
            roomCode={roomCode}
            cameras={camerasInRoom}
            stability={stability}
            wsStatus={wsStatus}
            alarmArmed={alarmArmed}
            onToggleAlarm={() => setAlarmArmed((a) => !a)}
            onSendSignal={sendSignal}
            onSendCommand={sendRemoteCommand}
            registerSignalHandler={registerSignalHandler}
            onLeaveViewer={() => setActiveRole(null)}
          />
        )}

        {activeTab === 'alerts' && (
          <AlertsTimelineView alerts={alerts} onClearAlerts={clearAlerts} />
        )}

        {(activeTab === 'stability' || activeTab === 'setup') && (
          <StabilityAndSetupView
            mode={activeTab}
            roomCode={roomCode}
            devices={devices}
            stability={stability}
            onChangeStability={handleChangeStability}
            signalingUrl={signalingUrl}
            onChangeSignalingUrl={handleChangeSignalingUrl}
          />
        )}
      </main>

      {/* Offline Indicator */}
      {!isOnline && (
        <div className="fixed bottom-16 md:bottom-4 left-4 z-40 flex items-center gap-2 rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 shadow-lg">
          <WifiOff className="w-4 h-4" />
          <span>Wi-Fi Disconnected — Waiting to Rejoin</span>
        </div>
      )}

      {/* Mobile Bottom Thumb-Zone Navigation (hidden on md+ where top nav handles navigation) */}
      <nav
        aria-label="Primary mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#090C10]/95 backdrop-blur-md border-t border-slate-800/90 pb-safe"
      >
        <div className="grid grid-cols-4 items-center h-14">
          <button
            type="button"
            onClick={() => switchTab('monitor')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'monitor' ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <Activity className="w-5 h-5" />
            <span className="text-[10px] font-medium">Monitor</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('alerts')}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'alerts' ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <Bell className="w-5 h-5" />
            <span className="text-[10px] font-medium">
              Alerts{unreadAlerts > 0 ? ` (${unreadAlerts})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('stability')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'stability' ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <ShieldCheck className="w-5 h-5" />
            <span className="text-[10px] font-medium">Stability</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('setup')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'setup' ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <MonitorSmartphone className="w-5 h-5" />
            <span className="text-[10px] font-medium">4-Phone</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
