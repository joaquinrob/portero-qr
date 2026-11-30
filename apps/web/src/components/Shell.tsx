'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from '@/lib/session';

export interface NavItem {
  href: string;
  label: string;
}

/** Panel con barra lateral para administración y administrador del sistema. */
export function Shell({ nav, title, children }: { nav: NavItem[]; title?: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, signOut } = useSession();

  // El ítem activo es el de ruta más larga que coincide (para que "/admin" no quede activo en "/admin/unidades")
  const active = nav
    .filter((n) => pathname === n.href || pathname.startsWith(`${n.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <div className="shell">
      <nav className="sidebar no-print">
        <div className="brand">
          Portero <span>QR</span>
          {title && <div className="small" style={{ color: '#a9a7a0', fontWeight: 400 }}>{title}</div>}
        </div>
        {nav.map((n) => (
          <Link key={n.href} href={n.href} className={n.href === active ? 'active' : undefined}>
            {n.label}
          </Link>
        ))}
        <div className="who">
          <div>{user?.name}</div>
          <div style={{ marginBottom: 8 }}>{user?.email}</div>
          <button
            className="link-btn"
            onClick={() => {
              signOut();
              router.replace('/ingresar');
            }}
          >
            Cerrar sesión
          </button>
        </div>
      </nav>
      <main className="content">{children}</main>
    </div>
  );
}

export function PageHead({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="page-head no-print">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted" style={{ margin: 0 }}>{subtitle}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="btn small" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
