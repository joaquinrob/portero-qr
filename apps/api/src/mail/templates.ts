// Plantillas HTML de los correos. Estilos inline porque los clientes de correo ignoran <style>.

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Sitio público del portero (Render). En otro despliegue se toma de PUBLIC_WEB_URL. */
const siteUrl = () => (process.env.PUBLIC_WEB_URL || 'https://portero-qr-g26-web.onrender.com').replace(/\/$/, '');

function layout(title: string, body: string) {
  const site = siteUrl();
  return `<!doctype html>
<html lang="es"><body style="margin:0;background:#f6f4ef;font-family:Arial,Helvetica,sans-serif;color:#18191d">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:10px;overflow:hidden;border:1px solid #e3dfd4">
      <tr><td style="background:#18191d;color:#fff;padding:18px 24px;font-size:16px;font-weight:bold">
        Portero <span style="color:#e8a33d">QR</span>
      </td></tr>
      <tr><td style="padding:24px">
        <h1 style="font-size:20px;margin:0 0 12px">${escape(title)}</h1>
        ${body}
      </td></tr>
      <tr><td style="padding:14px 24px;color:#6b6b70;font-size:12px;border-top:1px solid #e3dfd4">
        Este es un correo automático, no lo respondas.<br>
        <a href="${site}" style="color:#6b6b70">${escape(site.replace(/^https?:\/\//, ''))}</a>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

function button(href: string, text: string) {
  return `<p style="margin:20px 0"><a href="${href}" style="background:#e8a33d;color:#18191d;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;display:inline-block">${escape(text)}</a></p>
<p style="color:#6b6b70;font-size:12px;word-break:break-all">Si el botón no funciona, copiá este enlace: ${href}</p>`;
}

const ROLE_TEXT: Record<string, string> = {
  BUILDING_ADMIN: 'administrar el edificio',
  RESIDENT: 'recibir las visitas de tu unidad',
};

export function invitationEmail(p: {
  name: string;
  role: string;
  buildingName: string;
  unitLabel?: string | null;
  link: string;
}) {
  const what = ROLE_TEXT[p.role] ?? 'usar el sistema';
  const unit = p.unitLabel ? ` (unidad <b>${escape(p.unitLabel)}</b>)` : '';
  return {
    subject: `Invitación al portero de ${p.buildingName}`,
    html: layout(
      `Hola, ${p.name}`,
      `<p>Te invitaron a <b>${escape(p.buildingName)}</b>${unit} para ${what} con el portero virtual.</p>
       <p>Creá tu contraseña para activar la cuenta. La invitación vence en 7 días.</p>
       ${button(p.link, 'Aceptar invitación')}`,
    ),
  };
}

export function passwordResetEmail(p: { name: string; link: string }) {
  return {
    subject: 'Recuperar contraseña',
    html: layout(
      `Hola, ${p.name}`,
      `<p>Recibimos un pedido para cambiar tu contraseña. El enlace vence en 60 minutos.</p>
       ${button(p.link, 'Elegir nueva contraseña')}
       <p style="color:#6b6b70;font-size:13px">Si no lo pediste, ignorá este correo: tu contraseña sigue igual.</p>`,
    ),
  };
}

export function announcementEmail(p: { buildingName: string; title: string; body: string }) {
  const paragraphs = escape(p.body)
    .split(/\n{2,}/)
    .map((x) => `<p>${x.replace(/\n/g, '<br>')}</p>`)
    .join('');
  return {
    subject: `${p.buildingName}: ${p.title}`,
    html: layout(p.title, `<p style="color:#6b6b70;font-size:13px">Comunicado de la administración de ${escape(p.buildingName)}</p>${paragraphs}`),
  };
}
