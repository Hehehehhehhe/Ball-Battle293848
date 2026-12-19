import React, { useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  Plus,
  RefreshCw,
  Swords,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import {
  ARENA_NAMES,
  CHAR_NAMES,
  type RoomSummary,
  sanitizeRoomCode,
} from '../../shared/protocol';

interface LobbyModalProps {
  open: boolean;
  onClose: () => void;
  connected: boolean;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  rooms: RoomSummary[];
  lanUrls: string[];
  error: string | null;
  onClearError: () => void;
  onCreateRoom: (code?: string, roomName?: string) => void;
  onJoinRoom: (code: string, spectate?: boolean) => void;
  onRefreshRooms: () => void;
}

function phaseLabel(phase: RoomSummary['phase']): string {
  switch (phase) {
    case 'aiming':
      return 'Aiming';
    case 'running':
      return 'In Match';
    case 'spinning':
      return 'Card Draw';
    case 'paused':
      return 'Paused';
    case 'ended':
      return 'Finished';
    case 'podium':
      return 'Podium';
    default:
      return 'Waiting';
  }
}

export const LobbyModal: React.FC<LobbyModalProps> = ({
  open,
  onClose,
  connected,
  playerName,
  onPlayerNameChange,
  rooms,
  lanUrls,
  error,
  onClearError,
  onCreateRoom,
  onJoinRoom,
  onRefreshRooms,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [customCode, setCustomCode] = useState('');
  const [copiedLan, setCopiedLan] = useState<string | null>(null);

  if (!open) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateRoom(customCode || undefined);
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanitizeRoomCode(joinCode);
    if (clean.length < 3) return;
    onJoinRoom(clean);
  };

  const copyLanUrl = (url: string) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLan(url);
    window.setTimeout(() => setCopiedLan(null), 1600);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Online and LAN Multiplayer Lobby"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
              Online &amp; LAN Lobby
            </h2>
            <p className="mt-0.5 flex items-center gap-2 text-xs font-medium text-slate-500">
              <span
                className={`inline-flex items-center gap-1.5 ${
                  connected ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    connected ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {connected ? 'Live Server Ready' : 'Connecting...'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {rooms.length} open {rooms.length === 1 ? 'room' : 'rooms'}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close lobby"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {error && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">
              <span>{error}</span>
              <button
                type="button"
                onClick={onClearError}
                className="shrink-0 text-xs font-bold underline hover:text-red-900"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Player Name */}
          <div>
            <label
              htmlFor="bba-player-name"
              className="mb-1.5 block text-xs font-bold text-slate-600"
            >
              Your Display Name
            </label>
            <input
              id="bba-player-name"
              type="text"
              value={playerName}
              maxLength={20}
              onChange={(e) => onPlayerNameChange(e.target.value)}
              placeholder="Enter your name"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none transition-colors focus:border-slate-900 focus:bg-white"
            />
          </div>

          {/* Host / Join Split */}
          <div className="grid gap-4 sm:grid-cols-2">
            <form
              onSubmit={handleCreate}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
            >
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Host a Match (P1)
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Open a room for a friend to join or browse on LAN.
                </p>
                <input
                  type="text"
                  value={customCode}
                  maxLength={8}
                  onChange={(e) => setCustomCode(sanitizeRoomCode(e.target.value))}
                  placeholder="Optional code (auto if blank)"
                  className="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold tracking-wider text-slate-900 uppercase outline-none focus:border-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={!connected}
                className="flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                Host Room
              </button>
            </form>

            <form
              onSubmit={handleJoin}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
            >
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Join with Code (P2)
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Type your friend&apos;s room code to jump straight in.
                </p>
                <input
                  type="text"
                  value={joinCode}
                  maxLength={8}
                  onChange={(e) => setJoinCode(sanitizeRoomCode(e.target.value))}
                  placeholder="e.g. K7QX"
                  className="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-extrabold tracking-widest text-slate-900 uppercase outline-none focus:border-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={!connected || joinCode.length < 3}
                className="flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-900 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Swords className="h-4 w-4" />
                Join Room
              </button>
            </form>
          </div>

          {/* Open Rooms Browser */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Open Rooms (LAN &amp; Online)
              </h3>
              <button
                type="button"
                onClick={onRefreshRooms}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>

            {rooms.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
                <p className="text-sm font-semibold text-slate-700">
                  No active rooms yet
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Host a room above and it will appear here instantly for other players.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200">
                {rooms.map((r) => {
                  const full = r.playerCount >= 2;
                  return (
                    <div
                      key={r.code}
                      className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 transition-colors hover:bg-slate-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-extrabold tracking-wider text-slate-900 tabular-nums">
                            {r.code}
                          </span>
                          <span className="truncate text-sm font-bold text-slate-900">
                            {r.name}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          <span>
                            {CHAR_NAMES[r.leftChar]} vs {CHAR_NAMES[r.rightChar]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{ARENA_NAMES[r.arena]}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              r.phase === 'running'
                                ? 'font-semibold text-amber-700'
                                : 'font-semibold text-emerald-700'
                            }
                          >
                            {phaseLabel(r.phase)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Users className="h-3 w-3" />
                            {r.playerCount}/2
                            {r.spectatorCount > 0 ? ` (+${r.spectatorCount})` : ''}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onJoinRoom(r.code, full)}
                        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                          full
                            ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                        }`}
                      >
                        {full ? (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            Watch
                          </>
                        ) : (
                          <>
                            <Swords className="h-3.5 w-3.5" />
                            Join
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Local Wi-Fi / LAN Info */}
          {lanUrls.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Wifi className="h-3.5 w-3.5 text-slate-500" />
                Same Wi-Fi / LAN Links
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {lanUrls.map((url) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => copyLanUrl(url)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-semibold text-slate-700 transition-colors hover:border-slate-400"
                  >
                    <span>{url}</span>
                    {copiedLan === url ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3">
          <span className="text-xs text-slate-500">
            Host runs the match; Fighter 2 &amp; spectators join live.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100"
          >
            Play Solo Offline
          </button>
        </div>
      </div>
    </div>
  );
};
