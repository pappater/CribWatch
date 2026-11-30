import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Camera,
  Eye,
  MonitorSmartphone,
  Moon,
  ShieldCheck,
  Sun,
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
type ThemeMode = 'light' | 'dark';

const STORAGE_KEYS = {
  deviceId: 'cribwatch_device_id',
  roomCode: 'cribwatch_room_code',
  deviceName: 'cribwatch_device_name',
  stability: 'cribwatch_stability',
  signalingUrl: 'cribwatch_signaling_url',
  theme: 'cribwatch_theme',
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

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.theme);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch {
      // Ignore
    }
  }, [theme]);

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

  const [selectedLauncherRole, setSelectedLauncherRole] = useState<DeviceRole>('camera');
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
      // Ignore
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
      // Ignore
    }
  }, [roomCode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.deviceName, deviceName);
    } catch {
      // Ignore
    }
  }, [deviceName]);

  const handleChangeStability = useCallback((next: StabilitySettings) => {
    setStability(next);
    try {
      localStorage.setItem(STORAGE_KEYS.stability, JSON.stringify(next));
    } catch {
      // Ignore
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
          : 'Parent Station'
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
    if (tab === 'alerts') {
      setUnreadAlerts(0);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F6F9] dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 flex flex-col pb-20 md:pb-10 transition-colors duration-200">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-12 md:h-14 border-b border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0B1117]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 flex items-center justify-between gap-8">
          <a
            href="#monitor"
            onClick={(e) => {
              e.preventDefault();
              switchTab('monitor');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            CribWatch
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() => switchTab('monitor')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'monitor'
                  ? 'text-teal-700 dark:text-teal-400 font-semibold underline underline-offset-8 decoration-2 decoration-teal-700 dark:decoration-teal-400'
                  : ''
              }`}
            >
              Monitor
            </button>
            <button
              type="button"
              onClick={() => switchTab('alerts')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'alerts'
                  ? 'text-teal-700 dark:text-teal-400 font-semibold underline underline-offset-8 decoration-2 decoration-teal-700 dark:decoration-teal-400'
                  : ''
              }`}
            >
              Alerts{unreadAlerts > 0 ? ` (${unreadAlerts})` : alerts.length > 0 ? ` (${alerts.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => switchTab('stability')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'stability'
                  ? 'text-teal-700 dark:text-teal-400 font-semibold underline underline-offset-8 decoration-2 decoration-teal-700 dark:decoration-teal-400'
                  : ''
              }`}
            >
              Stability
            </button>
            <button
              type="button"
              onClick={() => switchTab('setup')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'setup'
                  ? 'text-teal-700 dark:text-teal-400 font-semibold underline underline-offset-8 decoration-2 decoration-teal-700 dark:decoration-teal-400'
                  : ''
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

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-4 md:py-6 space-y-4">
        {/* Workspace Toolbar: Room summary + Daylight / Bedside Night Mode Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
            <span>ROOM {roomCode}</span>
            <span aria-hidden="true">·</span>
            <span>{alerts.length} ALERTS SAVED</span>
          </div>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            className="inline-flex items-center gap-2 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C26] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            {theme === 'light' ? (
              <>
                <Moon className="w-3.5 h-3.5 text-teal-700" />
                <span>Bedside Night Mode</span>
              </>
            ) : (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>Daylight Console</span>
              </>
            )}
          </button>
        </div>

        {/* GitHub Pages Static Hosting Notice (when hosted on *.github.io) */}
        {activeTab === 'monitor' &&
          activeRole === null &&
          typeof window !== 'undefined' &&
          window.location.hostname.endsWith('github.io') &&
          !signalingUrl.trim() && (
            <div className="rounded-3xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4 sm:p-5 space-y-2.5">
              <div className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                GitHub Pages Hosting Detected — Connect Signaling Server
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-200/90 leading-relaxed">
                GitHub Pages serves static files only, so paste your signaling server’s <span className="font-mono font-semibold">wss://</span> URL below (for example from <span className="font-mono">cloudflared tunnel --url http://localhost:3000</span> or a deployed Node server). Video &amp; audio still stream directly over your home Wi-Fi.
              </p>
              <input
                type="url"
                value={signalingUrl}
                onChange={(e) => handleChangeSignalingUrl(e.target.value)}
                placeholder="Paste wss://your-tunnel.trycloudflare.com"
                className="w-full min-h-[44px] rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-slate-950 px-3.5 font-mono text-xs text-slate-900 dark:text-amber-300 focus:outline-none focus:border-teal-600"
              />
            </div>
          )}

        {/* Lobby / Hardware Launcher (only when no role is running yet and on Monitor tab) */}
        {activeTab === 'monitor' && activeRole === null && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Left Control Dock */}
            <div className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C26] p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-mono font-semibold text-teal-700 dark:text-teal-400">
                    HOME WI-FI NURSERY CONSOLE
                  </div>
                  <h1 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white leading-tight mt-1.5 [text-wrap:balance]">
                    Pair Your Phones &amp; Laptop in Seconds
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                    Turn spare Android phones into night-vision crib cameras and monitor them from your bedside phone or laptop with real-time motion and cry detection.
                  </p>
                </div>

                {/* Tactile Segmented Role Switch */}
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    01. Select This Device’s Role
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setSelectedLauncherRole('camera')}
                      className={`min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
                        selectedLauncherRole === 'camera'
                          ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Camera className="w-4 h-4" />
                      <span>Baby Camera</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedLauncherRole('viewer')}
                      className={`min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
                        selectedLauncherRole === 'viewer'
                          ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Eye className="w-4 h-4" />
                      <span>Parent Viewer</span>
                    </button>
                  </div>
                </div>

                {/* Room Code & Label Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="room-code-input" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      02. Room Code
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        id="room-code-input"
                        type="text"
                        maxLength={10}
                        value={roomCode}
                        onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                        placeholder="4829"
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 font-mono text-sm font-semibold text-teal-800 dark:text-teal-300 tracking-wider focus:outline-none focus:border-teal-600"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setRoomCode(String(Math.floor(1000 + Math.random() * 9000)))
                        }
                        className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                      >
                        New
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="device-name-input" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      03. Device Label
                    </label>
                    <input
                      id="device-name-input"
                      type="text"
                      maxLength={24}
                      value={deviceName}
                      onChange={(e) => setDeviceName(e.target.value)}
                      placeholder="e.g. Crib Cam 1"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => launchRole(selectedLauncherRole)}
                className="w-full min-h-[52px] rounded-2xl bg-teal-700 hover:bg-teal-600 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition cursor-pointer"
              >
                {selectedLauncherRole === 'camera' ? (
                  <>
                    <Camera className="w-4 h-4" />
                    <span>Start Baby Camera Unit</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4" />
                    <span>Open Parent Viewer Station</span>
                  </>
                )}
              </button>
            </div>

            {/* Right Hardware Overview Stage */}
            <div className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C26] p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      SYSTEM ARCHITECTURE
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white mt-0.5">
                      Built for 4-Device Overnight Monitoring
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab('alerts')}
                    className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    View {alerts.length} Saved Alerts →
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    {
                      title: 'Infrared-Style Low-Light Boost',
                      detail: 'IR Green, IR Mono & up to 3.5x digital shadow gain plus optional screen nightlight glow.',
                    },
                    {
                      title: 'Crib Motion & Cry Detection',
                      detail: 'Frame-differencing motion zone + live dB cry trigger with instant JPEG snapshots.',
                    },
                    {
                      title: 'OLED Blackout & Wake Lock',
                      detail: 'Turns the bedroom phone display completely off while keeping camera, mic & WebRTC awake.',
                    },
                    {
                      title: 'Multi-Camera & Two-Way Talk',
                      detail: 'Watch 2–3 bedroom angles simultaneously from phones or laptop with remote white noise.',
                    },
                  ].map((item) => (
                    <div
                      key={item.title}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4"
                    >
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {item.title}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Quick Launch Alternate Button Row */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Direct local Wi-Fi WebRTC · Zero cloud video storage
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => launchRole('camera')}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Quick Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => launchRole('viewer')}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Quick Viewer
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Keep active Camera / Viewer mounted across tab switches so live stream never drops! */}
        {activeRole === 'camera' && (
          <div className={activeTab === 'monitor' ? 'block' : 'hidden'}>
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
          </div>
        )}

        {activeRole === 'viewer' && (
          <div className={activeTab === 'monitor' ? 'block' : 'hidden'}>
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
          </div>
        )}

        {activeTab === 'alerts' && (
          <AlertsTimelineView
            roomCode={roomCode}
            alerts={alerts}
            onClearAlerts={clearAlerts}
          />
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

      {!isOnline && (
        <div className="fixed bottom-16 md:bottom-4 left-4 z-40 flex items-center gap-2 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          <WifiOff className="w-4 h-4" />
          <span>Wi-Fi Disconnected — Waiting to Rejoin</span>
        </div>
      )}

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav
        aria-label="Primary mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0B1117]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-4 items-center h-14">
          <button
            type="button"
            onClick={() => switchTab('monitor')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'monitor'
                ? 'text-teal-700 dark:text-teal-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Activity className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Monitor</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('alerts')}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'alerts'
                ? 'text-teal-700 dark:text-teal-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Bell className="w-5 h-5" />
            <span className="text-[10px] font-semibold">
              Alerts{unreadAlerts > 0 ? ` (${unreadAlerts})` : alerts.length > 0 ? ` (${alerts.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('stability')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'stability'
                ? 'text-teal-700 dark:text-teal-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <ShieldCheck className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Stability</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('setup')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'setup'
                ? 'text-teal-700 dark:text-teal-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <MonitorSmartphone className="w-5 h-5" />
            <span className="text-[10px] font-semibold">4-Phone</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
