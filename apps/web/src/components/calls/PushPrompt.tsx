'use client';

// Invita al residente a activar las notificaciones para que le suene el portero con la app cerrada.

import { useEffect, useState } from 'react';
import { enablePush, getPushStatus, PushStatus } from '@/lib/calls/push';
import { useSession } from '@/lib/session';

const DISMISS_KEY = 'portero.pushPromptDismissed';

export function PushPrompt() {
  const { user } = useSession();
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (user?.role !== 'RESIDENT') return;
    try {
      setDismissed(sessionStorage.getItem(DISMISS_KEY) === '1');
    } catch {
      setDismissed(false);
    }
    getPushStatus()
      .then(setStatus)
      .catch(() => setStatus('off'));
  }, [user]);

  if (user?.role !== 'RESIDENT' || !status || status === 'on' || status === 'unsupported' || dismissed) return null;

  const text =
    status === 'denied'
      ? 'Bloqueaste las notificaciones. Para recibir llamadas con la app cerrada, habilitalas en los permisos del sitio.'
      : status === 'server-off'
        ? 'Las notificaciones todavía no están configuradas en el servidor.'
        : 'Activá las notificaciones para que te suene el portero aunque tengas la app cerrada.';

  return (
    <div className="push-prompt" role="region" aria-label="Notificaciones">
      <span>{text}</span>
      <div className="row" style={{ gap: 8 }}>
        {status === 'off' && (
          <button
            className="btn small primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setStatus(await enablePush().catch(() => 'off' as const));
              setBusy(false);
            }}
          >
            Activar
          </button>
        )}
        <button
          className="btn small"
          onClick={() => {
            setDismissed(true);
            try {
              sessionStorage.setItem(DISMISS_KEY, '1');
            } catch {
              /* sin almacenamiento: se oculta hasta recargar */
            }
          }}
        >
          Ahora no
        </button>
      </div>
    </div>
  );
}
