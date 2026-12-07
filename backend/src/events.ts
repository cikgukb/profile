type EventsEnv = {
  DB: D1Database;
  POSTERS: R2Bucket;
  ALLOWED_ORIGINS: string;
  EVENTS_ADMIN_PASSWORD?: string;
};

type EventRow = {
  id: string;
  payload: string;
  poster_key: string | null;
  published: number;
  revision: number;
};

const MAX_POSTER = 5 * 1024 * 1024;
const HALF_HOUR = 30 * 60 * 1000;
const EVENT_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
const POSTER_KEY = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

class EventError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  });
}

async function hash(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function boundedBody(request: Request, max: number) {
  if (!request.body) throw new EventError(400, 'Borang kosong.');
  if (Number(request.headers.get('Content-Length')) > max) {
    throw new EventError(413, 'Saiz fail atau maklumat terlalu besar.');
  }
  let size = 0;
  const stream = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > max) throw new EventError(413, 'Saiz fail atau maklumat terlalu besar.');
      controller.enqueue(chunk);
    }
  }));
  return await new Response(stream).arrayBuffer();
}

async function login(request: Request, env: EventsEnv) {
  const secret = env.EVENTS_ADMIN_PASSWORD;
  if (!secret || secret.length < 16) throw new EventError(503, 'Kata laluan Acara belum disediakan.');
  const now = Date.now();
  const period = Math.floor(now / (15 * 60 * 1000));
  const bucket = await hash(secret + ':' + (request.headers.get('CF-Connecting-IP') || 'local') + ':' + period);
  const [, , limit] = await env.DB.batch<{ attempts: number }>([
    env.DB.prepare('DELETE FROM event_login_limits WHERE expires_at<=?').bind(now),
    env.DB.prepare('DELETE FROM event_sessions WHERE expires_at<=?').bind(now),
    env.DB.prepare('INSERT INTO event_login_limits VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts')
      .bind(bucket, (period + 1) * 15 * 60 * 1000)
  ]);
  if (!limit.results[0] || limit.results[0].attempts > 6) {
    throw new EventError(429, 'Terlalu banyak percubaan. Cuba lagi dalam 15 minit.');
  }
  const bytes = await boundedBody(request, 4096);
  let password: unknown;
  try { password = JSON.parse(new TextDecoder().decode(bytes))?.password; }
  catch { throw new EventError(400, 'Borang log masuk tidak sah.'); }

  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  const expected = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(secret));
  if (typeof password !== 'string' || !await crypto.subtle.verify('HMAC', key, expected, new TextEncoder().encode(password))) {
    throw new EventError(401, 'Kata laluan Acara tidak tepat.');
  }

  const token = crypto.randomUUID() + crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO event_sessions VALUES (?,?)').bind(await hash(token), now + HALF_HOUR),
    env.DB.prepare('DELETE FROM event_login_limits WHERE bucket=?').bind(bucket)
  ]);
  return json({ token });
}

async function requireSession(request: Request, env: EventsEnv) {
  const token = request.headers.get('Authorization')?.match(/^Bearer ([0-9a-f-]{72})$/)?.[1];
  if (token) {
    const tokenHash = await hash(token);
    const session = await env.DB.prepare('SELECT 1 FROM event_sessions WHERE token_hash=? AND expires_at>?')
      .bind(tokenHash, Date.now()).first();
    if (session) return tokenHash;
  }
  throw new EventError(401, 'Sesi Acara tamat. Log masuk semula.');
}

function present(row: EventRow, includePrivate = false) {
  return {
    ...JSON.parse(row.payload),
    id: row.id,
    poster: row.poster_key ? '/api/events/poster/' + row.poster_key : '',
    ...(includePrivate ? { published: Boolean(row.published), revision: row.revision } : {})
  };
}

