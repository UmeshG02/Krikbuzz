'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageSquare, Send, ShieldAlert } from 'lucide-react';
import { CHAT_MAX_LENGTH } from '@krikbuzz/config';
import type { ChatMessageDto } from '@krikbuzz/shared-types';
import { useAuthStore } from '@/stores/auth-store';
import { apiFetch, ApiError } from '@/lib/api';
import { formatTimeAgo } from '@/lib/utils';

export function FanChatPanel({
  matchId,
  messages,
  setMessages,
  isOffline,
}: {
  matchId: string;
  messages: ChatMessageDto[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessageDto[]>>;
  isOffline: boolean;
}) {
  const { user, token } = useAuthStore();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickBottomRef = useRef(true);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  useEffect(() => {
    if (stickBottomRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || !token || isOffline) return;

    setSending(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: ChatMessageDto }>(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        token,
        body: JSON.stringify({ text: trimmed }),
      });
      setMessages((prev) => {
        if (prev.some((m) => m.id === res.message.id)) return prev;
        return [...prev, res.message];
      });
      setText('');
      stickBottomRef.current = true;
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setFeedback(`Blocked by moderation: ${err.message}`);
        } else if (err.status === 429) {
          setFeedback('Slow down! Max 5 messages every 10 seconds.');
        } else {
          setFeedback(err.message);
        }
      } else {
        setFeedback('Unable to send message right now.');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-[460px] flex-col rounded-2xl border border-line bg-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line bg-surface/60 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-ink">Fan Chat</h3>
        </div>
        <span className="text-[10px] font-medium text-muted">AI Moderated · 5/10s</span>
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 space-y-2.5 overflow-y-auto p-3"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-muted">
            <MessageSquare className="mb-2 h-6 w-6 opacity-40" />
            <p>No messages yet. Kick off the match conversation!</p>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {messages.map((msg) => {
              const initials = msg.name
                .split(' ')
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();
              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16 }}
                  className="flex items-start gap-2"
                >
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[10px] font-bold text-emerald-300 border border-emerald-500/30">
                    {initials}
                  </span>
                  <div className="min-w-0 flex-1 rounded-xl bg-surface/80 px-2.5 py-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[11px] font-semibold text-ink">{msg.name}</span>
                      <span className="shrink-0 text-[10px] text-muted">
                        {formatTimeAgo(msg.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 break-words text-xs text-ink/90">{msg.text}</p>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
      </div>

      {feedback && (
        <div
          role="alert"
          className="flex items-center gap-1.5 border-t border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-300"
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {user ? (
        <form onSubmit={handleSend} className="border-t border-line bg-surface/40 p-2.5">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={text}
              maxLength={CHAT_MAX_LENGTH}
              onChange={(e) => setText(e.target.value)}
              placeholder={isOffline ? 'Offline — chat disabled' : 'Cheer your team...'}
              disabled={sending || isOffline}
              aria-label="Chat message"
              className="h-9 flex-1 rounded-lg border border-line bg-card px-3 text-xs text-ink placeholder:text-muted focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
            <button
              type="submit"
              disabled={sending || !text.trim() || isOffline}
              aria-label="Send chat message"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-1 flex justify-end text-[10px] text-muted tabular-nums">
            {text.length}/{CHAT_MAX_LENGTH}
          </div>
        </form>
      ) : (
        <div className="border-t border-line bg-surface/40 p-3 text-center text-xs text-muted">
          <Link href="/login" className="font-semibold text-emerald-400 hover:underline">
            Log in
          </Link>{' '}
          to join the live fan chat.
        </div>
      )}
    </div>
  );
}
