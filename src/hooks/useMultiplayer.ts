import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type ArenaId,
  type CharId,
  type ChatMessage,
  type GameMode,
  type RoomRole,
  type RoomStatePayload,
  type RoomSummary,
  sanitizeRoomCode,
} from '../../shared/protocol';

const NAME_STORAGE_KEY = 'bba_player_name';

function getInitialName(): string {
  try {
    const saved = localStorage.getItem(NAME_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim().slice(0, 20);
  } catch {
    // ignore storage error
  }
  return `Player-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

export function useMultiplayer(iframeRef: React.RefObject<HTMLIFrameElement | null>) {
  const [connected, setConnected] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [playerName, setPlayerNameState] = useState<string>(getInitialName);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [room, setRoom] = useState<RoomStatePayload | null>(null);
  const [role, setRole] = useState<RoomRole | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [unreadChat, setUnreadChat] = useState(0);
  const [rematchNotice, setRematchNotice] = useState<string | null>(null);
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [iframeReady, setIframeReady] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const roleRef = useRef<RoomRole | null>(null);
  const roomRef = useRef<RoomStatePayload | null>(null);
  const nameRef = useRef<string>(playerName);
  const chatOpenRef = useRef(false);
  const autoJoinedRef = useRef(false);

  roleRef.current = role;
  roomRef.current = room;
  nameRef.current = playerName;

  const setChatOpenFlag = useCallback((open: boolean) => {
    chatOpenRef.current = open;
    if (open) setUnreadChat(0);
  }, []);

  const postToGame = useCallback(
    (payload: Record<string, unknown>, transfer?: Transferable[]) => {
      const win = iframeRef.current?.contentWindow;
      if (win) {
        win.postMessage(payload, '*', transfer || []);
      }
    },
    [iframeRef],
  );

  const sendJson = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const setPlayerName = useCallback(
    (next: string) => {
      const trimmed = next.slice(0, 20);
      setPlayerNameState(trimmed);
      try {
        localStorage.setItem(NAME_STORAGE_KEY, trimmed);
      } catch {
        // ignore storage error
      }
      if (trimmed.trim()) {
        sendJson({ type: 'player:rename', name: trimmed.trim() });
      }
    },
    [sendJson],
  );

  // Fetch LAN addresses for local Wi-Fi hint
  useEffect(() => {
    fetch('/api/server-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.lanUrls)) {
          setLanUrls(data.lanUrls.filter((u: unknown) => typeof u === 'string'));
        }
      })
      .catch(() => {
        // ignore optional LAN info error
      });
  }, []);

  // Sync role into iframe whenever role or iframe readiness changes
  useEffect(() => {
    if (!iframeReady) return;
    postToGame({ type: 'BBA_ROLE', role, room: roomRef.current });
  }, [iframeReady, role, postToGame]);

  // Listen to iframe game events and forward to WebSocket server
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.source !== iframeRef.current?.contentWindow) return;
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;

      switch (msg.type) {
        case 'BBA_READY':
          setIframeReady(true);
          break;
        case 'BBA_FRAME': {
          const ws = wsRef.current;
          if (
            roleRef.current === 'host' &&
            ws &&
            ws.readyState === WebSocket.OPEN &&
            ws.bufferedAmount < 400_000 &&
            msg.buffer instanceof ArrayBuffer
          ) {
            ws.send(msg.buffer);
          }
          break;
        }
        case 'BBA_HUD':
          if (roleRef.current === 'host') {
            sendJson({ type: 'game:hud', hud: msg.hud });
          }
          break;
        case 'BBA_LOG':
          if (roleRef.current === 'host') {
            sendJson({ type: 'game:log', log: msg.log });
          }
          break;
        case 'BBA_SFX':
          if (roleRef.current === 'host') {
            sendJson({ type: 'game:sfx', kind: msg.kind });
          }
          break;
        case 'BBA_PICK':
          if (roleRef.current === 'host' || roleRef.current === 'guest') {
            sendJson({ type: 'player:pick', char: msg.char as CharId });
          }
          break;
        case 'BBA_ARENA':
          if (roleRef.current === 'host') {
            sendJson({ type: 'host:arena', arena: msg.arena as ArenaId });
          }
          break;
        case 'BBA_MODE':
          if (roleRef.current === 'host') {
            sendJson({ type: 'host:mode', mode: msg.mode as GameMode });
          }
          break;
        case 'BBA_PHASE':
          if (roleRef.current === 'host') {
            sendJson({ type: 'host:phase', phase: msg.phase });
            if (msg.phase === 'idle') {
              sendJson({ type: 'game:log', log: { clear: true } });
            }
          }
          break;
        case 'BBA_SCORE':
          if (roleRef.current === 'host') {
            sendJson({
              type: 'game:score',
              roundId: msg.roundId,
              winnerSlot: msg.winnerSlot,
            });
          }
          break;
        case 'BBA_CHAM_START':
          if (roleRef.current === 'host') {
            sendJson({ type: 'game:cham:start', abilities: msg.abilities });
          }
          break;
        case 'BBA_CHAM_PICK':
          if (roleRef.current === 'guest') {
            sendJson({ type: 'game:cham:pick', index: msg.index });
          }
          break;
        case 'BBA_AIM':
          if (roleRef.current === 'host' || roleRef.current === 'guest') {
            sendJson({
              type: 'game:aim',
              angle: typeof msg.angle === 'number' && Number.isFinite(msg.angle) ? msg.angle : null,
              locked: Boolean(msg.locked),
            });
          }
          break;
        case 'BBA_REMATCH_REQUEST':
          if (roleRef.current === 'guest') {
            sendJson({ type: 'game:rematch:request' });
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [iframeRef, sendJson]);

  // Connect WebSocket with automatic reconnection
  useEffect(() => {
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        reconnectAttemptRef.current = 0;
        setConnected(true);
        setError(null);
        sendJson({ type: 'player:rename', name: nameRef.current });
        sendJson({ type: 'rooms:request' });

        // Re-join room from URL parameter if present on initial load
        if (!autoJoinedRef.current) {
          const params = new URLSearchParams(window.location.search);
          const urlRoom = sanitizeRoomCode(params.get('room'));
          if (urlRoom.length >= 3) {
            autoJoinedRef.current = true;
            sendJson({
              type: 'room:join',
              code: urlRoom,
              playerName: nameRef.current,
            });
          }
        } else if (roomRef.current?.code) {
          // Re-join active room after brief reconnect
          sendJson({
            type: 'room:join',
            code: roomRef.current.code,
            playerName: nameRef.current,
          });
        }
      };

      ws.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) {
          if (roleRef.current === 'guest' || roleRef.current === 'spectator') {
            postToGame({ type: 'BBA_FRAME', buffer: event.data }, [event.data]);
          }
          return;
        }

        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        switch (msg.type) {
          case 'pong':
            if (typeof msg.t === 'number') {
              setPingMs(Math.max(1, Math.round(performance.now() - msg.t)));
            }
            break;
          case 'connected':
            if (Array.isArray(msg.rooms)) {
              setRooms(msg.rooms as RoomSummary[]);
            }
            break;
          case 'rooms:list':
            if (Array.isArray(msg.rooms)) {
              setRooms(msg.rooms as RoomSummary[]);
            }
            break;
          case 'room:joined': {
            const joinedRoom = msg.room as RoomStatePayload;
            const joinedRole = msg.role as RoomRole;
            setRoom(joinedRoom);
            setRole(joinedRole);
            setChatMessages(joinedRoom.recentChat || []);
            setUnreadChat(0);
            setError(null);
            setRematchNotice(null);
            const url = new URL(window.location.href);
            url.searchParams.set('room', joinedRoom.code);
            window.history.replaceState({}, '', url.toString());
            postToGame({ type: 'BBA_ROLE', role: joinedRole, room: joinedRoom });
            break;
          }
          case 'room:promoted': {
            const promotedRoom = msg.room as RoomStatePayload;
            setRoom(promotedRoom);
            setRole('host');
            setError(null);
            postToGame({ type: 'BBA_ROLE', role: 'host', room: promotedRoom });
            break;
          }
          case 'room:state': {
            const updated = msg.room as RoomStatePayload;
            setRoom(updated);
            postToGame({ type: 'BBA_ROOM_STATE', room: updated });
            break;
          }
          case 'room:left': {
            setRoom(null);
            setRole(null);
            setChatMessages([]);
            setUnreadChat(0);
            setRematchNotice(null);
            const url = new URL(window.location.href);
            url.searchParams.delete('room');
            window.history.replaceState({}, '', url.toString());
            postToGame({ type: 'BBA_ROLE', role: null, room: null });
            break;
          }
          case 'room:error':
            if (typeof msg.error === 'string') {
              setError(msg.error);
            }
            break;
          case 'game:pick':
            postToGame({
              type: 'BBA_PICK',
              slot: msg.slot,
              char: msg.char,
            });
            break;
          case 'game:hud':
            postToGame({ type: 'BBA_HUD', hud: msg.hud });
            break;
          case 'game:log': {
            const log = msg.log as { clear?: boolean } | undefined;
            if (log?.clear) {
              postToGame({ type: 'BBA_CLEAR_LOGS' });
            } else {
              postToGame({ type: 'BBA_LOG', log: msg.log });
            }
            break;
          }
          case 'game:sfx':
            postToGame({ type: 'BBA_SFX', kind: msg.kind });
            break;
          case 'game:cham:start':
            postToGame({ type: 'BBA_CHAM_START', abilities: msg.abilities });
            break;
          case 'game:cham:pick':
            postToGame({ type: 'BBA_CHAM_PICK', index: msg.index });
            break;
          case 'game:aim':
            postToGame({
              type: 'BBA_AIM',
              slot: msg.slot,
              angle: msg.angle,
              locked: msg.locked,
            });
            break;
          case 'game:rematch:request':
            if (typeof msg.name === 'string') {
              setRematchNotice(`${msg.name} wants a rematch!`);
            }
            break;
          case 'chat:msg': {
            const chat = msg.message as ChatMessage;
            setChatMessages((prev) => [...prev.slice(-29), chat]);
            if (!chatOpenRef.current) {
              setUnreadChat((c) => c + 1);
            }
            break;
          }
          default:
            break;
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setConnected(false);
        setPingMs(null);
        const delay = Math.min(5000, 800 * Math.pow(1.5, reconnectAttemptRef.current));
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    const pingInterval = window.setInterval(() => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping', t: performance.now() }));
      }
    }, 4000);

    return () => {
      disposed = true;
      window.clearInterval(pingInterval);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [postToGame, sendJson]);

  const createRoom = useCallback(
    (code?: string, roomName?: string) => {
      setError(null);
      autoJoinedRef.current = true;
      sendJson({
        type: 'room:create',
        code: sanitizeRoomCode(code),
        roomName: roomName?.trim() || `${nameRef.current.trim() || 'Player'}'s Arena`,
        playerName: nameRef.current.trim() || 'Host',
      });
    },
    [sendJson],
  );

  const joinRoom = useCallback(
    (code: string, spectate = false) => {
      setError(null);
      autoJoinedRef.current = true;
      sendJson({
        type: 'room:join',
        code: sanitizeRoomCode(code),
        playerName: nameRef.current.trim() || 'Player',
        spectate,
      });
    },
    [sendJson],
  );

  const leaveRoom = useCallback(() => {
    setError(null);
    sendJson({ type: 'room:leave' });
  }, [sendJson]);

  const toggleReady = useCallback(() => {
    if (!roomRef.current || roleRef.current !== 'guest') return;
    sendJson({ type: 'player:ready', ready: !roomRef.current.guestReady });
  }, [sendJson]);

  const sendChat = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      sendJson({ type: 'chat:send', text: clean });
    },
    [sendJson],
  );

  const hostCommand = useCallback(
    (cmd: 'start' | 'stop' | 'reset' | 'rematch') => {
      if (roleRef.current !== 'host') return;
      if (cmd === 'start' || cmd === 'rematch') setRematchNotice(null);
      postToGame({ type: 'BBA_CMD', cmd });
    },
    [postToGame],
  );

  const resetScore = useCallback(() => {
    if (roleRef.current !== 'host') return;
    sendJson({ type: 'game:score:reset' });
  }, [sendJson]);

  const refreshRooms = useCallback(() => {
    sendJson({ type: 'rooms:request' });
  }, [sendJson]);

  const clearError = useCallback(() => setError(null), []);
  const clearRematchNotice = useCallback(() => setRematchNotice(null), []);

  return {
    connected,
    pingMs,
    playerName,
    setPlayerName,
    rooms,
    room,
    role,
    error,
    clearError,
    chatMessages,
    unreadChat,
    setChatOpenFlag,
    rematchNotice,
    clearRematchNotice,
    lanUrls,
    createRoom,
    joinRoom,
    leaveRoom,
    toggleReady,
    sendChat,
    hostCommand,
    resetScore,
    refreshRooms,
  };
}
