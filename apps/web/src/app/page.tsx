import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="center-page">
      <div className="card narrow">
        <p className="eyebrow">Grupo 26 · UTN FRBB</p>
        <h1>Portero virtual con QR</h1>
        <p className="muted">
          Si sos visitante, escaneá el código QR del cartel en la entrada del edificio.
        </p>
        <Link href="/ingresar" className="btn primary block">
          Soy residente o administrador
        </Link>
      </div>
    </main>
  );
}