function field(form: FormData, name: string, max: number) {
  const raw = form.get(name);
  if (raw == null) return '';
  if (typeof raw !== 'string' || raw.trim().length > max) throw new EventError(400, 'Medan ' + name + ' tidak sah atau terlalu panjang.');
  return raw.trim();
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

function eventPayload(form: FormData, old: EventRow | null) {
  const prior = old ? JSON.parse(old.payload) : {};
  const translated = (name: string, max: number) => ({
    ms: field(form, name, max), en: field(form, name + 'En', max)
  });
  const title = translated('title', 160);
  const date = field(form, 'date', 10);
  const endDate = field(form, 'endDate', 10) || date;
  if (!title.ms || !validDate(date) || !validDate(endDate) || endDate < date) {
    throw new EventError(400, 'Isi nama program dan julat tarikh yang sah.');
  }
  const registrationUrl = field(form, 'registrationUrl', 2048);
  const ctaLabel = translated('ctaLabel', 50);
  if (Boolean(registrationUrl) !== Boolean(ctaLabel.ms) || (!registrationUrl && ctaLabel.en)) {
    throw new EventError(400, 'Isi teks butang BM dan pautan bersama-sama.');
  }
  if (registrationUrl) {
    const url = URL.canParse(registrationUrl) ? new URL(registrationUrl) : null;
    if (!url || url.protocol !== 'https:' || url.username || url.password) {
      throw new EventError(400, 'Gunakan pautan HTTPS yang sah.');
    }
  }
  const unchangedDate = prior.date === date && (prior.endDate || prior.date) === endDate;
  return {
    ...prior, title, date, endDate, displayDate: unchangedDate ? prior.displayDate : undefined,
    time: field(form, 'time', 100), location: translated('location', 200), summary: translated('summary', 2500),
    registrationUrl, ctaLabel, status: registrationUrl ? 'open' : 'upcoming'
  };
}

async function posterData(file: File) {
  if (file.size > MAX_POSTER) throw new EventError(413, 'Poster melebihi 5 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const starts = (...signature: number[]) => signature.every((byte, i) => bytes[i] === byte);
  const textAt = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  const png = bytes.length >= 45 && starts(137, 80, 78, 71, 13, 10, 26, 10) && textAt(12, 16) === 'IHDR' &&
    textAt(bytes.length - 8, bytes.length - 4) === 'IEND';
  const jpeg = bytes.length >= 20 && starts(255, 216, 255) && bytes.at(-2) === 255 && bytes.at(-1) === 217;
  const webp = bytes.length >= 20 && textAt(0, 4) === 'RIFF' && textAt(8, 12) === 'WEBP' &&
    new DataView(bytes.buffer).getUint32(4, true) + 8 === bytes.byteLength;
  const type = png ? 'image/png' : jpeg ? 'image/jpeg' : webp ? 'image/webp' : '';
  if (!type || type !== file.type) throw new EventError(400, 'Poster mesti dalam format JPG, PNG atau WebP yang sah.');
  return { bytes, type };
}

async function save(request: Request, env: EventsEnv, id: string, ctx: ExecutionContext) {
  const type = request.headers.get('Content-Type');
  if (!type?.startsWith('multipart/form-data;')) throw new EventError(415, 'Format borang tidak sah.');
  const bytes = await boundedBody(request, MAX_POSTER + 65536);
  let form: FormData;
  try { form = await new Response(bytes, { headers: { 'Content-Type': type } }).formData(); }
  catch { throw new EventError(400, 'Borang tidak dapat dibaca.'); }
  const revision = Number(field(form, 'revision', 10));
  if (!Number.isSafeInteger(revision) || revision < 0) throw new EventError(400, 'Versi acara tidak sah.');
  const old = await env.DB.prepare('SELECT * FROM events WHERE id=?').bind(id).first<EventRow>();
  if ((old?.revision || 0) !== revision) throw new EventError(409, 'Acara sudah dikemas kini. Semak senarai sebelum menyimpan semula.');
  const payload = JSON.stringify(eventPayload(form, old));
  const file = form.get('poster');
  if (!old && !(file instanceof File && file.size)) throw new EventError(400, 'Muat naik poster untuk acara baharu.');
  let key = old?.poster_key || null;
  if (file instanceof File && file.size) {
    const { bytes: image, type: contentType } = await posterData(file);
    key = crypto.randomUUID();
    await env.POSTERS.put(key, image, { httpMetadata: { contentType } });
  }
  const statement = old
    ? env.DB.prepare('UPDATE events SET payload=?,poster_key=?,published=1,revision=revision+1 WHERE id=? AND revision=? RETURNING *')
      .bind(payload, key, id, revision)
    : env.DB.prepare('INSERT INTO events (id,payload,poster_key) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING RETURNING *')
      .bind(id, payload, key);
  const saved = await statement.first<EventRow>();
  if (!saved) {
    if (key && key !== old?.poster_key) ctx.waitUntil(env.POSTERS.delete(key).catch(() => console.warn('events_poster_cleanup')));
    throw new EventError(409, 'Acara sudah dikemas kini. Semak senarai sebelum menyimpan semula.');
  }
  if (old?.poster_key && old.poster_key !== key) {
    ctx.waitUntil(env.POSTERS.delete(old.poster_key).catch(() => console.warn('events_poster_cleanup')));
  }
  return json(present(saved, true), old ? 200 : 201);
}

async function poster(env: EventsEnv, key: string, admin: boolean) {
  const row = await env.DB.prepare('SELECT published FROM events WHERE poster_key=?').bind(key).first<{ published: number }>();
  if (row && (row.published || admin)) {
    const object = await env.POSTERS.get(key);
    if (object) {
      const headers = new Headers({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
      headers.set('Content-Type', object.httpMetadata?.contentType || 'application/octet-stream');
      return new Response(object.body, { headers });
    }
  }
  throw new EventError(404, 'Poster tidak ditemui.');
}

async function route(request: Request, env: EventsEnv, ctx: ExecutionContext, allowedOrigin: boolean) {
  const path = new URL(request.url).pathname;
  const { method } = request;
  if (method === 'OPTIONS') return new Response(null, { status: 204 });
  if (path === '/api/events' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM events WHERE published=1').all<EventRow>();
    return json({ events: rows.results.map(row => present(row)) });
  }
  const publicPoster = path.match(/^\/api\/events\/poster\/([^/]+)$/)?.[1];
  if (publicPoster && POSTER_KEY.test(publicPoster) && method === 'GET') return poster(env, publicPoster, false);
  if (!path.startsWith('/api/events/admin/')) throw new EventError(404, 'Laluan tidak ditemui.');
  if (!allowedOrigin) throw new EventError(403, 'Permintaan tidak dibenarkan.');
  if (path === '/api/events/admin/session' && method === 'POST') return login(request, env);

  const tokenHash = await requireSession(request, env);
  if (path === '/api/events/admin/session' && method === 'DELETE') {
    await env.DB.prepare('DELETE FROM event_sessions WHERE token_hash=?').bind(tokenHash).run();
    return new Response(null, { status: 204 });
  }
  if (path === '/api/events/admin/items' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM events').all<EventRow>();
    return json({ events: rows.results.map(row => present(row, true)) });
  }
  const privatePoster = path.match(/^\/api\/events\/admin\/poster\/([^/]+)$/)?.[1];
  if (privatePoster && POSTER_KEY.test(privatePoster) && method === 'GET') return poster(env, privatePoster, true);
  const id = path.match(/^\/api\/events\/admin\/items\/([^/]+)$/)?.[1];
  if (id && EVENT_ID.test(id)) {
    if (method === 'PUT') return save(request, env, id, ctx);
    if (method === 'DELETE') {
      const revision = Number(request.headers.get('If-Match'));
      const row = await env.DB.prepare('UPDATE events SET published=0,revision=revision+1 WHERE id=? AND revision=? RETURNING *')
        .bind(id, revision).first<EventRow>();
      if (!row) throw new EventError(409, 'Acara sudah dikemas kini. Muat semula senarai.');
      return json(present(row, true));
    }
  }
  throw new EventError(404, 'Laluan tidak ditemui.');
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin');
    const allowed = Boolean(origin && env.ALLOWED_ORIGINS.split(',').includes(origin));
    let response: Response;
    try {
      if (origin && !allowed) throw new EventError(403, 'Permintaan tidak dibenarkan.');
      response = await route(request, env, ctx, allowed);
    } catch (error) {
      if (error instanceof EventError) response = json({ message: error.message }, error.status);
      else {
        console.error('events_request_failed');
        response = json({ message: 'Sistem Acara tidak dapat dihubungi. Cuba lagi.' }, 503);
      }
    }
    response.headers.set('Vary', 'Origin');
    if (allowed && origin) {
      response.headers.set('Access-Control-Allow-Origin', origin);
      response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      response.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, If-Match');
    }
    return response;
  }
} satisfies ExportedHandler<EventsEnv>;
