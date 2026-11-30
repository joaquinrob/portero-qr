import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Módulo 03 · Puertas (JM): la pantalla de la administración de punta a punta.
// Alta → ficha → edición → búsqueda → paginado → orden → filtro → exportaciones → probar apertura
// con el simulador de cerradura (MQTT real) → baja. Cada corrida usa un sufijo propio y borra lo que crea.

const ADMIN = { email: 'administracion@portero.local', password: 'Portero2026!' };
const stamp = Date.now().toString(36);
const NAME = `E2E Portón ${stamp}`;
const EXTRA = 11; // con la del alta son 12: dos páginas de 10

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

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ request }) => {
  const login = await apiCall<{ accessToken: string }>(request, 'post', '/auth/login', {
    ...ADMIN,
    captchaToken: 'e2e',
  });
  token = login.accessToken;
});

test.afterAll(async ({ request }) => {
  for (const id of created) {
    await request.delete(`/api/admin/doors/${id}`, { headers: { Authorization: `Bearer ${token}` } });
  }
});

test('alta de una puerta, ficha y edición', async ({ page }) => {
  await loginAs(page);
  await page.goto('/admin/puertas');
  await expect(page.getByRole('heading', { name: 'Puertas', level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Nueva puerta' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nueva puerta' });
  await dialog.getByLabel('Nombre').fill(NAME);
  await dialog.getByLabel('Ubicación (opcional)').fill('Portón del subsuelo');
  await dialog.getByRole('button', { name: 'Crear puerta' }).click();

  // Después del alta va directo a la ficha
  await expect(page).toHaveURL(/\/admin\/puertas\/[\w-]+$/);
  created.push(page.url().split('/').pop()!);
  await expect(page.getByRole('heading', { name: NAME, level: 1 })).toBeVisible();
  await expect(page.getByLabel('Tópico MQTT')).toHaveValue(new RegExp(`/puerta/e2e-porton-${stamp}$`));
  await expect(page.getByText('Esta puerta todavía no se abrió desde la app.')).toBeVisible();

  // Nombre repetido: el formulario muestra el error de la API
  await page.goto('/admin/puertas');
  await page.getByRole('button', { name: 'Nueva puerta' }).click();
  const again = page.getByRole('dialog', { name: 'Nueva puerta' });
  await again.getByLabel('Nombre').fill(NAME);
  await again.getByRole('button', { name: 'Crear puerta' }).click();
  await expect(again.getByText('Ya hay una puerta con ese nombre')).toBeVisible();
  await again.getByRole('button', { name: 'Cerrar' }).click();

  // Edición desde la ficha
  await page.goto(`/admin/puertas/${created[0]}`);
  await page.getByRole('button', { name: 'Editar' }).click();
  const edit = page.getByRole('dialog', { name: `Editar · ${NAME}` });
  await edit.getByLabel('Ubicación (opcional)').fill('Rampa de la cochera');
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Puerta actualizada')).toBeVisible();
  await expect(page.getByLabel('Ubicación', { exact: true })).toHaveValue('Rampa de la cochera');
});

test('búsqueda, paginado, orden y filtro', async ({ page, request }) => {
  for (let i = 1; i <= EXTRA; i++) {
    const n = String(i).padStart(2, '0');
    const door = await apiCall<{ id: string }>(request, 'post', '/admin/doors', {
      name: `E2E Lote ${stamp} ${n}`,
      mqttTopic: `e2e/${stamp}/lote-${n}`,
      active: i % 3 !== 0, // 03, 06, 09 desactivadas
    });
    created.push(door.id);
  }

  await loginAs(page);
  await page.goto('/admin/puertas');
  await page.getByRole('searchbox', { name: 'Buscar puertas' }).fill(stamp);

  const pager = page.locator('.pager');
  await expect(pager).toContainText('1–10 de 12 puertas');
  await expect(page.locator('tbody tr')).toHaveCount(10);
  // Orden por nombre ascendente: "E2E Lote … 01" va primero, "E2E Portón" último (página 2)
  await expect(page.locator('tbody tr').first()).toContainText(`E2E Lote ${stamp} 01`);
  await pager.getByRole('button', { name: 'Siguiente' }).click();
  await expect(pager).toContainText('11–12 de 12 puertas');
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await expect(page.locator('tbody tr').last()).toContainText(NAME);

  // Registros por página
  await pager.getByLabel('Por página').selectOption('20');
  await expect(pager).toContainText('1–12 de 12 puertas');

  // Click en el encabezado: invierte el orden
  await page.getByRole('button', { name: /^Puerta/ }).click();
  await expect(page.locator('tbody tr').first()).toContainText(NAME);
  await expect(page.locator('tbody tr').last()).toContainText(`E2E Lote ${stamp} 01`);

  // Filtro de estado
  await page.getByRole('combobox', { name: 'Estado' }).selectOption('false');
  await expect(pager).toContainText('1–3 de 3 puertas');
  await expect(page.locator('tbody tr').filter({ hasText: 'Desactivada' })).toHaveCount(3);

  // Búsqueda por tópico, sin resultados y vuelta
  await page.getByRole('combobox', { name: 'Estado' }).selectOption('');
  await page.getByRole('searchbox', { name: 'Buscar puertas' }).fill(`${stamp}/lote-07`);
  await expect(pager).toContainText('1–1 de 1 puertas');
  await page.getByRole('searchbox', { name: 'Buscar puertas' }).fill(`${stamp}-no-existe`);
  await expect(page.getByText('No hay puertas para los filtros elegidos.')).toBeVisible();
});

test('exporta la tabla filtrada a CSV, Excel y PDF', async ({ page }) => {
  await loginAs(page);
  await page.goto('/admin/puertas');
  await page.getByRole('searchbox', { name: 'Buscar puertas' }).fill(stamp);
  await expect(page.locator('.pager')).toContainText('de 12 puertas');

  const save = async (button: string) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
    return { name: download.suggestedFilename(), body: readFileSync((await download.path())!) };
  };

  const csv = await save('Exportar CSV');
  expect(csv.name).toMatch(/^puertas-\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = csv.body.toString('utf8').replace(/^﻿/, '').trim().split('\r\n');
  expect(lines[0]).toBe(
    'Nombre;Ubicación;Tópico MQTT;Segundos;Principal;Activa;Estado;Último aviso;Aperturas 30 días;Última apertura;Alta',
  );
  expect(lines).toHaveLength(13); // encabezado + las 12 del filtro, no todo el edificio
  expect(lines.some((l) => l.startsWith(`${NAME};Rampa de la cochera;`))).toBeTruthy();

  const xlsx = await save('Exportar Excel');
  expect(xlsx.name).toMatch(/\.xlsx$/);
  expect(xlsx.body.subarray(0, 2).toString('latin1')).toBe('PK'); // zip de Office

  const pdf = await save('Exportar PDF');
  expect(pdf.name).toMatch(/\.pdf$/);
  expect(pdf.body.subarray(0, 4).toString('latin1')).toBe('%PDF');
});

test('probar apertura: el simulador de cerradura recibe la orden por MQTT y confirma', async ({ page, context }) => {
  await loginAs(page);
  await page.goto(`/admin/puertas/${created[0]}`);
  const topic = await page.getByLabel('Tópico MQTT').inputValue();

  // El simulador en otra pestaña, como la tablet de la portería
  const lock = await context.newPage();
  await lock.goto(`/simulador/cerradura?topic=${encodeURIComponent(topic)}`);
  await expect(lock.getByText('conectado', { exact: true })).toBeVisible();
  await expect(lock.getByRole('status')).toHaveText('Puerta cerrada');

  await page.getByRole('button', { name: 'Probar apertura' }).click();
  await expect(page.getByText(/Orden enviada/)).toBeVisible();

  await expect(lock.getByRole('status')).toHaveText('Puerta abierta');
  await expect(lock.getByText(/Orden de apertura · 5 s/)).toBeVisible();

  // La ficha muestra la apertura confirmada por la cerradura y el estado que informó
  await page.reload();
  const row = page.locator('tbody tr').first();
  await expect(row).toContainText('Administración');
  await expect(row).toContainText('Confirmó');
  await expect(page.locator('.stat-row')).toContainText('1En total');
  await lock.close();
});

test('baja de la puerta desde la ficha', async ({ page }) => {
  await loginAs(page);
  await page.goto(`/admin/puertas/${created[0]}`);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Eliminar' }).click();
  await expect(page).toHaveURL(/\/admin\/puertas$/);

  await page.getByRole('searchbox', { name: 'Buscar puertas' }).fill(NAME);
  await expect(page.getByText('No hay puertas para los filtros elegidos.')).toBeVisible();
  created.shift(); // ya no existe

  // La ficha borrada da error en vez de romper la pantalla
  await page.goto(`/admin/puertas/${'x'.repeat(20)}`);
  await expect(page.getByText('No se encontró la puerta')).toBeVisible();
});
