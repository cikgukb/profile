import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import worker from '../src/events';

const origin = 'https://cikgukb.my';
const password = 'test-only-event-admin-password';
const mf = new Miniflare(convertV4MiniflareOptions({
  modules: true, script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: '2026-09-10', d1Databases: ['DB'], r2Buckets: ['POSTERS']
}));
let env;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5aEAAAAASUVORK5CYII=', 'base64');

before(async () => {
  const DB = await mf.getD1Database('DB');
  const POSTERS = await mf.getR2Bucket('POSTERS');
  for (const file of ['0001_events.sql', '0002_import_calendar.sql']) {
    const sql = await readFile(new URL('../events-migrations/' + file, import.meta.url), 'utf8');
    if (file.startsWith('0001')) {
      for (const statement of sql.split(';').filter(text => text.trim())) await DB.prepare(statement).run();
    } else await DB.prepare(sql).run();
  }
  env = { DB, POSTERS, ALLOWED_ORIGINS: origin, EVENTS_ADMIN_PASSWORD: password };
});
after(() => mf.dispose());

async function request(path = '', options = {}) {
  const headers = new Headers(options.headers);
  if (!headers.has('Origin')) headers.set('Origin', origin);
  const pending = [];
  const response = await worker.fetch(new Request('https://events.test/api/events' + path, { ...options, headers }), env,
    { waitUntil(task) { pending.push(task); } });
  await Promise.all(pending);
  return response;
}

function login(value, ip = '192.0.2.10') {
  return request('/admin/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
    body: JSON.stringify({ password: value })
  });
}

function eventForm(overrides = {}, picture = png) {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    title: 'Kelas ujian', date: '2027-01-08', endDate: '2027-01-09',
    registrationUrl: 'https://example.com/form', ctaLabel: 'Daftar', revision: '0', ...overrides
  })) form.set(key, value);
  if (picture) form.set('poster', new Blob([picture], { type: 'image/png' }), 'poster.png');
  return form;
}

test('public feed imports four records and private routes require a valid session and origin', async () => {
  const publicResponse = await request();
  assert.equal(publicResponse.headers.get('Access-Control-Allow-Origin'), origin);
  const { events } = await publicResponse.json();
  assert.equal(events.length, 4);
  assert(events.every(event => !event.poster && !Object.hasOwn(event, 'revision')));
  assert.equal((await request('/admin/items')).status, 401);
  assert.equal((await request('/admin/items', { headers: { Origin: 'https://other.test' } })).status, 403);
  for (let i = 0; i < 6; i++) assert.equal((await login('wrong', '192.0.2.22')).status, 401);
  assert.equal((await login(password, '192.0.2.22')).status, 429);
});

test('publish, replace, archive from public view, and republish with revision checks', async () => {
  const { token } = await (await login(password)).json();
  const headers = { Authorization: 'Bearer ' + token };
  const id = crypto.randomUUID();
  const path = '/admin/items/' + id;
  const put = (form) => request(path, { method: 'PUT', headers, body: form });

  for (const override of [
    { endDate: '2027-01-01' }, { date: '2027-02-30' }, { title: ' ' },
    { registrationUrl: 'javascript:alert(1)' }, { registrationUrl: 'https://example.com', ctaLabel: '' }
  ]) assert.equal((await put(eventForm(override))).status, 400);
  assert.equal((await put(eventForm({}, null))).status, 400);
  assert.equal((await put(eventForm({}, Buffer.from('fake poster')))).status, 400);
  assert.equal((await put(eventForm({}, new Uint8Array(5 * 1024 * 1024 + 1)))).status, 413);

  const firstResponse = await put(eventForm());
  assert.equal(firstResponse.status, 201);
  const first = await firstResponse.json();
  const publicPoster = first.poster.replace('/api/events', '');
  assert.equal((await request(publicPoster)).headers.get('Content-Type'), 'image/png');
  assert((await (await request()).json()).events.some(event => event.id === id && event.ctaLabel.ms === 'Daftar'));
  assert.equal((await put(eventForm())).status, 409);

  const secondResponse = await put(eventForm({ revision: '1', title: 'Kelas dikemas kini' }));
  assert.equal(secondResponse.status, 200);
  const second = await secondResponse.json();
  assert.notEqual(first.poster, second.poster);
  assert.equal((await request(publicPoster)).status, 404);

  const deleted = await request(path, { method: 'DELETE', headers: { ...headers, 'If-Match': '2' } });
  assert.equal(deleted.status, 200);
  assert(!(await (await request()).json()).events.some(event => event.id === id));
  assert.equal((await request(second.poster.replace('/api/events', ''))).status, 404);
  assert.equal((await request(second.poster.replace('/api/events/', '/admin/'), { headers })).status, 200);

  const republished = await put(eventForm({ revision: '3' }, null));
  assert.equal(republished.status, 200);
  assert.equal((await republished.json()).poster, second.poster);
  assert.equal((await request('/admin/session', { method: 'DELETE', headers })).status, 204);
  assert.equal((await request('/admin/items', { headers })).status, 401);
});
