import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DeviceInfo,
  MonitorAlert,
  RemoteCommand,
  RtcSignalPayload,
} from '../types';

export type WsStatus = 'disconnected' | 'connecting' | 'connected';

interface UseSignalingOptions {
  roomCode: string;
  deviceInfo: DeviceInfo | null;
  enabled: boolean;
  autoReconnect: boolean;
  signalingUrl?: string;
  onSignal: (fromId: string, signal: RtcSignalPayload) => void;
  onRemoteCommand: (fromId: string, command: RemoteCommand) => void;
  onNewAlert?: (alert: MonitorAlert) => void;
}

function resolveSignalingWsUrl(customUrl?: string): string {
  const trimmed = customUrl?.trim();
  if (!trimmed) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }
  let normalized = trimmed;
  if (normalized.startsWith('https://')) {
    normalized = `wss://${normalized.slice(8)}`;
  } else if (normalized.startsWith('http://')) {
    normalized = `ws://${normalized.slice(7)}`;
  } else if (!normalized.startsWith('wss://') && !normalized.startsWith('ws://')) {
    normalized = `wss://${normalized}`;
  }
  normalized = normalized.replace(/\/+$/, '');
  return normalized.endsWith('/ws') ? normalized : `${normalized}/ws`;
}

function resolveApiBaseUrl(customUrl?: string): string {
  const trimmed = customUrl?.trim();
  if (!trimmed) return '';
  let normalized = trimmed;
  if (normalized.startsWith('wss://')) {
    normalized = `https://${normalized.slice(6)}`;
  } else if (normalized.startsWith('ws://')) {
    normalized = `http://${normalized.slice(5)}`;
  } else if (!normalized.startsWith('https://') && !normalized.startsWith('http://')) {
    normalized = `https://${normalized}`;
  }
  return normalized.replace(/\/ws\/?$/, '').replace(/\/+$/, '');
}

function getAlertStorageKey(roomCode: string): string {
  return `cribwatch_alerts_${roomCode.trim().toUpperCase() || 'DEFAULT'}`;
}

