'use client';

// Simulador de cerradura: hace de ESP32 + relé para probar la apertura remota sin hardware.
// Se conecta a Mosquitto por WebSocket, escucha el tópico de órdenes del edificio y, al recibir
// { cmd: 'open', seconds }, muestra "Puerta abierta" y responde por {tópico}/estado
// { state: 'open' } y, al terminar, { state: 'closed' } (CONTRATO.md §8).
//
// Uso: Administración → Cerradura → "Abrir simulador" (ya trae el tópico), o /simulador/cerradura?topic=...
// Broker: NEXT_PUBLIC_MQTT_WS_URL, por defecto ws://<este host>:9001 (docker compose de desarrollo).

import { useEffect, useRef, useState } from 'react';
import type { MqttClient } from 'mqtt';

const TOPIC_KEY = 'portero.lockSimTopic';
const MAX_SECONDS = 60;

interface LogLine {
  at: string;
  text: string;
}

function defaultBroker() {
  if (process.env.NEXT_PUBLIC_MQTT_WS_URL) return process.env.NEXT_PUBLIC_MQTT_WS_URL;
  if (typeof window === 'undefined') return '';
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:9001`;
}

export default function LockSimulatorPage() {
  const [topicInput, setTopicInput] = useState('');
  const [topic, setTopic] = useState('');
  const [broker, setBroker] = useState('');
  const [conn, setConn] = useState<'off' | 'connecting' | 'on' | 'error'>('off');
  const [openUntil, setOpenUntil] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [log, setLog] = useState<LogLine[]>([]);
  const clientRef = useRef<MqttClient | null>(null);
  const closeTimer = useRef<number | undefined>(undefined);

  const addLog = (text: string) =>
    setLog((l) => [{ at: new Date().toLocaleTimeString('es-AR'), text }, ...l].slice(0, 30));

  // Tópico: ?topic= o el último usado
  useEffect(() => {
    setBroker(defaultBroker());
    let initial = new URLSearchParams(location.search).get('topic') ?? '';
    if (!initial) {
      try {
        initial = localStorage.getItem(TOPIC_KEY) ?? '';
      } catch {
        /* sin almacenamiento */
      }
    }
    setTopicInput(initial);
    if (initial) setTopic(initial);
  }, []);

  useEffect(() => {
    if (!topic || !broker) return;
    let cancelled = false;
    let client: MqttClient | null = null;
    setConn('connecting');
    try {
      localStorage.setItem(TOPIC_KEY, topic);
    } catch {
      /* sin almacenamiento */
    }
    const status = `${topic}/estado`;

    import('mqtt').then(({ default: mqtt }) => {
      if (cancelled) return;
      client = mqtt.connect(broker, { reconnectPeriod: 3000, connectTimeout: 5000 });
      clientRef.current = client;
      client.on('connect', () => {
        setConn('on');
        client!.subscribe(topic, { qos: 1 });
        client!.publish(status, JSON.stringify({ state: 'closed', ts: Date.now() }));
        addLog(`Conectado. Escuchando ${topic}`);
      });
      client.on('offline', () => setConn('error'));
      client.on('error', () => setConn('error'));
      client.on('message', (_t, buf) => {
        let msg: { cmd?: string; seconds?: number; visitId?: string | null };
        try {
          msg = JSON.parse(buf.toString());
        } catch {
          return addLog('Mensaje ignorado (no es JSON)');
        }
        if (msg.cmd !== 'open') return addLog(`Orden desconocida: ${buf.toString()}`);
        const seconds = Math.min(MAX_SECONDS, Math.max(1, Math.round(Number(msg.seconds) || 5)));
        addLog(`Orden de apertura · ${seconds} s${msg.visitId ? ` · visita ${msg.visitId}` : ''}`);
        setOpenUntil(Date.now() + seconds * 1000);
        client!.publish(status, JSON.stringify({ state: 'open', ts: Date.now() }), { qos: 1 });
        window.clearTimeout(closeTimer.current);
        closeTimer.current = window.setTimeout(() => {
          setOpenUntil(null);
          client?.publish(status, JSON.stringify({ state: 'closed', ts: Date.now() }), { qos: 1 });
          addLog('Puerta cerrada');
        }, seconds * 1000);
      });
    });

    return () => {
      cancelled = true;
      window.clearTimeout(closeTimer.current);
      setOpenUntil(null);
      client?.end(true);
      clientRef.current = null;
      setConn('off');
    };
  }, [topic, broker]);

  // Cuenta regresiva
  useEffect(() => {
    if (!openUntil) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [openUntil]);

  const open = openUntil !== null;
  const left = open ? Math.max(0, Math.ceil((openUntil - now) / 1000)) : 0;

  return (
    <main className={`lock-sim${open ? ' open' : ''}`}>
      <div className="lock-icon" aria-hidden>
        {open ? '🔓' : '🔒'}
      </div>
      <h1 role="status" aria-live="assertive">
        {open ? 'Puerta abierta' : 'Puerta cerrada'}
      </h1>
      <p className="lock-count">{open ? `Se cierra en ${left} s` : 'Esperando una orden…'}</p>

      <div className="lock-panel">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <b>Simulador de cerradura</b>
          <span className={`badge ${conn === 'on' ? 'ok' : 'warn'}`}>
            {conn === 'on' ? 'conectado' : conn === 'connecting' ? 'conectando…' : conn === 'error' ? 'sin broker' : 'sin tópico'}
          </span>
        </div>
        <form
          className="stack"
          style={{ gap: 8 }}
          onSubmit={(e) => {
            e.preventDefault();
            setTopic(topicInput.trim());
          }}
        >
          <label>
            Tópico de órdenes
            <input
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              placeholder="portero/edificio/<id>/cerradura"
              required
            />
          </label>
          <label>
            Broker (MQTT sobre WebSocket)
            <input value={broker} onChange={(e) => setBroker(e.target.value.trim())} required />
          </label>
          <button className="btn small primary">Escuchar</button>
        </form>
        {conn === 'error' && (
          <p className="small" style={{ margin: 0, color: '#ffb4a6' }}>
            No se pudo conectar al broker. En desarrollo: <code>docker compose up -d mosquitto</code> (puerto 9001).
          </p>
        )}
        {log.length > 0 && (
          <ul className="lock-log">
            {log.map((l, i) => (
              <li key={i}>
                {l.at} · {l.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
