'use client';

import { FormEvent, useState } from 'react';
import { Modal } from '@/components/Shell';
import { api } from '@/lib/api';
import { MemberRole } from '@/lib/types';

/** Invitar a un residente a una unidad. Se usa en el listado de unidades y en la ficha. */
export function InviteResidentDialog({
  unit,
  onClose,
  onDone,
}: {
  unit: { id: string; label: string; members: unknown[] };
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [memberRole, setMemberRole] = useState<MemberRole>(unit.members.length ? 'CONVIVIENTE' : 'TITULAR');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSending(true);
    try {
      await api(`/admin/units/${unit.id}/invitations`, { body: { name, email, memberRole } });
      onDone(`Invitación enviada a ${email}`);
    } catch (err) {
      setError((err as Error).message);
      setSending(false);
    }
  }

  return (
    <Modal title={`Invitar residente · ${unit.label}`} onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <label>Nombre<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Correo<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>
          Rol en la unidad
          <select value={memberRole} onChange={(e) => setMemberRole(e.target.value as MemberRole)}>
            <option value="TITULAR">Titular</option>
            <option value="CONVIVIENTE">Conviviente</option>
          </select>
        </label>
        <p className="muted small" style={{ margin: 0 }}>Le llega un correo para crear su contraseña. La invitación vence en 7 días.</p>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={sending}>{sending ? 'Enviando…' : 'Enviar invitación'}</button>
      </form>
    </Modal>
  );
}
