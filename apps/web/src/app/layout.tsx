import type { Metadata, Viewport } from 'next';
import { SessionProvider } from '@/lib/session';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Portero QR', template: '%s · Portero QR' },
  description: 'Portero virtual con código QR para edificios sin portero eléctrico',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#18191d',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR">
      <body>
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
