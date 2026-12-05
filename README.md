# Tanlov — ijodiy taklifnoma 💌

Uchrashuvga taklif qiluvchi interaktiv sahifa: konvert ochiladi, «Ha / Yo‘q» savoli chiqadi («Yo‘q» tugmasi qochib ketadi 🙂), keyin kun, vaqt, joy, taom va shirinlik tanlanadi. Javoblar **Telegram botga** keladi.

- Har bir taklifnoma uchun bot alohida havola yaratadi. Taklif qilingan odam havolani **ochganida** ham, **javob berganida** ham xabar keladi.
- Tashqi kutubxonalar yo‘q: `npm install` shart emas, faqat **Node.js 20.12+** kerak.
- Ikki xil ishlaydi: **Vercel**'da (bepul, webhook + Upstash Redis) yoki oddiy **Node server** sifatida (`npm start`, polling + JSON fayl).

## Vercel'ga joylash

1. **GitHub.** <https://github.com/new> da bo‘sh repo oching (README qo‘shmang) va loyihani yuklang:
   ```bash
   git remote add origin https://github.com/<login>/<repo>.git
   git push -u origin main
   ```
   `.env` git'ga kirmaydi (`.gitignore` da), token GitHub'ga tushmaydi.
2. **Vercel.** <https://vercel.com/new> → GitHub repo'ni **Import** qiling → hech narsani o‘zgartirmay **Deploy**. Sozlamalar `vercel.json` da tayyor.
3. **Ma’lumotlar bazasi.** Loyiha sahifasida **Storage** → **Create Database** → **Upstash** (Redis) → bepul tarif → loyihaga ulang. `KV_REST_API_URL` va `KV_REST_API_TOKEN` o‘zi qo‘shiladi.
4. **Token.** **Settings → Environment Variables** ga qo‘shing:
   - `BOT_TOKEN` — @BotFather bergan token;
   - `ADMIN_CHAT_ID` — ixtiyoriy (pastdagi jadvalga qarang).

   `BASE_URL` ni **yozmang**: sayt manzili avtomatik aniqlanadi.
5. **Qayta deploy.** **Deployments** → oxirgi deploy → **⋯** → **Redeploy**. Yangi o‘zgaruvchilar faqat yangi deployda ishlaydi.
6. **Botni ulash.** Brauzerda `https://<loyihangiz>.vercel.app/api/setup` ni oching. Hammasi to‘g‘ri bo‘lsa:
   ```
   ✅ Ma’lumotlar bazasi: Upstash Redis
   ✅ Bot ulandi: @SizningBot
   ```
   `❌` chiqsa, yonidagi yo‘riqnomani bajaring va sahifani qayta oching.
7. Botga `/new` yozing — havolalar endi `https://<loyihangiz>.vercel.app/?i=...` ko‘rinishida bo‘ladi.

Keyinchalik `git push` qilsangiz, Vercel o‘zi qayta deploy qiladi. `/api/setup` ni qayta ochish faqat token yoki domen o‘zgarganda kerak (masalan, o‘z domeningizni ulasangiz).

Xatolarni ko‘rish: Vercel → loyiha → **Logs**.

## Lokal ishga tushirish

### Botsiz sinov

```bash
npm start
```

Brauzerda <http://localhost:3000/?to=Madina&from=Jasur> ni oching. `BOT_TOKEN` berilmagan bo‘lsa, server **sinov rejimida** ishlaydi: javoblar Telegram o‘rniga shu konsolga chiqadi.

### Bot bilan

1. `.env.example` dan nusxa olib `.env` deb nomlang va `BOT_TOKEN` ni yozing.
2. `npm start` (kod o‘zgarganda o‘zi qayta ishga tushishi uchun `npm run dev`).
3. Botga `/new` yozing → ismni yozing → havola keladi. Bu havola `localhost` bilan bo‘lgani uchun faqat shu kompyuterda ochiladi.

> **Bot Vercel'ga ulangan bo‘lsa**, o‘sha token bilan lokal bot ishga tushmaydi: aks holda Vercel'dagi bot to‘xtab qolardi. Server buni o‘zi aniqlab, ogohlantiradi. Lokal sinov uchun @BotFather'dan **alohida test bot** oching va uning tokenini `.env` ga yozing.
>
> Botni Vercel'dan butunlay lokalga qaytarmoqchi bo‘lsangiz, brauzerda `https://api.telegram.org/bot<TOKEN>/deleteWebhook` ni oching.

## Bot buyruqlari

| Buyruq   | Vazifasi                                                  |
|----------|-----------------------------------------------------------|
| `/new`   | yangi taklifnoma yaratish (`/start` ham shu ishni qiladi) |
| `/links` | oxirgi 10 ta taklifnoma va holati (ochdimi, javob berdimi) |
| `/myid`  | chat ID ni ko‘rsatadi (`ADMIN_CHAT_ID` uchun)             |

## Sozlamalar

