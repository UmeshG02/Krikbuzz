'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Moon, Shield, Sun, User } from 'lucide-react';
import { KrikbuzzLogo } from './Logo';
import { useAuthStore } from '@/stores/auth-store';
import { useThemeStore } from '@/stores/theme-store';
import { apiFetch } from '@/lib/api';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, clearAuth } = useAuthStore();
  const { theme, toggleTheme } = useThemeStore();

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local state regardless
    }
    clearAuth();
    router.push('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-3 sm:px-6">
        <div className="flex items-center gap-5">
          <Link href="/" className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-lg">
            <KrikbuzzLogo />
          </Link>
          <nav className="hidden md:flex items-center gap-1 text-sm font-medium">
            <Link
              href="/match/demo"
              className={`rounded-lg px-3 py-1.5 transition-colors ${
                pathname?.startsWith('/match')
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'text-muted hover:text-ink hover:bg-card'
              }`}
            >
              Match Centre
            </Link>
            {user?.role === 'admin' && (
              <Link
                href="/admin"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                  pathname === '/admin'
                    ? 'bg-sky-500/15 text-sky-400'
                    : 'text-muted hover:text-ink hover:bg-card'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                Admin
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-card text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {user ? (
            <div className="flex items-center gap-1.5">
              <Link
                href="/profile"
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-card px-2.5 sm:px-3 text-xs sm:text-sm font-medium text-ink transition-colors hover:border-emerald-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <User className="h-3.5 w-3.5 text-emerald-400" />
                <span className="max-w-[90px] truncate hidden sm:inline">{user.name}</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Log out"
                title="Log out"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-card text-muted transition-colors hover:text-rose-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <Link
                href="/login"
                className="inline-flex h-9 items-center rounded-lg px-2.5 sm:px-3 text-xs sm:text-sm font-medium text-muted hover:text-ink transition-colors"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="inline-flex h-9 items-center rounded-lg bg-emerald-500 px-3 text-xs sm:text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                Sign up
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
