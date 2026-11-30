'use client';

import { FormEvent, useEffect, useState } from 'react';
import { PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import { Building, LockType } from '@/lib/types';
import { useApi } from '@/lib/useApi';

export default function LockPage() {
  const { data: building, setData } = useApi<Building>('/admin/building');
  const [lockType, setLockType] = useState<LockType>('NONE');
  const [seconds, setSeconds] = useState(5);
  const [topic, setTopic] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!building) return;
    setLockType(building.lockType);
    setSeconds(building.lockOpenSeconds);
    setTopic(building.mqttTopic ?? '');
  }, [building]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const updated = await api<Building>('/admin/building/lock', {
        method: 'PATCH',
        body: { lockType, lockOpenSeconds: seconds, mqttTopic: topic.trim() || null },
      });
      setData(updated);
      setMessage({ ok: true, text: 'Configuración guardada' });
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  if (!building) return <p className="muted">Cargando…</p>;
  const enabled = lockType !== 'NONE';

  return (
    <>
      <PageHead title="Cerradura" subtitle="Apertura remota de la puerta desde la app del residente." />

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <form className="card stack" onSubmit={onSubmit}>
          <label className="checkbox">
            <input type="radio" name="lock" checked={lockType === 'NONE'} onChange={() => setLockType('NONE')} />
            Sin cerradura eléctrica: el residente atiende y baja a abrir
          </label>
          <label className="checkbox">
            <input type="radio" name="lock" checked={lockType === 'MQTT_RELAY'} onChange={() => setLockType('MQTT_RELAY')} />
            Cerradura eléctrica con módulo relé (ESP32 por MQTT)
          </label>

          {enabled && (
            <>
              <label>
                Tiempo de apertura: <b>{seconds} s</b>
                <input type="range" min={1} max={30} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} />
                <span className="small muted">Cuánto tiempo queda liberada la puerta después de la orden.</span>
              </label>
              <label>
                Tópico MQTT (opcional)
                <input placeholder={building.mqttTopicEffective} value={topic} onChange={(e) => setTopic(e.target.value)} />
                <span className="small muted">Dejalo vacío para usar el tópico por defecto del edificio.</span>
              </label>
            </>
          )}

          <div className="row">
            {message && <span className={message.ok ? 'success' : 'error'}>{message.text}</span>}
            <span className="spacer" />
            <button className="btn primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
          </div>
        </form>

        <div className="card stack">
          <h3>Cómo se instala</h3>
          <ol className="small" style={{ paddingLeft: 18, margin: 0 }}>
            <li>Se conecta un módulo relé a la cerradura eléctrica existente.</li>
            <li>Un ESP32 con WiFi se suscribe al tópico de abajo.</li>
            <li>Cuando el residente toca <b>Abrir puerta</b>, el servidor publica la orden y el relé libera la puerta.</li>
          </ol>
          <div className="small">
            <div className="muted">Tópico de órdenes</div>
            <code style={{ wordBreak: 'break-all' }}>{topic.trim() || building.mqttTopicEffective}</code>
          </div>
          <div className="small">
            <div className="muted">Mensaje que recibe</div>
            <code>{`{ "cmd": "open", "seconds": ${seconds} }`}</code>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            Sin el módulo instalado se puede probar con el simulador de cerradura: abrilo en otra pantalla
            (una tablet o la compu de la portería) y cuando un residente abra, muestra &quot;Puerta abierta&quot;.
          </p>
          <a
            className="btn small"
            href={`/simulador/cerradura?topic=${encodeURIComponent(topic.trim() || building.mqttTopicEffective)}`}
            target="_blank"
            rel="noopener"
          >
            Abrir simulador
          </a>
        </div>
      </div>
    </>
  );
}
