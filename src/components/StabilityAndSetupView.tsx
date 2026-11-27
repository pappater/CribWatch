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
    fetch('/api/network-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: NetworkInfo | null) => {
        if (data) setNetInfo(data);
      })
      .catch(() => {});
  }, []);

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
        icon: <ShieldCheck className="w-4 h-4 text-emerald-400" />,
      },
      {
        key: 'nightFpsCap',
        title: '15 FPS Overnight Thermal Cap',
        desc: 'Caps camera capture at 15 fps & ~550 kbps so old phones stay cool and do not thermal-throttle.',
        icon: <Cpu className="w-4 h-4 text-amber-400" />,
      },
      {
        key: 'iceRestartOnStall',
        title: 'WebRTC ICE Auto-Restart',
        desc: 'Automatically renegotiates the P2P stream if Wi-Fi briefly drops or switches between 2.4GHz and 5GHz.',
        icon: <RefreshCw className="w-4 h-4 text-emerald-400" />,
      },
      {
        key: 'autoReconnect',
        title: 'Exponential Backoff Signaling',
        desc: 'Rejoins the nursery room automatically after router DHCP renewals or brief Wi-Fi hiccups.',
        icon: <Wifi className="w-4 h-4 text-emerald-400" />,
      },
      {
        key: 'batteryUnplugAlarm',
        title: 'Charger-Unplug & Low-Battery Alarm',
        desc: 'Sends an immediate alert to Parent Viewers if the baby room phone charger is bumped loose.',
        icon: <BatteryCharging className="w-4 h-4 text-amber-400" />,
      },
      {
        key: 'audioFirstFallback',
        title: 'Audio-First Cry Continuity',
        desc: 'Prioritizes audio & dB cry triggers if Wi-Fi bandwidth drops in far bedrooms.',
        icon: <Moon className="w-4 h-4 text-slate-300" />,
      },
    ];

    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-800/80 bg-[#11161D] p-4">
          <h2 className="text-lg font-semibold text-white">Overnight Stream Stability Engine</h2>
          <p className="text-xs text-slate-400 mt-1">
            Built-in safeguards to keep 8–10 hour night streams alive without overheating, Android Doze kills, or silent Wi-Fi drops.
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
                className={`text-left rounded-2xl border p-4 transition cursor-pointer flex items-start justify-between gap-3 ${
                  active
                    ? 'border-emerald-500/40 bg-[#11161D]'
                    : 'border-slate-800/80 bg-slate-950/60 opacity-75'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                    {item.icon}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">{item.title}</div>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">{item.desc}</p>
                  </div>
                </div>

                <span
                  className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold font-mono ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {active ? 'ON' : 'OFF'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Android OS & Hardware Tips */}
        <div className="rounded-2xl border border-slate-800/80 bg-[#11161D] p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white">
            Essential Android Phone &amp; Night-Vision Checklist
          </h3>
          <ul className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-white">Disable Android Battery Optimization:</strong> On the baby-room phone, open <span className="font-mono text-slate-200">Settings → Apps → Chrome → Battery</span> and set it to <strong className="text-white">Unrestricted</strong> so Android Doze doesn’t throttle WebRTC after 30 minutes.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-white">Prevent Overheating with OLED Blackout + 5V/1A Charger:</strong> Tap <strong className="text-white">Blackout Screen</strong> on the Camera phone at bedtime. Use a standard slow charger rather than rapid fast-charging, and remove thick rubber phone cases if the battery feels warm.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-white">Local Wi-Fi Stability (2.4GHz vs 5GHz):</strong> 2.4GHz penetrates bedroom walls better. If your router combines both under one SSID, consider pinning old phones to 2.4GHz so they don’t drop WebRTC during band steering.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-white">How Phone Night Vision Works in Pitch Black:</strong> Smartphone lenses include physical IR-cut filters, so invisible 850nm/940nm IR LEDs are mostly blocked. Keep a tiny 1W warm plug-in nightlight across the room (or enable the app’s subtle <strong className="text-white">Nightlight Glow</strong>) and let CribWatch’s <strong className="text-white">IR Green / Mono 3.5x Gain</strong> amplify the room clearly.
              </span>
            </li>
          </ul>
        </div>
      </div>
    );
  }

  // Setup & 4-Phone Blueprint mode
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-[#11161D] p-4">
        <div>
          <h2 className="text-lg font-semibold text-white">4-Phone Nursery Setup &amp; Pairing</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Install CribWatch as an Android PWA on all 4 phones and join Room <span className="font-mono text-amber-300">{roomCode}</span> on your home Wi-Fi.
          </p>
        </div>
        <PWAInstallButton />
      </div>

      {/* 4-Phone Architecture Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {[
          {
            slot: 'Phone 01 · Baby Camera',
            title: 'Crib Overhead / Side Mount',
            desc: 'Faces the sleeping baby. Set to Night Saver 480p 15fps, IR Green, Crib Motion Zone, and OLED Blackout on charger.',
          },
          {
            slot: 'Phone 02 · Baby Camera (Optional)',
            title: 'Bedroom Doorway / Play Area',
            desc: 'Pointed at the room door or toddler bed. Parent Viewers show Phone 01 & Phone 02 side-by-side automatically.',
          },
          {
            slot: 'Phone 03 · Parent Viewer',
            title: 'Primary Bedside Monitor',
            desc: 'Kept on your nightstand with Alarm Armed, Listen unmuted, and Push-to-Talk + Remote Lullaby ready.',
          },
          {
            slot: 'Phone 04 · Parent Viewer',
            title: 'Partner / Living Room Station',
            desc: 'Second viewer on the same Wi-Fi so both parents get instant motion/cry snapshots and battery alerts.',
          },
        ].map((card) => (
          <div
            key={card.slot}
            className="rounded-2xl border border-slate-800/80 bg-[#11161D] p-4 space-y-1.5"
          >
            <div className="font-mono text-[11px] text-amber-400">{card.slot}</div>
            <div className="text-sm font-semibold text-white">{card.title}</div>
            <p className="text-xs text-slate-400 leading-relaxed">{card.desc}</p>
          </div>
        ))}
      </div>

      {/* Connected Devices in Room */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#11161D] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">
            Active Devices in Room {roomCode}
          </h3>
          <span className="font-mono text-xs text-slate-400">{devices.length} connected</span>
        </div>

        {devices.length === 0 ? (
          <p className="text-xs text-slate-400">
            Select Camera Unit or Parent Viewer in the Monitor tab to register this phone into Room {roomCode}.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {devices.map((d) => (
              <div key={d.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="font-medium text-white truncate">{d.name}</span>
                  <span className="text-slate-500 font-mono">{d.role.toUpperCase()}</span>
                </div>
                <div className="font-mono text-slate-400 shrink-0">
                  {d.batteryLevel !== null ? `${d.batteryLevel}%` : 'AC/Web'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Local Wi-Fi / LAN Connection Info */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#11161D] p-4 space-y-3">
        <h3 className="text-sm font-semibold text-white">Running Locally or on GitHub Pages</h3>
        <p className="text-xs text-slate-400 leading-relaxed">
          Video and audio always stream peer-to-peer over your home Wi-Fi router (zero cloud storage). When running locally on your laptop, open <span className="font-mono text-slate-200">localhost:3000</span> on the laptop and your LAN IP on the phones.
        </p>

        {/* Custom WSS Signaling URL for static GitHub Pages hosting */}
        <div className="pt-2 border-t border-slate-800/80 space-y-2">
          <label htmlFor="signaling-url-input" className="block text-xs font-medium text-slate-300">
            Custom Signaling Server URL (Required for GitHub Pages)
          </label>
          <input
            id="signaling-url-input"
            type="url"
            value={signalingUrl}
            onChange={(e) => onChangeSignalingUrl(e.target.value)}
            placeholder="Leave blank for same server, or paste wss://your-tunnel.trycloudflare.com"
            className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 font-mono text-xs text-amber-300 placeholder:text-slate-600 focus:outline-none focus:border-amber-500"
          />
          <p className="text-[11px] text-slate-500 leading-relaxed">
            If hosting the frontend on <span className="font-mono text-slate-300">pappater.github.io/cribwatch</span>, point this to your laptop’s <span className="font-mono text-slate-300">cloudflared</span> / Render <span className="font-mono text-slate-300">wss://</span> signaling endpoint (or open <span className="font-mono text-slate-300">?signal=wss://...</span>). Only tiny pairing JSON uses this link; video stays direct on your home Wi-Fi.
          </p>
        </div>

        {netInfo && netInfo.lanAddresses.length > 0 && (
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-1.5 text-xs font-mono text-slate-300">
            <div className="text-slate-400">Detected LAN Address(es):</div>
            {netInfo.lanAddresses.map((ip) => {
              const url = `${netInfo.protocol || 'http'}://${ip}:${netInfo.port}`;
              return (
                <div key={ip} className="text-amber-300">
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
