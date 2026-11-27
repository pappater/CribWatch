import React, { useState } from 'react';
import { Activity, BatteryLow, Bell, Trash2, Volume2, WifiOff, X } from 'lucide-react';
import type { AlertType, MonitorAlert } from '../types';

interface AlertsTimelineViewProps {
  alerts: MonitorAlert[];
  onClearAlerts: () => void;
}

export const AlertsTimelineView: React.FC<AlertsTimelineViewProps> = ({
  alerts,
  onClearAlerts,
}) => {
  const [filter, setFilter] = useState<'all' | AlertType>('all');
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

  const filtered = alerts.filter((a) => (filter === 'all' ? true : a.type === filter));

  const renderIcon = (type: AlertType) => {
    switch (type) {
      case 'motion':
        return <Activity className="w-4 h-4 text-emerald-400" />;
      case 'sound':
        return <Volume2 className="w-4 h-4 text-amber-400" />;
      case 'battery':
        return <BatteryLow className="w-4 h-4 text-amber-400" />;
      case 'connection':
        return <WifiOff className="w-4 h-4 text-slate-400" />;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-[#11161D] p-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Nursery Alert Timeline</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Synced live across all Parent Viewers in your room · {alerts.length} recorded events
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800">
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
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition whitespace-nowrap cursor-pointer ${
                  filter === tab.id
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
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
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-800/80 bg-[#11161D] p-10 text-center">
          <Bell className="w-8 h-8 text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-200">No Alerts Recorded Yet</h3>
          <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
            Motion triggers, cry threshold spikes, and charger-unplug warnings appear here automatically with night-vision snapshots.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((alert) => (
            <div
              key={alert.id}
              className="rounded-2xl border border-slate-800/80 bg-[#11161D] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                  {renderIcon(alert.type)}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400">
                    <span
                      className={
                        alert.severity === 'critical'
                          ? 'text-amber-400 font-semibold'
                          : 'text-slate-300'
                      }
                    >
                      {alert.type.toUpperCase()}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{alert.cameraName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(alert.timestamp).toLocaleTimeString()}</span>
                    {alert.value && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-400">{alert.value}</span>
                      </>
                    )}
                  </div>
                  <p className="text-sm text-slate-100 mt-1">{alert.message}</p>
                </div>
              </div>

              {alert.snapshotDataUrl && (
                <button
                  type="button"
                  onClick={() => setZoomedImage(alert.snapshotDataUrl!)}
                  className="shrink-0 rounded-xl overflow-hidden border border-slate-800 hover:border-amber-500/60 transition cursor-pointer w-full sm:w-32 aspect-video bg-black"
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
              className="absolute -top-12 right-0 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-900 text-white cursor-pointer"
              aria-label="Close snapshot"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={zoomedImage}
              alt="Zoomed nursery alert snapshot"
              className="w-full rounded-2xl border border-slate-700"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      )}
    </div>
  );
};
