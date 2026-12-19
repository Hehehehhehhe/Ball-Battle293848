import React, { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import type { ChatMessage } from '../../shared/protocol';

interface ChatDrawerProps {
  open: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  onSend: (text: string) => void;
}

const QUICK_CHATS = ['GG!', 'Rematch!', 'No way!', 'So close!', 'Lucky!'];

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  open,
  onClose,
  messages,
  onSend,
}) => {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length]);

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSend(draft);
    setDraft('');
  };

  return (
    <aside
      className="fixed right-3 bottom-3 z-40 flex h-[min(420px,calc(100vh-80px))] w-[min(320px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      aria-label="Room chat"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
        <span className="text-xs font-extrabold tracking-wide text-slate-900 uppercase">
          Room Chat
        </span>
        <button
          type="button"
          onClick={onClose}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          aria-label="Close chat"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {messages.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">
            Say hi or send a quick reaction!
          </p>
        ) : (
          messages.map((m) => {
            const isSystem = m.senderName === 'Arena';
            if (isSystem) {
              return (
                <div
                  key={m.id}
                  className="text-center text-[11px] font-medium text-slate-500"
                >
                  {m.text}
                </div>
              );
            }
            return (
              <div
                key={m.id}
                className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[11px] font-bold text-slate-900">
                    {m.senderName}
                  </span>
                  <span className="shrink-0 text-[10px] font-medium text-slate-400">
                    {m.senderRole === 'host'
                      ? 'P1'
                      : m.senderRole === 'guest'
                        ? 'P2'
                        : 'Spec'}
                  </span>
                </div>
                <p className="mt-0.5 break-words text-xs text-slate-700">
                  {m.text}
                </p>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <div className="flex flex-wrap gap-1.5 border-t border-slate-100 px-3 py-2">
        {QUICK_CHATS.map((label) => (
          <button
            key={label}
            type="button"
            onClick={() => onSend(label)}
            className="whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-200"
          >
            {label}
          </button>
        ))}
      </div>

      <form
        onSubmit={submit}
        className="flex items-center gap-2 border-t border-slate-200 px-3 py-2.5"
      >
        <input
          type="text"
          value={draft}
          maxLength={120}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Message..."
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white transition-colors hover:bg-slate-800 disabled:opacity-40"
          aria-label="Send message"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </aside>
  );
};
