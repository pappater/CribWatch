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
        return <Activity className="w-4 h-4 text-teal-700 dark:text-teal-400" />;
      case 'sound':
        return <Volume2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />;
      case 'battery':
        return <BatteryLow className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case 'connection':
        return <WifiOff className="w-4 h-4 text-slate-500 dark:text-slate-400" />;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C26] p-5">
        <div>
          <div className="text-xs font-mono text-teal-700 dark:text-teal-400">
            ROOM {roomCode} · EVENT ARCHIVE
          </div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white mt-0.5">
            Nursery Alert Log
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {alerts.length} recorded event{alerts.length === 1 ? '' : 's'} synced across this room
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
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
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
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
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All</span>
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C26] p-12 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-900 flex items-center justify-center mx-auto mb-3">
            <Bell className="w-6 h-6 text-slate-400" />
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            No {filter === 'all' ? '' : `${filter} `}alerts in Room {roomCode}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed">
            When a Camera phone detects movement, crying above your decibel threshold, or a loose charger, the event and night-vision snapshot appear here automatically.
          </p>
        </div>
      ) : (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C26] divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
          {filtered.map((alert) => (
            <div
              key={alert.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0">
                  {renderIcon(alert.type)}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                    <span
                      className={
                        alert.severity === 'critical'
                          ? 'text-rose-600 dark:text-rose-400 font-semibold'
                          : 'text-teal-700 dark:text-teal-400 font-semibold'
                      }
                    >
                      {alert.type.toUpperCase()}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-700 dark:text-slate-300">{alert.cameraName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(alert.timestamp).toLocaleTimeString()}</span>
                    {alert.value && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-900 dark:text-slate-200 font-medium">{alert.value}</span>
                      </>
                    )}
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-1">
                    {alert.message}
                  </p>
                </div>
              </div>

              {alert.snapshotDataUrl && (
                <button
                  type="button"
                  onClick={() => setZoomedImage(alert.snapshotDataUrl!)}
                  className="shrink-0 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 hover:border-teal-600 dark:hover:border-teal-400 transition cursor-pointer w-full sm:w-36 aspect-video bg-slate-950"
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
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setZoomedImage(null)}
        >
          <div className="relative max-w-2xl w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              className="absolute -top-12 right-0 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white cursor-pointer"
              aria-label="Close snapshot"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={zoomedImage}
              alt="Zoomed nursery alert snapshot"
              className="w-full rounded-3xl border border-slate-700 shadow-2xl"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      )}
    </div>
  );
};
