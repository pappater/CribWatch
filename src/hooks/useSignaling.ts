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
  const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected');
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [alerts, setAlerts] = useState<MonitorAlert[]>([]);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const deviceInfoRef = useRef(deviceInfo);
  deviceInfoRef.current = deviceInfo;

  const onSignalRef = useRef(onSignal);
  onSignalRef.current = onSignal;

  const onRemoteCommandRef = useRef(onRemoteCommand);
  onRemoteCommandRef.current = onRemoteCommand;

  const onNewAlertRef = useRef(onNewAlert);
  onNewAlertRef.current = onNewAlert;

  const sendRaw = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    if (!enabled || !roomCode || !deviceInfoRef.current) {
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
              roomCode,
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
          setAlerts((msg.alerts as MonitorAlert[]) || []);
          return;
        }

        if (type === 'alert:new') {
          const alert = msg.alert as MonitorAlert;
          setAlerts((prev) => {
            if (prev.some((a) => a.id === alert.id)) return prev;
            return [alert, ...prev].slice(0, 60);
          });
          onNewAlertRef.current?.(alert);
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

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [roomCode, enabled, autoReconnect, signalingUrl]);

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
      setAlerts((prev) => {
        if (prev.some((a) => a.id === alert.id)) return prev;
        return [alert, ...prev].slice(0, 60);
      });
      sendRaw({ type: 'alert:trigger', alert });
    },
    [sendRaw],
  );

  const clearAlerts = useCallback(() => {
    setAlerts([]);
    sendRaw({ type: 'alerts:clear' });
  }, [sendRaw]);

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
