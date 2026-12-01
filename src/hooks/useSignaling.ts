import { useCallback, useEffect, useRef, useState } from 'react';
import mqtt, { type MqttClient } from 'mqtt';
import type {
  DeviceInfo,
  MonitorAlert,
  RemoteCommand,
  RtcSignalPayload,
  SignalingTransport,
} from '../types';
import { deriveRoomContext, type RoomCryptoContext } from '../utils/roomCrypto';

export type WsStatus = 'disconnected' | 'connecting' | 'connected';

export const DEFAULT_MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

interface UseSignalingOptions {
  roomCode: string;
  roomPin?: string;
  deviceInfo: DeviceInfo | null;
  enabled: boolean;
  autoReconnect: boolean;
  signalingMode: SignalingTransport;
  signalingUrl?: string;
  mqttBrokerUrl?: string;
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
    try {
      const stripped = list.slice(0, 30).map(({ snapshotDataUrl: _drop, ...rest }) => rest);
      localStorage.setItem(getAlertStorageKey(roomCode), JSON.stringify(stripped));
    } catch {
      // Ignore storage errors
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
  roomPin = '',
  deviceInfo,
  enabled,
  autoReconnect,
  signalingMode,
  signalingUrl,
  mqttBrokerUrl,
  onSignal,
  onRemoteCommand,
  onNewAlert,
}: UseSignalingOptions) {
  const normalizedRoom = roomCode.trim().toUpperCase() || '4829';

  const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected');
  const [activeBroker, setActiveBroker] = useState<string>('');
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [alerts, setAlerts] = useState<MonitorAlert[]>(() => loadCachedAlerts(normalizedRoom));
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const mqttRef = useRef<MqttClient | null>(null);
  const roomCtxRef = useRef<RoomCryptoContext | null>(null);
  const peersMapRef = useRef<Map<string, DeviceInfo>>(new Map());
  const pendingDisconnectsRef = useRef<Map<string, number>>(new Map());
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const brokerIndexRef = useRef(0);
  const seenAlertIdsRef = useRef<Set<string>>(
    new Set(loadCachedAlerts(normalizedRoom).map((a) => a.id)),
  );

  const deviceInfoRef = useRef(deviceInfo);
  deviceInfoRef.current = deviceInfo;

  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;

  const onSignalRef = useRef(onSignal);
  onSignalRef.current = onSignal;

  const onRemoteCommandRef = useRef(onRemoteCommand);
  onRemoteCommandRef.current = onRemoteCommand;

  const onNewAlertRef = useRef(onNewAlert);
  onNewAlertRef.current = onNewAlert;

  const publishMqttEncrypted = useCallback(
    async (
      subtopic: string,
      payload: unknown,
      options?: { retain?: boolean; qos?: 0 | 1 },
    ) => {
      const client = mqttRef.current;
      const ctx = roomCtxRef.current;
      if (!client || !client.connected || !ctx) return false;
      const topic = `cw/v1/${ctx.topicId}/${subtopic}`;
      const sealed = payload === '' ? '' : await ctx.seal(payload);
      client.publish(topic, sealed, {
        qos: options?.qos ?? 0,
        retain: options?.retain ?? false,
      });
      return true;
    },
    [],
  );

  // Hydrate room alerts from local cache (and Node REST endpoint if using ws mode)
  useEffect(() => {
    const cached = loadCachedAlerts(normalizedRoom);
    seenAlertIdsRef.current = new Set(cached.map((a) => a.id));
    setAlerts(cached);

    if (signalingMode !== 'ws') return;
    const isGhPagesWithoutUrl =
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('github.io') &&
      !signalingUrl?.trim();
    if (isGhPagesWithoutUrl) return;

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
  }, [normalizedRoom, signalingMode, signalingUrl]);

  const sendRawWs = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  // MQTT-over-WSS Zero-Node Mode
  useEffect(() => {
    if (signalingMode !== 'mqtt' || !enabled || !normalizedRoom || !deviceInfoRef.current) {
      if (signalingMode === 'mqtt') {
        setWsStatus('disconnected');
        setDevices([]);
      }
      return;
    }

    let disposed = false;
    let connectWatchdog: number | null = null;
    let heartbeatTimer: number | null = null;
    let staleSweepTimer: number | null = null;

    const brokers = mqttBrokerUrl?.trim()
      ? [mqttBrokerUrl.trim()]
      : DEFAULT_MQTT_BROKERS;

    const syncDevicesState = () => {
      const list = Array.from(peersMapRef.current.values()).sort(
        (a, b) => a.joinedAt - b.joinedAt,
      );
      setDevices(list);
    };

    const clearPendingDisconnect = (peerId: string) => {
      const t = pendingDisconnectsRef.current.get(peerId);
      if (t) {
        window.clearTimeout(t);
        pendingDisconnectsRef.current.delete(peerId);
      }
    };

    const handlePeerDeparture = (peerId: string) => {
      const prevInfo = peersMapRef.current.get(peerId);
      if (!prevInfo) return;
      peersMapRef.current.delete(peerId);
      syncDevicesState();

      if (prevInfo.role === 'camera' && deviceInfoRef.current?.role === 'viewer') {
        clearPendingDisconnect(peerId);
        const timer = window.setTimeout(() => {
          pendingDisconnectsRef.current.delete(peerId);
          if (!peersMapRef.current.has(peerId)) {
            const disconnectAlert: MonitorAlert = {
              id: `conn-${peerId}-${Date.now()}`,
              cameraId: peerId,
              cameraName: prevInfo.name,
              type: 'connection',
              severity: 'warning',
              message: `${prevInfo.name} disconnected from the nursery room.`,
              timestamp: Date.now(),
            };
            if (!seenAlertIdsRef.current.has(disconnectAlert.id)) {
              seenAlertIdsRef.current.add(disconnectAlert.id);
              setAlerts((prev) => {
                const merged = mergeAlerts([disconnectAlert], prev);
                saveCachedAlerts(normalizedRoom, merged);
                return merged;
              });
              onNewAlertRef.current?.(disconnectAlert);
            }
          }
        }, 12000);
        pendingDisconnectsRef.current.set(peerId, timer);
      }
    };

    const startMqtt = async () => {
      const ctx = await deriveRoomContext(normalizedRoom, roomPin);
      if (disposed) return;
      roomCtxRef.current = ctx;

      const connectBroker = () => {
        if (disposed || !deviceInfoRef.current) return;

        if (connectWatchdog) {
          window.clearTimeout(connectWatchdog);
          connectWatchdog = null;
        }
        if (heartbeatTimer) {
          window.clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (staleSweepTimer) {
          window.clearInterval(staleSweepTimer);
          staleSweepTimer = null;
        }

        const myInfo = deviceInfoRef.current;
        const myId = myInfo.id;
        const brokerUrl = brokers[brokerIndexRef.current % brokers.length];
        setWsStatus('connecting');
        setActiveBroker(brokerUrl);

        peersMapRef.current.clear();
        peersMapRef.current.set(myId, { ...myInfo, lastSeen: Date.now() });
        syncDevicesState();

        const presenceTopic = `cw/v1/${ctx.topicId}/presence/${myId}`;
        const clientId = `cw_${myId}_${Math.random().toString(36).slice(2, 7)}`;

        const client = mqtt.connect(brokerUrl, {
          clientId,
          clean: true,
          keepalive: 25,
          connectTimeout: 6000,
          reconnectPeriod: 0, // We manage failover & backoff cleanly
          will: {
            topic: presenceTopic,
            payload: '',
            qos: 1,
            retain: true,
          },
        });
        mqttRef.current = client;

        let everConnected = false;

        connectWatchdog = window.setTimeout(() => {
          if (!disposed && !everConnected) {
            client.end(true);
          }
        }, 6500);

        client.on('connect', () => {
          if (disposed) {
            client.end(true);
            return;
          }
          everConnected = true;
          if (connectWatchdog) {
            window.clearTimeout(connectWatchdog);
            connectWatchdog = null;
          }
          attemptRef.current = 0;
          setWsStatus('connected');
          setLastSyncAt(Date.now());

          const roomWildcard = `cw/v1/${ctx.topicId}/#`;
          client.subscribe(roomWildcard, { qos: 1 }, () => {
            if (disposed || !deviceInfoRef.current) return;
            const currentSelf = {
              ...deviceInfoRef.current,
              lastSeen: Date.now(),
            };
            peersMapRef.current.set(currentSelf.id, currentSelf);
            syncDevicesState();
            void publishMqttEncrypted(
              `presence/${currentSelf.id}`,
              { device: currentSelf },
              { retain: true, qos: 1 },
            );
          });

          heartbeatTimer = window.setInterval(() => {
            if (disposed || !client.connected || !deviceInfoRef.current) return;
            const currentSelf = {
              ...deviceInfoRef.current,
              lastSeen: Date.now(),
            };
            peersMapRef.current.set(currentSelf.id, currentSelf);
            void publishMqttEncrypted(
              `presence/${currentSelf.id}`,
              { device: currentSelf },
              { retain: true, qos: 1 },
            );
            setLastSyncAt(Date.now());
          }, 20000);

          staleSweepTimer = window.setInterval(() => {
            if (disposed) return;
            const now = Date.now();
            for (const [peerId, info] of Array.from(peersMapRef.current.entries())) {
              if (peerId === myId) continue;
              if (now - info.lastSeen > 75000) {
                handlePeerDeparture(peerId);
              }
            }
          }, 15000);
        });

        client.on('message', async (topic, payloadBuf) => {
          if (disposed) return;
          const prefix = `cw/v1/${ctx.topicId}/`;
          if (!topic.startsWith(prefix)) return;
          const rest = topic.slice(prefix.length);
          const [kind, subId] = rest.split('/');
          const raw = payloadBuf.toString();

          if (kind === 'presence') {
            if (!subId || subId === myId) return;
            if (!raw) {
              handlePeerDeparture(subId);
              return;
            }
            const data = await ctx.open<{ device?: DeviceInfo; offline?: boolean }>(raw);
            if (disposed || !data) return;
            if (data.offline || !data.device) {
              handlePeerDeparture(subId);
              return;
            }

            const wasPresent = peersMapRef.current.has(subId);
            clearPendingDisconnect(subId);
            peersMapRef.current.set(subId, {
              ...data.device,
              lastSeen: Date.now(),
            });
            syncDevicesState();
            setLastSyncAt(Date.now());

            // Share recent cached alerts with newly joined peer
            if (!wasPresent && alertsRef.current.length > 0) {
              void publishMqttEncrypted(
                'alerts',
                {
                  type: 'alerts:sync',
                  senderId: myId,
                  alerts: alertsRef.current.slice(0, 12),
                },
                { qos: 1 },
              );
            }
            return;
          }

          if (!raw) return;

          if (kind === 'telemetry') {
            if (!subId || subId === myId) return;
            const data = await ctx.open<{ patch?: Partial<DeviceInfo> }>(raw);
            if (disposed || !data?.patch) return;
            const existing = peersMapRef.current.get(subId);
            if (existing) {
              peersMapRef.current.set(subId, {
                ...existing,
                ...data.patch,
                lastSeen: Date.now(),
              });
              syncDevicesState();
            }
            return;
          }

          if (kind === 'signal') {
            if (subId !== myId) return;
            const data = await ctx.open<{ fromId?: string; signal?: RtcSignalPayload }>(raw);
            if (disposed || !data?.fromId || !data?.signal || data.fromId === myId) return;
            onSignalRef.current(data.fromId, data.signal);
            return;
          }

          if (kind === 'cmd') {
            if (subId !== myId) return;
            const data = await ctx.open<{ fromId?: string; command?: RemoteCommand }>(raw);
            if (disposed || !data?.fromId || !data?.command) return;
            onRemoteCommandRef.current(data.fromId, data.command);
            return;
          }

          if (kind === 'alerts') {
            const data = await ctx.open<
              | { type: 'alert:new'; senderId?: string; alert?: MonitorAlert }
              | { type: 'alerts:sync'; senderId?: string; alerts?: MonitorAlert[] }
              | { type: 'alerts:clear'; senderId?: string }
            >(raw);
            if (disposed || !data || data.senderId === myId) return;

            if (data.type === 'alerts:clear') {
              seenAlertIdsRef.current.clear();
              setAlerts([]);
              saveCachedAlerts(normalizedRoom, []);
              return;
            }

            if (data.type === 'alerts:sync' && Array.isArray(data.alerts)) {
              for (const a of data.alerts) {
                if (a?.id) seenAlertIdsRef.current.add(a.id);
              }
              setAlerts((prev) => {
                const merged = mergeAlerts(data.alerts || [], prev);
                saveCachedAlerts(normalizedRoom, merged);
                return merged;
              });
              return;
            }

            if (data.type === 'alert:new' && data.alert?.id) {
              const alert = data.alert;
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
            }
          }
        });

        const scheduleReconnect = () => {
          if (connectWatchdog) {
            window.clearTimeout(connectWatchdog);
            connectWatchdog = null;
          }
          if (heartbeatTimer) {
            window.clearInterval(heartbeatTimer);
            heartbeatTimer = null;
          }
          if (staleSweepTimer) {
            window.clearInterval(staleSweepTimer);
            staleSweepTimer = null;
          }
          if (disposed) return;

          setWsStatus('disconnected');
          if (!everConnected && brokers.length > 1) {
            brokerIndexRef.current = (brokerIndexRef.current + 1) % brokers.length;
          }
          if (autoReconnect && !reconnectTimerRef.current) {
            const delay = !everConnected
              ? 600
              : Math.min(8000, 1000 * Math.pow(1.5, attemptRef.current));
            attemptRef.current += 1;
            reconnectTimerRef.current = window.setTimeout(() => {
              reconnectTimerRef.current = null;
              connectBroker();
            }, delay);
          }
        };

        client.on('error', () => {
          client.end(true);
        });

        client.on('close', scheduleReconnect);
      };

      connectBroker();
    };

    void startMqtt();

    const ensureMqttConnectedNow = () => {
      if (disposed) return;
      const cur = mqttRef.current;
      if (!cur || !cur.connected) {
        if (reconnectTimerRef.current) {
          window.clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
        attemptRef.current = 0;
        if (!cur?.reconnecting) {
          void startMqtt();
        }
      } else if (deviceInfoRef.current) {
        const self = { ...deviceInfoRef.current, lastSeen: Date.now() };
        void publishMqttEncrypted(
          `presence/${self.id}`,
          { device: self },
          { retain: true, qos: 1 },
        );
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        ensureMqttConnectedNow();
      }
    };

    const clearPresenceOnExit = () => {
      const client = mqttRef.current;
      const ctx = roomCtxRef.current;
      const myId = deviceInfoRef.current?.id;
      if (client && client.connected && ctx && myId) {
        client.publish(`cw/v1/${ctx.topicId}/presence/${myId}`, '', {
          qos: 0,
          retain: true,
        });
      }
    };

    window.addEventListener('online', ensureMqttConnectedNow);
    window.addEventListener('pagehide', clearPresenceOnExit);
    window.addEventListener('beforeunload', clearPresenceOnExit);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      window.removeEventListener('online', ensureMqttConnectedNow);
      window.removeEventListener('pagehide', clearPresenceOnExit);
      window.removeEventListener('beforeunload', clearPresenceOnExit);
      document.removeEventListener('visibilitychange', onVisibility);

      if (connectWatchdog) window.clearTimeout(connectWatchdog);
      if (heartbeatTimer) window.clearInterval(heartbeatTimer);
      if (staleSweepTimer) window.clearInterval(staleSweepTimer);
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      for (const t of pendingDisconnectsRef.current.values()) {
        window.clearTimeout(t);
      }
      pendingDisconnectsRef.current.clear();

      clearPresenceOnExit();
      mqttRef.current?.end(true);
      mqttRef.current = null;
      roomCtxRef.current = null;
      peersMapRef.current.clear();
    };
  }, [
    signalingMode,
    normalizedRoom,
    roomPin,
    enabled,
    autoReconnect,
    mqttBrokerUrl,
    publishMqttEncrypted,
  ]);

  // Optional Node WebSocket Mode (for v2 / offline LAN Node server)
  useEffect(() => {
    if (signalingMode !== 'ws' || !enabled || !normalizedRoom || !deviceInfoRef.current) {
      if (signalingMode === 'ws') {
        setWsStatus('disconnected');
        setDevices([]);
      }
      return;
    }

    const isGhPagesWithoutUrl =
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('github.io') &&
      !signalingUrl?.trim();
    if (isGhPagesWithoutUrl) {
      setWsStatus('disconnected');
      setDevices([]);
      return;
    }

    let disposed = false;

    const connect = () => {
      if (disposed) return;
      setWsStatus('connecting');

      const wsUrl = resolveSignalingWsUrl(signalingUrl);
      setActiveBroker(wsUrl);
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
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [signalingMode, normalizedRoom, enabled, autoReconnect, signalingUrl]);

  const updateDeviceState = useCallback(
    (patch: Partial<DeviceInfo>, lightweight = false) => {
      if (signalingMode === 'mqtt') {
        const current = deviceInfoRef.current;
        if (!current) return;
        const updated: DeviceInfo = {
          ...current,
          ...patch,
          lastSeen: Date.now(),
        };
        peersMapRef.current.set(current.id, updated);
        if (lightweight) {
          void publishMqttEncrypted(
            `telemetry/${current.id}`,
            { patch },
            { qos: 0 },
          );
        } else {
          setDevices(
            Array.from(peersMapRef.current.values()).sort(
              (a, b) => a.joinedAt - b.joinedAt,
            ),
          );
          void publishMqttEncrypted(
            `presence/${current.id}`,
            { device: updated },
            { retain: true, qos: 1 },
          );
        }
        return;
      }

      sendRawWs({
        type: lightweight ? 'device:telemetry' : 'device:update',
        patch,
      });
    },
    [publishMqttEncrypted, sendRawWs, signalingMode],
  );

  const sendSignal = useCallback(
    (targetId: string, signal: RtcSignalPayload) => {
      if (signalingMode === 'mqtt') {
        const myId = deviceInfoRef.current?.id;
        if (!myId) return;
        void publishMqttEncrypted(
          `signal/${targetId}`,
          { fromId: myId, signal },
          { qos: 1 },
        );
        return;
      }
      sendRawWs({ type: 'rtc:signal', targetId, signal });
    },
    [publishMqttEncrypted, sendRawWs, signalingMode],
  );

  const sendRemoteCommand = useCallback(
    (targetId: string, command: RemoteCommand) => {
      if (signalingMode === 'mqtt') {
        const myId = deviceInfoRef.current?.id;
        if (!myId) return;
        void publishMqttEncrypted(
          `cmd/${targetId}`,
          { fromId: myId, command },
          { qos: 1 },
        );
        return;
      }
      sendRawWs({ type: 'cmd:remote', targetId, command });
    },
    [publishMqttEncrypted, sendRawWs, signalingMode],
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

      if (signalingMode === 'mqtt') {
        const myId = deviceInfoRef.current?.id;
        void publishMqttEncrypted(
          'alerts',
          { type: 'alert:new', senderId: myId, alert },
          { qos: 1 },
        );
        return;
      }

      sendRawWs({ type: 'alert:trigger', alert });
    },
    [normalizedRoom, publishMqttEncrypted, sendRawWs, signalingMode],
  );

  const clearAlerts = useCallback(() => {
    seenAlertIdsRef.current.clear();
    setAlerts([]);
    saveCachedAlerts(normalizedRoom, []);

    if (signalingMode === 'mqtt') {
      const myId = deviceInfoRef.current?.id;
      void publishMqttEncrypted(
        'alerts',
        { type: 'alerts:clear', senderId: myId },
        { qos: 1 },
      );
      return;
    }

    sendRawWs({ type: 'alerts:clear' });
    const base = resolveApiBaseUrl(signalingUrl);
    void fetch(`${base}/api/alerts/${encodeURIComponent(normalizedRoom)}`, {
      method: 'DELETE',
    }).catch(() => {});
  }, [normalizedRoom, publishMqttEncrypted, sendRawWs, signalingMode, signalingUrl]);

  return {
    wsStatus,
    activeBroker,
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
