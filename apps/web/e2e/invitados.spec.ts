import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Pases de invitado del residente: alta → ficha → listado con búsqueda, filtro y orden → edición →
// exportaciones → anulación. Los pases no se borran (la baja es lógica), así que cada corrida usa
// nombres propios y anula al final lo que haya quedado vigente.

const RESIDENT = { email: 'residente1@portero.local', password: 'Portero2026!' };
const stamp = Date.now().toString(36);
const NAME = `E2E Invitada ${stamp}`;
const LATER = `E2E Próximo ${stamp}`;
const HOUR = 3600_000;

let token = '';
const created: string[] = [];

async function apiCall<T>(request: APIRequestContext, method: 'get' | 'post' | 'delete', path: string, data?: unknown) {
  const res = await request[method](`/api${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    data,
  });
  expect(res.ok(), `${method.toUpperCase()} ${path} → ${res.status()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

async function loginAs(page: Page) {
  await page.addInitScript((t) => localStorage.setItem('portero.token', t), token);
}

async function searchPasses(page: Page) {
  await page.goto('/residente/invitados');
  await expect(page.getByRole('heading', { name: 'Invitados', level: 1 })).toBeVisible();
  await page.getByPlaceholder('Buscar por invitado o código').fill(stamp);
}

const rows = (page: Page) => page.locator('tbody tr.clickable');

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ request }) => {
  const login = await apiCall<{ accessToken: string }>(request, 'post', '/auth/login', { ...RESIDENT, captchaToken: 'e2e' });
  token = login.accessToken;
  // Un segundo pase que empieza mañana, para probar el filtro y el orden
  const tomorrow = Date.now() + 24 * HOUR;
  const later = await apiCall<{ id: string }>(request, 'post', '/me/guest-passes', {
    guestName: LATER,
    validFrom: new Date(tomorrow).toISOString(),
    validTo: new Date(tomorrow + 2 * HOUR).toISOString(),
  });
  created.push(later.id);
});

test.afterAll(async ({ request }) => {
  for (const id of created) {
    await request.delete(`/api/me/guest-passes/${id}`, { headers: { Authorization: `Bearer ${token}` } });
  }
});

test('alta de un pase y su ficha con el código', async ({ page }) => {
  await loginAs(page);
  await page.goto('/residente/invitados');
  await page.getByRole('link', { name: 'Nuevo pase' }).click();
  await expect(page.getByRole('heading', { name: 'Nuevo pase de invitado', level: 1 })).toBeVisible();

  await page.getByLabel('Nombre del invitado').fill(NAME);
  await page.getByRole('button', { name: 'Crear pase' }).click();

  await expect(page).toHaveURL(/\/residente\/invitados\/(?!nuevo$)[\w-]+$/);
  created.push(page.url().split('/').pop()!);
  await expect(page.getByRole('heading', { name: 'Detalle del pase', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: NAME, level: 2 })).toBeVisible();
  await expect(page.getByLabel('Estado', { exact: true })).toHaveValue('Vigente');
  // Código de 6 caracteres sin letras ni números que se confundan
  await expect(page.getByLabel('Código', { exact: true })).toHaveValue(/^[A-HJKMNP-Z2-9]{6}$/);
});

test('listado: búsqueda, filtro por estado y orden', async ({ page }) => {
  await loginAs(page);
  await searchPasses(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.locator('.pager')).toContainText('de 2 pases');

  await page.getByLabel('Estado').selectOption({ label: 'Próximo' });
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText(LATER);

  await page.getByLabel('Estado').selectOption({ label: 'Todos los estados' });
  await expect(rows(page)).toHaveCount(2);

  // El primer clic ordena de mayor a menor y el segundo lo invierte. "E2E Invitada" < "E2E Próximo"
  const invitado = page.getByRole('button', { name: /^Invitado/ });
  await invitado.click();
  await expect(page.locator('th[aria-sort="descending"]')).toContainText('Invitado');
  await expect(rows(page).first()).toContainText(LATER);
  await invitado.click();
  await expect(page.locator('th[aria-sort="ascending"]')).toContainText('Invitado');
  await expect(rows(page).first()).toContainText(NAME);

  // La fila lleva a la ficha
  await rows(page).filter({ hasText: NAME }).click();
  await expect(page).toHaveURL(new RegExp(`/residente/invitados/${created[1]}$`));
});

test('edición del nombre y el horario', async ({ page, request }) => {
  await loginAs(page);
  await page.goto(`/residente/invitados/${created[1]}`);
  await page.getByRole('button', { name: 'Editar' }).click();

  await page.getByLabel('Invitado').fill(`${NAME} y familia`);
  // Seis horas más, redondeado al minuto y escrito en la hora de Buenos Aires (la del navegador del test)
  const until = new Date(Math.floor((Date.now() + 6 * HOUR) / 60_000) * 60_000);
  const local = until.toLocaleString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }).slice(0, 16).replace(' ', 'T');
  await page.getByLabel('Hasta').fill(local);
  await page.getByRole('button', { name: 'Guardar' }).click();

  await expect(page.getByText('Cambios guardados')).toBeVisible();
  await expect(page.getByRole('heading', { name: `${NAME} y familia`, level: 2 })).toBeVisible();
  const saved = await apiCall<{ validTo: string }>(request, 'get', `/me/guest-passes/${created[1]}`);
  expect(new Date(saved.validTo).getTime()).toBe(until.getTime());
});

test('exportaciones con el filtro de la búsqueda', async ({ page }) => {
  await loginAs(page);
  await searchPasses(page);
  await expect(rows(page)).toHaveCount(2);

  const save = async (button: string) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
    return { name: download.suggestedFilename(), body: readFileSync((await download.path())!) };
  };

  const csv = await save('Exportar CSV');
  expect(csv.name).toMatch(/^pases-de-invitado-\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = csv.body.toString('utf8').replace(/^﻿/, '').trim().split('\r\n');
  expect(lines[0]).toBe('Código;Invitado;Unidad;Desde;Hasta;Estado;Usado;Creado por');
  expect(lines).toHaveLength(3); // encabezado + los 2 de la búsqueda
  expect(lines.some((l) => l.includes(`;${NAME} y familia;`))).toBeTruthy();

  const xlsx = await save('Exportar Excel');
  expect(xlsx.name).toMatch(/\.xlsx$/);
  expect(xlsx.body.subarray(0, 2).toString('latin1')).toBe('PK');

  const pdf = await save('Exportar PDF');
  expect(pdf.name).toMatch(/\.pdf$/);
  expect(pdf.body.subarray(0, 4).toString('latin1')).toBe('%PDF');
});

test('anular un pase', async ({ page }) => {
  await loginAs(page);
  await page.goto(`/residente/invitados/${created[1]}`);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Anular' }).click();

  await expect(page.getByText('Pase anulado')).toBeVisible();
  await expect(page.getByLabel('Estado', { exact: true })).toHaveValue('Anulado');
  // Anulado ya no se puede editar
  await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0);
});
