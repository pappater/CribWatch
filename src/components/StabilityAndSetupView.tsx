import React, { useEffect, useState } from 'react';
import {
  BatteryCharging,
  CheckCircle2,
  Cpu,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react';
import type { DeviceInfo, StabilitySettings } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface StabilityAndSetupViewProps {
  mode: 'stability' | 'setup';
  roomCode: string;
  devices: DeviceInfo[];
  stability: StabilitySettings;
  onChangeStability: (next: StabilitySettings) => void;
  signalingUrl: string;
  onChangeSignalingUrl: (nextUrl: string) => void;
}

interface NetworkInfo {
  port: number;
  protocol?: 'http' | 'https';
  lanAddresses: string[];
  appUrl: string | null;
}

export const StabilityAndSetupView: React.FC<StabilityAndSetupViewProps> = ({
  mode,
  roomCode,
  devices,
  stability,
  onChangeStability,
  signalingUrl,
  onChangeSignalingUrl,
}) => {
  const [netInfo, setNetInfo] = useState<NetworkInfo | null>(null);

  useEffect(() => {
    const trimmed = signalingUrl.trim();
    const isGhPagesWithoutSignal =
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('github.io') &&
      !trimmed;
    if (isGhPagesWithoutSignal) return;

    let base = '';
    if (trimmed) {
      base = trimmed
        .replace(/^wss:\/\//, 'https://')
        .replace(/^ws:\/\//, 'http://')
        .replace(/\/ws\/?$/, '')
        .replace(/\/+$/, '');
      if (!base.startsWith('http://') && !base.startsWith('https://')) {
        base = `https://${base}`;
      }
    }

    fetch(`${base}/api/network-info`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: NetworkInfo | null) => {
        if (data) setNetInfo(data);
      })
      .catch(() => {});
  }, [signalingUrl]);

  const toggleSetting = (key: keyof StabilitySettings) => {
    onChangeStability({
      ...stability,
      [key]: !stability[key],
    });
  };

  if (mode === 'stability') {
    const items: Array<{
      key: keyof StabilitySettings;
      title: string;
      desc: string;
      icon: React.ReactNode;
    }> = [
      {
        key: 'keepWakeLock',
        title: 'Screen Wake Lock Guard',
        desc: 'Prevents Android from sleeping or suspending Chrome/PWA camera & microphone overnight.',
        icon: <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />,
      },
      {
        key: 'nightFpsCap',
        title: '15 FPS Overnight Thermal Cap',
        desc: 'Caps camera capture at 15 fps & ~550 kbps so old phones stay cool and never thermal-throttle.',
        icon: <Cpu className="w-4 h-4 text-teal-700 dark:text-teal-400" />,
      },
      {
        key: 'iceRestartOnStall',
        title: 'WebRTC ICE Auto-Restart',
        desc: 'Automatically renegotiates the P2P stream if Wi-Fi briefly drops or switches between 2.4GHz and 5GHz.',
        icon: <RefreshCw className="w-4 h-4 text-teal-700 dark:text-teal-400" />,
      },
      {
        key: 'autoReconnect',
        title: 'Exponential Backoff Signaling',
        desc: 'Rejoins the nursery room automatically after router DHCP renewals or brief Wi-Fi hiccups.',
        icon: <Wifi className="w-4 h-4 text-teal-700 dark:text-teal-400" />,
      },
      {
        key: 'batteryUnplugAlarm',
        title: 'Charger-Unplug & Low-Battery Alarm',
        desc: 'Sends an immediate alert to Parent Viewers if the baby room phone charger is bumped loose.',
        icon: <BatteryCharging className="w-4 h-4 text-rose-600 dark:text-rose-400" />,
      },
      {
        key: 'audioFirstFallback',
        title: 'Audio-First Cry Continuity',
        desc: 'Prioritizes audio & dB cry triggers if Wi-Fi bandwidth drops in far bedrooms.',
        icon: <Moon className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
      },
    ];

    return (
      <div className="space-y-4">
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C26] p-5">
          <div className="text-xs font-mono text-teal-700 dark:text-teal-400">
            OVERNIGHT RELIABILITY ENGINE
          </div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white mt-0.5">
            Night Stream Stability Controls
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Hardware &amp; network safeguards for uninterrupted 8–10 hour overnight nursery monitoring.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {items.map((item) => {
            const active = stability[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleSetting(item.key)}
                className={`text-left rounded-3xl border p-4 transition cursor-pointer flex items-start justify-between gap-4 ${
                  active
                    ? 'border-teal-600/40 dark:border-teal-500/40 bg-white dark:bg-[#131C26]'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 opacity-75'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0">
                    {item.icon}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </div>

                {/* Tactile hardware toggle indicator */}
                <span
                  className={`shrink-0 mt-1 w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                    active ? 'bg-teal-700 dark:bg-teal-500 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                </span>
              </button>
            );
          })}
        </div>

        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C26] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Android Phone &amp; Night-Vision Bedtime Checklist
          </h3>
          <ul className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-900 dark:text-white">Disable Android Battery Optimization:</strong> Open <span className="font-mono text-slate-800 dark:text-slate-200">Settings → Apps → Chrome → Battery</span> and choose <strong className="text-slate-900 dark:text-white">Unrestricted</strong> so Android Doze won’t throttle WebRTC overnight.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-900 dark:text-white">Use OLED Blackout + Slow Charger:</strong> Tap <strong className="text-slate-900 dark:text-white">Blackout OLED</strong> on the baby-room phone and plug into a standard 5V/1A–2A charger to prevent battery warmth.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-900 dark:text-white">2.4GHz Wi-Fi Penetration:</strong> 2.4GHz carries through bedroom walls better than 5GHz and avoids mid-night band-steering drops.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-900 dark:text-white">Night-Vision Light Physics:</strong> Phone cameras have built-in IR-cut filters. Keep a faint 1W warm nightlight (or enable the app’s <strong className="text-slate-900 dark:text-white">Nightlight</strong>) and let <strong className="text-slate-900 dark:text-white">IR Green / IR Mono 3.5x Gain</strong> clarify the crib.
              </span>
            </li>
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C26] p-5">
        <div>
          <div className="text-xs font-mono text-teal-700 dark:text-teal-400">
            MULTI-DEVICE DEPLOYMENT
          </div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white mt-0.5">
            4-Phone Setup &amp; Hosting
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Install CribWatch on each Android phone or open on your laptop using Room <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">{roomCode}</span>.
          </p>
        </div>
        <PWAInstallButton />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {[
          {
            slot: 'Device 01 · Baby Camera',
            title: 'Crib Overhead / Side Mount',
            desc: 'Faces the sleeping baby. Set to Night Saver 480p 15fps, IR Green, Crib Motion Zone, and OLED Blackout on charger.',
          },
          {
            slot: 'Device 02 · Baby Camera (Optional)',
            title: 'Bedroom Doorway / Play Area',
            desc: 'Covers the doorway or second bed. Parent Viewers render both cameras side-by-side automatically.',
          },
          {
            slot: 'Device 03 · Parent Viewer',
            title: 'Nightstand Phone or Laptop',
            desc: 'Stays with you with Alarm Armed, Listen unmuted, and Push-to-Talk + Remote White Noise ready.',
          },
          {
            slot: 'Device 04 · Parent Viewer',
            title: 'Partner / Kitchen Station',
            desc: 'Second viewer on the same Wi-Fi so both parents receive instant motion/cry snapshots simultaneously.',
          },
        ].map((card) => (
          <div
            key={card.slot}
            className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C26] p-5 space-y-1.5"
          >
            <div className="font-mono text-[11px] font-semibold text-teal-700 dark:text-teal-400">
              {card.slot}
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">{card.title}</div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{card.desc}</p>
          </div>
        ))}
      </div>

      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C26] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Active Devices in Room {roomCode}
          </h3>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            {devices.length} connected
          </span>
        </div>

        {devices.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Start Camera or Parent Viewer on the Monitor tab to register this device into Room {roomCode}.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {devices.map((d) => (
              <div key={d.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Smartphone className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span className="font-semibold text-slate-900 dark:text-white truncate">{d.name}</span>
                  <span className="text-slate-500 font-mono">{d.role.toUpperCase()}</span>
                </div>
                <div className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                  {d.batteryLevel !== null ? `${d.batteryLevel}%` : 'AC/Web'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C26] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Local Wi-Fi &amp; GitHub Pages Signaling
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Video and audio always stream peer-to-peer over your home Wi-Fi router. When running locally on your laptop, open <span className="font-mono text-slate-800 dark:text-slate-200">localhost:3000</span> on the laptop and your LAN IP on the phones.
        </p>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <label htmlFor="signaling-url-input" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Custom Signaling Server URL (For GitHub Pages)
          </label>
          <input
            id="signaling-url-input"
            type="url"
            value={signalingUrl}
            onChange={(e) => onChangeSignalingUrl(e.target.value)}
            placeholder="Leave blank for same server, or paste wss://your-tunnel.trycloudflare.com"
            className="w-full min-h-[44px] rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 font-mono text-xs text-teal-800 dark:text-teal-300 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            When hosting on <span className="font-mono">pappater.github.io/cribwatch</span>, point this to your laptop’s <span className="font-mono">cloudflared</span> or Render <span className="font-mono">wss://</span> endpoint (or open <span className="font-mono">?signal=wss://...</span>).
          </p>
        </div>

        {netInfo && netInfo.lanAddresses.length > 0 && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3 space-y-1 text-xs font-mono text-slate-600 dark:text-slate-300">
            <div className="text-slate-500">Detected LAN Address(es):</div>
            {netInfo.lanAddresses.map((ip) => {
              const url = `${netInfo.protocol || 'http'}://${ip}:${netInfo.port}`;
              return (
                <div key={ip} className="text-teal-700 dark:text-teal-300 font-medium">
                  {url}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
