import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import https from 'https';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import type { DeviceInfo, MonitorAlert, RemoteCommand, RtcSignalPayload } from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface ConnectedClient {
  ws: WebSocket;
  deviceId: string | null;
  roomCode: string | null;
  isAlive: boolean;
}

interface RoomState {
  code: string;
  devices: Map<string, { info: DeviceInfo; ws: WebSocket }>;
  alerts: MonitorAlert[];
  pendingDisconnects: Map<string, NodeJS.Timeout>;
}

interface AliveWebSocket extends WebSocket {
  isAlive?: boolean;
  lastActivityAt?: number;
}

const rooms = new Map<string, RoomState>();

function getOrCreateRoom(code: string): RoomState {
  const normalized = code.trim().toUpperCase();
  let room = rooms.get(normalized);
  if (!room) {
    room = {
      code: normalized,
      devices: new Map(),
      alerts: [],
      pendingDisconnects: new Map(),
    };
    rooms.set(normalized, room);
  }
  return room;
}

function broadcastToRoom(room: RoomState, payload: unknown, excludeDeviceId?: string) {
  const raw = JSON.stringify(payload);
  for (const [id, entry] of room.devices.entries()) {
    if (excludeDeviceId && id === excludeDeviceId) continue;
    if (entry.ws.readyState === WebSocket.OPEN) {
      entry.ws.send(raw);
    }
  }
}

