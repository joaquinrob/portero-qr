// Service worker de Portero QR. Por ahora solo maneja Web Push (Módulo 03):
// llamadas entrantes, mensajes dejados e invitados que llegan, aunque la app esté cerrada.
// Si se agrega caché offline (PWA), sumarlo acá: el navegador solo registra un service worker por sitio.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const TYPE_LABEL = { VOICE: 'Llamada de voz', VIDEO: 'Videollamada', RING: 'Timbre' };
const ENDED_TEXT = {
  ANSWERED: 'La llamada terminó',
  MISSED: 'Llamada perdida',
  REJECTED: 'Llamada rechazada',
  CANCELLED: 'El visitante cortó',
};

async function hasVisibleWindow() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return windows.some((w) => w.visibilityState === 'visible');
}

self.addEventListener('push', (event) => {
  let data;
  try {
    data = event.data ? event.data.json() : null;
  } catch {
    data = null;
  }
  if (!data) return;

  event.waitUntil(
    (async () => {
      if (data.kind === 'call') {
        const body = [TYPE_LABEL[data.type] || 'Llamada', data.text ? `“${data.text}”` : null]
          .filter(Boolean)
          .join(' · ');
        await self.registration.showNotification(`Te llaman desde la entrada · ${data.unitLabel}`, {
          body,
          tag: `call-${data.visitId}`,
          renotify: true,
          requireInteraction: true,
          vibrate: [400, 200, 400, 200, 400],
          data: { url: data.url },
          actions: [{ action: 'open', title: 'Atender' }],
        });
        return;
      }

      if (data.kind === 'call-ended') {
        const tag = `call-${data.visitId}`;
        const open = await self.registration.getNotifications({ tag });
        if (!open.length) return;
        if (await hasVisibleWindow()) {
          // La app está a la vista: la pantalla de llamada ya lo muestra
          open.forEach((n) => n.close());
          return;
        }
        // Se reemplaza el aviso de llamada por cómo terminó (sin volver a sonar)
        await self.registration.showNotification(open[0].title, {
          body: ENDED_TEXT[data.status] || 'La llamada terminó',
          tag,
          silent: true,
          data: { url: '/residente' },
        });
        return;
      }

      if (data.kind === 'message') {
        await self.registration.showNotification(`Te dejaron un mensaje · ${data.unitLabel}`, {
          body: data.text,
          tag: `message-${data.messageId}`,
          data: { url: data.url },
        });
      }

      if (data.kind === 'guest') {
        await self.registration.showNotification(`Llegó tu invitado · ${data.unitLabel}`, {
          body: `${data.guestName} usó su pase en la entrada`,
          tag: `guest-${data.passId}`,
          vibrate: [200, 100, 200],
          data: { url: data.url },
        });
      }
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/residente', self.location.origin);

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // Si ya hay una pestaña de la app, se trae al frente (el socket reconecta y la llamada aparece)
      const existing = windows.find((w) => new URL(w.url).origin === url.origin);
      if (existing) {
        await existing.focus();
        if (!new URL(existing.url).pathname.startsWith('/residente')) await existing.navigate(url.href);
        return;
      }
      await self.clients.openWindow(url.href);
    })(),
  );
});
