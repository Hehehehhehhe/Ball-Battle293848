import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  type ArenaId,
  type CharId,
  type ChatMessage,
  type GameMode,
  type MatchPhase,
  type RoomRole,
  type RoomStatePayload,
  type RoomSummary,
  isValidArena,
  isValidChar,
  isValidMode,
  sanitizeName,
  sanitizeRoomCode,
} from './shared/protocol.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_FRAME_BYTES = 260_000;
const MAX_CLIENT_BUFFER = 512_000;
const MAX_CHAT_HISTORY = 30;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface ClientMeta {
  id: string;
  ws: WebSocket;
  name: string;
  roomCode: string | null;
  role: RoomRole | null;
  isAlive: boolean;
  lastChatAt: number;
}

interface Room {
  code: string;
  name: string;
  hostId: string | null;
  guestId: string | null;
  leftChar: CharId;
  rightChar: CharId;
  guestReady: boolean;
  arena: ArenaId;
  mode: GameMode;
  phase: MatchPhase;
  score: { left: number; right: number };
  lastRoundId: string | null;
  lastHud: unknown | null;
  members: Map<string, ClientMeta>;
  recentChat: ChatMessage[];
  createdAt: number;
}

const clients = new Map<string, ClientMeta>();
const rooms = new Map<string, Room>();

function randomId(bytes = 6): string {
  return crypto.randomBytes(bytes).toString('hex');
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return randomId(3).toUpperCase().slice(0, 6);
}

function getLanUrls(): string[] {
  const urls: string[] = [];
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    if (!list) continue;
    for (const info of list) {
      if (
        info.family === 'IPv4' &&
        !info.internal &&
        !info.address.startsWith('169.254.')
      ) {
        urls.push(`http://${info.address}:${PORT}`);
      }
    }
  }
  return urls;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function roomSummary(room: Room): RoomSummary {
  const host = room.hostId ? room.members.get(room.hostId) : null;
  const guest = room.guestId ? room.members.get(room.guestId) : null;
  let spectatorCount = 0;
  for (const m of room.members.values()) {
    if (m.role === 'spectator') spectatorCount++;
  }
  return {
    code: room.code,
    name: room.name,
    hostName: host ? host.name : 'Host',
    guestName: guest ? guest.name : null,
    leftChar: room.leftChar,
    rightChar: room.rightChar,
    arena: room.arena,
    mode: room.mode,
    phase: room.phase,
    playerCount: (host ? 1 : 0) + (guest ? 1 : 0),
    spectatorCount,
    score: { left: room.score.left, right: room.score.right },
    createdAt: room.createdAt,
  };
}

function roomState(room: Room): RoomStatePayload {
  const spectators: Array<{ id: string; name: string }> = [];
  for (const m of room.members.values()) {
    if (m.role === 'spectator') spectators.push({ id: m.id, name: m.name });
  }
  return {
    ...roomSummary(room),
    hostId: room.hostId,
    guestId: room.guestId,
    guestReady: room.guestReady,
    spectators,
    recentChat: room.recentChat.slice(-MAX_CHAT_HISTORY),
  };
}

function broadcastRoomList(): void {
  const list = Array.from(rooms.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(roomSummary);
  const encoded = JSON.stringify({ type: 'rooms:list', rooms: list });
  for (const client of clients.values()) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(encoded);
    }
  }
}

function broadcastToRoom(
  room: Room,
  payload: Record<string, unknown>,
  excludeId?: string,
): void {
  const encoded = JSON.stringify(payload);
  for (const member of room.members.values()) {
    if (excludeId && member.id === excludeId) continue;
    if (member.ws.readyState === WebSocket.OPEN) {
      member.ws.send(encoded);
    }
  }
}

function pushRoomState(room: Room): void {
  broadcastToRoom(room, { type: 'room:state', room: roomState(room) });
  broadcastRoomList();
}

function pushSystemChat(room: Room, text: string): void {
  const msg: ChatMessage = {
    id: randomId(4),
    senderName: 'Arena',
    senderRole: 'host',
    text,
    ts: Date.now(),
  };
  room.recentChat.push(msg);
  if (room.recentChat.length > MAX_CHAT_HISTORY) {
    room.recentChat.shift();
  }
  broadcastToRoom(room, { type: 'chat:msg', message: msg });
}