function loadCachedAlerts(roomCode: string): MonitorAlert[] {
  try {
    const raw = localStorage.getItem(getAlertStorageKey(roomCode));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCachedAlerts(roomCode: string, list: MonitorAlert[]) {
  try {
    localStorage.setItem(getAlertStorageKey(roomCode), JSON.stringify(list.slice(0, 60)));
  } catch {
    // Ignore storage quota errors (e.g. large snapshots)
    try {
      const stripped = list.slice(0, 30).map(({ snapshotDataUrl: _drop, ...rest }) => rest);
      localStorage.setItem(getAlertStorageKey(roomCode), JSON.stringify(stripped));
    } catch {
      // Ignore
    }
  }
}

function mergeAlerts(primary: MonitorAlert[], secondary: MonitorAlert[]): MonitorAlert[] {
  const byId = new Map<string, MonitorAlert>();
  for (const item of [...primary, ...secondary]) {
    if (item?.id && !byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 60);
}

export function useSignaling({
  roomCode,
  deviceInfo,
  enabled,
  autoReconnect,
  signalingUrl,
  onSignal,
  onRemoteCommand,
  onNewAlert,
}: UseSignalingOptions) {
  const normalizedRoom = roomCode.trim().toUpperCase() || '4829';

  const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected');
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [alerts, setAlerts] = useState<MonitorAlert[]>(() => loadCachedAlerts(normalizedRoom));
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const seenAlertIdsRef = useRef<Set<string>>(new Set(loadCachedAlerts(normalizedRoom).map((a) => a.id)));

  const deviceInfoRef = useRef(deviceInfo);
  deviceInfoRef.current = deviceInfo;

  const onSignalRef = useRef(onSignal);
  onSignalRef.current = onSignal;

  const onRemoteCommandRef = useRef(onRemoteCommand);
  onRemoteCommandRef.current = onRemoteCommand;

  const onNewAlertRef = useRef(onNewAlert);
  onNewAlertRef.current = onNewAlert;

  // Hydrate room alerts from local cache + server REST endpoint whenever roomCode changes
  useEffect(() => {
    const cached = loadCachedAlerts(normalizedRoom);
    seenAlertIdsRef.current = new Set(cached.map((a) => a.id));
    setAlerts(cached);

    const isStaticGhPagesWithoutSignal =
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('github.io') &&
      !signalingUrl?.trim();
    if (isStaticGhPagesWithoutSignal) return;

    const base = resolveApiBaseUrl(signalingUrl);
    fetch(`${base}/api/alerts/${encodeURIComponent(normalizedRoom)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { alerts?: MonitorAlert[] } | null) => {
        if (!data?.alerts) return;
        for (const a of data.alerts) {
          seenAlertIdsRef.current.add(a.id);
        }
        setAlerts((prev) => {
          const merged = mergeAlerts(data.alerts || [], prev);
          saveCachedAlerts(normalizedRoom, merged);
          return merged;
        });
      })
      .catch(() => {});
  }, [normalizedRoom, signalingUrl]);

  const sendRaw = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    const isStaticGhPagesWithoutSignal =
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('github.io') &&
      !signalingUrl?.trim();

    if (!enabled || !normalizedRoom || !deviceInfoRef.current || isStaticGhPagesWithoutSignal) {
      setWsStatus('disconnected');
      setDevices([]);
      return;
    }

    let disposed = false;

    const connect = () => {
      if (disposed) return;
      setWsStatus('connecting');

      const wsUrl = resolveSignalingWsUrl(signalingUrl);
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        attemptRef.current = 0;
        setWsStatus('connected');
        setLastSyncAt(Date.now());

        if (deviceInfoRef.current) {
          ws.send(
            JSON.stringify({
              type: 'room:join',
              roomCode: normalizedRoom,
              device: deviceInfoRef.current,
            }),
          );
        }

        if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 12000);
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        const type = msg.type as string;
        if (type === 'pong') {
          setLastSyncAt(Date.now());
          return;
        }

        if (type === 'room:state') {
          const list = (msg.devices as DeviceInfo[]) || [];
          setDevices(list);
          setLastSyncAt(Date.now());
          return;
        }

        if (type === 'device:telemetry') {
          const targetId = msg.deviceId as string;
          const patch = msg.patch as Partial<DeviceInfo>;
          setDevices((prev) =>
            prev.map((d) => (d.id === targetId ? { ...d, ...patch } : d)),
          );
          return;
        }

        if (type === 'room:alerts') {
          const incoming = (msg.alerts as MonitorAlert[]) || [];
          if (incoming.length === 0 && msg.cleared === true) {
            seenAlertIdsRef.current.clear();
            setAlerts([]);
            saveCachedAlerts(normalizedRoom, []);
            return;
          }
          for (const a of incoming) {
            seenAlertIdsRef.current.add(a.id);
          }
          setAlerts((prev) => {
            const merged = mergeAlerts(incoming, prev);
            saveCachedAlerts(normalizedRoom, merged);
            return merged;
          });
          return;
        }

        if (type === 'alert:new') {
          const alert = msg.alert as MonitorAlert;
          if (!alert?.id) return;
          const isNew = !seenAlertIdsRef.current.has(alert.id);
          seenAlertIdsRef.current.add(alert.id);

          setAlerts((prev) => {
            const merged = mergeAlerts([alert], prev);
            saveCachedAlerts(normalizedRoom, merged);
            return merged;
          });

          if (isNew) {
            onNewAlertRef.current?.(alert);
          }
          return;
        }

        if (type === 'rtc:signal') {
          onSignalRef.current(msg.fromId as string, msg.signal as RtcSignalPayload);
          return;
        }

        if (type === 'cmd:remote') {
          onRemoteCommandRef.current(msg.fromId as string, msg.command as RemoteCommand);
        }
      };

      ws.onclose = () => {
        if (pingTimerRef.current) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (disposed) return;
        setWsStatus('disconnected');

        if (autoReconnect) {
          const delay = Math.min(8000, 1000 * Math.pow(1.5, attemptRef.current));
          attemptRef.current += 1;
          reconnectTimerRef.current = window.setTimeout(connect, delay);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    const ensureConnectedNow = () => {
      if (disposed) return;
      const cur = wsRef.current;
      if (!cur || cur.readyState === WebSocket.CLOSED || cur.readyState === WebSocket.CLOSING) {
        if (reconnectTimerRef.current) {
          window.clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
        attemptRef.current = 0;
        connect();
      } else if (cur.readyState === WebSocket.OPEN) {
        cur.send(JSON.stringify({ type: 'ping' }));
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        ensureConnectedNow();
      }
    };

    window.addEventListener('online', ensureConnectedNow);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      window.removeEventListener('online', ensureConnectedNow);
      document.removeEventListener('visibilitychange', onVisibility);
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [normalizedRoom, enabled, autoReconnect, signalingUrl]);

  const updateDeviceState = useCallback(
    (patch: Partial<DeviceInfo>, lightweight = false) => {
      sendRaw({
        type: lightweight ? 'device:telemetry' : 'device:update',
        patch,
      });
    },
    [sendRaw],
  );

  const sendSignal = useCallback(
    (targetId: string, signal: RtcSignalPayload) => {
      sendRaw({ type: 'rtc:signal', targetId, signal });
    },
    [sendRaw],
  );

  const sendRemoteCommand = useCallback(
    (targetId: string, command: RemoteCommand) => {
      sendRaw({ type: 'cmd:remote', targetId, command });
    },
    [sendRaw],
  );

  const triggerAlert = useCallback(
    (alert: MonitorAlert) => {
      const isNew = !seenAlertIdsRef.current.has(alert.id);
      seenAlertIdsRef.current.add(alert.id);

      setAlerts((prev) => {
        const merged = mergeAlerts([alert], prev);
        saveCachedAlerts(normalizedRoom, merged);
        return merged;
      });

      if (isNew) {
        onNewAlertRef.current?.(alert);
      }

      sendRaw({ type: 'alert:trigger', alert });
    },
    [normalizedRoom, sendRaw],
  );

  const clearAlerts = useCallback(() => {
    seenAlertIdsRef.current.clear();
    setAlerts([]);
    saveCachedAlerts(normalizedRoom, []);
    sendRaw({ type: 'alerts:clear' });
    const base = resolveApiBaseUrl(signalingUrl);
    void fetch(`${base}/api/alerts/${encodeURIComponent(normalizedRoom)}`, {
      method: 'DELETE',
    }).catch(() => {});
  }, [normalizedRoom, sendRaw, signalingUrl]);

  return {
    wsStatus,
    devices,
    alerts,
    lastSyncAt,
    updateDeviceState,
    sendSignal,
    sendRemoteCommand,
    triggerAlert,
    clearAlerts,
  };
}
