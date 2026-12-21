'use client';

import { Wifi, WifiOff, RefreshCw } from 'lucide-react';
import type { ConnectionState } from '@/hooks/useMatchSocket';
import { cn } from '@/lib/utils';

export function ConnectionBadge({ state }: { state: ConnectionState }) {
  if (state === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-red-400 border border-red-500/30">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
        </span>
        Live
      </span>
    );
  }

  if (state === 'catching_up' || state === 'reconnecting' || state === 'connecting') {
    const label = state === 'catching_up' ? 'Catching up' : state === 'reconnecting' ? 'Reconnecting' : 'Connecting';
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300 border border-amber-500/30">
        <RefreshCw className="h-3 w-3 animate-spin" />
        {label}
      </span>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full bg-slate-700/60 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300 border border-slate-600',
      )}
    >
      {state === 'offline' ? <WifiOff className="h-3 w-3" /> : <Wifi className="h-3 w-3" />}
      Offline
    </span>
  );
}
