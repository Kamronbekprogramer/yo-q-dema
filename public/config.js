/**
 * TAKLIFNOMA SAVOLLARI — shu faylni tahrirlab savollarni o‘zgartirasiz.
 *
 * {to}   — taklif qilinayotgan inson ismi (botda kiritiladi yoki ?to=Madina)
 * {from} — taklif qilayotgan inson ismi  (Telegram ismi yoki ?from=Jasur)
 *
 * Qadam turlari (type):
 *   intro   — konvert va kirish matni
 *   yesno   — Ha / Yo‘q («Yo‘q» bir necha marta qochib ketadi)
 *   choice  — bitta variant + o‘zi yozishi mumkin
 *   multi   — bir nechta variant + o‘zi yozishi mumkin
 *   date    — sana (Bugun, Ertaga, dam olish kunlari avtomatik) + kalendar
 *   time    — vaqt variantlari + soat tanlash
 *   text    — erkin matn
 *   summary — javoblarni ko‘rib chiqish va yuborish
 *   done    — yuborilgandan keyingi ekran
 *
 * `id` bor qadamlar javob hisoblanadi; `label` — Telegramdagi hisobotda chiqadigan nom.
 */
window.TANLOV = {
  defaults: { to: "azizim", from: "Kimdir" },

  // «Yo‘q» tugmasi necha marta qochadi. 0 — umuman qochmaydi.
  noEscapes: 5,

  steps: [
    {
      type: "intro",
      title: "Salom, {to}!",
      text: "{from} siz uchun kichkina, lekin juda maxsus taklifnoma tayyorladi. Konvertni ochasizmi?",
      letter: "Siz uchun ♥",
      button: "Konvertni ochish ✨"
    },
    {
      id: "agree",
      type: "yesno",
      emoji: "🥺",
      label: "Uchrashuvga rozimi?",
      title: "Men bilan uchrashuvga chiqasizmi?",
      text: "Bitta savol — faqat rostini ayting 🙈",
      yes: "Ha, albatta! 💖",
      no: "Yo‘q",
      noTexts: [
        "Ishonchingiz komilmi? 🥺",
        "Yana bir o‘ylab ko‘ring 🙏",
        "Yuragim chiqib ketay deyapti 💔",
        "Hech bo‘lmasa bir piyola choy? ☕",
        "Rostdan ham yo‘qmi? 😢"
      ],
      decline: {
        emoji: "🙂",
        title: "Mayli, tushunaman",
        text: "Rostgo‘yligingiz uchun rahmat. Xohlasangiz, bir-ikki so‘z qoldiring — javobingiz unga yetkaziladi.",
        placeholder: "Xabaringiz (ixtiyoriy)",
        answer: "Yo‘q 😔",
        button: "Javobni yuborish",
        back: "← Fikrimni o‘zgartirdim",
        doneTitle: "Rahmat 🤍",
        doneText: "Javobingiz yetkazildi. Sizga eng yaxshi kunlar tilayman!"
      }
    },
    {
      id: "date",
      type: "date",
      emoji: "📅",
      label: "Kun",
      title: "Qaysi kuni bo‘shsiz?",
      text: "Sizga qulay kunni tanlang",
      customLabel: "Boshqa sana"
    },
    {
      id: "time",
      type: "time",
      emoji: "⏰",
      label: "Vaqt",
      title: "Soat nechada uchrashamiz?",
      text: "Siz qachon desangiz — o‘sha payt 🙂",
      customLabel: "Boshqa vaqt",
      options: [
        { emoji: "☀️", label: "12:00", hint: "tushlik" },
        { emoji: "🌤️", label: "15:00", hint: "kunduzi" },
        { emoji: "🌇", label: "18:00", hint: "kechqurun" },
        { emoji: "🌙", label: "19:30", hint: "kechki ovqat" },
        { emoji: "✨", label: "21:00", hint: "tungi sayr" }
      ]
    },
    {
      id: "place",
      type: "choice",
      emoji: "📍",
      label: "Joy",
      title: "Qayerga boramiz?",
      text: "Tanlang yoki o‘zingiz yozing",
      customPlaceholder: "Masalan: sevimli kafeingiz…",
      options: [
        { emoji: "☕", label: "Qahvaxona" },
        { emoji: "🍽️", label: "Restoran" },
        { emoji: "🌳", label: "Park sayri" },
        { emoji: "🎬", label: "Kino" },
        { emoji: "🎳", label: "Bouling" },
        { emoji: "🌃", label: "Tungi shahar" }
      ]
    },
    {
      id: "food",
      type: "multi",
      emoji: "🍽️",
      label: "Taom",
      title: "Nima tanovul qilamiz?",
      text: "Bir nechtasini tanlashingiz mumkin",
      customPlaceholder: "Boshqa taom…",
      options: [
        { emoji: "🍕", label: "Pitsa" },
        { emoji: "🍣", label: "Sushi" },
        { emoji: "🍔", label: "Burger" },
        { emoji: "🍝", label: "Pasta" },
        { emoji: "🥘", label: "Milliy taomlar" },
        { emoji: "🥩", label: "Steyk" },
        { emoji: "🌯", label: "Lavash" },
        { emoji: "🥗", label: "Salatlar" }
      ]
    },
    {
      id: "dessert",
      type: "choice",
      emoji: "🍰",
      label: "Shirinlik",
      title: "Shirinlikka nima?",
      text: "Uchrashuvning eng shirin qismi 🙂",
      customPlaceholder: "Boshqa shirinlik…",
      options: [
        { emoji: "🍰", label: "Tort" },
        { emoji: "🍨", label: "Muzqaymoq" },
        { emoji: "🧇", label: "Vafli" },
        { emoji: "🍫", label: "Shokolad" },
        { emoji: "🍓", label: "Mevalar" },
        { emoji: "☕", label: "Faqat qahva" }
      ]
    },
    {
      id: "pickup",
      type: "choice",
      emoji: "🚗",
      label: "Kelish",
      title: "Sizni olib ketaymi?",
      text: "Qanday qulay bo‘lsa, shunday qilamiz",
      customPlaceholder: "Yoki o‘zingiz yozing…",
      options: [
        { emoji: "🚗", label: "Ha, olib keting" },
        { emoji: "📍", label: "Joyida uchrashamiz" }
      ]
    },
    {
      id: "note",
      type: "text",
      emoji: "💬",
      label: "Xabar",
      title: "Menga aytmoqchi bo‘lgan gapingiz bormi?",
      text: "Istak, shart yoki shunchaki iliq bir so‘z",
      placeholder: "Masalan: gul olib kelishni unutmang 🌷",
      optional: true
    },
    {
      type: "summary",
      emoji: "📝",
      title: "Hammasi to‘g‘rimi?",
      text: "Tasdiqlang — javoblaringiz darhol yo‘lga chiqadi 💌",
      button: "Tasdiqlash va yuborish 💌"
    },
    {
      type: "done",
      emoji: "💖",
      title: "Yuborildi!",
      text: "Javoblaringiz yetib bordi. Tez orada ko‘rishamiz — kutib qoling ✨"
    }
  ]
};
