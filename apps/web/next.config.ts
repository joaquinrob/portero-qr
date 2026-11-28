import type { NextConfig } from 'next';

// En desarrollo la web reenvía /api y /socket.io a la API (mismo origen, sin CORS).
// En producción lo hace Caddy, así que estos rewrites solo se usan si no hay proxy delante.
const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  // standalone solo en el build de Docker (en Windows falla por los symlinks de pnpm)
  output: process.env.NEXT_STANDALONE === '1' ? 'standalone' : undefined,
  reactStrictMode: true,
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${apiUrl}/api/:path*` },
      { source: '/socket.io/:path*', destination: `${apiUrl}/socket.io/:path*` },
    ];
  },
};

export default nextConfig;
