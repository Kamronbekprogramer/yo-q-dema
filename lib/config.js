/**
 * Sozlamalar: .env (lokal) yoki muhit o'zgaruvchilari (Vercel).
 * Boshqa modullardan oldin yuklanadi, shuning uchun .env shu yerda o'qiladi.
 */
import path from 'node:path';

export const ROOT = path.join(import.meta.dirname, '..');

try {
  process.loadEnvFile(path.join(ROOT, '.env'));
} catch {
  /* .env yo'q (masalan, Vercel'da) — tizim muhit o'zgaruvchilaridan foydalanamiz */
}

const env = (key) => (process.env[key] || '').trim();

export const ON_VERCEL = Boolean(process.env.VERCEL);
export const PORT = Number(env('PORT')) || 3000;
export const BOT_TOKEN = env('BOT_TOKEN');
export const ADMIN_CHAT_ID = env('ADMIN_CHAT_ID');
export const TIMEZONE = env('TIMEZONE') || 'Asia/Tashkent';
export const TRUST_PROXY = env('TRUST_PROXY') === '1';

// Vercel → Storage → Upstash Redis qo'shilganda bular avtomatik paydo bo'ladi.
export const REDIS_URL = env('KV_REST_API_URL') || env('UPSTASH_REDIS_REST_URL');
export const REDIS_TOKEN = env('KV_REST_API_TOKEN') || env('UPSTASH_REDIS_REST_TOKEN');

/**
 * Saytning ochiq manzili (bot havolalari shu bilan yasaladi):
 * BASE_URL → Vercel production domeni → so'rov kelgan manzil → localhost.
 */
export function baseUrl(origin) {
  const production = env('VERCEL_PROJECT_PRODUCTION_URL');
  const url = env('BASE_URL') || (production && `https://${production}`) || origin || `http://localhost:${PORT}`;
  return url.replace(/\/+$/, '');
}
