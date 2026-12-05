/**
 * Tanlov mantig'i: API va Telegram bot. Lokal server (server.js) ham, Vercel (api/*.js) ham shuni ishlatadi.
 * Hammasi Web standart Request/Response bilan ishlaydi.
 */
import crypto from 'node:crypto';
import { BOT_TOKEN, ADMIN_CHAT_ID, TIMEZONE, ON_VERCEL, baseUrl } from './config.js';
import { createStore } from './store.js';

export const store = createStore();

const CODE_RE = /^[A-Za-z0-9_-]{6,16}$/;
const OPEN_NOTIFY_EVERY = 10 * 60; // "ochdi" xabari ko'pi bilan 10 daqiqada bir marta (sekund)

/** Telegram webhook so'rovlarini tekshirish uchun maxfiy kalit (tokendan hosil qilinadi). */
const WEBHOOK_SECRET = BOT_TOKEN
  ? crypto.createHash('sha256').update(`tanlov-webhook:${BOT_TOKEN}`).digest('hex').slice(0, 48)
  : '';

/* ------------------------------------------------------------------ */
/* Yordamchilar                                                        */
/* ------------------------------------------------------------------ */

const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Matnni tozalab, belgilar (emoji ham) bo'yicha qisqartiradi. */
const cut = (v, n) => (typeof v === 'string' ? Array.from(v.trim()).slice(0, n).join('') : '');

const clampInt = (v, min, max) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};

const httpError = (status, message) => Object.assign(new Error(message), { status });

const json = (status, data) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const text = (status, body) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

async function readJson(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) throw httpError(413, 'So‘rov juda katta');
  const buf = await request.arrayBuffer();
  if (buf.byteLength > limit) throw httpError(413, 'So‘rov juda katta');
  try {
    const data = JSON.parse(new TextDecoder().decode(buf) || '{}');
    return data && typeof data === 'object' ? data : {};
  } catch {
    throw httpError(400, 'Noto‘g‘ri JSON');
  }
}

const findInvite = async (code) => (typeof code === 'string' && CODE_RE.test(code) ? store.getInvite(code) : null);

/* ------------------------------------------------------------------ */
/* Telegram                                                            */
/* ------------------------------------------------------------------ */

