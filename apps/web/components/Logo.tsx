import { cn } from '@/lib/utils';

export function KrikbuzzLogo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect width="64" height="64" rx="16" fill="#0F172A" />
        <rect
          x="1"
          y="1"
          width="62"
          height="62"
          rx="15"
          stroke="#10B981"
          strokeOpacity="0.45"
          strokeWidth="2"
        />
        <circle cx="32" cy="32" r="16" fill="#10B981" />
        <path
          d="M21 23C28 28 28 36 21 41"
          stroke="#080D16"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M43 23C36 28 36 36 43 41"
          stroke="#080D16"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="48" cy="16" r="5" fill="#EF4444" stroke="#0F172A" strokeWidth="2" />
      </svg>
      <span className="flex flex-col leading-none">
        <span className="font-display text-xl font-bold tracking-wide text-ink">
          KRIKBUZZ <span className="text-emerald-400">LIVE</span>
        </span>
      </span>
    </span>
  );
}
