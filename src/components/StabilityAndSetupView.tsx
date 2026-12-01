import React, { useState } from 'react';
import { Check, Copy, Smartphone } from 'lucide-react';
import type { DeviceInfo, SignalingTransport, StabilitySettings } from '../types';
import { DEFAULT_MQTT_BROKERS } from '../hooks/useSignaling';

interface StabilityAndSetupViewProps {
  roomCode: string;
  roomPin: string;
  onChangeRoomPin: (pin: string) => void;
  devices: DeviceInfo[];
  stability: StabilitySettings;
  onChangeStability: (next: StabilitySettings) => void;
  signalingMode: SignalingTransport;
  onChangeSignalingMode: (nextMode: SignalingTransport) => void;
  signalingUrl: string;
  onChangeSignalingUrl: (nextUrl: string) => void;
  mqttBrokerUrl: string;
  onChangeMqttBrokerUrl: (nextUrl: string) => void;
  activeBroker: string;
}

export const StabilityAndSetupView: React.FC<StabilityAndSetupViewProps> = ({
  roomCode,
  roomPin,
  onChangeRoomPin,
  devices,
  stability,
  onChangeStability,
  signalingMode,
  onChangeSignalingMode,
  signalingUrl,
  onChangeSignalingUrl,
  mqttBrokerUrl,
  onChangeMqttBrokerUrl,
  activeBroker,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);

  const toggleSetting = (key: keyof StabilitySettings) => {
    onChangeStability({
      ...stability,
      [key]: !stability[key],
    });
  };

  const handleCopyShareLink = async () => {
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
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  const safeguards: Array<{
    key: keyof StabilitySettings;
    title: string;
    subtitle: string;
  }> = [
    {
      key: 'keepWakeLock',
      title: 'Keep screen awake',
      subtitle: 'Prevents the phone from sleeping overnight.',
    },
    {
      key: 'nightFpsCap',
      title: '15 fps overnight cap',
      subtitle: 'Reduces phone warmth and battery drain.',
    },
    {
      key: 'iceRestartOnStall',
      title: 'Auto-recover video stream',
      subtitle: 'Renegotiates WebRTC if Wi-Fi drops briefly.',
    },
    {
      key: 'autoReconnect',
      title: 'Auto-rejoin room',
      subtitle: 'Reconnects automatically after router hiccups.',
    },
    {
      key: 'batteryUnplugAlarm',
      title: 'Charger-unplug alert',
      subtitle: 'Notifies parent if the camera phone is unplugged.',
    },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-stone-900 dark:text-white">
            Settings
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 font-mono">
            Room {roomCode}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyShareLink()}
          className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#12161B] text-xs font-semibold text-stone-800 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-900 transition cursor-pointer"
        >
          {copiedLink ? (
            <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          <span>{copiedLink ? 'Invite Link Copied' : 'Copy Invite Link'}</span>
        </button>
      </div>

      {/* Connected Devices */}
      {devices.length > 0 && (
        <section className="rounded-3xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#12161B] divide-y divide-stone-100 dark:divide-stone-800/80 overflow-hidden">
          <div className="px-5 py-3.5 text-xs font-semibold text-stone-500 dark:text-stone-400">
            Connected devices ({devices.length})
          </div>
          {devices.map((d) => (
            <div key={d.id} className="px-5 py-3.5 flex items-center justify-between gap-3 text-sm">
              <div className="flex items-center gap-2.5 min-w-0">
                <Smartphone className="w-4 h-4 text-stone-400 shrink-0" />
                <span className="font-medium text-stone-900 dark:text-white truncate">{d.name}</span>
                <span className="text-xs text-stone-400">·</span>
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  {d.role === 'camera' ? 'Camera' : 'Viewer'}
                </span>
              </div>
              <span className="font-mono text-xs text-stone-500 dark:text-stone-400 tabular-nums shrink-0">
                {d.batteryLevel !== null ? `${d.batteryLevel}%` : 'Web'}
              </span>
            </div>
          ))}
        </section>
      )}

      {/* Overnight Safeguards */}
      <section className="rounded-3xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#12161B] divide-y divide-stone-100 dark:divide-stone-800/80 overflow-hidden">
        <div className="px-5 py-3.5 text-xs font-semibold text-stone-500 dark:text-stone-400">
          Overnight safeguards
        </div>
        {safeguards.map((item) => {
          const active = stability[item.key];
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => toggleSetting(item.key)}
              className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-stone-50/70 dark:hover:bg-stone-900/40 transition-colors cursor-pointer"
            >
              <div>
                <div className="text-sm font-medium text-stone-900 dark:text-white">
                  {item.title}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  {item.subtitle}
                </div>
              </div>
              <span
                className={`shrink-0 w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                  active
                    ? 'bg-emerald-800 dark:bg-emerald-400 justify-end'
                    : 'bg-stone-300 dark:bg-stone-700 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </span>
            </button>
          );
        })}
      </section>

      {/* Connection Mode */}
      <section className="rounded-3xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#12161B] p-5 space-y-4">
        <div className="text-xs font-semibold text-stone-500 dark:text-stone-400">
          Connection
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-stone-100 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800">
          <button
            type="button"
            onClick={() => onChangeSignalingMode('mqtt')}
            className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold transition cursor-pointer ${
              signalingMode === 'mqtt'
                ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-white shadow-xs'
                : 'text-stone-500 dark:text-stone-400'
            }`}
          >
            Zero-Node (Default)
          </button>
          <button
            type="button"
            onClick={() => onChangeSignalingMode('ws')}
            className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold transition cursor-pointer ${
              signalingMode === 'ws'
                ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-white shadow-xs'
                : 'text-stone-500 dark:text-stone-400'
            }`}
          >
            Node Server (v2)
          </button>
        </div>

        {signalingMode === 'mqtt' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="setup-room-pin"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5"
              >
                Private PIN (optional)
              </label>
              <input
                id="setup-room-pin"
                type="text"
                maxLength={24}
                value={roomPin}
                onChange={(e) => onChangeRoomPin(e.target.value)}
                placeholder="Match on all devices"
                className="w-full min-h-[44px] rounded-2xl border border-stone-300 dark:border-stone-700 bg-[#FAF9F6] dark:bg-stone-950 px-3.5 font-mono text-xs text-stone-900 dark:text-white placeholder:text-stone-400 focus:outline-none focus:border-emerald-700 dark:focus:border-emerald-400"
              />
            </div>

            <div>
              <label
                htmlFor="mqtt-broker-input"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5"
              >
                Custom WSS broker (optional)
              </label>
              <input
                id="mqtt-broker-input"
                type="url"
                value={mqttBrokerUrl}
                onChange={(e) => onChangeMqttBrokerUrl(e.target.value)}
                placeholder={activeBroker || DEFAULT_MQTT_BROKERS[0]}
                className="w-full min-h-[44px] rounded-2xl border border-stone-300 dark:border-stone-700 bg-[#FAF9F6] dark:bg-stone-950 px-3.5 font-mono text-xs text-stone-900 dark:text-white placeholder:text-stone-400 focus:outline-none focus:border-emerald-700 dark:focus:border-emerald-400"
              />
            </div>
          </div>
        ) : (
          <div>
            <label
              htmlFor="signaling-url-input"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5"
            >
              Node WebSocket URL
            </label>
            <input
              id="signaling-url-input"
              type="url"
              value={signalingUrl}
              onChange={(e) => onChangeSignalingUrl(e.target.value)}
              placeholder="wss://your-server.example.com"
              className="w-full min-h-[44px] rounded-2xl border border-stone-300 dark:border-stone-700 bg-[#FAF9F6] dark:bg-stone-950 px-3.5 font-mono text-xs text-stone-900 dark:text-white placeholder:text-stone-400 focus:outline-none focus:border-emerald-700 dark:focus:border-emerald-400"
            />
          </div>
        )}
      </section>
    </div>
  );
};