function leaveCurrentRoom(client: ClientMeta, notifyLeave = true): void {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  const prevRole = client.role;
  client.roomCode = null;
  client.role = null;

  if (!room) return;
  room.members.delete(client.id);

  if (room.members.size === 0) {
    rooms.delete(room.code);
    broadcastRoomList();
    return;
  }

  if (prevRole === 'host') {
    room.hostId = null;
    if (room.guestId) {
      const promoted = room.members.get(room.guestId);
      if (promoted) {
        room.hostId = promoted.id;
        room.guestId = null;
        promoted.role = 'host';
        room.leftChar = room.rightChar;
        room.guestReady = false;
        room.phase = 'idle';
        room.lastHud = null;
        sendJson(promoted.ws, {
          type: 'room:promoted',
          role: 'host',
          room: roomState(room),
        });
        pushSystemChat(room, `${promoted.name} is now the Host`);
      }
    } else {
      // Promote first spectator if no guest remains
      const next = room.members.values().next().value as ClientMeta | undefined;
      if (next) {
        room.hostId = next.id;
        next.role = 'host';
        room.guestReady = false;
        room.phase = 'idle';
        room.lastHud = null;
        sendJson(next.ws, {
          type: 'room:promoted',
          role: 'host',
          room: roomState(room),
        });
        pushSystemChat(room, `${next.name} is now the Host`);
      }
    }
  } else if (prevRole === 'guest') {
    room.guestId = null;
    room.guestReady = false;
    if (notifyLeave) {
      pushSystemChat(room, `${client.name} left the match`);
    }
  } else if (notifyLeave) {
    pushSystemChat(room, `${client.name} stopped spectating`);
  }

  pushRoomState(room);
}

function handleCreateRoom(
  client: ClientMeta,
  msg: Record<string, unknown>,
): void {
  leaveCurrentRoom(client, false);
  const name = sanitizeName(msg.playerName, client.name);
  client.name = name;

  const requestedCode = sanitizeRoomCode(msg.code);
  const code =
    requestedCode.length >= 3 && !rooms.has(requestedCode)
      ? requestedCode
      : generateRoomCode();

  const roomName = sanitizeName(msg.roomName, `${name}'s Arena`);
  const leftChar: CharId = isValidChar(msg.leftChar) ? msg.leftChar : 'shannon';
  const arena: ArenaId = isValidArena(msg.arena) ? msg.arena : 'none';
  const mode: GameMode = isValidMode(msg.mode) ? msg.mode : 'classic';

  const room: Room = {
    code,
    name: roomName,
    hostId: client.id,
    guestId: null,
    leftChar,
    rightChar: 'kimber',
    guestReady: false,
    arena,
    mode,
    phase: 'idle',
    score: { left: 0, right: 0 },
    lastRoundId: null,
    lastHud: null,
    members: new Map([[client.id, client]]),
    recentChat: [],
    createdAt: Date.now(),
  };

  rooms.set(code, room);
  client.roomCode = code;
  client.role = 'host';

  sendJson(client.ws, {
    type: 'room:joined',
    clientId: client.id,
    role: 'host',
    room: roomState(room),
  });
  pushSystemChat(room, `${name} opened room ${code}`);
  broadcastRoomList();
}

function handleJoinRoom(
  client: ClientMeta,
  msg: Record<string, unknown>,
): void {
  const code = sanitizeRoomCode(msg.code);
  if (code.length < 3) {
    sendJson(client.ws, {
      type: 'room:error',
      error: 'Enter a valid room code (3+ letters or numbers).',
    });
    return;
  }

  const room = rooms.get(code);
  if (!room) {
    sendJson(client.ws, {
      type: 'room:error',
      error: `Room ${code} was not found. Ask the host to create it or pick an open room.`,
    });
    return;
  }

  if (client.roomCode === code && client.role) {
    sendJson(client.ws, {
      type: 'room:joined',
      clientId: client.id,
      role: client.role,
      room: roomState(room),
    });
    if (room.lastHud) {
      sendJson(client.ws, { type: 'game:hud', hud: room.lastHud });
    }
    return;
  }

  leaveCurrentRoom(client, false);
  client.name = sanitizeName(msg.playerName, client.name);

  let role: RoomRole;
  const preferSpectate = msg.spectate === true;
  if (!preferSpectate && !room.guestId) {
    role = 'guest';
    room.guestId = client.id;
    room.guestReady = false;
    if (isValidChar(msg.char)) {
      room.rightChar = msg.char;
    }
  } else {
    role = 'spectator';
  }

  client.roomCode = code;
  client.role = role;
  room.members.set(client.id, client);

  sendJson(client.ws, {
    type: 'room:joined',
    clientId: client.id,
    role,
    room: roomState(room),
  });
  if (room.lastHud) {
    sendJson(client.ws, { type: 'game:hud', hud: room.lastHud });
  }

  pushSystemChat(
    room,
    role === 'guest'
      ? `${client.name} joined as Fighter 2`
      : `${client.name} is spectating`,
  );
  pushRoomState(room);
}

