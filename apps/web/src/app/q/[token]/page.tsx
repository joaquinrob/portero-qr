'use client';

// Portero. Lo que abre el celular del visitante al escanear el cartel QR de la entrada:
// 1 escanea → 2 valida QR y ubicación → 3 elige la unidad → 4 llama → 5 lo atienden.

import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Doorbell } from '@/components/portero/Doorbell';
import { api, ApiError } from '@/lib/api';
import { getDeviceId } from '@/lib/device';
import { getPosition, LocationError } from '@/lib/geolocation';
import { PublicBuilding, ValidateReason } from '@/lib/types';

interface Validated {
  visitorToken: string;
  building: PublicBuilding & { distanceMeters: number };
  validatedAt: number;
}

interface Problem {
  title: string;
  message: string;
  hint?: string;
  retry: boolean;
}

const REASON_TITLE: Record<ValidateReason, string> = {
  FUERA_DE_RADIO: 'Estás lejos del edificio',
  DISPOSITIVO_BLOQUEADO: 'Este dispositivo está bloqueado',
  LIMITE_DE_LLAMADAS: 'Hiciste muchas llamadas',
  QR_INVALIDO: 'Este código QR no sirve',
};

const REASON_HINT: Partial<Record<ValidateReason, string>> = {
  FUERA_DE_RADIO: 'Acercate a la puerta y probá de nuevo. El GPS puede tardar unos segundos en ubicarte bien.',
  QR_INVALIDO: 'Puede que el cartel haya sido reemplazado. Escaneá el que está en la entrada del edificio.',
};

function describe(err: unknown): Problem {
  if (err instanceof LocationError) {
    return {
      title: 'Necesitamos tu ubicación',
      message: err.message,
      hint:
        err.kind === 'denied'
          ? 'Para evitar llamadas desde lejos, solo se puede llamar estando en la puerta. Habilitá la ubicación para este sitio en la configuración del navegador y volvé a intentar.'
          : undefined,
      retry: err.kind !== 'insecure',
    };
  }
  if (err instanceof ApiError && err.reason) {
    const reason = err.reason as ValidateReason;
    return {
      title: REASON_TITLE[reason] ?? 'No se puede llamar',
      message: err.message,
      hint: REASON_HINT[reason],
      retry: reason !== 'DISPOSITIVO_BLOQUEADO' && reason !== 'QR_INVALIDO',
    };
  }
  return { title: 'No se puede llamar', message: (err as Error).message, retry: true };
}

export default function PorteroPage() {
  const { token } = useParams<{ token: string }>();
  const [building, setBuilding] = useState<PublicBuilding | null>(null);
  const [validated, setValidated] = useState<Validated | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ building: PublicBuilding }>(`/public/qr/${encodeURIComponent(token)}`, { token: null })
      .then((r) => setBuilding(r.building))
      .catch((err) => setProblem(describe(err)));
  }, [token]);

  const validate = useCallback(async () => {
    setBusy(true);
    setProblem(null);
    try {
      const position = await getPosition();
      const result = await api<Omit<Validated, 'validatedAt'>>('/public/validate', {
        token: null,
        body: { token, deviceId: getDeviceId(), latitude: position.latitude, longitude: position.longitude },
      });
      setValidated({ ...result, validatedAt: Date.now() });
    } catch (err) {
      setValidated(null);
      setProblem(describe(err));
    } finally {
      setBusy(false);
    }
  }, [token]);

  if (validated) {
    return <Doorbell building={validated.building} visitorToken={validated.visitorToken} validatedAt={validated.validatedAt} onRenew={validate} />;
  }

  return (
    <main className="portero">
      <div className="portero-card stack">
        <p className="eyebrow">Portero virtual</p>
        {building ? (
          <>
            <h1 style={{ marginBottom: 0 }}>{building.name}</h1>
            <p className="muted" style={{ margin: 0 }}>
              {building.address}
            </p>
          </>
        ) : (
          !problem && <p className="muted">Cargando…</p>
        )}

        {problem ? (
          <div className="portero-problem stack" role="alert">
            <h2 style={{ margin: 0 }}>{problem.title}</h2>
            <p style={{ margin: 0 }}>{problem.message}</p>
            {problem.hint && (
              <p className="small muted" style={{ margin: 0 }}>
                {problem.hint}
              </p>
            )}
            {problem.retry && building && (
              <button className="btn primary block" onClick={validate} disabled={busy}>
                {busy ? 'Ubicando…' : 'Volver a intentar'}
              </button>
            )}
          </div>
        ) : (
          building && (
            <>
              <ol className="portero-steps">
                <li>Compartí tu ubicación: solo se puede llamar desde la puerta (a menos de {building.radiusMeters} m).</li>
                <li>Buscá el departamento por piso, número o nombre.</li>
                <li>Llamá por voz o video, o tocá el timbre. Nunca se muestran teléfonos.</li>
              </ol>
              <button className="btn primary block call-btn" onClick={validate} disabled={busy}>
                {busy ? 'Ubicando…' : 'Compartir ubicación y continuar'}
              </button>
            </>
          )
        )}
      </div>
      <p className="small muted portero-foot">Portero QR · tu ubicación solo se usa para validar que estás en la entrada.</p>
    </main>
  );
}
