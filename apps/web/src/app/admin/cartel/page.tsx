'use client';

import { useState } from 'react';
import { PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import { BuildingOverview, formatDate, QrPoster } from '@/lib/types';
import { useApi } from '@/lib/useApi';

export default function PosterPage() {
  const { data: building } = useApi<BuildingOverview>('/admin/building');
  const { data: qr, error, setData } = useApi<QrPoster>('/admin/building/qr');
  const [regenerating, setRegenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  async function regenerate() {
    const ok = confirm(
      'Se va a generar un código nuevo y el cartel actual deja de funcionar inmediatamente. ' +
        'Vas a tener que imprimir y colocar el cartel nuevo. ¿Continuar?',
    );
    if (!ok) return;
    setRegenerating(true);
    try {
      setData(await api<QrPoster>('/admin/building/qr/regenerate', { method: 'POST' }));
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setRegenerating(false);
    }
  }

  async function copy() {
    if (!qr) return;
    await navigator.clipboard.writeText(qr.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <PageHead
        title="Cartel QR"
        subtitle="Imprimilo y colocalo en la entrada, a la altura de la vista."
        actions={
          <>
            <button className="btn" onClick={regenerate} disabled={regenerating || !qr}>
              {regenerating ? 'Generando…' : 'Regenerar código'}
            </button>
            <button className="btn primary" onClick={() => window.print()} disabled={!qr}>Imprimir</button>
          </>
        }
      />

      {error && <p className="error">{error}</p>}
      {building && !building.setup.hasLocation && (
        <p className="error no-print">
          Todavía no definiste la ubicación del edificio: el cartel funciona, pero nadie va a poder llamar.
        </p>
      )}

      {qr && building && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          {/* Cartel: es lo único que sale al imprimir */}
          <div className="poster">
            <div className="poster-head">
              <div className="poster-brand">Portero <span>QR</span></div>
              <div className="poster-building">{building.name}</div>
              <div className="poster-address">{building.address}</div>
            </div>
            <div className="poster-qr" dangerouslySetInnerHTML={{ __html: qr.svg }} />
            <ol className="poster-steps">
              <li>Escaneá el código con la cámara del celular</li>
              <li>Permití la ubicación</li>
              <li>Buscá el departamento y llamá</li>
            </ol>
            <div className="poster-foot">No hace falta instalar nada · Solo funciona en la puerta del edificio</div>
          </div>

          <div className="card stack no-print">
            <h3>Datos del código</h3>
            <p className="small muted" style={{ margin: 0 }}>
              Versión <b>{qr.qrVersion}</b> · generado el {formatDate(qr.regeneratedAt)}
            </p>
            <label>
              Enlace del cartel
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <input readOnly value={qr.url} onFocus={(e) => e.target.select()} />
                <button className="btn small" onClick={copy}>{copied ? 'Copiado' : 'Copiar'}</button>
              </div>
            </label>
            <p className="small muted" style={{ margin: 0 }}>
              El código está firmado: no se puede falsificar ni adivinar. Si alguien lo fotografía y lo usa para
              molestar, regeneralo y el anterior deja de valer. Igual, solo se puede llamar estando dentro del radio
              del edificio.
            </p>
          </div>
        </div>
      )}

      <style>{`
        .poster { background:#fff; border:1px solid var(--border); border-radius:14px; padding:28px; text-align:center; max-width:460px; width:100%; }
        .poster-head { background:#18191d; color:#fff; margin:-28px -28px 20px; padding:22px; border-radius:14px 14px 0 0; }
        .poster-brand { font-size:14px; letter-spacing:.08em; text-transform:uppercase; color:#c9c7c0; }
        .poster-brand span { color:#e8a33d; }
        .poster-building { font-size:26px; font-weight:700; margin-top:6px; }
        .poster-address { font-size:14px; color:#c9c7c0; }
        .poster-qr svg { width:100%; max-width:320px; height:auto; }
        .poster-steps { text-align:left; margin:16px auto 12px; max-width:320px; padding-left:22px; font-size:16px; line-height:1.7; }
        .poster-foot { font-size:12px; color:#6b6b70; border-top:3px solid #e8a33d; padding-top:10px; }
        @media print {
          @page { size: A4 portrait; margin: 12mm; }
          .grid-2 { display:block; }
          .poster { border:none; max-width:none; margin:0 auto; padding:0 10mm; }
          .poster-head { margin:0 0 10mm; border-radius:0; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
          .poster-building { font-size:36px; }
          .poster-qr svg { max-width:120mm; }
          .poster-steps { font-size:20px; max-width:120mm; }
          .poster-foot { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        }
      `}</style>
    </>
  );
}
