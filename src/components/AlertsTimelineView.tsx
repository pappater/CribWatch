import React, { useState } from 'react';
import { Activity, BatteryLow, Bell, Trash2, Volume2, WifiOff, X } from 'lucide-react';
import type { AlertType, MonitorAlert } from '../types';

interface AlertsTimelineViewProps {
  roomCode: string;
  alerts: MonitorAlert[];
  onClearAlerts: () => void;
}

export const AlertsTimelineView: React.FC<AlertsTimelineViewProps> = ({
  roomCode,
  alerts,
  onClearAlerts,
}) => {
  const [filter, setFilter] = useState<'all' | AlertType>('all');
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

  const filtered = alerts.filter((a) => (filter === 'all' ? true : a.type === filter));

  const renderIcon = (type: AlertType) => {
    switch (type) {
      case 'motion':
        return <Activity className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />;
      case 'sound':
        return <Volume2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />;
      case 'battery':
        return <BatteryLow className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case 'connection':
        return <WifiOff className="w-4 h-4 text-stone-500 dark:text-stone-400" />;
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#292421] dark:text-white">
            Alerts
          </h1>
          <p className="text-xs text-[#6A6157] dark:text-stone-400 mt-0.5 tabular-nums">
            Room {roomCode} · {alerts.length} saved
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EFE9DC] dark:bg-stone-900 border border-[#E3DCCF] dark:border-stone-800">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'motion', label: 'Motion' },
                { id: 'sound', label: 'Sound' },
                { id: 'battery', label: 'Power' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#FAF7F0] dark:bg-stone-800 text-[#292421] dark:text-white shadow-xs'
                    : 'text-[#6A6157] dark:text-stone-400 hover:text-[#292421] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {alerts.length > 0 && (
            <button
              type="button"
              onClick={onClearAlerts}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DDD4C5] dark:border-stone-800 bg-[#FAF7F0] dark:bg-[#191C21] hover:bg-white dark:hover:bg-stone-900 text-xs font-medium text-[#292421] dark:text-stone-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-[#DDD4C5] dark:border-stone-800 bg-[#FAF7F0] dark:bg-[#191C21] p-12 text-center">
          <Bell className="w-6 h-6 text-[#857B6F] mx-auto mb-3" />
          <p className="text-sm font-medium text-[#292421] dark:text-white">
            No {filter === 'all' ? '' : `${filter} `}alerts yet
          </p>
          <p className="text-xs text-[#6A6157] dark:text-stone-400 mt-1">
            Motion, cry, and battery events appear here automatically.
          </p>
        </div>
      ) : (
        <div className="rounded-3xl border border-[#DDD4C5] dark:border-stone-800 bg-[#FAF7F0] dark:bg-[#191C21] divide-y divide-[#E8E1D3] dark:divide-stone-800/80 overflow-hidden">
          {filtered.map((alert) => (
            <div
              key={alert.id}
              className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#EFE9DC]/60 dark:hover:bg-stone-900/40 transition-colors"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#EFE9DC] dark:bg-stone-900 flex items-center justify-center shrink-0 mt-0.5">
                  {renderIcon(alert.type)}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#6A6157] dark:text-stone-400 tabular-nums">
                    <span className="font-medium text-[#292421] dark:text-stone-200">
                      {alert.cameraName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(alert.timestamp).toLocaleTimeString()}</span>
                    {alert.value && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[#5C5349] dark:text-stone-300">
                          {alert.value}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-sm text-[#292421] dark:text-stone-100 mt-0.5">
                    {alert.message}
                  </p>
                </div>
              </div>

              {alert.snapshotDataUrl && (
                <button
                  type="button"
                  onClick={() => setZoomedImage(alert.snapshotDataUrl!)}
                  className="shrink-0 rounded-2xl overflow-hidden border border-[#DDD4C5] dark:border-stone-700 hover:border-[#0F5E5E] dark:hover:border-[#2EB3A8] transition cursor-pointer w-full sm:w-32 aspect-video bg-stone-950"
                >
                  <img
                    src={alert.snapshotDataUrl}
                    alt={`Snapshot from ${alert.cameraName}`}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {zoomedImage && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setZoomedImage(null)}
        >
          <div className="relative max-w-2xl w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              className="absolute -top-12 right-0 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white dark:bg-stone-900 text-stone-900 dark:text-white cursor-pointer"
              aria-label="Close snapshot"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={zoomedImage}
              alt="Zoomed nursery alert snapshot"
              className="w-full rounded-3xl border border-stone-700 shadow-2xl"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      )}
    </div>
  );
};