export async function tg(method, payload = {}) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description || res.status}`);
  return data.result;
}

const sendMessage = (chatId, body, extra = {}) =>
  tg('sendMessage', { chat_id: chatId, text: body, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });

export const setCommands = () =>
  tg('setMyCommands', {
    commands: [
      { command: 'new', description: 'Yangi taklifnoma yaratish' },
      { command: 'links', description: 'Taklifnomalarim' },
      { command: 'myid', description: 'Chat ID' },
    ],
  });

function buildReport({ to, answers, noAttempts }) {
  const head = to ? `💌 <b>${esc(to)} javob berdi!</b>` : '💌 <b>Taklifnomaga javob keldi!</b>';
  const tail = [];
  if (noAttempts > 0) tail.push(`😅 «Yo‘q» tugmasini ${noAttempts} marta bosmoqchi bo‘ldi`);
  tail.push(
    `🕒 ${new Date().toLocaleString('ru-RU', { timeZone: TIMEZONE, dateStyle: 'short', timeStyle: 'short' })}`,
  );

  // Telegram xabari 4096 belgidan oshmasligi kerak — sig'magan javoblarni tashlab ketamiz.
  const budget = 3900 - head.length - tail.join('\n').length;
  let body = '';
  for (const a of answers) {
    const block = `${esc(a.e || '▫️')} ${esc(a.q)}\n└ <b>${esc(a.a)}</b>\n\n`;
    if (body.length + block.length > budget) break;
    body += block;
  }
  return `${head}\n\n${body}${tail.join('\n')}`;
}

/* ---------- Bot: /new → ism → shaxsiy havola ---------- */

const HELP = [
  '💌 <b>Taklifnoma boti</b>',
  '',
  '/new — yangi taklifnoma yaratish',
  '/links — taklifnomalarim va ularning holati',
  '/myid — chat ID (ADMIN_CHAT_ID uchun)',
].join('\n');

/** Telegram'dan kelgan bitta yangilanishni qayta ishlaydi (webhook ham, polling ham). */
export async function handleUpdate(update, base) {
  const msg = update?.message;
  if (msg?.chat?.type !== 'private') return;
  const chatId = msg.chat.id;
  const body = (msg.text || '').trim();
  const firstName = cut(msg.from?.first_name || '', 40) || 'Do‘stingiz';
  const cmd = body.startsWith('/') ? body.slice(1).split(/[\s@]/)[0].toLowerCase() : null;

  if (cmd === 'start' || cmd === 'new') {
    await store.setWaiting(chatId);
    return sendMessage(
      chatId,
      [
        `Salom, <b>${esc(firstName)}</b>! 💌`,
        '',
        'Men uchrashuvga <b>ijodiy taklifnoma</b> tayyorlab beraman. U kun, vaqt, joy va taomni tanlaydi — javoblari shu yerga keladi.',
        '',
        '✍️ Kimni taklif qilmoqchisiz? <b>Ismini yozing:</b>',
      ].join('\n'),
    );
  }
  if (cmd === 'links') return sendLinks(chatId, base);
  if (cmd === 'myid') return sendMessage(chatId, `Sizning chat ID: <code>${chatId}</code>`);
  if (cmd === 'help') return sendMessage(chatId, HELP);

  if (!cmd && body && (await store.takeWaiting(chatId))) {
    return createInvite(chatId, firstName, cut(body, 40), base);
  }
  return sendMessage(chatId, 'Yangi taklifnoma yaratish uchun /new ni bosing 💌');
}

async function createInvite(chatId, from, to, base) {
  let code;
  do code = crypto.randomBytes(6).toString('base64url');
  while (await store.getInvite(code));
  await store.addInvite(code, { chatId, from, to, createdAt: new Date().toISOString(), opens: 0 });

  const link = `${base}/?i=${code}`;
  const share =
    'https://t.me/share/url?url=' +
    encodeURIComponent(link) +
    '&text=' +
    encodeURIComponent(`${to}, sizga maxsus taklifnoma bor 💌`);

  await sendMessage(
    chatId,
    [
      `Tayyor! ✨ <b>${esc(to)}</b> uchun taklifnoma:`,
      '',
      link,
      '',
      `Taklifnomada siz <b>${esc(from)}</b> deb ko‘rsatilasiz.`,
      'Havolani unga yuboring — u ochganida va javob berganida shu yerga xabar keladi 💌',
    ].join('\n'),
    { reply_markup: { inline_keyboard: [[{ text: '📤 Ulashish', url: share }]] } },
  );
}

async function sendLinks(chatId, base) {
  const mine = await store.listInvites(chatId, 10);
  if (!mine.length) return sendMessage(chatId, 'Hali taklifnoma yo‘q. /new bilan yarating 💌');

  const status = (v) => (v.answeredAt ? '✅ javob berdi' : v.opens ? '👀 ochgan' : '⏳ hali ochmagan');
  const lines = mine.map((v, i) => `${i + 1}. <b>${esc(v.to)}</b> — ${status(v)}\n${base}/?i=${v.code}`);
  return sendMessage(chatId, `📋 <b>Taklifnomalaringiz:</b>\n\n${lines.join('\n\n')}`);
}

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

async function apiInvite(request, { url }) {
  const inv = await findInvite(url.searchParams.get('i'));
  if (!inv) return json(404, { ok: false, error: 'Taklifnoma topilmadi' });
  return json(200, { ok: true, to: inv.to, from: inv.from });
}

async function apiOpen(request, { ip }) {
  const body = await readJson(request, 1024);
  const inv = await findInvite(body.i);
  if (!inv || (await store.limited(`open:${ip}`, 30, 10 * 60))) return json(200, { ok: true });

  await store.markOpened(body.i);
  if (BOT_TOKEN && (await store.once(`notify:${body.i}`, OPEN_NOTIFY_EVERY))) {
    await sendMessage(inv.chatId, `👀 <b>${esc(inv.to)}</b> taklifnomangizni ochdi! Javobini kuting…`).catch((err) =>
      console.error('Ochilish xabari yuborilmadi:', err.message),
    );
  }
  return json(200, { ok: true });
}

async function apiSubmit(request, { ip }) {
  if (await store.limited(`submit:${ip}`, 6, 10 * 60)) {
    return json(429, { ok: false, error: 'Juda ko‘p urinish, birozdan so‘ng qayta urinib ko‘ring' });
  }
  const body = await readJson(request, 16 * 1024);

  let chatId;
  let to;
  let code = null;
  if (body.i) {
    const inv = await findInvite(body.i);
    if (!inv) return json(404, { ok: false, error: 'Taklifnoma topilmadi' });
    if (await store.limited(`submit-code:${body.i}`, 10, 60 * 60)) {
      return json(429, { ok: false, error: 'Bu taklifnomaga juda ko‘p javob yuborildi' });
    }
    code = body.i;
    chatId = inv.chatId;
    to = inv.to;
  } else {
    chatId = ADMIN_CHAT_ID;
    to = cut(body.to, 40);
  }

  const answers = (Array.isArray(body.answers) ? body.answers : [])
    .slice(0, 20)
    .map((a) => ({ q: cut(a?.q, 80), a: cut(a?.a, 500), e: cut(a?.e, 8) }))
    .filter((a) => a.q && a.a);
  if (!answers.length) return json(400, { ok: false, error: 'Javoblar bo‘sh' });

  const report = buildReport({ to, answers, noAttempts: clampInt(body.noAttempts, 0, 99) });

  if (!BOT_TOKEN) {
    // Sinov rejimi: token yo'q — javobni konsolga chiqaramiz.
    const plain = report
      .replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&');
    console.log(`\n──────── Yangi javob (BOT_TOKEN yo‘q, sinov rejimi) ────────\n${plain}\n`);
    return json(200, { ok: true, dev: true });
  }
  if (!chatId) return json(500, { ok: false, error: 'Qabul qiluvchi sozlanmagan (ADMIN_CHAT_ID)' });

  try {
    await sendMessage(chatId, report);
  } catch (err) {
    console.error('Javob yuborilmadi:', err.message);
    return json(502, { ok: false, error: 'Telegramga yuborib bo‘lmadi' });
  }
  if (code) await store.markAnswered(code);
  return json(200, { ok: true });
}

/** Telegram webhook (Vercel). */
async function apiBot(request, { base }) {
  const given = Buffer.from(request.headers.get('x-telegram-bot-api-secret-token') || '');
  const expected = Buffer.from(WEBHOOK_SECRET);
  if (!WEBHOOK_SECRET || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return json(401, { ok: false });
  }
  const update = await readJson(request, 256 * 1024);
  try {
    await handleUpdate(update, base);
  } catch (err) {
    // Telegram xato javobda yangilanishni qayta-qayta yuboradi — shuning uchun baribir 200 qaytaramiz.
    console.error('Bot xatosi:', err.message);
  }
  return json(200, { ok: true });
}

/** Deploydan keyin bir marta ochiladi: botni webhook'ga ulaydi va sozlamalarni tekshiradi. */
async function apiSetup(request, { base }) {
  if (!ON_VERCEL) return text(400, 'Bu sahifa faqat Vercel uchun. Lokal server (npm start) botni o‘zi ishga tushiradi.');

  const lines = [];
  let ok = true;
  const fail = (line) => {
    ok = false;
    lines.push(line);
  };

  try {
    await store.getInvite('setupcheck');
    lines.push(`✅ Ma’lumotlar bazasi: ${store.kind}`);
  } catch (err) {
    fail(`❌ ${err.message}`);
  }

  if (!BOT_TOKEN) {
    fail('❌ BOT_TOKEN yo‘q: Vercel → Settings → Environment Variables ga qo‘shing va qayta deploy qiling');
  } else if (base.startsWith('http://')) {
    fail(`❌ Sayt manzili ${base} — Telegram faqat https manzilga ulanadi. Vercel'dagi BASE_URL ni o‘chiring yoki to‘g‘rilang`);
  } else {
    try {
      const me = await tg('getMe');
      await tg('setWebhook', { url: `${base}/api/bot`, secret_token: WEBHOOK_SECRET, allowed_updates: ['message'] });
      await setCommands().catch(() => {});
      lines.push(`✅ Bot ulandi: @${me.username}`, `   Webhook: ${base}/api/bot`, '', `Endi botga /new yozing: https://t.me/${me.username}`);
    } catch (err) {
      fail(`❌ ${err.message}`);
    }
  }
  if (!ok) lines.push('', 'Xatolarni tuzatib, bu sahifani qayta oching.');
  return text(ok ? 200 : 500, lines.join('\n'));
}

