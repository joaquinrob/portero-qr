'use client';

// Casilla "No soy un robot" de Google reCAPTCHA v2.
// La clave del sitio la da la API (GET /auth/captcha), así se cambia sin recompilar la web.
// Si la API tiene el captcha apagado, el componente no dibuja nada y avisa con onReady(false).

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { api } from '@/lib/api';

interface Grecaptcha {
  render(el: HTMLElement, opts: Record<string, unknown>): number;
  reset(id?: number): void;
}

declare global {
  interface Window {
    grecaptcha?: Grecaptcha;
    __porteroCaptchaLoaded?: () => void;
  }
}

interface CaptchaConfig {
  enabled: boolean;
  siteKey: string | null;
}

let configPromise: Promise<CaptchaConfig> | null = null;
let scriptPromise: Promise<Grecaptcha> | null = null;

function loadConfig() {
  configPromise ??= api<CaptchaConfig>('/auth/captcha', { token: null }).catch(() => {
    configPromise = null; // reintentar la próxima vez
    return { enabled: false, siteKey: null };
  });
  return configPromise;
}

function loadScript() {
  scriptPromise ??= new Promise<Grecaptcha>((resolve, reject) => {
    if (window.grecaptcha?.render) return resolve(window.grecaptcha);
    window.__porteroCaptchaLoaded = () => resolve(window.grecaptcha!);
    const s = document.createElement('script');
    s.src = 'https://www.google.com/recaptcha/api.js?onload=__porteroCaptchaLoaded&render=explicit&hl=es-419';
    s.async = true;
    s.defer = true;
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error('No se pudo cargar el captcha'));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

export interface CaptchaHandle {
  /** Vuelve a mostrar la casilla sin marcar (un token sirve una sola vez). */
  reset(): void;
}

interface Props {
  onChange: (token: string | null) => void;
  /** Avisa si el captcha está activo, para que el formulario sepa si exigirlo. */
  onReady?: (enabled: boolean) => void;
}

export const Captcha = forwardRef<CaptchaHandle, Props>(function Captcha({ onChange, onReady }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<number | null>(null);
  const handlers = useRef({ onChange, onReady });
  handlers.current = { onChange, onReady };
  const [state, setState] = useState<'loading' | 'ready' | 'off' | 'error'>('loading');

  useImperativeHandle(ref, () => ({
    reset() {
      if (widget.current !== null) window.grecaptcha?.reset(widget.current);
      handlers.current.onChange(null);
    },
  }));

  useEffect(() => {
    let cancelled = false;
    let holder: HTMLDivElement | null = null;

    (async () => {
      const config = await loadConfig();
      if (cancelled) return;
      if (!config.enabled || !config.siteKey) {
        setState('off');
        handlers.current.onReady?.(false);
        return;
      }
      try {
        const grecaptcha = await loadScript();
        if (cancelled || !box.current) return;
        // Un contenedor nuevo en cada montaje: reCAPTCHA no deja dibujar dos veces en el mismo nodo.
        holder = document.createElement('div');
        box.current.appendChild(holder);
        widget.current = grecaptcha.render(holder, {
          sitekey: config.siteKey,
          callback: (token: string) => handlers.current.onChange(token),
          'expired-callback': () => handlers.current.onChange(null),
          'error-callback': () => handlers.current.onChange(null),
        });
        setState('ready');
        handlers.current.onReady?.(true);
      } catch {
        if (cancelled) return;
        setState('error');
        handlers.current.onReady?.(true);
      }
    })();

    return () => {
      cancelled = true;
      holder?.remove();
      widget.current = null;
    };
  }, []);

  if (state === 'off') return null;

  return (
    <div className="captcha">
      <div ref={box} />
      {state === 'loading' && <p className="small muted">Cargando verificación…</p>}
      {state === 'error' && (
        <p className="error">No se pudo cargar la verificación. Revisá la conexión y recargá la página.</p>
      )}
    </div>
  );
});
