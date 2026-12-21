import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getBallChipClasses(label: string): string {
  const upper = label.toUpperCase();
  if (upper === 'W') {
    return 'bg-rose-500/20 text-rose-400 border border-rose-500/60 font-bold';
  }
  if (upper === '6') {
    return 'bg-violet-500/20 text-violet-300 border border-violet-500/60 font-bold';
  }
  if (upper === '4') {
    return 'bg-amber-500/20 text-amber-300 border border-amber-500/60 font-bold';
  }
  if (upper.includes('WD') || upper.includes('NB')) {
    return 'bg-sky-500/15 text-sky-300 border border-sky-500/40 font-semibold';
  }
  if (upper.includes('LB') || upper.includes('B')) {
    return 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 font-semibold';
  }
  if (upper === '0') {
    return 'bg-slate-800/70 text-slate-400 border border-slate-700/70';
  }
  return 'bg-surface text-ink border border-line font-semibold';
}

export function formatTimeAgo(iso: string): string {
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diff < 5) return 'just now';
  if (diff < 60) return `${diff}s ago`;
  const mins = Math.floor(diff / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