| O‘zgaruvchi     | Lokal (`.env`)          | Vercel | Izoh |
|-----------------|-------------------------|--------|------|
| `BOT_TOKEN`     | ✔                       | ✔      | Bo‘sh bo‘lsa — sinov rejimi |
| `ADMIN_CHAT_ID` | ixtiyoriy               | ixtiyoriy | `?i=` kodsiz ochilgan sahifa javoblari shu chatga keladi. Botga `/myid` yozib bilib olasiz |
| `BASE_URL`      | `http://localhost:3000` | ✘ yozmang | Bot havolalarni shu manzil bilan yasaydi |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | ixtiyoriy | avtomatik | Upstash Redis. Lokalda bo‘sh bo‘lsa — `data/invites.json` |
| `TIMEZONE`      | `Asia/Tashkent`         | ixtiyoriy | Hisobotdagi vaqt uchun |
| `PORT`          | `3000`                  | —      | |
| `TRUST_PROXY`   | `0`                     | —      | Lokal server Nginx/Cloudflare ortida bo‘lsa `1` qiling (rate-limit uchun haqiqiy IP) |

## Havola turlari

| Havola                       | Javob kimga boradi               |
|------------------------------|----------------------------------|
| `/?i=KOD`                    | Botda shu taklifnomani yaratgan odamga |
| `/?to=Madina&from=Jasur`     | `ADMIN_CHAT_ID` ga (kodsiz «demo» havola; `ADMIN_CHAT_ID` bo‘lmasa, yuborishda xato chiqadi) |
| `...&reset` qo‘shilsa        | Brauzerda saqlangan javoblar o‘chadi va hammasi boshidan boshlanadi (sinash uchun qulay) |

Javob berish jarayoni brauzerda (`localStorage`) saqlanadi: sahifa yopilib qayta ochilsa, qolgan joyidan davom etadi.

## Savollarni o‘zgartirish

Barcha matn va savollar [public/config.js](public/config.js) faylida: qadam qo‘shish, olib tashlash, variantlarni almashtirish mumkin. Qadam turlari (`intro`, `yesno`, `choice`, `multi`, `date`, `time`, `text`, `summary`, `done`) faylning boshida tushuntirilgan. `{to}` va `{from}` o‘rniga ismlar qo‘yiladi.

> Emoji qo‘shganda: 🍽️ 🌤️ 🕰️ kabi ba’zi belgilar oxirida ko‘rinmas `U+FE0F` bo‘lmasa, qora-oq bo‘lib chiqadi. Emoji klaviaturasidan nusxa olsangiz, odatda bu belgi o‘zi qo‘shiladi.

## Boshqa hostinglar (internetga chiqarish)

Vercel'siz ham ishlaydi — `npm start` ni internetdan ochiladigan joyda ishga tushirish kifoya.

- **Tez sinov — tunnel.** `npm start` dan keyin boshqa terminalda `cloudflared tunnel --url http://localhost:3000` (yoki `ngrok http 3000`). Chiqqan `https://...` manzilni `.env` dagi `BASE_URL` ga yozib, serverni qayta ishga tushiring. Bu manzil har safar o‘zgaradi va bot eski havolalarni eski manzil bilan yaratgan bo‘ladi, shuning uchun faqat sinash uchun.
- **VPS.** Loyihani serverga ko‘chirib, `.env` ni to‘ldiring (`BASE_URL=https://domen.uz`, `TRUST_PROXY=1`), so‘ng `npm i -g pm2 && pm2 start server.js --name tanlov && pm2 save && pm2 startup`. Oldiga Nginx yoki Caddy qo‘yib, HTTPS sozlang.

Disk doimiy bo‘lmagan hostingda (Render, Railway va h.k.) Upstash Redis o‘zgaruvchilarini qo‘shing — aks holda `data/invites.json` qayta ishga tushganda yo‘qoladi. Bitta tokenni bir vaqtda faqat bitta server ishlatishi mumkin.

## Tuzilishi

```
public/            sahifa (Vercel ham, lokal server ham shu papkani beradi)
  config.js        savollar va matnlar  ← asosan shu tahrirlanadi
  app.js           sahifa mantig‘i (qadamlar, qochuvchi tugma, yuborish)
  index.html, style.css
lib/
  app.js           API va bot mantig‘i (Web Request/Response)
  store.js         ma’lumotlar: Upstash Redis yoki data/invites.json
  config.js        sozlamalar (.env / muhit o‘zgaruvchilari)
api/*.js           Vercel funksiyalari — lib/app.js ga ulanadi
server.js          lokal server: statik fayllar + API + bot (polling)
vercel.json        Vercel sozlamalari va xavfsizlik sarlavhalari (lokal server ham shulardan foydalanadi)
```

API: `GET /api/invite?i=` (taklifnoma ismlari), `POST /api/open` (ochildi belgisi), `POST /api/submit` (javoblar), `POST /api/bot` (Telegram webhook, maxfiy kalit bilan himoyalangan), `GET /api/setup` (botni ulash), `GET /api/health`.

Himoya: IP bo‘yicha rate-limit (javob yuborish — 10 daqiqada 6 marta), so‘rov hajmi va matn uzunligi cheklangan, Telegram xabaridagi barcha matnlar HTML-escape qilinadi, sahifada qat’iy CSP, webhook faqat Telegram'ning maxfiy kaliti bilan qabul qilinadi.
