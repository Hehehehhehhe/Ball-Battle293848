import React, { useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  LogOut,
  MessageSquare,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { RoomRole, RoomStatePayload } from '../../shared/protocol';

interface RoomBarProps {
  connected: boolean;
  pingMs: number | null;
  room: RoomStatePayload | null;
  role: RoomRole | null;
  openRoomCount: number;
  unreadChat: number;
  rematchNotice: string | null;
  onOpenLobby: () => void;
  onLeave: () => void;
  onToggleReady: () => void;
  onToggleChat: () => void;
  onHostCommand: (cmd: 'start' | 'stop' | 'reset' | 'rematch') => void;
  onResetScore: () => void;
}

export const RoomBar: React.FC<RoomBarProps> = ({
  connected,
  pingMs,
  room,
  role,
  openRoomCount,
  unreadChat,
  rematchNotice,
  onOpenLobby,
  onLeave,
  onToggleReady,
  onToggleChat,
  onHostCommand,
  onResetScore,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);

  if (!room || !role) {
    return (
      <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-start justify-start p-2.5 sm:p-3">
        <button
          type="button"
          onClick={onOpenLobby}
          className="pointer-events-auto inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-slate-900 bg-white/95 px-3.5 py-2 text-xs font-extrabold text-slate-900 shadow-md backdrop-blur transition-transform hover:-translate-y-0.5 hover:bg-slate-50"
        >
          <Globe className="h-4 w-4 text-slate-700" />
          <span>Play Online / LAN</span>
          {openRoomCount > 0 && (
            <span className="tabular-nums rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {openRoomCount}
            </span>
          )}
        </button>
      </div>
    );
  }

  const copyInviteLink = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', room.code);
    navigator.clipboard?.writeText(url.toString()).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const canHostStart =
    role === 'host' &&
    room.phase !== 'running' &&
    room.phase !== 'aiming' &&
    room.phase !== 'spinning';

  return (
    <header className="relative z-40 flex w-full shrink-0 items-center justify-between gap-3 border-b border-slate-300 bg-white/92 px-3 py-2 shadow-sm backdrop-blur-md sm:px-4">
      {/* Left: Room Code + Copy Link */}
      <div className="flex min-w-0 items-center gap-2">
        <span className="hidden whitespace-nowrap text-xs font-black tracking-wide text-slate-900 uppercase md:inline">
          Ball Battle Arena
        </span>
        <span className="hidden h-4 w-px bg-slate-300 md:inline" aria-hidden="true" />
        <button
          type="button"
          onClick={copyInviteLink}
          title="Copy invite link"
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-900 transition-colors hover:bg-slate-100"
        >
          <span className="font-mono tracking-wider tabular-nums">{room.code}</span>
          {copiedLink ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              <span className="hidden text-emerald-700 sm:inline">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden text-slate-600 sm:inline">Invite</span>
            </>
          )}
        </button>

        {pingMs !== null && (
          <span className="hidden whitespace-nowrap text-[11px] font-semibold text-slate-500 tabular-nums lg:inline">
            {pingMs}ms
          </span>
        )}
        {!connected && (
          <span className="whitespace-nowrap text-[11px] font-bold text-amber-700">
            Reconnecting...
          </span>
        )}
      </div>

      {/* Center: Live Scoreboard */}
      <div className="flex min-w-0 items-center gap-2 text-xs font-bold text-slate-800">
        <span className="max-w-[90px] truncate sm:max-w-[130px]">
          {room.hostName}
        </span>
        <button
          type="button"
          onClick={role === 'host' ? onResetScore : undefined}
          title={role === 'host' ? 'Click to reset score' : 'Match score'}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono text-xs font-extrabold tabular-nums ${
            role === 'host' ? 'cursor-pointer hover:bg-slate-200' : 'cursor-default'
          }`}
        >
          <span>{room.score.left}</span>
          <span className="text-slate-400">-</span>
          <span>{room.score.right}</span>
        </button>
        <span className="max-w-[90px] truncate sm:max-w-[130px]">
          {room.guestName || 'Open Slot'}
        </span>
        {room.guestName && room.guestReady && room.phase !== 'running' && room.phase !== 'aiming' && (
          <span className="hidden whitespace-nowrap text-[11px] font-bold text-emerald-700 sm:inline">
            Ready
          </span>
        )}
      </div>

      {/* Right: Role Actions */}
      <div className="flex shrink-0 items-center gap-1.5">
        {role === 'host' && canHostStart && (
          <button
            type="button"
            onClick={() => onHostCommand(room.phase === 'ended' ? 'rematch' : 'start')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-slate-800"
          >
            {room.phase === 'ended' ? (
              <>
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Rematch</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {rematchNotice ? 'Start Rematch' : 'Start'}
                </span>
              </>
            )}
          </button>
        )}

        {role === 'guest' && (
          <button
            type="button"
            onClick={onToggleReady}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
              room.guestReady
                ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Check className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {room.guestReady ? 'Ready' : 'Ready Up'}
            </span>
          </button>
        )}

        {role === 'spectator' && (
          <span className="hidden whitespace-nowrap text-xs font-bold text-slate-500 sm:inline">
            Spectating
          </span>
        )}

        <button
          type="button"
          onClick={onToggleChat}
          className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100"
          aria-label="Toggle room chat"
        >
          <MessageSquare className="h-4 w-4" />
          {unreadChat > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white tabular-nums">
              {unreadChat}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onLeave}
          className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-700 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700"
          aria-label="Leave room"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Leave</span>
        </button>
      </div>
    </header>
  );
};
