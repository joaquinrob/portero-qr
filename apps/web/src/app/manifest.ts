import type { MetadataRoute } from 'next';

/** PWA: el residente instala la app desde el navegador, sin pasar por las tiendas. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Portero QR',
    short_name: 'Portero',
    description: 'Atendé el portero de tu edificio desde el celular',
    lang: 'es-AR',
    start_url: '/residente',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f6f4ef',
    theme_color: '#18191d',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
  };
}