const ROUTES = {
  'GET /api/health': async () => json(200, { ok: true, storage: store.kind }),
  'GET /api/invite': apiInvite,
  'POST /api/open': apiOpen,
  'POST /api/submit': apiSubmit,
  'POST /api/bot': apiBot,
  'GET /api/setup': apiSetup,
};

/**
 * Barcha /api/* so'rovlari shu yerdan o'tadi.
 * ctx: { ip, origin } — origin so'rov kelgan manzil (BASE_URL bo'lmasa havolalar uchun).
 */
export async function handle(request, { ip = 'unknown', origin } = {}) {
  try {
    const url = new URL(request.url);
    const route = ROUTES[`${request.method} ${url.pathname.replace(/\/+$/, '')}`];
    if (!route) return json(404, { ok: false, error: 'Topilmadi' });
    return await route(request, { url, ip, base: baseUrl(origin || url.origin) });
  } catch (err) {
    if (!err.status) console.error(err);
    return json(err.status || 500, { ok: false, error: err.status ? err.message : 'Server xatosi' });
  }
}

/** Vercel funksiyasi: api/*.js fayllari shuni eksport qiladi. */
export const vercelHandler = {
  fetch(request) {
    const ip =
      request.headers.get('x-real-ip') ||
      (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
      'unknown';
    return handle(request, { ip });
  },
};
