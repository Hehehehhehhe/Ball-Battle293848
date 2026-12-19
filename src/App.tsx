import { useEffect, useRef, useState } from 'react';
import { LobbyModal } from './components/LobbyModal';
import { RoomBar } from './components/RoomBar';
import { ChatDrawer } from './components/ChatDrawer';
import { useMultiplayer } from './hooks/useMultiplayer';

export default function App() {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const mp = useMultiplayer(iframeRef);
  const [lobbyOpen, setLobbyOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  const { setChatOpenFlag, room } = mp;

  // Automatically close lobby when player joins or creates a room
  useEffect(() => {
    if (mp.room && mp.role) {
      setLobbyOpen(false);
    }
  }, [mp.room, mp.role]);

  // Keep unread counter accurate when chat drawer opens/closes
  useEffect(() => {
    setChatOpenFlag(chatOpen);
  }, [chatOpen, setChatOpenFlag]);

  // Close chat drawer when leaving a room
  useEffect(() => {
    if (!room) setChatOpen(false);
  }, [room]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#e5e7eb]">
      <RoomBar
        connected={mp.connected}
        pingMs={mp.pingMs}
        room={mp.room}
        role={mp.role}
        openRoomCount={mp.rooms.length}
        unreadChat={mp.unreadChat}
        rematchNotice={mp.rematchNotice}
        onOpenLobby={() => setLobbyOpen(true)}
        onLeave={mp.leaveRoom}
        onToggleReady={mp.toggleReady}
        onToggleChat={() => setChatOpen((v) => !v)}
        onHostCommand={mp.hostCommand}
        onResetScore={mp.resetScore}
      />

      {mp.rematchNotice && mp.role === 'host' && (
        <div className="pointer-events-none fixed inset-x-0 top-14 z-40 flex justify-center px-3">
          <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-slate-900 bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-lg">
            <span>{mp.rematchNotice}</span>
            <button
              type="button"
              onClick={() => mp.hostCommand('rematch')}
              className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-slate-900 hover:bg-amber-300"
            >
              Start Rematch
            </button>
            <button
              type="button"
              onClick={mp.clearRematchNotice}
              className="text-slate-400 hover:text-white"
              aria-label="Dismiss rematch notice"
            >
              ×
            </button>
          </div>
        </div>
      )}

      <main className="relative min-h-0 w-full flex-1">
        <iframe
          ref={iframeRef}
          src="/game.html"
          title="Ball Battle Arena"
          className="h-full w-full border-0"
          allow="autoplay"
        />
      </main>

      <LobbyModal
        open={lobbyOpen}
        onClose={() => setLobbyOpen(false)}
        connected={mp.connected}
        playerName={mp.playerName}
        onPlayerNameChange={mp.setPlayerName}
        rooms={mp.rooms}
        lanUrls={mp.lanUrls}
        error={mp.error}
        onClearError={mp.clearError}
        onCreateRoom={mp.createRoom}
        onJoinRoom={mp.joinRoom}
        onRefreshRooms={mp.refreshRooms}
      />

      <ChatDrawer
        open={chatOpen && Boolean(mp.room)}
        onClose={() => setChatOpen(false)}
        messages={mp.chatMessages}
        onSend={mp.sendChat}
      />
    </div>
  );
}