function sendRoomState(room: RoomState) {
  const devicesList = Array.from(room.devices.values()).map((d) => d.info);
  broadcastToRoom(room, {
    type: 'room:state',
    roomCode: room.code,
    devices: devicesList,
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (_req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    let totalDevices = 0;
    for (const room of rooms.values()) {
      totalDevices += room.devices.size;
    }
    res.json({
      ok: true,
      uptimeSeconds: Math.floor(process.uptime()),
      activeRooms: rooms.size,
      connectedDevices: totalDevices,
    });
  });

  app.get('/api/network-info', (_req, res) => {
    const interfaces = os.networkInterfaces();
    const lanAddresses: string[] = [];
    for (const iface of Object.values(interfaces)) {
      if (!iface) continue;
      for (const alias of iface) {
        if (alias.family === 'IPv4' && !alias.internal) {
          lanAddresses.push(alias.address);
        }
      }
    }
    const certPath = process.env.SSL_CERT_PATH || path.resolve(__dirname, 'certs', 'cert.pem');
    const keyPath = process.env.SSL_KEY_PATH || path.resolve(__dirname, 'certs', 'key.pem');
    const hasHttps = fs.existsSync(certPath) && fs.existsSync(keyPath);
    res.json({
      port: PORT,
      protocol: hasHttps ? 'https' : 'http',
      lanAddresses,
      appUrl: process.env.APP_URL || null,
    });
  });

  app.get('/api/alerts/:roomCode', (req, res) => {
    const code = String(req.params.roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    res.json({ roomCode: code, alerts: room ? room.alerts : [] });
  });

  app.delete('/api/alerts/:roomCode', (req, res) => {
    const code = String(req.params.roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (room) {
      room.alerts = [];
      broadcastToRoom(room, {
        type: 'room:alerts',
        roomCode: room.code,
        alerts: [],
        cleared: true,
      });
    }
    res.json({ ok: true, roomCode: code });
  });

  const certPath = process.env.SSL_CERT_PATH || path.resolve(__dirname, 'certs', 'cert.pem');
  const keyPath = process.env.SSL_KEY_PATH || path.resolve(__dirname, 'certs', 'key.pem');
  const useHttps = fs.existsSync(certPath) && fs.existsSync(keyPath);

  const server = useHttps
    ? https.createServer(
        {
          key: fs.readFileSync(keyPath),
          cert: fs.readFileSync(certPath),
        },
        app,
      )
    : http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (rawWs) => {
    const ws = rawWs as AliveWebSocket;
    ws.isAlive = true;
    ws.lastActivityAt = Date.now();

    const client: ConnectedClient = {
      ws,
      deviceId: null,
      roomCode: null,
      isAlive: true,
    };

    ws.on('pong', () => {
      ws.isAlive = true;
      ws.lastActivityAt = Date.now();
      client.isAlive = true;
    });

    ws.on('message', (data) => {
      ws.isAlive = true;
      ws.lastActivityAt = Date.now();

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }

      const type = msg.type as string;

      if (type === 'ping') {
        client.isAlive = true;
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
        return;
      }

      if (type === 'room:join') {
        const roomCode = String(msg.roomCode || '').trim().toUpperCase();
        const device = msg.device as DeviceInfo | undefined;
        if (!roomCode || !device?.id) return;

        // Leave previous room if rejoining
        if (client.roomCode && client.deviceId) {
          const prevRoom = rooms.get(client.roomCode);
          if (prevRoom) {
            prevRoom.devices.delete(client.deviceId);
            if (prevRoom.devices.size === 0 && prevRoom.alerts.length === 0) {
              rooms.delete(client.roomCode);
            } else if (prevRoom.devices.size > 0) {
              sendRoomState(prevRoom);
            }
          }
        }

        const room = getOrCreateRoom(roomCode);
        const pendingTimer = room.pendingDisconnects.get(device.id);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          room.pendingDisconnects.delete(device.id);
        }

        client.roomCode = room.code;
        client.deviceId = device.id;

        const now = Date.now();
        const storedInfo: DeviceInfo = {
          ...device,
          joinedAt: device.joinedAt || now,
          lastSeen: now,
        };
        room.devices.set(device.id, { info: storedInfo, ws });

        // Send existing alert history to the newly joined client
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'room:alerts',
              roomCode: room.code,
              alerts: room.alerts,
            }),
          );
        }

        sendRoomState(room);
        return;
      }

      if (!client.roomCode || !client.deviceId) return;
      const room = rooms.get(client.roomCode);
      if (!room) return;

      if (type === 'device:update') {
        const patch = msg.patch as Partial<DeviceInfo> | undefined;
        const entry = room.devices.get(client.deviceId);
        if (!entry || !patch) return;
        entry.info = {
          ...entry.info,
          ...patch,
          id: client.deviceId,
          lastSeen: Date.now(),
        };
        sendRoomState(room);
        return;
      }

      if (type === 'device:telemetry') {
        const patch = msg.patch as Partial<DeviceInfo> | undefined;
        const entry = room.devices.get(client.deviceId);
        if (!entry || !patch) return;
        entry.info = {
          ...entry.info,
          ...patch,
          id: client.deviceId,
          lastSeen: Date.now(),
        };
        broadcastToRoom(
          room,
          {
            type: 'device:telemetry',
            deviceId: client.deviceId,
            patch: {
              ...patch,
              lastSeen: entry.info.lastSeen,
            },
          },
          client.deviceId,
        );
        return;
      }

      if (type === 'rtc:signal') {
        const targetId = String(msg.targetId || '');
        const signal = msg.signal as RtcSignalPayload | undefined;
        if (!targetId || !signal) return;
        const target = room.devices.get(targetId);
        if (target && target.ws.readyState === WebSocket.OPEN) {
          target.ws.send(
            JSON.stringify({
              type: 'rtc:signal',
              fromId: client.deviceId,
              signal,
            }),
          );
        }
        return;
      }

      if (type === 'cmd:remote') {
        const targetId = String(msg.targetId || '');
        const command = msg.command as RemoteCommand | undefined;
        if (!targetId || !command) return;
        const target = room.devices.get(targetId);
        if (target && target.ws.readyState === WebSocket.OPEN) {
          target.ws.send(
            JSON.stringify({
              type: 'cmd:remote',
              fromId: client.deviceId,
              command,
            }),
          );
        }
        return;
      }

      if (type === 'alert:trigger') {
        const alert = msg.alert as MonitorAlert | undefined;
        if (!alert?.id) return;
        // Idempotent duplicate check
        if (room.alerts.some((a) => a.id === alert.id)) return;
        room.alerts.unshift(alert);
        if (room.alerts.length > 60) {
          room.alerts.length = 60;
        }
        broadcastToRoom(room, {
          type: 'alert:new',
          alert,
        });
        return;
      }

      if (type === 'alerts:clear') {
        room.alerts = [];
        broadcastToRoom(room, {
          type: 'room:alerts',
          roomCode: room.code,
          alerts: [],
          cleared: true,
        });
        return;
      }
    });

    ws.on('close', () => {
      if (client.roomCode && client.deviceId) {
        const room = rooms.get(client.roomCode);
        if (room) {
          const currentEntry = room.devices.get(client.deviceId);
          // Only remove if this exact WebSocket is still the active socket for this deviceId
          if (!currentEntry || currentEntry.ws !== ws) {
            return;
          }
          const leavingInfo = currentEntry.info;
          room.devices.delete(client.deviceId);

          if (leavingInfo.role === 'camera') {
            const devId = client.deviceId;
            const prevTimer = room.pendingDisconnects.get(devId);
            if (prevTimer) clearTimeout(prevTimer);

            const timer = setTimeout(() => {
              room.pendingDisconnects.delete(devId);
              // Only alert if camera has not reconnected within 12 seconds
              if (!room.devices.has(devId)) {
                const disconnectAlert: MonitorAlert = {
                  id: `conn-${devId}-${Date.now()}`,
                  cameraId: devId,
                  cameraName: leavingInfo.name,
                  type: 'connection',
                  severity: 'warning',
                  message: `${leavingInfo.name} disconnected from the nursery room.`,
                  timestamp: Date.now(),
                };
                room.alerts.unshift(disconnectAlert);
                if (room.alerts.length > 60) room.alerts.length = 60;
                broadcastToRoom(room, { type: 'alert:new', alert: disconnectAlert });
              }
            }, 12000);
            room.pendingDisconnects.set(devId, timer);
          }

          if (room.devices.size === 0 && room.alerts.length === 0 && room.pendingDisconnects.size === 0) {
            rooms.delete(client.roomCode);
          } else if (room.devices.size > 0) {
            sendRoomState(room);
          }
        }
      }
    });
  });

  // WebSocket liveness watchdog (checks both RFC6455 pong and JSON message activity)
  const interval = setInterval(() => {
    const now = Date.now();
    for (const rawWs of wss.clients) {
      const ext = rawWs as AliveWebSocket;
      const silentMs = now - (ext.lastActivityAt || now);
      if (ext.isAlive === false && silentMs > 60000) {
        ext.terminate();
        continue;
      }
      ext.isAlive = false;
      if (ext.readyState === WebSocket.OPEN) {
        ext.ping();
      }
    }
  }, 35000);

  wss.on('close', () => clearInterval(interval));

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    const proto = useHttps ? 'https' : 'http';
    console.log(`CribWatch server listening on ${proto}://localhost:${PORT}`);
    const interfaces = os.networkInterfaces();
    for (const iface of Object.values(interfaces)) {
      if (!iface) continue;
      for (const alias of iface) {
        if (alias.family === 'IPv4' && !alias.internal) {
          console.log(`  LAN URL: ${proto}://${alias.address}:${PORT}`);
        }
      }
    }
  });
}

startServer();
