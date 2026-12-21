'use client';

import { useRef, useState } from 'react';
import { Bot, Mic, MicOff, Send, Trash2, Volume2, Database } from 'lucide-react';
import type { AskMatchResponse } from '@krikbuzz/shared-types';
import { apiFetch, ApiError } from '@/lib/api';

interface QaMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  meta?: { toolUsed: string | null; snapshotSeq: number | null; grounded: boolean };
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who has taken the most wickets?',
  'What is the current score?',
  'How many sixes have been hit?',
  'What happened in the last over?',
  'Who is leading the prediction leaderboard?',
];

export function AskAiPanel({ matchId, isOffline }: { matchId: string; isOffline: boolean }) {
  const [messages, setMessages] = useState<QaMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);

  const ask = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || isOffline) return;

    const userMsg: QaMessage = { id: `u-${Date.now()}`, role: 'user', text: q };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await apiFetch<AskMatchResponse>(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question: q }),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          meta: {
            toolUsed: res.toolUsed,
            snapshotSeq: res.snapshotSeq,
            grounded: res.grounded,
          },
        },
      ]);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to reach match assistant.';
      setMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: 'assistant', text: msg },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoice = () => {
    setVoiceError(null);
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError('Voice input is not supported in this browser.');
      return;
    }

    const rec = new SpeechRecognition();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => {
      setListening(false);
      setVoiceError('Microphone permission denied or voice capture failed.');
    };
    rec.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput(transcript);
      }
    };

    recognitionRef.current = rec;
    rec.start();
  };

  const speak = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="flex h-[520px] flex-col rounded-2xl border border-line bg-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line bg-surface/60 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-sky-400" />
          <h3 className="text-sm font-bold text-ink">Ask the Match</h3>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
            <Database className="h-2.5 w-2.5" />
            Grounded
          </span>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => setMessages([])}
            aria-label="Clear conversation"
            className="text-muted hover:text-ink"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {messages.length === 0 && (
          <div className="space-y-3">
            <p className="text-xs text-muted">
              Ask any question about the live match. Answers are computed strictly from verified
              PostgreSQL match statistics — zero fabricated stats.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={isOffline}
                  onClick={() => void ask(s)}
                  className="rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] text-ink/90 transition-colors hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm ${
                m.role === 'user'
                  ? 'bg-emerald-500 text-slate-950 font-medium'
                  : 'border border-line bg-surface text-ink'
              }`}
            >
              <p className="leading-relaxed">{m.text}</p>
              {m.role === 'assistant' && m.meta && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted">
                  <span className="tabular-nums">
                    {m.meta.toolUsed ? `Tool: ${m.meta.toolUsed}` : 'No matching tool'}
                    {m.meta.snapshotSeq !== null ? ` · Seq #${m.meta.snapshotSeq}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => speak(m.text)}
                    aria-label="Read answer aloud"
                    className="inline-flex items-center gap-1 hover:text-emerald-400"
                  >
                    <Volume2 className="h-3 w-3" />
                    Listen
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="flex items-center gap-1.5 rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-xs text-muted">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-400" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-400 [animation-delay:0.15s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-400 [animation-delay:0.3s]" />
              <span className="ml-1">Querying verified stats...</span>
            </div>
          </div>
        )}
      </div>

      {voiceError && (
        <div className="border-t border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-300">
          {voiceError}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
        className="border-t border-line bg-surface/40 p-2.5"
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleVoice}
            disabled={isOffline}
            aria-label={listening ? 'Stop voice input' : 'Ask using voice'}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
              listening
                ? 'border-red-500 bg-red-500/20 text-red-400 animate-pulse'
                : 'border-line bg-card text-muted hover:text-ink'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              listening ? 'Listening...' : isOffline ? 'Offline — Ask AI unavailable' : 'Ask about scores, wickets, overs...'
            }
            disabled={loading || isOffline}
            aria-label="Ask a question about the match"
            className="h-9 flex-1 rounded-lg border border-line bg-card px-3 text-xs text-ink placeholder:text-muted focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={loading || !input.trim() || isOffline}
            aria-label="Submit question"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
