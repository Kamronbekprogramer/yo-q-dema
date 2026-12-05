/**
 * Ma'lumotlar ombori. Ikki xil, lekin bir xil interfeys:
 *   - Upstash Redis (Vercel'da; REST API orqali, kutubxonasiz);
 *   - data/invites.json fayli (lokal, Redis sozlanmagan bo'lsa).
 *
 * Interfeys (hammasi async):
 *   getInvite(code)              → { chatId, from, to, createdAt, opens, openedAt?, answeredAt? } | null
 *   addInvite(code, invite)
 *   markOpened(code)             — opens++, openedAt
 *   markAnswered(code)           — answeredAt
 *   listInvites(chatId, n)       → oxirgi n ta taklifnoma, yangisi birinchi: [{ code, ...invite }]
 *   setWaiting(chatId)           — bot ism kutyapti (15 daqiqa)
 *   takeWaiting(chatId)          → kutayotgan edimi (belgini o'chiradi)
 *   limited(key, max, windowSec) → oyna ichida max tadan oshdimi
 *   once(key, ttlSec)            → ttl ichida birinchi chaqiruvmi
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, ON_VERCEL, REDIS_URL, REDIS_TOKEN } from './config.js';

const WAIT_TTL = 15 * 60;
const KEEP_PER_CHAT = 50;
const nowIso = () => new Date().toISOString();

/* ------------------------------------------------------------------ */
/* Upstash Redis                                                       */
/* ------------------------------------------------------------------ */

function redisStore(url, token) {
  const endpoint = `${url.replace(/\/+$/, '')}/pipeline`;

  /** Bir nechta buyruqni bitta so'rovda bajaradi, natijalar massivini qaytaradi. */
  async function run(...commands) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(commands.map((c) => c.map(String))),
    });
    const data = await res.json().catch(() => null);
    if (!Array.isArray(data)) throw new Error(`Redis: ${data?.error || `HTTP ${res.status}`}`);
    return data.map((r) => {
      if (r.error) throw new Error(`Redis: ${r.error}`);
      return r.result;
    });
  }

  const k = {
    invite: (code) => `tanlov:invite:${code}`,
    chat: (chatId) => `tanlov:chat:${chatId}`,
    wait: (chatId) => `tanlov:wait:${chatId}`,
    rate: (key) => `tanlov:rate:${key}`,
    once: (key) => `tanlov:once:${key}`,
  };

  /** HGETALL natijasi ([maydon, qiymat, ...]) → obyekt. */
  function toInvite(flat) {
    if (!Array.isArray(flat) || !flat.length) return null;
    const o = {};
    for (let i = 0; i < flat.length; i += 2) o[flat[i]] = flat[i + 1];
    o.opens = Number(o.opens) || 0;
    return o;
  }

  return {
    kind: 'Upstash Redis',

    async getInvite(code) {
      const [flat] = await run(['HGETALL', k.invite(code)]);
      return toInvite(flat);
    },

    async addInvite(code, invite) {
      await run(
        ['HSET', k.invite(code), ...Object.entries(invite).flat()],
        ['LPUSH', k.chat(invite.chatId), code],
        ['LTRIM', k.chat(invite.chatId), 0, KEEP_PER_CHAT - 1],
      );
    },

    async markOpened(code) {
      await run(['HINCRBY', k.invite(code), 'opens', 1], ['HSET', k.invite(code), 'openedAt', nowIso()]);
    },

    async markAnswered(code) {
      await run(['HSET', k.invite(code), 'answeredAt', nowIso()]);
    },

    async listInvites(chatId, n) {
      const [codes] = await run(['LRANGE', k.chat(chatId), 0, n - 1]);
      if (!codes?.length) return [];
      const rows = await run(...codes.map((code) => ['HGETALL', k.invite(code)]));
      return codes.map((code, i) => ({ code, ...toInvite(rows[i]) })).filter((x) => x.to);
    },

    async setWaiting(chatId) {
      await run(['SET', k.wait(chatId), 1, 'EX', WAIT_TTL]);
    },

    async takeWaiting(chatId) {
      const [v] = await run(['GETDEL', k.wait(chatId)]);
      return v != null;
    },

    async limited(key, max, windowSec) {
      // Belgilangan oyna: birinchi so'rov hisoblagichni muddat bilan yaratadi, INCR muddatni o'zgartirmaydi.
      const [, count] = await run(['SET', k.rate(key), 0, 'EX', windowSec, 'NX'], ['INCR', k.rate(key)]);
      return count > max;
    },

    async once(key, ttlSec) {
      const [ok] = await run(['SET', k.once(key), 1, 'EX', ttlSec, 'NX']);
      return ok === 'OK';
    },
  };
}

