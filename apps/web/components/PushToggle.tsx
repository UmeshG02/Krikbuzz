'use client';

import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { urlBase64ToUint8Array } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';

export function PushToggle() {
  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const token = useAuthStore((s) => s.token);

  useEffect(() => {
    const ok =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setSupported(ok);
    if (ok) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setSubscribed(Boolean(sub)))
        .catch(() => {});
    }
  }, []);

  if (!supported) return null;

  const toggle = async () => {
    setBusy(true);
    setHint(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        await apiFetch('/api/notifications/unsubscribe', {
          method: 'DELETE',
          body: JSON.stringify({ endpoint: existing.endpoint }),
        });
        await existing.unsubscribe();
        setSubscribed(false);
        return;
      }

      const keyInfo = await apiFetch<{ enabled: boolean; publicKey: string | null }>(
        '/api/notifications/vapid-public-key',
      );
      if (!keyInfo.enabled || !keyInfo.publicKey) {
        setHint('Wicket push keys are not configured on this server.');
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setHint('Notification permission denied in browser.');
        return;
      }

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyInfo.publicKey) as unknown as BufferSource,
      });
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error('Browser returned invalid push subscription');
      }

      await apiFetch('/api/notifications/subscribe', {
        method: 'POST',
        token,
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        }),
      });
      setSubscribed(true);
    } catch (err) {
      setHint(err instanceof Error ? err.message : 'Unable to update notifications');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
          subscribed
            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
            : 'border-line bg-surface text-muted hover:text-ink'
        }`}
        aria-label={subscribed ? 'Disable wicket notifications' : 'Enable wicket notifications'}
      >
        {subscribed ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
        <span className="hidden sm:inline">{subscribed ? 'Wicket Alerts On' : 'Wicket Alerts'}</span>
      </button>
      {hint && <span className="text-[10px] text-amber-400">{hint}</span>}
    </div>
  );
}