function handleJsonMessage(client: ClientMeta, raw: string): void {
  let msg: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    msg = parsed as Record<string, unknown>;
  } catch {
    return;
  }

  const type = msg.type;
  if (typeof type !== 'string') return;

  if (type === 'ping') {
    sendJson(client.ws, { type: 'pong', t: msg.t });
    return;
  }

  if (type === 'rooms:request') {
    const list = Array.from(rooms.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(roomSummary);
    sendJson(client.ws, { type: 'rooms:list', rooms: list });
    return;
  }

  if (type === 'room:create') {
    handleCreateRoom(client, msg);
    return;
  }

  if (type === 'room:join') {
    handleJoinRoom(client, msg);
    return;
  }

  if (type === 'room:leave') {
    leaveCurrentRoom(client, true);
    sendJson(client.ws, { type: 'room:left' });
    return;
  }

  if (type === 'player:rename') {
    client.name = sanitizeName(msg.name, client.name);
    if (client.roomCode) {
      const room = rooms.get(client.roomCode);
      if (room) pushRoomState(room);
    }
    return;
  }

  const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
  if (!room || !client.role) return;

  switch (type) {
    case 'player:pick': {
      if (!isValidChar(msg.char)) return;
      if (client.role === 'host') {
        if (room.leftChar === msg.char) return;
        room.leftChar = msg.char;
        pushRoomState(room);
        broadcastToRoom(room, {
          type: 'game:pick',
          slot: 'left',
          char: msg.char,
        });
      } else if (client.role === 'guest') {
        if (room.rightChar === msg.char) return;
        room.rightChar = msg.char;
        pushRoomState(room);
        broadcastToRoom(room, {
          type: 'game:pick',
          slot: 'right',
          char: msg.char,
        });
      }
      break;
    }

    case 'player:ready': {
      if (client.role !== 'guest') return;
      room.guestReady = Boolean(msg.ready);
      pushRoomState(room);
      break;
    }

    case 'host:arena': {
      if (client.role !== 'host' || !isValidArena(msg.arena)) return;
      room.arena = msg.arena;
      pushRoomState(room);
      break;
    }

    case 'host:mode': {
      if (client.role !== 'host' || !isValidMode(msg.mode)) return;
      room.mode = msg.mode;
      pushRoomState(room);
      break;
    }

    case 'host:phase': {
      if (client.role !== 'host') return;
      const validPhases: MatchPhase[] = [
        'idle',
        'aiming',
        'spinning',
        'running',
        'paused',
        'ended',
        'podium',
      ];
      if (typeof msg.phase === 'string' && validPhases.includes(msg.phase as MatchPhase)) {
        const prev = room.phase;
        room.phase = msg.phase as MatchPhase;
        if ((room.phase === 'running' || room.phase === 'aiming') && prev !== 'paused') {
          room.guestReady = false;
        }
        pushRoomState(room);
      }
      break;
    }

    case 'game:hud': {
      if (client.role !== 'host' || !msg.hud || typeof msg.hud !== 'object') return;
      room.lastHud = msg.hud;
      const hudPhase = (msg.hud as { ph?: unknown }).ph;
      const validPhases: MatchPhase[] = [
        'idle',
        'aiming',
        'spinning',
        'running',
        'paused',
        'ended',
        'podium',
      ];
      if (typeof hudPhase === 'string' && validPhases.includes(hudPhase as MatchPhase) && hudPhase !== room.phase) {
        room.phase = hudPhase as MatchPhase;
        broadcastRoomList();
      }
      broadcastToRoom(room, { type: 'game:hud', hud: msg.hud }, client.id);
      break;
    }

    case 'game:log': {
      if (client.role !== 'host' || !msg.log || typeof msg.log !== 'object') return;
      broadcastToRoom(room, { type: 'game:log', log: msg.log }, client.id);
      break;
    }

    case 'game:sfx': {
      if (client.role !== 'host' || typeof msg.kind !== 'string') return;
      broadcastToRoom(
        room,
        { type: 'game:sfx', kind: msg.kind.slice(0, 24) },
        client.id,
      );
      break;
    }

    case 'game:score': {
      if (client.role !== 'host') return;
      const roundId = typeof msg.roundId === 'string' ? msg.roundId : '';
      const winnerSlot = msg.winnerSlot;
      if (!roundId || roundId === room.lastRoundId) return;
      if (winnerSlot === 'left' || winnerSlot === 'right') {
        room.lastRoundId = roundId;
        room.score[winnerSlot] += 1;
        pushRoomState(room);
      }
      break;
    }

    case 'game:score:reset': {
      if (client.role !== 'host') return;
      room.score = { left: 0, right: 0 };
      room.lastRoundId = null;
      pushRoomState(room);
      break;
    }

    case 'game:cham:start': {
      if (client.role !== 'host') return;
      if (room.guestId) {
        const guest = room.members.get(room.guestId);
        if (guest) {
          sendJson(guest.ws, {
            type: 'game:cham:start',
            abilities: Array.isArray(msg.abilities) ? msg.abilities.slice(0, 10) : [],
          });
        }
      }
      break;
    }

    case 'game:cham:pick': {
      if (client.role !== 'guest') return;
      const idx = typeof msg.index === 'number' ? Math.floor(msg.index) : -1;
      if (idx < 0 || idx > 20) return;
      if (room.hostId) {
        const host = room.members.get(room.hostId);
        if (host) {
          sendJson(host.ws, { type: 'game:cham:pick', index: idx });
        }
      }
      break;
    }

    case 'game:aim': {
      if (client.role !== 'host' && client.role !== 'guest') return;
      const slot = client.role === 'host' ? 'left' : 'right';
      const hasAngle = typeof msg.angle === 'number' && Number.isFinite(msg.angle);
      const angle = hasAngle ? Math.max(-10, Math.min(10, msg.angle as number)) : null;
      const locked = Boolean(msg.locked);
      broadcastToRoom(
        room,
        { type: 'game:aim', slot, angle, locked },
        client.id,
      );
      break;
    }

    case 'game:rematch:request': {
      if (client.role !== 'guest') return;
      room.guestReady = true;
      pushSystemChat(room, `${client.name} wants a rematch!`);
      pushRoomState(room);
      if (room.hostId) {
        const host = room.members.get(room.hostId);
        if (host) {
          sendJson(host.ws, { type: 'game:rematch:request', name: client.name });
        }
      }
      break;
    }

    case 'chat:send': {
      const now = Date.now();
      if (now - client.lastChatAt < 350) return;
      if (typeof msg.text !== 'string') return;
      const text = msg.text.trim().slice(0, 120);
      if (!text) return;
      client.lastChatAt = now;
      const chat: ChatMessage = {
        id: randomId(4),
        senderName: client.name,
        senderRole: client.role,
        text,
        ts: now,
      };
      room.recentChat.push(chat);
      if (room.recentChat.length > MAX_CHAT_HISTORY) {
        room.recentChat.shift();
      }
      broadcastToRoom(room, { type: 'chat:msg', message: chat });
      break;
    }

    default:
      break;
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      rooms: rooms.size,
      clients: clients.size,
    });
  });

  app.get('/api/server-info', (_req, res) => {
    res.json({
      lanUrls: getLanUrls(),
      port: PORT,
    });
  });

  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(roomSummary);
    res.json({ rooms: list });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: MAX_FRAME_BYTES });

  wss.on('connection', (ws) => {
    const id = randomId(6);
    const client: ClientMeta = {
      id,
      ws,
      name: `Player-${id.slice(0, 3).toUpperCase()}`,
      roomCode: null,
      role: null,
      isAlive: true,
      lastChatAt: 0,
    };
    clients.set(id, client);

    sendJson(ws, {
      type: 'connected',
      clientId: id,
      rooms: Array.from(rooms.values())
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(roomSummary),
    });

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        // Fast zero-copy binary arena frame relay from host to guest/spectators
        if (!client.roomCode || client.role !== 'host') return;
        const room = rooms.get(client.roomCode);
        if (!room) return;
        const buf = Buffer.isBuffer(data)
          ? data
          : Buffer.from(data as ArrayBuffer);
        if (buf.byteLength === 0 || buf.byteLength > MAX_FRAME_BYTES) return;
        for (const member of room.members.values()) {
          if (member.id === client.id) continue;
          if (
            member.ws.readyState === WebSocket.OPEN &&
            member.ws.bufferedAmount < MAX_CLIENT_BUFFER
          ) {
            member.ws.send(buf, { binary: true });
          }
        }
        return;
      }

      handleJsonMessage(client, data.toString());
    });

    ws.on('close', () => {
      leaveCurrentRoom(client, true);
      clients.delete(id);
    });

    ws.on('error', () => {
      leaveCurrentRoom(client, true);
      clients.delete(id);
    });
  });

  // Heartbeat to clean up dropped mobile/LAN connections
  const heartbeat = setInterval(() => {
    for (const client of clients.values()) {
      if (!client.isAlive) {
        leaveCurrentRoom(client, true);
        clients.delete(client.id);
        client.ws.terminate();
        continue;
      }
      client.isAlive = false;
      try {
        client.ws.ping();
      } catch {
        // ignore ping failure
      }
    }
  }, 20_000);

  wss.on('close', () => clearInterval(heartbeat));

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ball Battle Arena Online running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