/* ------------------------------------------------------------------ */
/* data/invites.json (lokal)                                           */
/* ------------------------------------------------------------------ */

function fileStore(file) {
  let invites = {};
  try {
    invites = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') {
      // Buzilgan faylni ustidan yozib yubormaslik uchun chetga olib qo'yamiz.
      const backup = `${file}.broken-${Date.now()}`;
      fs.renameSync(file, backup);
      console.error(`⚠️  ${file} o‘qilmadi (${err.message}). Nusxasi: ${backup}`);
    }
  }

  let chain = Promise.resolve();
  const save = () =>
    (chain = chain
      .then(async () => {
        await fsp.mkdir(path.dirname(file), { recursive: true });
        const tmp = `${file}.tmp`;
        await fsp.writeFile(tmp, JSON.stringify(invites, null, 2));
        await fsp.rename(tmp, file);
      })
      .catch((err) => console.error('Saqlashda xato:', err.message)));

  // Object.hasOwn: "__proto__" kabi kodlar prototipga tegmasligi uchun.
  const get = (code) => (Object.hasOwn(invites, code) ? invites[code] : null);

  const waiting = new Map(); // chatId → muddat
  const hits = new Map(); // key → [vaqtlar]
  const onceUntil = new Map(); // key → muddat
  setInterval(() => {
    const now = Date.now();
    for (const [key, until] of waiting) if (until < now) waiting.delete(key);
    for (const [key, until] of onceUntil) if (until < now) onceUntil.delete(key);
    for (const [key, list] of hits) if (!list.some((t) => now - t < 60 * 60 * 1000)) hits.delete(key);
  }, 10 * 60 * 1000).unref();

  return {
    kind: 'fayl (data/invites.json)',

    async getInvite(code) {
      const inv = get(code);
      return inv && { ...inv };
    },

    async addInvite(code, invite) {
      invites[code] = { ...invite };
      await save();
    },

    async markOpened(code) {
      const inv = get(code);
      if (!inv) return;
      inv.opens = (inv.opens || 0) + 1;
      inv.openedAt = nowIso();
      save();
    },

    async markAnswered(code) {
      const inv = get(code);
      if (!inv) return;
      inv.answeredAt = nowIso();
      save();
    },

    async listInvites(chatId, n) {
      return Object.entries(invites)
        .filter(([, v]) => String(v.chatId) === String(chatId))
        .slice(-n)
        .reverse()
        .map(([code, v]) => ({ code, ...v }));
    },

    async setWaiting(chatId) {
      waiting.set(String(chatId), Date.now() + WAIT_TTL * 1000);
    },

    async takeWaiting(chatId) {
      const until = waiting.get(String(chatId));
      waiting.delete(String(chatId));
      return until > Date.now();
    },

    async limited(key, max, windowSec) {
      const now = Date.now();
      const list = (hits.get(key) || []).filter((t) => now - t < windowSec * 1000);
      const over = list.length >= max;
      if (!over) list.push(now);
      hits.set(key, list);
      return over;
    },

    async once(key, ttlSec) {
      const now = Date.now();
      if (onceUntil.get(key) > now) return false;
      onceUntil.set(key, now + ttlSec * 1000);
      return true;
    },
  };
}

/* ------------------------------------------------------------------ */

const METHODS = ['getInvite', 'addInvite', 'markOpened', 'markAnswered', 'listInvites', 'setWaiting', 'takeWaiting', 'limited', 'once'];

/** Vercel'da Redis ulanmagan: har bir murojaat tushunarli xato beradi (fayl tizimi u yerda vaqtinchalik). */
function missingStore() {
  const fail = async () => {
    throw Object.assign(new Error('Ma’lumotlar bazasi ulanmagan: Vercel → Storage → Upstash Redis qo‘shing va qayta deploy qiling'), {
      status: 503,
    });
  };
  return { kind: null, ...Object.fromEntries(METHODS.map((m) => [m, fail])) };
}

export function createStore() {
  if (REDIS_URL && REDIS_TOKEN) return redisStore(REDIS_URL, REDIS_TOKEN);
  if (ON_VERCEL) return missingStore();
  return fileStore(path.join(ROOT, 'data', 'invites.json'));
}
