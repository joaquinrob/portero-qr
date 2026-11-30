import { APIRequestContext, BrowserContext, expect, Page, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// Portero: lo que ve el visitante al escanear el cartel. Ubicación simulada en la puerta y lejos,
// búsqueda de unidades y entrada con un pase de invitado. La llamada (WebRTC) no se prueba acá:
// necesita dos navegadores con micrófono; para eso está /dev/llamada.

const PASSWORD = 'Portero2026!';
const stamp = Date.now().toString(36);
const GUEST = `E2E Visita ${stamp}`;

let qrToken = '';
let building = { latitude: 0, longitude: 0 };
let residentToken = '';
let passId = '';
let passCode = '';

async function apiCall<T>(
  request: APIRequestContext,
  method: 'get' | 'post' | 'delete',
  path: string,
  opts: { token?: string; data?: unknown } = {},
) {
  const res = await request[method](`/api${path}`, {
    headers: opts.token ? { Authorization: `Bearer ${opts.token}` } : {},
    data: opts.data,
  });
  expect(res.ok(), `${method.toUpperCase()} ${path} → ${res.status()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

const login = (request: APIRequestContext, email: string) =>
  apiCall<{ accessToken: string }>(request, 'post', '/auth/login', { data: { email, password: PASSWORD, captchaToken: 'e2e' } });

/** Cada test entra como un celular nuevo, así no lo frena el límite de llamadas por dispositivo. */
async function openPortero(page: Page, context: BrowserContext, where: { latitude: number; longitude: number }) {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ ...where, accuracy: 10 });
  await page.addInitScript((id) => localStorage.setItem('portero.deviceId', id), randomUUID());
  await page.goto(`/q/${qrToken}`);
  await expect(page.getByRole('heading', { name: 'Edificio Alsina', level: 1 })).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ request }) => {
  const admin = (await login(request, 'administracion@portero.local')).accessToken;
  const info = await apiCall<{ latitude: number | null; longitude: number | null }>(request, 'get', '/admin/building', { token: admin });
  expect(info.latitude, 'el edificio del seed tiene que tener ubicación').not.toBeNull();
  building = { latitude: info.latitude!, longitude: info.longitude! };
  qrToken = (await apiCall<{ token: string }>(request, 'get', '/admin/building/qr', { token: admin })).token;

  residentToken = (await login(request, 'residente1@portero.local')).accessToken;
  const now = Date.now();
  const pass = await apiCall<{ id: string; code: string }>(request, 'post', '/me/guest-passes', {
    token: residentToken,
    data: { guestName: GUEST, validFrom: new Date(now - 60_000).toISOString(), validTo: new Date(now + 3600_000).toISOString() },
  });
  passId = pass.id;
  passCode = pass.code;
});

test.afterAll(async ({ request }) => {
  if (passId) await request.delete(`/api/me/guest-passes/${passId}`, { headers: { Authorization: `Bearer ${residentToken}` } });
});

test('un QR que no existe avisa que el cartel no sirve', async ({ page }) => {
  await page.goto('/q/esto-no-es-un-token');
  await expect(page.locator('.portero-problem')).toContainText('Este código QR no sirve');
});

test('desde lejos no deja llamar', async ({ page, context }) => {
  // Un grado de latitud: unos 111 km
  await openPortero(page, context, { latitude: building.latitude + 1, longitude: building.longitude });
  await page.getByRole('button', { name: 'Compartir ubicación y continuar' }).click();

  const alert = page.locator('.portero-problem');
  await expect(alert).toContainText('Estás lejos del edificio');
  await expect(alert.getByRole('button', { name: 'Volver a intentar' })).toBeVisible();
  await expect(page.getByLabel('Buscá el departamento')).toHaveCount(0);
});

test('en la puerta: busca unidades y abre la de un residente', async ({ page, context }) => {
  await openPortero(page, context, building);
  await page.getByRole('button', { name: 'Compartir ubicación y continuar' }).click();

  const search = page.getByLabel('Buscá el departamento');
  await expect(search).toBeVisible();
  await expect(page.locator('.unit-item').first()).toBeVisible();

  await search.fill('1a');
  const units = page.locator('.unit-item');
  await expect(units).toHaveCount(1);
  await expect(units.first()).toContainText('1° A');

  await search.fill('zzz-no-existe');
  await expect(page.getByText('No hay unidades que coincidan')).toBeVisible();

  await search.fill('1a');
  await units.first().click();
  await expect(page.getByRole('heading', { name: '1° A', level: 2 })).toBeVisible();
  await expect(page.getByLabel(/dejale un mensaje/i)).toBeVisible();
  await page.getByRole('button', { name: '← Elegir otra unidad' }).click();
  await expect(search).toBeVisible();
});

test('el invitado entra con su código y se avisa una sola vez', async ({ page, context }) => {
  await openPortero(page, context, building);
  await page.getByRole('button', { name: 'Compartir ubicación y continuar' }).click();
  await page.getByRole('button', { name: 'Tengo un pase de invitado' }).click();

  await page.getByLabel('Código que te pasaron').fill(passCode.toLowerCase());
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText(GUEST)).toBeVisible();
  await page.getByRole('button', { name: 'Avisar que llegué' }).click();

  await expect(page.getByRole('heading', { name: '¡Bienvenido!' })).toBeVisible();
  await expect(page.getByText(/Le avisamos al .+ que llegaste/)).toBeVisible();

  // El mismo código ya no sirve
  await page.getByRole('button', { name: 'Volver al listado' }).click();
  await page.getByRole('button', { name: 'Tengo un pase de invitado' }).click();
  await page.getByLabel('Código que te pasaron').fill(passCode);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText('Este pase ya fue usado.')).toBeVisible();
});
