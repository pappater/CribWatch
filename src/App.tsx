import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Camera,
  Check,
  Copy,
  Eye,
  SlidersHorizontal,
  WifiOff,
} from 'lucide-react';
import { AlertsTimelineView } from './components/AlertsTimelineView';
import { CameraUnitView } from './components/CameraUnitView';
import { LandingPage } from './components/LandingPage';
import { ParentViewerView } from './components/ParentViewerView';
import { StabilityAndSetupView } from './components/StabilityAndSetupView';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { useSignaling } from './hooks/useSignaling';
import type {
  DeviceInfo,
  DeviceRole,
  MonitorAlert,
  RemoteCommand,
  RtcSignalPayload,
  SignalingTransport,
  StabilitySettings,
  ThemePreference,
} from './types';
import { playAlertChime } from './utils/audioEngine';

type AppTab = 'monitor' | 'alerts' | 'settings';

const STORAGE_KEYS = {
  deviceId: 'cribwatch_device_id',
  roomCode: 'cribwatch_room_code',
  roomPin: 'cribwatch_room_pin',
  deviceName: 'cribwatch_device_name',
  stability: 'cribwatch_stability',
  signalingMode: 'cribwatch_signaling_mode',
  signalingUrl: 'cribwatch_signaling_url',
  mqttBrokerUrl: 'cribwatch_mqtt_broker',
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
  const [showLanding, setShowLanding] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return !params.has('room');
    } catch {
      return true;
    }
  });
  const [activeTab, setActiveTab] = useState<AppTab>('monitor');

  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.theme);
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        return saved;
      }
      return 'system';
    } catch {
      return 'system';
    }
  });

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches);
    };
    setSystemPrefersDark(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    themePreference === 'system' ? (systemPrefersDark ? 'dark' : 'light') : themePreference;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', resolvedTheme === 'dark' ? '#121417' : '#F5F1E8');
    }
    try {
      localStorage.setItem(STORAGE_KEYS.theme, themePreference);
    } catch {
      // Ignore
    }
  }, [themePreference, resolvedTheme]);

  const [roomCode, setRoomCode] = useState<string>(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('room');
      if (param) {
        const clean = param.trim().toUpperCase();
        localStorage.setItem(STORAGE_KEYS.roomCode, clean);
        return clean;
      }
      return localStorage.getItem(STORAGE_KEYS.roomCode) || '4829';
    } catch {
      return '4829';
    }
  });

  const [roomPin, setRoomPin] = useState<string>(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('pin');
      if (param !== null) {
        localStorage.setItem(STORAGE_KEYS.roomPin, param);
        return param;
      }
      return localStorage.getItem(STORAGE_KEYS.roomPin) || '';
    } catch {
      return '';
    }
  });

  const [deviceName, setDeviceName] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.deviceName) || '';
    } catch {
      return '';
    }
  });

  const [selectedLauncherRole, setSelectedLauncherRole] = useState<DeviceRole>('camera');
  const [activeRole, setActiveRole] = useState<DeviceRole | null>(null);
  const [alarmArmed, setAlarmArmed] = useState(true);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [copiedLobbyLink, setCopiedLobbyLink] = useState(false);
  const [stability, setStability] = useState<StabilitySettings>(() => loadStability());

  const [signalingMode, setSignalingMode] = useState<SignalingTransport>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('signal') || params.get('mode') === 'ws') {
        localStorage.setItem(STORAGE_KEYS.signalingMode, 'ws');
        return 'ws';
      }
      if (params.get('mode') === 'mqtt') {
        localStorage.setItem(STORAGE_KEYS.signalingMode, 'mqtt');
        return 'mqtt';
      }
      return localStorage.getItem(STORAGE_KEYS.signalingMode) === 'ws' ? 'ws' : 'mqtt';
    } catch {
      return 'mqtt';
    }
  });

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

  const [mqttBrokerUrl, setMqttBrokerUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.mqttBrokerUrl) || '';
    } catch {
      return '';
    }
  });

  const handleChangeSignalingMode = useCallback((nextMode: SignalingTransport) => {
    setSignalingMode(nextMode);
    try {
      localStorage.setItem(STORAGE_KEYS.signalingMode, nextMode);
    } catch {
      // Ignore
    }
  }, []);

  const handleChangeSignalingUrl = useCallback((nextUrl: string) => {
    setSignalingUrl(nextUrl);
    try {
      localStorage.setItem(STORAGE_KEYS.signalingUrl, nextUrl);
    } catch {
      // Ignore
    }
  }, []);

  const handleChangeMqttBrokerUrl = useCallback((nextUrl: string) => {
    setMqttBrokerUrl(nextUrl);
    try {
      localStorage.setItem(STORAGE_KEYS.mqttBrokerUrl, nextUrl);
    } catch {
      // Ignore
    }
  }, []);

  const handleChangeRoomPin = useCallback((nextPin: string) => {
    setRoomPin(nextPin);
    try {
      localStorage.setItem(STORAGE_KEYS.roomPin, nextPin);
    } catch {
      // Ignore
    }
  }, []);

  const [localDevice, setLocalDevice] = useState<DeviceInfo>(() => ({
    id: deviceId,
    name: deviceName || 'Crib Cam 1',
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
    activeBroker,
    devices,
    alerts,
    updateDeviceState,
    sendSignal,
    sendRemoteCommand,
    triggerAlert,
    clearAlerts,
  } = useSignaling({
    roomCode,
    roomPin,
    deviceInfo: activeRole ? localDevice : null,
    enabled: activeRole !== null && roomCode.trim().length >= 3,
    autoReconnect: stability.autoReconnect,
    signalingMode,
    signalingUrl,
    mqttBrokerUrl,
    onSignal: (fromId, signal) => signalHandlerRef.current?.(fromId, signal),
    onRemoteCommand: (fromId, cmd) => commandHandlerRef.current?.(fromId, cmd),
    onNewAlert: handleIncomingAlert,
  });

  const handleCopyLobbyPairLink = async () => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      url.search = '';
      url.hash = '';
      url.searchParams.set('room', roomCode.trim().toUpperCase() || '4829');
      if (roomPin.trim()) {
        url.searchParams.set('pin', roomPin.trim());
      }
      if (signalingMode === 'ws' && signalingUrl.trim()) {
        url.searchParams.set('signal', signalingUrl.trim());
      }
      await navigator.clipboard.writeText(url.toString());
      setCopiedLobbyLink(true);
      window.setTimeout(() => setCopiedLobbyLink(false), 2000);
    } catch {
      // Ignore clipboard restrictions
    }
  };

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
    const defaultLabel = deviceName.trim()
      ? deviceName.trim()
      : role === 'camera'
        ? 'Crib Cam 1'
        : 'Parent Phone';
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

  const alertCountLabel = unreadAlerts > 0 ? unreadAlerts : alerts.length;

  const handleGetStarted = (preferredRole: DeviceRole = 'camera') => {
    setSelectedLauncherRole(preferredRole);
    setShowLanding(false);
    setActiveTab('monitor');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  if (showLanding && activeRole === null) {
    return <LandingPage onGetStarted={handleGetStarted} />;
  }

  return (
    <div className="min-h-screen bg-[#F5F1E8] dark:bg-[#121417] text-[#292421] dark:text-stone-100 flex flex-col pb-20 md:pb-12 transition-colors duration-200">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-14 border-b border-[#E3DCCF] dark:border-stone-800/80 bg-[#F5F1E8]/90 dark:bg-[#121417]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              if (activeRole === null) {
                setShowLanding(true);
              } else {
                switchTab('monitor');
              }
            }}
            className="font-display text-lg font-semibold tracking-tight text-[#292421] dark:text-white whitespace-nowrap shrink-0"
          >
            CribWatch
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#6A6157] dark:text-stone-400">
            {activeRole === null && (
              <button
                type="button"
                onClick={() => setShowLanding(true)}
                className="hover:text-[#292421] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Home
              </button>
            )}
            <button
              type="button"
              onClick={() => switchTab('monitor')}
              className={`hover:text-[#292421] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'monitor'
                  ? 'text-[#292421] dark:text-white font-semibold underline underline-offset-8 decoration-2 decoration-[#0F5E5E] dark:decoration-[#2EB3A8]'
                  : ''
              }`}
            >
              Monitor
            </button>
            <button
              type="button"
              onClick={() => switchTab('alerts')}
              className={`hover:text-[#292421] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                activeTab === 'alerts'
                  ? 'text-[#292421] dark:text-white font-semibold underline underline-offset-8 decoration-2 decoration-[#0F5E5E] dark:decoration-[#2EB3A8]'
                  : ''
              }`}
            >
              Alerts{alertCountLabel > 0 ? ` (${alertCountLabel})` : ''}
            </button>
            <button
              type="button"
              onClick={() => switchTab('settings')}
              className={`hover:text-[#292421] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'settings'
                  ? 'text-[#292421] dark:text-white font-semibold underline underline-offset-8 decoration-2 decoration-[#0F5E5E] dark:decoration-[#2EB3A8]'
                  : ''
              }`}
            >
              Settings
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyLobbyPairLink()}
              className="inline-flex items-center gap-2 min-h-[40px] px-3.5 rounded-xl border border-[#DDD4C5] dark:border-stone-800 bg-[#FAF7F0] dark:bg-[#191C21] text-xs font-medium text-[#292421] dark:text-stone-200 hover:bg-white dark:hover:bg-stone-900 transition whitespace-nowrap shrink-0 cursor-pointer"
              title="Copy invite link with room code"
            >
              {copiedLobbyLink ? (
                <Check className="w-3.5 h-3.5 text-[#0F5E5E] dark:text-[#2EB3A8]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#6A6157] dark:text-stone-400" />
              )}
              <span>{copiedLobbyLink ? 'Copied' : 'Invite Link'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 md:py-10">
        {/* Minimalist Parent Pairing Form */}
        {activeTab === 'monitor' && activeRole === null && (
          <div className="min-h-[calc(100vh-11rem)] flex items-center justify-center">
            <div className="w-full max-w-md rounded-3xl border border-[#DDD4C5] dark:border-stone-800 bg-[#FAF7F0] dark:bg-[#191C21] p-6 sm:p-8 space-y-6">
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-semibold tracking-tight text-[#292421] dark:text-white [text-wrap:balance]">
                  Connect a device
                </h1>
                <p className="text-sm text-[#6A6157] dark:text-stone-400">
                  Enter the same room code on your camera phone and parent screen.
                </p>
              </div>

              {/* Role */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#EFE9DC] dark:bg-stone-900 border border-[#E3DCCF] dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setSelectedLauncherRole('camera')}
                  className={`min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition whitespace-nowrap cursor-pointer ${
                    selectedLauncherRole === 'camera'
                      ? 'bg-[#FAF7F0] dark:bg-stone-800 text-[#292421] dark:text-white shadow-xs'
                      : 'text-[#6A6157] dark:text-stone-400 hover:text-[#292421] dark:hover:text-stone-200'
                  }`}
                >
                  <Camera className="w-4 h-4" />
                  <span>Baby Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedLauncherRole('viewer')}
                  className={`min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition whitespace-nowrap cursor-pointer ${
                    selectedLauncherRole === 'viewer'
                      ? 'bg-[#FAF7F0] dark:bg-stone-800 text-[#292421] dark:text-white shadow-xs'
                      : 'text-[#6A6157] dark:text-stone-400 hover:text-[#292421] dark:hover:text-stone-200'
                  }`}
                >
                  <Eye className="w-4 h-4" />
                  <span>Parent Viewer</span>
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="room-code-input"
                    className="block text-xs font-medium text-[#5C5349] dark:text-stone-300 mb-1.5"
                  >
                    Room code
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="room-code-input"
                      type="text"
                      maxLength={12}
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                      placeholder="4829"
                      className="w-full min-h-[46px] rounded-2xl border border-[#D4CBB9] dark:border-stone-700 bg-[#F5F1E8] dark:bg-stone-950 px-4 font-mono text-sm font-semibold text-[#292421] dark:text-white tracking-wider focus:outline-none focus:border-[#0F5E5E] dark:focus:border-[#2EB3A8]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setRoomCode(String(Math.floor(1000 + Math.random() * 9000)))
                      }
                      className="min-h-[46px] px-4 rounded-2xl border border-[#DDD4C5] dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-[#292421] dark:text-stone-300 hover:bg-[#EFE9DC] dark:hover:bg-stone-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      New
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="device-name-input"
                    className="block text-xs font-medium text-[#5C5349] dark:text-stone-300 mb-1.5"
                  >
                    Device name
                  </label>
                  <input
                    id="device-name-input"
                    type="text"
                    maxLength={24}
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                    placeholder={
                      selectedLauncherRole === 'camera' ? 'Crib Cam 1' : 'Parent Phone'
                    }
                    className="w-full min-h-[46px] rounded-2xl border border-[#D4CBB9] dark:border-stone-700 bg-[#F5F1E8] dark:bg-stone-950 px-4 text-sm text-[#292421] dark:text-white placeholder:text-stone-400 focus:outline-none focus:border-[#0F5E5E] dark:focus:border-[#2EB3A8]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="room-pin-input"
                    className="block text-xs font-medium text-[#5C5349] dark:text-stone-300 mb-1.5"
                  >
                    Private PIN <span className="text-[#857B6F] font-normal">(optional)</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="room-pin-input"
                      type="text"
                      maxLength={24}
                      value={roomPin}
                      onChange={(e) => handleChangeRoomPin(e.target.value)}
                      placeholder="Leave blank or match on both devices"
                      className="w-full min-h-[46px] rounded-2xl border border-[#D4CBB9] dark:border-stone-700 bg-[#F5F1E8] dark:bg-stone-950 px-4 font-mono text-xs text-[#292421] dark:text-white placeholder:text-stone-400 focus:outline-none focus:border-[#0F5E5E] dark:focus:border-[#2EB3A8]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyLobbyPairLink()}
                      className="min-h-[46px] px-3.5 rounded-2xl border border-[#DDD4C5] dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-medium text-[#292421] dark:text-stone-200 hover:bg-[#EFE9DC] dark:hover:bg-stone-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      title="Copy invite link with room code and PIN"
                    >
                      {copiedLobbyLink ? (
                        <Check className="w-3.5 h-3.5 text-[#0F5E5E] dark:text-[#2EB3A8]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedLobbyLink ? 'Copied' : 'Copy Link'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => launchRole(selectedLauncherRole)}
                className="w-full min-h-[50px] rounded-2xl bg-[#0F5E5E] hover:bg-[#0B4A4A] dark:bg-[#2EB3A8] dark:hover:bg-[#3FC3B8] text-white dark:text-stone-950 font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition cursor-pointer"
              >
                {selectedLauncherRole === 'camera' ? (
                  <>
                    <Camera className="w-4 h-4" />
                    <span>Start Camera</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4" />
                    <span>Open Viewer</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Active Camera / Viewer remain mounted across tab switches */}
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

        {activeTab === 'settings' && (
          <StabilityAndSetupView
            roomCode={roomCode}
            roomPin={roomPin}
            onChangeRoomPin={handleChangeRoomPin}
            devices={devices}
            stability={stability}
            onChangeStability={handleChangeStability}
            themePreference={themePreference}
            resolvedTheme={resolvedTheme}
            onChangeThemePreference={setThemePreference}
            signalingMode={signalingMode}
            onChangeSignalingMode={handleChangeSignalingMode}
            signalingUrl={signalingUrl}
            onChangeSignalingUrl={handleChangeSignalingUrl}
            mqttBrokerUrl={mqttBrokerUrl}
            onChangeMqttBrokerUrl={handleChangeMqttBrokerUrl}
            activeBroker={activeBroker}
          />
        )}
      </main>

      {!isOnline && (
        <div className="fixed bottom-16 md:bottom-4 left-4 z-40 flex items-center gap-2 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          <WifiOff className="w-4 h-4" />
          <span>Offline · Waiting to reconnect</span>
        </div>
      )}

      {/* Minimalist 3-Tab Mobile Bottom Bar */}
      <nav
        aria-label="Primary mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#F5F1E8]/95 dark:bg-[#121417]/95 backdrop-blur-md border-t border-[#E3DCCF] dark:border-stone-800 pb-safe"
      >
        <div className="grid grid-cols-3 items-center h-14">
          <button
            type="button"
            onClick={() => switchTab('monitor')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'monitor'
                ? 'text-[#0F5E5E] dark:text-[#2EB3A8]'
                : 'text-[#6A6157] dark:text-stone-400'
            }`}
          >
            <Activity className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Monitor</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('alerts')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer tabular-nums ${
              activeTab === 'alerts'
                ? 'text-[#0F5E5E] dark:text-[#2EB3A8]'
                : 'text-[#6A6157] dark:text-stone-400'
            }`}
          >
            <Bell className="w-5 h-5" />
            <span className="text-[10px] font-semibold">
              Alerts{alertCountLabel > 0 ? ` (${alertCountLabel})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('settings')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'settings'
                ? 'text-[#0F5E5E] dark:text-[#2EB3A8]'
                : 'text-[#6A6157] dark:text-stone-400'
            }`}
          >
            <SlidersHorizontal className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Settings</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
