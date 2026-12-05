/**
 * Tanlov — lokal server (npm start).
 *   1) public/ papkadagi sahifani beradi;
 *   2) /api/* so'rovlarini lib/app.js ga uzatadi;
 *   3) Telegram botni long polling bilan ishga tushiradi.
 * Vercel'da bu fayl ishlatilmaydi: u yerda api/*.js funksiyalari va webhook ishlaydi.
 * Tashqi kutubxonalarsiz ishlaydi (Node.js 20.12+).
 */
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, PORT, BOT_TOKEN, ADMIN_CHAT_ID, TRUST_PROXY, baseUrl } from './lib/config.js';
import { handle, handleUpdate, tg, setCommands, store } from './lib/app.js';

const PUBLIC_DIR = path.join(ROOT, 'public');
const BASE_URL = baseUrl();

// Xavfsizlik sarlavhalari Vercel bilan bir xil bo'lishi uchun vercel.json dan olinadi.
const SECURITY_HEADERS = Object.fromEntries(
  JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'))
    .headers.flatMap((rule) => rule.headers)
    .map((h) => [h.key.toLowerCase(), h.value]),
);

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */

const httpError = (status, message) => Object.assign(new Error(message), { status });

function clientIp(req) {
  if (TRUST_PROXY) {
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (fwd) return fwd;
  }
  return req.socket.remoteAddress || 'unknown';
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(httpError(413, 'So‘rov juda katta'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const HOP_BY_HOP = new Set(['host', 'connection', 'content-length', 'transfer-encoding', 'keep-alive', 'upgrade', 'expect']);

/** Node so'rovini Web Request ga aylantirib lib/app.js ga beradi va javobni qaytaradi. */
async function proxyApi(req, res, url) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string' && !HOP_BY_HOP.has(k)) headers.set(k, v);
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req, 512 * 1024);

  const response = await handle(new Request(url, { method: req.method, headers, body }), {
    ip: clientIp(req),
    origin: url.origin,
  });
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

async function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    throw httpError(400, 'Noto‘g‘ri manzil');
  }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR + path.sep)) throw httpError(403, 'Taqiqlangan');

  let data;
  try {
    data = await fsp.readFile(file);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    return res.end('Topilmadi');
  }
  res.writeHead(200, {
    'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'cache-control': 'no-cache',
    ...SECURITY_HEADERS,
  });
  res.end(req.method === 'HEAD' ? undefined : data);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || `localhost:${PORT}`}`);
    if (url.pathname.startsWith('/api/')) return await proxyApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') throw httpError(405, 'Ruxsat yo‘q');
    return await serveStatic(req, res, url.pathname);
  } catch (err) {
    if (!err.status) console.error(err);
    if (!res.headersSent) {
      res.writeHead(err.status || 500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: false, error: err.status ? err.message : 'Server xatosi' }));
    }
  }
});

/* ------------------------------------------------------------------ */
/* Bot (long polling)                                                  */
/* ------------------------------------------------------------------ */

async function startBot() {
  let me;
  try {
    me = await tg('getMe');
    const hook = await tg('getWebhookInfo');
    if (hook.url) {
      // Polling webhook'ni o'chirib yuborardi va Vercel'dagi bot to'xtab qolardi.
      console.log(
        [
          `⚠️  @${me.username} webhook orqali ishlayapti (${hook.url}) — lokal bot yoqilmadi.`,
          '    Lokal sinov uchun .env ga @BotFather dan olingan alohida test bot tokenini yozing.',
          '    Sahifa va javob yuborish baribir ishlaydi.',
        ].join('\n'),
      );
      return;
    }
    await setCommands().catch(() => {});
  } catch (err) {
    console.error('❌ Botni ishga tushirib bo‘lmadi (BOT_TOKEN to‘g‘rimi?):', err.message);
    return;
  }
  console.log(`🤖 Bot ishga tushdi: https://t.me/${me.username}`);

  let offset = 0;
  for (;;) {
    try {
      const updates = await tg('getUpdates', { offset, timeout: 30, allowed_updates: ['message'] });
      for (const u of updates) {
        offset = u.update_id + 1;
        handleUpdate(u, BASE_URL).catch((err) => console.error('Bot xatosi:', err.message));
      }
    } catch (err) {
      console.error('getUpdates xatosi:', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

server.listen(PORT, () => {
  console.log(`💌 Tanlov ishga tushdi: http://localhost:${PORT}  (ma’lumotlar: ${store.kind})`);
  if (!BOT_TOKEN) {
    console.log('⚠️  BOT_TOKEN yo‘q — sinov rejimi: javoblar shu konsolga chiqadi.');
    return;
  }
  if (BASE_URL.includes('localhost')) {
    console.log('ℹ️  BASE_URL localhost — havolalar faqat shu kompyuterda ochiladi (README: internetga chiqarish).');
  }
  if (!ADMIN_CHAT_ID) console.log('ℹ️  ADMIN_CHAT_ID yo‘q — kodsiz (?i= siz) sahifa javoblari hech kimga bormaydi.');
  startBot();
});
