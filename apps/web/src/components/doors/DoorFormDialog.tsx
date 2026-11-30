'use client';

import { FormEvent, useState } from 'react';
import { Modal } from '@/components/Shell';
import { api } from '@/lib/api';
import { Door, DoorDetail } from '@/lib/doors';

/** Alta y modificación de una puerta (listado y ficha). Sin `door` es una puerta nueva. */
export function DoorFormDialog({
  door,
  onClose,
  onSaved,
}: {
  door?: Door;
  onClose: () => void;
  onSaved: (door: DoorDetail) => void;
}) {
  const [name, setName] = useState(door?.name ?? '');
  const [location, setLocation] = useState(door?.location ?? '');
  const [mqttTopic, setMqttTopic] = useState(door?.mqttTopic ?? '');
  const [openSeconds, setOpenSeconds] = useState(door?.openSeconds ?? 5);
  const [isMain, setIsMain] = useState(door?.isMain ?? false);
  const [active, setActive] = useState(door?.active ?? true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    const body = {
      name,
      location: location.trim() || null,
      openSeconds,
      active,
      // Solo se manda para marcarla: la principal se cambia eligiendo otra
      ...(isMain && !door?.isMain ? { isMain: true } : {}),
      ...(door ? (mqttTopic.trim() ? { mqttTopic: mqttTopic.trim() } : {}) : { mqttTopic: mqttTopic.trim() || null }),
    };
    try {
      const saved = door
        ? await api<DoorDetail>(`/admin/doors/${door.id}`, { method: 'PATCH', body })
        : await api<DoorDetail>('/admin/doors', { body });
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Modal title={door ? `Editar · ${door.name}` : 'Nueva puerta'} onClose={onClose}>
      <form className="stack" onSubmit={onSubmit} aria-label={door ? 'Editar puerta' : 'Nueva puerta'}>
        <label>
          Nombre
          <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej.: Cochera" />
        </label>
        <label>
          Ubicación (opcional)
          <input maxLength={120} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Ej.: Portón del subsuelo" />
        </label>
        <label>
          Tópico MQTT{door ? '' : ' (opcional)'}
          <input
            value={mqttTopic}
            onChange={(e) => setMqttTopic(e.target.value)}
            maxLength={150}
            required={!!door}
            placeholder="Vacío: se arma con el nombre"
            spellCheck={false}
          />
          <span className="small muted">Donde escucha el ESP32 de esta puerta. Sin espacios, tildes ni + / #.</span>
        </label>
        <label>
          Tiempo de apertura: <b>{openSeconds} s</b>
          <input type="range" min={1} max={60} value={openSeconds} onChange={(e) => setOpenSeconds(Number(e.target.value))} aria-label="Segundos de apertura" />
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Activa (los residentes la pueden abrir)
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={isMain} disabled={door?.isMain} onChange={(e) => setIsMain(e.target.checked)} />
          Puerta principal (la que se abre desde una llamada)
        </label>
        {door?.isMain && (
          <p className="small muted" style={{ margin: 0 }}>
            Para cambiar la principal, marcá otra puerta como principal.
          </p>
        )}
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={saving}>
          {saving ? 'Guardando…' : door ? 'Guardar cambios' : 'Crear puerta'}
        </button>
      </form>
    </Modal>
  );
}
