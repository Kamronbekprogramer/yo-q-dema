/* Tanlov — taklifnoma sahifasi. Savollar config.js faylida. */
(() => {
  'use strict';

  const C = window.TANLOV;
  const steps = C.steps;
  const questions = steps.filter((s) => s.id);
  const yesNoStep = steps.find((s) => s.type === 'yesno') || {};
  const doneStep = steps.find((s) => s.type === 'done') || {};
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const $card = document.getElementById('card');
  const $bar = document.getElementById('bar');

  const params = new URLSearchParams(location.search);
  const code = (params.get('i') || '').trim();
  const STORE = 'tanlov:v1:' + (code || 'demo');
  const ctx = {
    to: clip(params.get('to'), 40) || C.defaults.to,
    from: clip(params.get('from'), 40) || C.defaults.from,
  };

  const fresh = () => ({ step: 0, answers: {}, noAttempts: 0, declined: false, done: false, note: '', returnTo: null });
  let state = fresh();
  let floating = []; // body'ga chiqarilgan elementlar (qochuvchi tugma)
  let timer = null;

  /* ================= yordamchilar ================= */

  function clip(v, n) {
    return typeof v === 'string' ? Array.from(v.trim()).slice(0, n).join('') : '';
  }

  function fill(s) {
    return String(s || '').replace(/\{(to|from)\}/g, (_, k) => ctx[k]);
  }

  /** Xavfsiz DOM yaratish: matnlar doim text node bo'lib qo'shiladi. */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    el.append(...kids.flat(Infinity).filter((c) => c != null && c !== false && c !== ''));
    return el;
  }

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (s && typeof s === 'object') {
        const st = Object.assign(fresh(), s);
        if (!(st.step >= 0 && st.step < steps.length)) st.step = 0;
        if (!st.answers || typeof st.answers !== 'object') st.answers = {};
        return st;
      }
    } catch {
      /* buzilgan saqlama — yangidan boshlaymiz */
    }
    return fresh();
  }

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify(state));
    } catch {
      /* private rejim — saqlamasdan davom etamiz */
    }
  }

  /* ================= sana ================= */

  const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
  const DAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
  const pad = (n) => String(n).padStart(2, '0');
  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dayMonth = (d) => `${d.getDate()}-${MONTHS[d.getMonth()]}`;
  const longDate = (d) => `${dayMonth(d)}, ${DAYS[d.getDay()]}`;
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const addDays = (d, n) => {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  };
  const today = () => {
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    return t;
  };

  /** Bugun, Ertaga, yaqin dam olish kunlari — jami 4 ta variant. */
  function dateOptions() {
    const t = today();
    const out = [];
    const push = (d, label, emoji, hint) => {
      const value = isoDate(d);
      if (!out.some((o) => o.value === value)) out.push({ value, label, emoji, hint });
    };
    push(t, 'Bugun', '🌞', longDate(t));
    push(addDays(t, 1), 'Ertaga', '🌅', longDate(addDays(t, 1)));
    for (let i = 2; i <= 7; i++) {
      const d = addDays(t, i);
      const wd = d.getDay();
      if (wd === 6 || wd === 0) push(d, cap(DAYS[wd]), wd === 6 ? '🎉' : '🧺', dayMonth(d));
    }
    for (let i = 2; out.length < 4; i++) {
      const d = addDays(t, i);
      push(d, cap(DAYS[d.getDay()]), '📆', dayMonth(d));
    }
    return out.sort((a, b) => a.value.localeCompare(b.value));
  }

  function optionText(step, o) {
    if (step.type === 'date' || step.type === 'time') return o.hint ? `${o.label} (${o.hint})` : o.label;
    return o.emoji ? `${o.emoji} ${o.label}` : o.label;
  }

  function customText(step, raw) {
    const v = String(raw || '').trim();
    if (!v) return '';
    if (step.type === 'date') {
      const d = new Date(`${v}T00:00:00`);
      return Number.isNaN(d.getTime()) ? v : longDate(d);
    }
    return v;
  }

  /* ================= navigatsiya ================= */

  function goNext() {
    if (state.returnTo != null) {
      state.step = state.returnTo;
      state.returnTo = null;
    } else {
      state.step = Math.min(state.step + 1, steps.length - 1);
    }
    save();
    render();
  }

  function goBack() {
    state.returnTo = null;
    state.step = Math.max(state.step - 1, 0);
    save();
    render();
  }

  function nav({ canNext = true, label, onNext } = {}) {
    const prev = steps[state.step - 1];
    const back =
      prev && prev.type !== 'intro'
        ? h('button', { type: 'button', class: 'btn btn--ghost', onclick: goBack }, '← Orqaga')
        : null;
    const next = h('button', { type: 'button', class: 'btn btn--primary', onclick: onNext || goNext }, label || 'Keyingisi →');
    next.disabled = !canNext;
    return { el: h('div', { class: 'nav' }, back, next), next };
  }

  /* ================= umumiy bo'laklar ================= */

  function badge(emoji) {
    return h('div', { class: 'badge', 'aria-hidden': 'true' }, h('span', {}, emoji || '💌'));
  }

  function header(step) {
    const n = questions.indexOf(step);
    return [
      n >= 0 ? h('div', { class: 'kicker' }, `${n + 1} / ${questions.length}`) : null,
      badge(step.emoji),
      h('h1', {}, fill(step.title)),
      step.text ? h('p', { class: 'lead' }, fill(step.text)) : null,
    ];
  }

  function alertBox() {
    return h('p', { class: 'alert', role: 'alert', hidden: true });
  }

  function confetti(count = 46) {
    if (reduced) return;
    const set = ['💖', '💕', '✨', '🌸', '💗', '🎉'];
    const box = h('div', { class: 'confetti', 'aria-hidden': 'true' });
    for (let i = 0; i < count; i++) {
      const s = h('span', {}, set[i % set.length]);
      const angle = Math.random() * Math.PI * 2;
      const dist = 110 + Math.random() * 280;
      s.style.setProperty('--x', `${Math.cos(angle) * dist}px`);
      s.style.setProperty('--y', `${Math.sin(angle) * dist * 0.85 + 60}px`);
      s.style.setProperty('--r', `${Math.random() * 720 - 360}deg`);
      s.style.setProperty('--s', `${14 + Math.random() * 20}px`);
      s.style.setProperty('--d', `${1.3 + Math.random() * 1.3}s`);
      box.append(s);
    }
    document.body.append(box);
    setTimeout(() => box.remove(), 3000);
  }

  function spawnHearts() {
    if (reduced) return;
    const bg = document.querySelector('.bg');
    for (let i = 0; i < 14; i++) {
      const el = document.createElement('i');
      const size = 10 + Math.random() * 22;
      el.style.left = `${Math.random() * 100}%`;
      el.style.width = el.style.height = `${size}px`;
      el.style.animationDuration = `${12 + Math.random() * 14}s`;
      el.style.animationDelay = `${-Math.random() * 22}s`;
      el.style.setProperty('--o', (0.1 + Math.random() * 0.2).toFixed(2));
      bg.append(el);
    }
  }

  /* ================= ko'rinishlar ================= */

  function viewIntro(step) {
    const envelope = h(
      'button',
      { type: 'button', class: 'envelope', 'aria-label': 'Konvertni ochish' },
      h('span', { class: 'env-back' }),
      h('span', { class: 'env-letter' }, fill(step.letter || 'Siz uchun ♥')),
      h('span', { class: 'env-front' }),
      h('span', { class: 'env-flap' }),
      h('span', { class: 'env-seal', 'aria-hidden': 'true' }, '♥'),
    );
    const btn = h('button', { type: 'button', class: 'btn btn--primary btn--block' }, step.button || 'Ochish');
    let opened = false;
    const open = () => {
      if (opened) return;
      opened = true;
      envelope.classList.add('open');
      btn.disabled = true;
      timer = setTimeout(goNext, reduced ? 150 : 1350);
    };
    envelope.addEventListener('click', open);
    btn.addEventListener('click', open);
    return [envelope, h('h1', {}, fill(step.title)), h('p', { class: 'lead' }, fill(step.text)), btn];
  }

  function viewYesNo(step) {
    const max = Number.isFinite(C.noEscapes) ? C.noEscapes : 5;
    const texts = step.noTexts || [];
    const noLabel = () => (state.noAttempts > 0 && texts.length ? texts[Math.min(state.noAttempts, texts.length) - 1] : step.no);
    const yesScale = () => `scale(${1 + Math.min(state.noAttempts, 6) * 0.07})`;

    const yes = h('button', { type: 'button', class: 'btn btn--primary btn--yes' }, step.yes || 'Ha');
    const no = h('button', { type: 'button', class: 'btn btn--no' }, noLabel());
    yes.style.transform = yesScale();

    yes.addEventListener('click', () => {
      state.answers[step.id] = { text: step.yes || 'Ha' };
      save();
      confetti(18);
      goNext();
    });

    const run = () => {
      state.noAttempts += 1;
      save();
      no.textContent = noLabel();
      yes.style.transform = yesScale();

      // Karta backdrop-filter ishlatgani uchun position:fixed to'g'ri ishlashi uchun tugmani body'ga chiqaramiz.
      if (!no.classList.contains('runaway')) {
        const r0 = no.getBoundingClientRect();
        no.style.left = `${r0.left}px`;
        no.style.top = `${r0.top}px`;
        no.classList.add('runaway');
        document.body.append(no);
        floating.push(no);
        void no.offsetWidth;
      }
      const r = no.getBoundingClientRect();
      const y = yes.getBoundingClientRect();
      const m = 16;
      const maxX = Math.max(m, window.innerWidth - r.width - m);
      const maxY = Math.max(m, window.innerHeight - r.height - m);
      let nx;
      let ny;
      let tries = 0;
      const hitsYes = () => nx < y.right + 12 && nx + r.width > y.left - 12 && ny < y.bottom + 12 && ny + r.height > y.top - 12;
      do {
        nx = m + Math.random() * (maxX - m);
        ny = m + Math.random() * (maxY - m);
      } while (++tries < 40 && (hitsYes() || Math.hypot(nx - r.left, ny - r.top) < 110));
      no.style.left = `${nx}px`;
      no.style.top = `${ny}px`;
    };

    no.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && state.noAttempts < max) run();
    });
    no.addEventListener('click', () => {
      if (state.noAttempts < max) return run();
      state.declined = true;
      save();
      render();
    });

    return [...header(step), h('div', { class: 'yesno' }, yes, no)];
  }

  function viewChoice(step) {
    const multi = step.type === 'multi';
    const kind = step.type === 'date' ? 'date' : step.type === 'time' ? 'time' : 'text';
    const opts = (step.type === 'date' ? dateOptions() : step.options || []).map((o) => ({ ...o, value: o.value ?? o.label }));

    const ans = state.answers[step.id] || (state.answers[step.id] = { sel: multi ? [] : null, custom: '', text: '' });
    if (multi && !Array.isArray(ans.sel)) ans.sel = [];
    const isOn = (v) => (multi ? ans.sel.includes(v) : ans.sel === v);

    const recompute = () => {
      const custom = customText(step, ans.custom);
      if (multi) {
        const picked = opts.filter((o) => ans.sel.includes(o.value)).map((o) => optionText(step, o));
        ans.text = [...picked, custom].filter(Boolean).join(', ');
      } else {
        const o = opts.find((x) => x.value === ans.sel);
        ans.text = o ? optionText(step, o) : custom;
      }
    };

    const sync = () => {
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(isOn(opts[i].value))));
      wrap.classList.toggle('filled', !!String(ans.custom || '').trim());
      next.disabled = !ans.text;
      save();
    };

    const buttons = opts.map((o) =>
      h(
        'button',
        {
          type: 'button',
          class: 'opt',
          'aria-pressed': String(isOn(o.value)),
          onclick: () => {
            if (multi) {
              ans.sel = isOn(o.value) ? ans.sel.filter((v) => v !== o.value) : [...ans.sel, o.value];
            } else {
              ans.sel = o.value;
              ans.custom = '';
              input.value = '';
            }
            recompute();
            sync();
            if (!multi) {
              clearTimeout(timer);
              timer = setTimeout(goNext, reduced ? 0 : 340);
            }
          },
        },
        o.emoji ? h('span', { class: 'opt__emoji', 'aria-hidden': 'true' }, o.emoji) : null,
        h('span', { class: 'opt__label' }, o.label),
        o.hint ? h('span', { class: 'opt__hint' }, o.hint) : null,
      ),
    );

    const input = h('input', {
      type: kind,
      class: 'custom__input',
      placeholder: kind === 'text' ? step.customPlaceholder || 'Yoki o‘zingiz yozing…' : null,
      maxlength: kind === 'text' ? 120 : null,
      min: kind === 'date' ? isoDate(today()) : null,
      enterkeyhint: 'next',
      'aria-label': step.customLabel || step.customPlaceholder || 'Boshqa variant',
    });
    input.value = ans.custom || '';
    const onInput = () => {
      ans.custom = input.value;
      if (!multi && input.value.trim()) ans.sel = null;
      recompute();
      sync();
    };
    input.addEventListener('input', onInput);
    input.addEventListener('change', onInput);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !next.disabled) {
        e.preventDefault();
        goNext();
      }
    });

    const wrap = h(
      'label',
      { class: `custom${kind === 'text' ? '' : ' custom--picker'}${String(ans.custom || '').trim() ? ' filled' : ''}` },
      h('span', { class: 'custom__icon', 'aria-hidden': 'true' }, kind === 'date' ? '📆' : kind === 'time' ? '🕰️' : '✏️'),
      kind === 'text' ? null : h('span', { class: 'custom__label' }, step.customLabel || 'Boshqa'),
      input,
    );

    const { el: navEl, next } = nav({ canNext: !!ans.text });
    return [
      ...header(step),
      h('div', { class: 'options', role: 'group', 'aria-label': fill(step.title) }, buttons),
      wrap,
      navEl,
    ];
  }

  function viewText(step) {
    const ans = state.answers[step.id] || (state.answers[step.id] = { text: '' });
    const max = step.maxLength || 500;
    const ta = h('textarea', {
      class: 'textarea',
      rows: 4,
      maxlength: max,
      placeholder: fill(step.placeholder),
      'aria-label': fill(step.title),
    });
    ta.value = ans.text || '';
    const counter = h('div', { class: 'counter', 'aria-hidden': 'true' });
    const { el: navEl, next } = nav();

    const sync = () => {
      ans.text = ta.value.trim() ? ta.value : '';
      counter.textContent = `${ta.value.length} / ${max}`;
      next.disabled = !step.optional && !ans.text;
      next.textContent = ans.text || !step.optional ? 'Keyingisi →' : 'O‘tkazib yuborish →';
      save();
    };
    ta.addEventListener('input', sync);
    sync();
    return [...header(step), ta, counter, navEl];
  }

  function collect() {
    return questions
      .map((q) => ({ q: q.label || fill(q.title), a: String(state.answers[q.id]?.text || '').trim(), e: q.emoji || '' }))
      .filter((x) => x.a);
  }

  function viewSummary(step) {
    const rows = questions
      .filter((q) => String(state.answers[q.id]?.text || '').trim())
      .map((q) =>
        h(
          'li',
          {},
          h('span', { class: 'summary__emoji', 'aria-hidden': 'true' }, q.emoji || '▫️'),
          h(
            'div',
            { class: 'summary__body' },
            h('div', { class: 'summary__label' }, q.label || fill(q.title)),
            h('div', { class: 'summary__value' }, String(state.answers[q.id].text).trim()),
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'summary__edit',
              'aria-label': `${q.label || 'Javob'} — o‘zgartirish`,
              title: 'O‘zgartirish',
              onclick: () => {
                state.returnTo = state.step;
                state.step = steps.indexOf(q);
                save();
                render();
              },
            },
            '✎',
          ),
        ),
      );
    const err = alertBox();
    const { el: navEl, next } = nav({
      label: step.button || 'Yuborish',
      onNext: () => send(next, err, collect()),
    });
    return [...header(step), h('ul', { class: 'summary' }, rows), err, navEl];
  }

  function viewDecline() {
    const d = yesNoStep.decline || {};
    const ta = h('textarea', {
      class: 'textarea',
      rows: 3,
      maxlength: 500,
      placeholder: fill(d.placeholder || 'Xabaringiz (ixtiyoriy)'),
      'aria-label': 'Xabar',
    });
    ta.value = state.note || '';
    ta.addEventListener('input', () => {
      state.note = ta.value;
      save();
    });
    const err = alertBox();
    const back = h(
      'button',
      {
        type: 'button',
        class: 'btn btn--ghost',
        onclick: () => {
          state.declined = false;
          save();
          render();
        },
      },
      d.back || '← Fikrimni o‘zgartirdim',
    );
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'btn btn--primary',
        onclick: () => {
          const note = String(state.note || '').trim();
          send(btn, err, [
            { q: yesNoStep.label || fill(yesNoStep.title), a: d.answer || 'Yo‘q', e: yesNoStep.emoji || '' },
            ...(note ? [{ q: 'Xabar', a: note, e: '💬' }] : []),
          ]);
        },
      },
      d.button || 'Yuborish',
    );
    return [
      badge(d.emoji || '🙂'),
      h('h1', {}, fill(d.title || 'Mayli')),
      d.text ? h('p', { class: 'lead' }, fill(d.text)) : null,
      ta,
      err,
      h('div', { class: 'nav' }, back, btn),
    ];
  }

  function viewDone() {
    const d = yesNoStep.decline || {};
    if (!state.declined) setTimeout(() => confetti(), 250);
    return [
      badge(state.declined ? '🤍' : doneStep.emoji || '💖'),
      h('h1', {}, fill(state.declined ? d.doneTitle || 'Rahmat' : doneStep.title || 'Yuborildi!')),
      h('p', { class: 'lead' }, fill(state.declined ? d.doneText : doneStep.text)),
      h('p', { class: 'fineprint' }, 'Bu sahifani yopishingiz mumkin'),
    ];
  }

  function viewMessage(emoji, title, text) {
    return [badge(emoji), h('h1', {}, title), h('p', { class: 'lead' }, text)];
  }

  /* ================= yuborish ================= */

  async function send(btn, err, answers) {
    if (btn.disabled) return;
    const label = btn.textContent;
    btn.disabled = true;
    btn.classList.add('is-loading');
    btn.textContent = 'Yuborilmoqda…';
    err.hidden = true;
    try {
      const res = await fetch('api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          i: code || undefined,
          to: params.get('to') ? ctx.to : '',
          from: ctx.from,
          answers,
          noAttempts: state.noAttempts,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'Server javob bermadi');
      state.done = true;
      save();
      render();
    } catch (e) {
      err.textContent = `😕 ${e instanceof TypeError ? 'Internet aloqasini tekshiring' : e.message}. Qayta urinib ko‘ring.`;
      err.hidden = false;
      btn.disabled = false;
      btn.classList.remove('is-loading');
      btn.textContent = label;
    }
  }

  /* ================= chizish ================= */

  const VIEWS = {
    intro: viewIntro,
    yesno: viewYesNo,
    choice: viewChoice,
    multi: viewChoice,
    date: viewChoice,
    time: viewChoice,
    text: viewText,
    summary: viewSummary,
    done: viewDone,
  };

  function show(nodes) {
    $card.replaceChildren(...nodes.filter(Boolean));
    $card.classList.remove('enter');
    void $card.offsetWidth;
    $card.classList.add('enter');
  }

  function render() {
    clearTimeout(timer);
    floating.forEach((n) => n.remove());
    floating = [];

    const step = steps[state.step];
    let nodes;
    if (state.done) nodes = viewDone();
    else if (state.declined) nodes = viewDecline();
    else nodes = (VIEWS[step.type] || viewDone)(step);
    show(nodes);

    $bar.style.width = `${state.done ? 100 : Math.round((state.step / (steps.length - 1)) * 100)}%`;

    const title = $card.querySelector('h1');
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  }

  async function boot() {
    spawnHearts();
    if (params.has('reset')) {
      try {
        localStorage.removeItem(STORE);
      } catch {
        /* e'tiborsiz */
      }
    }
    state = load();

    if (code) {
      try {
        const res = await fetch(`api/invite?i=${encodeURIComponent(code)}`);
        if (res.status === 404) {
          return show(viewMessage('😕', 'Taklifnoma topilmadi', 'Havola noto‘g‘ri yoki eskirgan. Yuboruvchidan yangi havola so‘rang.'));
        }
        const data = await res.json();
        if (data.ok) {
          ctx.to = data.to || ctx.to;
          ctx.from = data.from || ctx.from;
        }
      } catch {
        /* tarmoq xatosi — standart ismlar bilan davom etamiz */
      }
      if (!state.done) {
        fetch('api/open', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ i: code }),
          keepalive: true,
        }).catch(() => {});
      }
    }
    render();
  }

  boot();
})();
