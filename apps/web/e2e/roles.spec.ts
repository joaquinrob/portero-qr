import { expect, Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Perfiles: cada usuario del seed entra por el formulario de /ingresar, cae en su propio inicio,
// ve solo el menú de su perfil y no puede entrar a las secciones de los otros (ni por la web
// ni pidiéndole directo a la API). Necesita el seed y el captcha desactivado (sin RECAPTCHA_SECRET).

const PASSWORD = 'Portero2026!';

interface RoleCase {
  role: string;
  email: string;
  home: string;
  heading: string | RegExp;
  nav: string[];
  /** Secciones de otros perfiles: la web lo devuelve a `home`. */
  forbidden: string[];
  /** Endpoints de otros perfiles: la API responde 403. */
  forbiddenApi: string[];
  /** Un endpoint propio, para comprobar que el token sí sirve. */
  ownApi: string;
}

const ROLES: RoleCase[] = [
  {
    role: 'Administrador del sistema',
    email: 'admin@portero.local',
    home: '/plataforma',
    heading: 'Métricas de uso',
    nav: ['Métricas de uso', 'Edificios', 'Usuarios y perfiles', 'Reportes y bloqueos'],
    forbidden: ['/admin/unidades', '/residente'],
    forbiddenApi: ['/admin/units', '/admin/doors', '/me/unit'],
    ownApi: '/platform/buildings',
  },
  {
    role: 'Administración del edificio',
    email: 'administracion@portero.local',
    home: '/admin',
    heading: 'Edificio Alsina',
    nav: ['Panel', 'Unidades y residentes', 'Cerradura', 'Puertas', 'Historial de visitas'],
    forbidden: ['/plataforma/usuarios', '/residente/invitados'],
    forbiddenApi: ['/platform/users', '/me/unit', '/doors'],
    ownApi: '/admin/units',
  },
  {
    role: 'Residente',
    email: 'residente1@portero.local',
    home: '/residente',
    heading: /^Hola, Lucía Fernández/,
    nav: ['Inicio', 'Mi unidad', 'Invitados', 'Historial'],
    forbidden: ['/admin/puertas', '/plataforma'],
    forbiddenApi: ['/admin/units', '/admin/units/export?format=csv', '/admin/doors', '/platform/metrics'],
    ownApi: '/me/unit',
  },
];

async function login(page: Page, email: string) {
  await page.goto('/ingresar');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

const sidebar = (page: Page) => page.locator('nav.sidebar');

test('sin sesión, cualquier sección privada manda a /ingresar', async ({ page }) => {
  for (const path of ['/admin', '/admin/unidades', '/residente', '/plataforma']) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/ingresar$/);
  }
});

test('con una contraseña incorrecta no entra', async ({ page }) => {
  await page.goto('/ingresar');
  await page.getByLabel('Correo electrónico').fill('administracion@portero.local');
  await page.getByLabel('Contraseña').fill('no-es-la-clave');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.locator('form .error')).toBeVisible();
  await expect(page).toHaveURL(/\/ingresar$/);
});

for (const r of ROLES) {
  test.describe(r.role, () => {
    test('entra a su inicio y ve solo su menú', async ({ page }) => {
      await login(page, r.email);
      await expect(page).toHaveURL(new RegExp(`${r.home}$`));
      await expect(page.getByRole('heading', { level: 1, name: r.heading })).toBeVisible();

      const links = sidebar(page).getByRole('link');
      for (const item of r.nav) await expect(links.filter({ hasText: item }).first()).toBeVisible();
      await expect(sidebar(page)).toContainText(r.email);

      // Ningún ítem del menú apunta a la sección de otro perfil
      const hrefs = await links.evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
      expect(hrefs.length).toBeGreaterThan(0);
      for (const href of hrefs) expect(href.startsWith(r.home), href).toBeTruthy();
    });

    test('no puede entrar a las secciones de otros perfiles', async ({ page }) => {
      await login(page, r.email);
      await expect(page).toHaveURL(new RegExp(`${r.home}$`));
      for (const path of r.forbidden) {
        await page.goto(path);
        await expect(page, `${r.email} → ${path}`).toHaveURL(new RegExp(`${r.home}$`));
      }
      // Ya con sesión, /ingresar también lo devuelve a su inicio
      await page.goto('/ingresar');
      await expect(page).toHaveURL(new RegExp(`${r.home}$`));
    });

    test('la API le niega los endpoints de otros perfiles', async ({ request }) => {
      const res = await request.post('/api/auth/login', { data: { email: r.email, password: PASSWORD } });
      expect(res.ok()).toBeTruthy();
      const { accessToken } = ((await res.json()) as { data: { accessToken: string } }).data;
      const headers = { Authorization: `Bearer ${accessToken}` };

      expect((await request.get(`/api${r.ownApi}`, { headers })).status(), r.ownApi).toBe(200);
      for (const path of r.forbiddenApi) {
        expect((await request.get(`/api${path}`, { headers })).status(), `${r.email} → ${path}`).toBe(403);
      }
      expect((await request.get(`/api${r.ownApi}`)).status(), 'sin token').toBe(401);
    });

    test('cerrar sesión lo saca de la sección privada', async ({ page }) => {
      await login(page, r.email);
      await expect(page).toHaveURL(new RegExp(`${r.home}$`));
      await sidebar(page).getByRole('button', { name: 'Cerrar sesión' }).click();
      await expect(page).toHaveURL(/\/ingresar$/);
      await page.goto(r.home);
      await expect(page).toHaveURL(/\/ingresar$/);
    });
  });
}

test('la administración exporta las unidades en XLSX, PDF y CSV', async ({ page }) => {
  await login(page, 'administracion@portero.local');
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/admin/unidades');
  await expect(page.getByRole('heading', { level: 1, name: 'Unidades y residentes' })).toBeVisible();

  for (const [label, ext] of [
    ['Excel', 'xlsx'],
    ['PDF', 'pdf'],
    ['CSV', 'csv'],
  ] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: `Exportar ${label}` }).click(),
    ]);
    // La API le pone la fecha al nombre: unidades-AAAA-MM-DD.ext
    const name = download.suggestedFilename();
    expect(name).toMatch(/^unidades-\d{4}-\d{2}-\d{2}\.\w+$/);
    expect(name.endsWith(`.${ext}`), name).toBeTruthy();
    expect(await download.failure()).toBeNull();
  }

  // El CSV respeta la búsqueda
  await page.getByPlaceholder('Buscar por piso, departamento, nombre o correo').fill('Lucía');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar CSV' }).click()]);
  const text = readFileSync((await csv.path())!, 'utf8');
  const lines = text.replace(/^﻿/, '').trim().split(/\r\n/);
  expect(lines[0]).toContain('Unidad;Piso;Depto');
  expect(lines).toHaveLength(2);
  expect(lines[1]).toContain('residente1@portero.local');
});
