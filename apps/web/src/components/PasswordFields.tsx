'use client';

/** Contraseña + confirmación. Validar con `passwordError()` antes de enviar. */
export function PasswordFields({
  password,
  confirm,
  onPassword,
  onConfirm,
  label = 'Contraseña nueva',
}: {
  password: string;
  confirm: string;
  onPassword: (v: string) => void;
  onConfirm: (v: string) => void;
  label?: string;
}) {
  return (
    <>
      <label>
        {label}
        <input
          type="password"
          autoComplete="new-password"
          minLength={8}
          maxLength={72}
          required
          value={password}
          onChange={(e) => onPassword(e.target.value)}
        />
        <span className="small muted">Mínimo 8 caracteres.</span>
      </label>
      <label>
        Repetir contraseña
        <input
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => onConfirm(e.target.value)}
        />
      </label>
    </>
  );
}

export function passwordError(password: string, confirm: string) {
  if (password.length < 8) return 'La contraseña debe tener al menos 8 caracteres';
  if (password !== confirm) return 'Las contraseñas no coinciden';
  return '';
}
