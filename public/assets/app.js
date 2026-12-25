(() => {
  const $ = (id) => document.getElementById(id);
  const money = (n) => (Number(n) < 0 ? '-$' : '$') + Math.abs(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = (s) => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c); };
  const nice = (s) => parse(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hasLive = (c) => c.type === 'live' || c.type === 'both';
  const hasPost = (c) => c.type === 'post' || c.type === 'both';

  let me = null, clients = [], accounts = [], date = iso(new Date()), day = { entries: {}, meta: null }, structSig = '';

  function toast(t) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; document.body.appendChild(el); setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 2400); }
  // Count numbers up/down smoothly when they change.
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function countTo(el, to, fmt) {
    const from = el._v ?? 0; el._v = to; cancelAnimationFrame(el._raf);
    if (calm || from === to) { el.textContent = fmt(to); return; }
    const t0 = performance.now(), dur = 650;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if (k < 1) el._raf = requestAnimationFrame(step); };
    el._raf = requestAnimationFrame(step);
  }
  const intF = (v) => String(Math.round(v));

  // ---------- motion kit ----------
  // 1) Ticker: digits roll into place like an airport board.
  function rollTo(el, text) {
    if (!el) return;
    el.setAttribute('aria-label', text);
    if (calm) { el.textContent = text; el._roll = text; return; }
    const shape = (t) => [...t].map((c) => (/\d/.test(c) ? 'd' : c)).join('');
    if (!el._roll || shape(el._roll) !== shape(text)) {
      el.innerHTML = [...text].map((c) => /\d/.test(c)
        ? '<span class="rd"><span class="rs">' + '0123456789'.split('').map((d) => `<span>${d}</span>`).join('') + '</span></span>'
        : `<span class="rc">${esc(c)}</span>`).join('');
      void el.offsetWidth;
    }
    const digits = [...text].filter((c) => /\d/.test(c));
    el.querySelectorAll('.rs').forEach((st, i) => { st.style.transitionDelay = (i * 45) + 'ms'; st.style.transform = `translateY(${-Number(digits[i]) * 1.15}em)`; });
    el._roll = text;
  }
  // Float a little label up from an element (e.g. "+$12.40").
  function floatUp(anchorEl, text, cls = '') {
    if (calm || !anchorEl) return;
    const r = anchorEl.getBoundingClientRect(), f = document.createElement('div');
    f.className = 'floatup ' + cls; f.textContent = text; document.body.appendChild(f);
    f.style.left = r.left + scrollX + r.width / 2 + 'px'; f.style.top = r.top + scrollY + 'px';
    f.animate([{ opacity: 0, transform: 'translate(-50%, 6px) scale(.8)' }, { opacity: 1, transform: 'translate(-50%, -14px) scale(1.05)', offset: .25 }, { opacity: 0, transform: 'translate(-50%, -46px) scale(1)' }], { duration: 1600, easing: 'cubic-bezier(.2,.7,.2,1)' }).onfinish = () => f.remove();
  }
  // Confetti burst from an element.
  function confetti(anchorEl, n = 26) {
    if (calm || !anchorEl || !document.body.animate) return;
    const r = anchorEl.getBoundingClientRect(), cx = r.left + scrollX + r.width / 2, cy = r.top + scrollY + r.height / 2;
    const colors = ['#2563EB', '#60A5FA', '#34D399', '#FBBF24', '#F87171', '#93C5FD'];
    for (let i = 0; i < n; i++) {
      const c = document.createElement('i'); c.className = 'confetto'; c.style.background = colors[i % colors.length];
      c.style.left = cx + 'px'; c.style.top = cy + 'px'; document.body.appendChild(c);
      const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 90, dx = Math.cos(a) * v, dy = Math.sin(a) * v - 40, rot = (Math.random() - .5) * 720;
      c.animate([{ transform: 'translate(-50%,-50%) rotate(0) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${rot / 2}deg)`, opacity: 1, offset: .5 }, { transform: `translate(calc(-50% + ${dx * 1.2}px), calc(-50% + ${dy + 90}px)) rotate(${rot}deg) scale(.6)`, opacity: 0 }],
        { duration: 1100 + Math.random() * 500, easing: 'cubic-bezier(.2,.6,.4,1)' }).onfinish = () => c.remove();
    }
  }
  // Green success badge that slides in from the right.
  function successBadge(text) {
    const b = document.createElement('div'); b.className = 'okbadge'; b.innerHTML = `<span class="ok-ic">✓</span>${esc(text)}`; document.body.appendChild(b);
    const kf = calm ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateX(120%)' }, { opacity: 1, transform: 'translateX(-8px)', offset: .7 }, { opacity: 1, transform: 'none' }];
    b.animate(kf, { duration: 450, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
    if (/^Sent|^Auto report on/.test(text)) setTimeout(() => confetti(b, 22), 260); // a small celebration when a report goes out
    setTimeout(() => b.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: calm ? 'none' : 'translateX(40px)' }], { duration: 350, fill: 'both' }).onfinish = () => b.remove(), 2800);
  }
  function status(el, text, isErr) { el.textContent = text; el.classList.toggle('err', !!isErr); }

  async function api(path, opts = {}) {
    const res = await fetch('/api' + path, { headers: { 'content-type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401 && body.needsLogin) { location.href = document.body.dataset.site === 'mb' ? '/mediabuyer' : (document.body.dataset.site === 'admin' ? '/admin/login' : '/login') + '?error=' + encodeURIComponent(body.error || 'Please log in again.'); throw new Error(body.error); }
    if (!res.ok) throw new Error(body.error || 'Request failed (' + res.status + ')');
    return body;
  }

  // ---------- our own calendar (replaces the browser's date / month picker) ----------
  // Each date input stays in the page (so the rest of the code reads / sets .value as before), but is
  // hidden behind a button that shows the date nicely and opens this calendar.
  const Cal = (() => {
    const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const p2 = (n) => String(n).padStart(2, '0'), isoOf = (y, m, d) => `${y}-${p2(m + 1)}-${p2(d)}`;
    const todayIso = () => (typeof me !== 'undefined' && me && me.today) || isoOf(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
    const show = (inp) => { const v = inp.value; if (!v) return inp.type === 'month' || inp.dataset.cal === 'month' ? 'Pick a month' : 'Pick a day';
      if (inp.dataset.cal === 'month') { const [y, m] = v.split('-').map(Number); return `${MON[m - 1]} ${y}`; }
      const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', inp.dataset.short ? { day: 'numeric', month: 'short', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); };
    let pop = null, cur = null, view = null, mode = 'days', closer = null;
    function close() { if (!pop) return; const el = pop; pop = null; cur && cur._btn.setAttribute('aria-expanded', 'false'); cur = null; document.removeEventListener('pointerdown', closer, true); document.removeEventListener('keydown', onKey, true);
      if (!calm && el.animate) el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(6px) scale(.97)' }], { duration: 160, easing: 'ease-in' }).onfinish = () => el.remove(); else el.remove(); }
    function onKey(ev) { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); const b = cur && cur._btn; close(); b && b.focus(); } }
    function pick(v) { const inp = cur; inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); const b = inp._btn; close(); b.focus(); }
    function draw(dir = 0) {
      const inp = cur, isMonth = inp.dataset.cal === 'month', max = inp.max || '', min = inp.min || '', sel = inp.value, t = todayIso();
      // range partner (From ↔ To) to shade the days in between
      const other = inp.dataset.pair ? document.getElementById(inp.dataset.pair) : null, a = other && other.value && sel ? [sel, other.value].sort() : null;
      let body = '';
      if (mode === 'days' && !isMonth) {
        const first = new Date(view.y, view.m, 1), start = new Date(view.y, view.m, 1 - first.getDay());
        let cells = '';
        for (let i = 0; i < 42; i++) {
          const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), v = isoOf(d.getFullYear(), d.getMonth(), d.getDate());
          const off = (max && v > max) || (min && v < min), out = d.getMonth() !== view.m;
          cells += `<button type="button" class="cd${out ? ' out' : ''}${v === t ? ' today' : ''}${v === sel ? ' sel' : ''}${a && v > a[0] && v < a[1] ? ' inr' : ''}${a && (v === a[0] || v === a[1]) && v !== sel ? ' edge' : ''}" data-v="${v}"${off ? ' disabled' : ''} aria-label="${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}"${v === sel ? ' aria-current="date"' : ''}>${d.getDate()}</button>`;
        }
        body = `<div class="cal-w">${['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((x) => `<span>${x}</span>`).join('')}</div><div class="cal-g" data-dir="${dir}">${cells}</div>`;
      } else if (mode === 'years') {
        const y0 = view.y - (view.y % 12);
        body = `<div class="cal-m" data-dir="${dir}">${Array.from({ length: 12 }, (_, i) => y0 + i).map((y) => `<button type="button" class="cm${y === view.y ? ' sel' : ''}${String(y) === t.slice(0, 4) ? ' today' : ''}" data-y="${y}"${max && String(y) > max.slice(0, 4) ? ' disabled' : ''}>${y}</button>`).join('')}</div>`;
      } else { // months
        body = `<div class="cal-m" data-dir="${dir}">${MON.map((n, i) => { const v = `${view.y}-${p2(i + 1)}`; return `<button type="button" class="cm${(isMonth ? sel : sel.slice(0, 7)) === v ? ' sel' : ''}${t.slice(0, 7) === v ? ' today' : ''}" data-m="${i}"${max && v > max.slice(0, 7) ? ' disabled' : ''}>${n.slice(0, 3)}</button>`; }).join('')}</div>`;
      }
      const title = mode === 'years' ? `${view.y - (view.y % 12)} – ${view.y - (view.y % 12) + 11}` : mode === 'months' || isMonth ? String(view.y) : `${MON[view.m]} ${view.y}`;
      const quick = isMonth ? `<button type="button" data-q="${t.slice(0, 7)}">This month</button>` : `<button type="button" data-q="${t}">Today</button><button type="button" data-q="${(() => { const d = new Date(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1, Number(t.slice(8)) - 1); return isoOf(d.getFullYear(), d.getMonth(), d.getDate()); })()}">Yesterday</button>`;
      pop.innerHTML = `<div class="cal-h"><button type="button" class="cal-nav" data-nav="-1" aria-label="Previous">‹</button><button type="button" class="cal-t" data-up="1" title="Change month / year">${title}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><button type="button" class="cal-nav" data-nav="1" aria-label="Next">›</button></div>${body}<div class="cal-f">${quick}</div>`;
      const g = pop.querySelector('[data-dir]');
      if (g && dir && !calm && g.animate) g.animate([{ opacity: 0, transform: `translateX(${dir * 22}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' });
    }
    function place() {
      const r = cur._btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight, phone = innerWidth <= 560;
      if (phone) { pop.style.left = Math.round((innerWidth - w) / 2) + 'px'; pop.style.top = Math.max(10, Math.round(Math.min(innerHeight - h - 10, (innerHeight - h) / 2))) + 'px'; return; }
      let x = Math.min(Math.max(10, r.left), innerWidth - w - 10), y = r.bottom + 8;
      if (y + h > innerHeight - 10) y = Math.max(10, r.top - h - 8);
      pop.style.left = Math.round(x) + 'px'; pop.style.top = Math.round(y) + 'px';
    }
    function open(inp) {
      if (cur === inp) return close(); close();
      cur = inp; const base = inp.value || todayIso(); view = { y: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) - 1 }; mode = inp.dataset.cal === 'month' ? 'months' : 'days';
      pop = document.createElement('div'); pop.className = 'cal'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Choose a date');
      (inp.closest('dialog') || document.body).appendChild(pop);
      draw(); place(); inp._btn.setAttribute('aria-expanded', 'true');
      if (!calm && pop.animate) pop.animate([{ opacity: 0, transform: 'translateY(8px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.22,1,.36,1)' });
      pop.addEventListener('click', (ev) => {
        const b = ev.target.closest('button'); if (!b || b.disabled) return;
        if (b.dataset.v) return pick(b.dataset.v);
        if (b.dataset.q) return pick(b.dataset.q);
        if (b.dataset.m !== undefined) { if (cur.dataset.cal === 'month') return pick(`${view.y}-${p2(Number(b.dataset.m) + 1)}`); view.m = Number(b.dataset.m); mode = 'days'; return draw(); }
        if (b.dataset.y) { view.y = Number(b.dataset.y); mode = 'months'; return draw(); }
        if (b.dataset.up) { mode = mode === 'days' ? 'months' : mode === 'months' ? 'years' : (cur.dataset.cal === 'month' ? 'months' : 'days'); return draw(); }
        if (b.dataset.nav) { const n = Number(b.dataset.nav); if (mode === 'days') { view.m += n; if (view.m < 0) { view.m = 11; view.y--; } if (view.m > 11) { view.m = 0; view.y++; } } else if (mode === 'months') view.y += n; else view.y += n * 12; draw(n); }
      });
      closer = (ev) => { if (pop && !pop.contains(ev.target) && !inp._btn.contains(ev.target)) close(); };
      setTimeout(() => { document.addEventListener('pointerdown', closer, true); document.addEventListener('keydown', onKey, true); }, 0);
    }
    function attach(inp) {
      if (!inp || inp._btn) return;
      inp.dataset.cal = inp.type === 'month' ? 'month' : 'day';
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'datebtn'; btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/></svg><span></span>';
      if (inp.getAttribute('aria-label')) btn.setAttribute('aria-label', inp.getAttribute('aria-label'));
      inp._btn = btn; inp.type = 'hidden'; inp.after(btn);
      const refresh = () => { btn.querySelector('span').textContent = show(inp); btn.classList.toggle('empty', !inp.value); };
      // keep the button in step when code sets input.value
      const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      Object.defineProperty(inp, 'value', { get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v == null ? '' : v); refresh(); }, configurable: true });
      btn.onclick = () => open(inp);
      refresh();
    }
    addEventListener('resize', () => pop && place());
    addEventListener('scroll', () => pop && place(), true);
    return { attach, close };
  })();
  ['pFrom', 'pTo', 'dFrom', 'dTo'].forEach((id) => { document.getElementById(id).dataset.short = '1'; });
  ['invDate', 'pDay', 'pMonth', 'pFrom', 'pTo', 'dFrom', 'dTo'].forEach((id) => Cal.attach(document.getElementById(id)));
  document.getElementById('pFrom').dataset.pair = 'pTo'; document.getElementById('pTo').dataset.pair = 'pFrom';

  // ---------- theme: Auto → Light → Dark ----------
  const THEMES = ['auto', 'light', 'dark'], THEME_NAME = { auto: 'Auto (follows your device)', light: 'Light', dark: 'Dark' };
  const themePick = () => document.documentElement.getAttribute('data-theme-pick') || 'auto';
  function applyTheme(t) {
    const r = document.documentElement;
    r.setAttribute('data-theme-pick', t);
    if (t === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', t);
    try { localStorage.setItem('bd-theme', t); } catch (e) {}
    const b = $('themeBtn'); if (b) { b.title = 'Theme: ' + THEME_NAME[t]; b.setAttribute('aria-label', 'Theme: ' + THEME_NAME[t]); }
    const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0B1220' : '#2563EB');
  }
  if ($('themeBtn')) {
    applyTheme(themePick());
    $('themeBtn').onclick = (ev) => {
      const next = THEMES[(THEMES.indexOf(themePick()) + 1) % THEMES.length];
      // A circle of the new theme grows out from the button.
      if (calm || !document.startViewTransition) { applyTheme(next); toast('Theme: ' + THEME_NAME[next]); return; }
      const x = ev.clientX || innerWidth - 60, y = ev.clientY || 30, rad = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      document.startViewTransition(() => applyTheme(next)).ready.then(() => {
        document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${rad}px at ${x}px ${y}px)`] },
          { duration: 650, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' });
      });
      toast('Theme: ' + THEME_NAME[next]);
    };
  }

  // ---------- font and text size ("Aa", kept on this device) ----------
  const FONT_CSS = { onest: 'Onest:wght@400;500;600;700;800', inter: 'Inter:wght@400;500;600;700;800', jakarta: 'Plus+Jakarta+Sans:wght@400;500;600;700;800', noto: 'Noto+Sans:wght@400;500;600;700;800', lexend: 'Lexend:wght@400;500;600;700;800' };
  const FONT_NAME = { system: 'System', inter: 'Inter', noto: 'Noto Sans', lexend: 'Lexend', jakarta: 'Plus Jakarta', onest: 'Onest' }, SIZE_NAME = { s: 'Small', m: 'Normal', l: 'Large', xl: 'Extra large' };
  function paintFontPop() {
    const r = document.documentElement;
    document.querySelectorAll('#fontPop [data-font]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.font === r.dataset.font)));
    document.querySelectorAll('#fontPop [data-size]').forEach((b) => { b.setAttribute('aria-checked', String(b.dataset.size === r.dataset.size)); b.setAttribute('aria-pressed', String(b.dataset.size === r.dataset.size)); b.setAttribute('aria-label', SIZE_NAME[b.dataset.size]); });
  }
  function setFont(f) {
    const r = document.documentElement; r.dataset.font = f; try { localStorage.setItem('bd-font', f); } catch (_) {}
    let l = document.getElementById('bdFontCss');
    if (FONT_CSS[f]) { if (!l) { l = document.createElement('link'); l.rel = 'stylesheet'; l.id = 'bdFontCss'; document.head.appendChild(l); } l.href = 'https://fonts.googleapis.com/css2?family=' + FONT_CSS[f] + '&display=swap'; }
    paintFontPop(); if (typeof moveInk === 'function') setTimeout(moveInk, 300);
  }
  function setSize(z) { document.documentElement.dataset.size = z; try { localStorage.setItem('bd-size', z); } catch (_) {} paintFontPop(); if (typeof moveInk === 'function') setTimeout(moveInk, 50); }
  if ($('fontBtn')) {
    const pop = $('fontPop'), btn = $('fontBtn');
    const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.onclick = (ev) => {
      ev.stopPropagation();
      if (!pop.hidden) { close(); return; }
      if (!document.getElementById('bdFontPreview')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.id = 'bdFontPreview'; l.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;700&family=Noto+Sans:wght@400;700&family=Lexend:wght@400;700&family=Plus+Jakarta+Sans:wght@400;700&family=Onest:wght@400;700&display=swap'; document.head.appendChild(l); }
      paintFontPop(); pop.hidden = false; btn.setAttribute('aria-expanded', 'true');
      const r = btn.getBoundingClientRect(), w = Math.min(340, innerWidth - 24);
      pop.style.width = w + 'px';
      pop.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left)) + 'px';
      const h = pop.offsetHeight; pop.style.top = (r.bottom + 8 + h < innerHeight ? r.bottom + 8 : Math.max(12, r.top - h - 8)) + 'px';
      if (!calm && pop.animate) pop.animate([{ opacity: 0, transform: 'translateY(6px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.22,1,.36,1)' });
      const first = pop.querySelector('[aria-checked=true]'); if (first) first.focus();
    };
    pop.addEventListener('click', (ev) => {
      const f = ev.target.closest('button[data-font]'); if (f) { setFont(f.dataset.font); toast('Font: ' + FONT_NAME[f.dataset.font]); return; }
      const z = ev.target.closest('button[data-size]'); if (z) { setSize(z.dataset.size); toast('Text size: ' + SIZE_NAME[z.dataset.size]); }
    });
    document.addEventListener('click', (ev) => { if (!pop.hidden && !pop.contains(ev.target) && ev.target !== btn) close(); });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !pop.hidden) { close(); btn.focus(); } });
  }

  // Sync errors in plain words: the same problem on many accounts is said once.
  function syncErrText(errs) {
    const noAccess = errs.filter((e) => /Cannot call API for app/i.test(e.message || ''));
    const out = [];
    if (noAccess.length) out.push(`Meta blocked ${noAccess.length} ad account${noAccess.length === 1 ? '' : 's'} because this Facebook account isn't approved for the Ads Box Meta app yet. Ask the app owner to add you as a Tester, accept the invite at developers.facebook.com/requests, then log out, log in and sync again.`);
    const rest = errs.filter((e) => !noAccess.includes(e)), by = {};
    for (const e of rest) (by[e.message] = by[e.message] || []).push(e.account);
    const groups = Object.entries(by).map(([msg, accs]) => `${accs.slice(0, 4).join(', ')}${accs.length > 4 ? ` +${accs.length - 4} more` : ''}: ${msg}`);
    if (rest.length) out.push(`${rest.length} account(s) failed — ` + groups.join(' · '));
    return out.join(' ');
  }

  // ---------- tabs ----------
  // Every page has its own address (#clients, #mytasks…), so the browser's Back and Forward buttons move between pages.
  const TAB_NAMES = ['main', 'board', 'allrep', 'pmclients', 'plans', 'adaccts', 'allpay', 'alllive', 'dashboard', 'clients', 'accounts', 'lives', 'orders', 'reports', 'payments', 'admin', 'mytasks', 'settings'];
  let tabHash = '';
  document.querySelectorAll('nav.tabs button').forEach((b) => b.onclick = () => { if (b.dataset.tab) location.hash = b.dataset.tab; showTab(b.dataset.tab); });
  window.addEventListener('hashchange', () => {
    const h = location.hash.slice(1); if (!me || h === tabHash) return;
    const open = document.querySelector('dialog[open]'); if (open && open.close) open.close(); // Back closes what is open first
    if (TAB_NAMES.includes(h)) { tabHash = h; showTab(h); window.scrollTo(0, 0); }
  });
  const ink = document.createElement('span'); ink.className = 'tab-ink'; document.querySelector('nav.tabs').appendChild(ink);
  function moveInk() {
    const b = document.querySelector('nav.tabs button[aria-selected=true]'); if (!b) return;
    ink.style.left = b.offsetLeft + 'px'; ink.style.width = b.offsetWidth + 'px'; ink.style.top = b.offsetTop + 'px'; ink.style.height = b.offsetHeight + 'px';
    ink.classList.add('on');
  }
  addEventListener('resize', () => { ink.style.transition = 'none'; moveInk(); requestAnimationFrame(() => { ink.style.transition = ''; }); });
  // Phone: the bottom bar keeps 4 tabs; the rest open from "More". Desktop: sidebar groups fold.
  const KEEP = document.body.dataset.site === 'admin' ? ['main', 'allrep', 'adaccts', 'admin'] : ['dashboard', 'clients', 'lives', 'payments'];
  function moreTabs() { return [...document.querySelectorAll('nav.tabs button[data-tab]')].filter((b) => !b.hidden && !b.classList.contains('nav-sub') && !KEEP.includes(b.dataset.tab)); }
  // A shorter menu: pages that belong together share one menu item and switch with a strip at the top of the page.
  //   Main Dashboard = Overview · Clients Board · Team reports        Ad accounts = My ad accounts · All ad accounts
  const SUBS = { main: document.body.dataset.site === 'admin' ? ['main', 'board'] : ['main', 'board', 'allrep'], accounts: ['accounts', 'adaccts'] };
  const SUB_LABEL = { main: 'Overview', board: 'Clients Board', allrep: 'Team reports', accounts: 'My ad accounts', adaccts: 'All ad accounts' };
  const navBtn = (t) => document.querySelector(`nav.tabs button[data-tab="${t}"]`);
  const subGroup = (name) => { for (const [p, list] of Object.entries(SUBS)) { if (!list.includes(name)) continue; const on = list.filter((t) => navBtn(t) && !navBtn(t).hidden); if (on.includes(p) && on.length > 1 && on.includes(name)) return { parent: p, tabs: on }; } return null; };
  function paintSubnav(name) {
    for (const [p, list] of Object.entries(SUBS)) { const on = list.filter((t) => navBtn(t) && !navBtn(t).hidden), grouped = on.includes(p) && on.length > 1; for (const t of list) if (t !== p && navBtn(t)) navBtn(t).classList.toggle('nav-sub', grouped); }
    document.querySelectorAll('.subnav').forEach((x) => x.remove());
    const g = subGroup(name); if (!g) return;
    if (name !== g.parent) document.querySelectorAll('nav.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === g.parent)));
    const sec = $('tab-' + name); if (!sec) return;
    const bar = document.createElement('div'); bar.className = 'subnav'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Pages');
    bar.innerHTML = g.tabs.map((t) => { const bd = navBtn(t).querySelector('.navbadge'), n = bd && !bd.hidden ? bd.textContent.trim() : ''; return `<button type="button" data-sub="${t}" aria-pressed="${t === name}">${SUB_LABEL[t]}${n ? ` <span class="subnav-n">${esc(n)}</span>` : ''}</button>`; }).join('');
    sec.insertBefore(bar, sec.firstChild);
    bar.querySelectorAll('[data-sub]').forEach((b) => b.onclick = () => { location.hash = b.dataset.sub; showTab(b.dataset.sub); });
  }
  function paintMore() { const m = $('navMore'); if (!m) return; const cur = document.body.dataset.tab; m.setAttribute('aria-selected', String(!KEEP.includes(cur) && moreTabs().some((b) => b.dataset.tab === cur))); }
  if ($('navMore')) $('navMore').onclick = () => {
    let d = $('moreDlg');
    if (!d) { d = document.createElement('dialog'); d.id = 'moreDlg'; d.className = 'dlg'; d.innerHTML = '<div class="dlg-in"><div class="dlg-head"><h2>More</h2><button type="button" class="ghost" id="moreClose" aria-label="Close">✕</button></div><div class="more-sheet" id="moreList"></div></div>'; document.body.appendChild(d); $('moreClose').onclick = () => d.close(); d.addEventListener('click', (ev) => { if (ev.target === d) d.close(); }); }
    const cur = document.body.dataset.tab;
    $('moreList').innerHTML = moreTabs().map((b) => `<button type="button" data-go="${b.dataset.tab}" aria-current="${b.dataset.tab === cur}">${b.querySelector('.ic') ? b.querySelector('.ic').outerHTML : ''}${esc(b.querySelector('.full') ? b.querySelector('.full').textContent : b.textContent)}</button>`).join('');
    $('moreList').querySelectorAll('[data-go]').forEach((x) => x.onclick = () => { d.close(); location.hash = x.dataset.go; showTab(x.dataset.go); });
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  };
  if (document.body.dataset.site === 'mb') { // media buyer: daily pages on top, the rest folded under "More" (still one tap away)
    const first = document.querySelector('nav.tabs button[data-tab="reports"]');
    if (first) { const g = document.createElement('span'); g.className = 'navgrp'; g.id = 'navGrpMbMore'; g.textContent = 'More'; first.parentNode.insertBefore(g, first); try { if (localStorage.getItem('bd-grp-navGrpMbMore') === null) localStorage.setItem('bd-grp-navGrpMbMore', '1'); } catch (_) {} }
  }
  const navGroups = () => document.querySelectorAll('nav.tabs .navgrp').forEach((g) => { // fold a menu group; run again after the menu is reordered (adminMenu)
    const key = 'bd-grp-' + g.id, apply = () => { let closed = false; try { closed = localStorage.getItem(key) === '1'; } catch (_) {} g.classList.toggle('closed', closed); let n = g.nextElementSibling; while (n && !n.classList.contains('navgrp')) { if (n.dataset && n.dataset.tab) n.classList.toggle('grp-hidden', closed); n = n.nextElementSibling; } };
    g.onclick = () => { try { localStorage.setItem(key, g.classList.contains('closed') ? '0' : '1'); } catch (_) {} apply(); };
    apply();
  });
  navGroups();
  function showTab(name) {
    if (me && me.tasksOff) { document.body.classList.add('tasks-off'); const mb0 = document.querySelector('nav.tabs button[data-tab="mytasks"]'); if (mb0) mb0.hidden = true; if (name === 'mytasks' || name === 'target') name = document.body.dataset.site === 'admin' ? 'main' : 'dashboard'; }
    if (name === 'checklist') name = 'dashboard'; // Home was merged into the Dashboard
    if (name === 'team') name = 'admin'; // Team & Telegram was removed; auto sync now lives in Admin
    if (name === 'target') name = 'mytasks'; // the Target page was removed; daily targets and KPIs live on My Task
    document.querySelectorAll('nav.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    tabHash = name;
    document.body.dataset.tab = name; // the Clients tab uses the full width
    paintMore();
    if (['admin', 'main', 'board', 'allrep', 'pmclients', 'plans', 'adaccts', 'allpay', 'alllive', 'target'].includes(name) && (!(me && me.canAdmin) || document.body.dataset.site === 'pm')
        && !(name === 'pmclients' && (document.body.dataset.site === 'pm' || document.body.dataset.site === 'mb') && me)) name = 'dashboard'; // «ភ្ញៀវរបស់ខ្ញុំ»: PMs on their own site (owner, 11 Dec 2026)
    if (name === 'profit') name = 'dashboard'; // the Profit panel was removed
    if (document.body.dataset.site !== 'admin' && (name === 'allpay' || name === 'alllive')) name = 'main'; // these two pages are on the admin website only
    if (document.body.dataset.site === 'admin' && !['main', 'board', 'allrep', 'pmclients', 'plans', 'adaccts', 'allpay', 'alllive', 'admin', 'target', 'mytasks', 'settings'].includes(name)) name = 'main';
    ['main', 'board', 'allrep', 'pmclients', 'plans', 'adaccts', 'allpay', 'alllive', 'target', 'dashboard', 'clients', 'accounts', 'lives', 'orders', 'reports', 'payments', 'admin', 'mytasks', 'settings'].forEach((t) => $('tab-' + t).hidden = t !== name);
    if (name !== 'dashboard' && typeof setDock === 'function') setDock(false);
    paintSubnav(name);
    moveInk();
    if (name === 'dashboard') { loadDash(); loadHandoff(); loadCtMine(); }
    if (name === 'main') loadCtBoard();
    if (name === 'clients') loadClientMonth();
    if (name === 'admin') { showAdm(admSec); if (admSec !== 'health') loadHealth(); }
    if (name === 'lives') loadLives();
    if (name === 'payments') loadPayments();
    if (name === 'orders') loadOrders();
    if (name === 'reports') loadReports();
    if (name === 'main') loadMain();
    if (name === 'board') loadBoard();
    if (name === 'allrep') loadAllRep();
    if (name === 'adaccts') loadAdAccounts();
    if (name === 'allpay') loadAllPay();
    if (name === 'pmclients') loadPmClients();
    if (name === 'plans' && window.Plans) { window.Plans.init({ toast, who: me && me.name }); window.Plans.loadAdmin(); } // «ផែនការ & Template»: every team's forms, read only
    if (name === 'alllive') loadAllLive();
    if (name === 'target') loadTargets();
    if (name === 'dashboard') { loadMyTargets(); loadMyTasks(); loadMyTeam(); loadMyBuyerTasks(); loadPmHome(); }
    if (name === 'dashboard' && window.Plans && (document.body.dataset.site === 'pm' || document.body.dataset.site === 'mb')) { window.Plans.init({ toast, who: me && me.name }); window.Plans.loadCard(); } // T1–T6 (owner, 16 Dec 2026)
    if (name === 'mytasks') loadMyTaskPage();
    if (name === 'settings') loadSettingsPage();
    if (name === 'accounts') api('/accounts').then((a) => { accounts = a; renderAccounts(); }).catch(() => {});
    try { history.replaceState(null, '', '#' + name); } catch (_) {}
  }

  // ---------- checklist helpers ----------
  const active = () => clients.filter((c) => !c.archived);
  const entry = (cid) => day.entries[cid] || {};
  const liveCount = (c) => { const e = entry(c.id); return e.liveCount ?? 1; };
  function stats(c, e = entry(c.id)) {
    let spend = 0, total = 0, done = 0;
    if (hasPost(c)) { const p = e.post || {}; spend += Number(p.spend) || 0; total++; if (p.on) done++; }
    if (hasLive(c)) { const n = e.liveCount ?? 1; for (let i = 1; i <= n; i++) { const l = (e.lives || {})['l' + i] || {}; spend += Number(l.spend) || 0; total++; if (l.on) done++; } }
    return { spend, total, done };
  }
  function merge(t, s) { for (const k in s) { if (s[k] && typeof s[k] === 'object') { t[k] = t[k] || {}; merge(t[k], s[k]); } else t[k] = s[k]; } return t; }

  const queues = {};
  function patch(cid, p) {
    const d = date;
    day.entries[cid] = merge(day.entries[cid] || {}, p);
    refreshValues();
    queues[cid] = (queues[cid] || Promise.resolve()).then(() => api(`/day/${d}/${cid}`, { method: 'PATCH', body: p }))
      .catch((e) => status($('syncStatus'), 'Could not save: ' + e.message, true));
  }

  async function loadDay() {
    $('dateInput').value = date;
    try { day = await api('/day/' + date); } catch (e) { status($('syncStatus'), e.message, true); return; }
    structSig = '';
    renderChecklist();
    renderSyncInfo();
    loadMonth();
  }

  function renderSyncInfo() {
    const m = day.meta;
    if (m && m.synced_at) {
      const t = new Date(m.synced_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      const errs = (m.unmatched && m.unmatched.errors) || [];
      status($('syncStatus'), `Last synced from Meta ${t} by ${m.synced_by}.` + (errs.length ? ' ' + syncErrText(errs) : ''), errs.length > 0);
    } else status($('syncStatus'), 'Not synced from Meta yet for this day.');
    const un = (m && m.unmatched && m.unmatched.unmatched) || [];
    $('unmatchedPanel').hidden = !un.length;
    $('unmatchedBody').innerHTML = un.map((u, i) => `<tr><td>${esc(u.label)}</td><td class="r num">${u.count}</td><td class="r num">${money(u.spend)}</td><td>${u.page
      ? `<div class="linkrow"><button data-new="${i}">New client</button><select data-link="${i}" aria-label="Add this Page to a client"><option value="">Add to client…</option>${active().map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>`
      : '<span class="hint">Page unknown. Link the ad account to a client instead.</span>'}</td></tr>`).join('');
    document.querySelectorAll('[data-new]').forEach((b) => b.onclick = () => {
      const u = un[b.dataset.new];
      showTab('clients');
      openClientDlg(null, { name: u.pageId && u.page === u.pageId ? '' : u.page, pages: [u.page], type: u.kind === 'post' ? 'post' : 'live' });
    });
    document.querySelectorAll('[data-link]').forEach((sel) => sel.onchange = async () => {
      const u = un[sel.dataset.link], c = clients.find((x) => x.id === Number(sel.value));
      if (!c) return;
      await saveClient(c.id, { pages: [...new Set([...(c.pages || []), u.page])] });
      toast(`"${u.page}" added to ${c.name}. Tap Sync to update.`);
    });
  }

  function renderChecklist() {
    const list = active();
    const sig = date + '|' + list.map((c) => [c.id, c.type, c.name, hasLive(c) ? liveCount(c) : 0].join(':')).join(',');
    if (sig !== structSig) { structSig = sig; buildCards(list); }
    refreshValues();
  }

  function buildCards(list) {
    const box = $('list'); box.innerHTML = '';
    if (!list.length) { box.innerHTML = '<div class="empty"><b>Your workspace is empty.</b><br>1. Tap <b>Sync from Meta</b> to load your ad accounts and the last 30 days of spend.<br>2. Then add your clients in the <a href="#clients" id="toClients">Clients</a> tab (or tap <b>New client</b> on each Page listed under “Spend not matched”).</div>'; const tc = $('toClients'); if (tc) tc.onclick = (e) => { e.preventDefault(); showTab('clients'); }; return; }
    for (const [i, c] of list.entries()) {
      const card = document.createElement('div'); card.className = 'card'; card.dataset.cid = c.id; card.style.setProperty('--i', Math.min(i, 12));
      card.innerHTML = `<div class="chead"><span class="name">${esc(c.name)}</span>${hasPost(c) ? '<span class="chip post">Post</span>' : ''}${hasLive(c) ? '<span class="chip live">Live</span>' : ''}<span class="chip meta" data-f="synced" hidden>From Meta</span><span class="ctot"><span class="hint">Spent</span> <b class="num" data-f="spent"></b></span></div><div class="rows"></div><div class="cfoot"></div>`;
      const rows = card.querySelector('.rows');
      if (hasPost(c)) rows.appendChild(makeRow(c, 'post', 'Boost post', false));
      if (hasLive(c)) for (let i = 1; i <= liveCount(c); i++) rows.appendChild(makeRow(c, 'l' + i, 'Live ' + i, true));
      const foot = card.querySelector('.cfoot');
      if (hasLive(c)) {
        const n = liveCount(c);
        const minus = document.createElement('button'); minus.className = 'ghost'; minus.textContent = '− Live'; minus.disabled = n <= 1;
        minus.onclick = () => { patch(c.id, { liveCount: Math.max(1, n - 1) }); renderChecklist(); };
        const plus = document.createElement('button'); plus.className = 'ghost'; plus.textContent = '+ Live'; plus.disabled = n >= 8;
        plus.onclick = () => { patch(c.id, { liveCount: Math.min(8, n + 1) }); renderChecklist(); };
        foot.append(minus, plus);
      }
      const note = document.createElement('input'); note.type = 'text'; note.className = 'note'; note.id = 'note-' + c.id; note.placeholder = 'Note (e.g. client asked +3 days)'; note.dataset.f = 'note';
      let t; note.oninput = () => { clearTimeout(t); t = setTimeout(() => patch(c.id, { note: note.value }), 700); };
      foot.appendChild(note);
      const rep = document.createElement('button'); rep.className = 'repbtn'; rep.dataset.f = 'rep';
      rep.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.5 3.5 2.5 11l7 2.5 2.5 7 9.5-17Z"/><path d="m9.5 13.5 5-5"/></svg><span>Send report</span>';
      rep.onclick = () => openDayReport(c.id);
      foot.appendChild(rep);
      box.appendChild(card);
    }
  }

  function makeRow(c, key, label, isLive) {
    const row = document.createElement('div'); row.className = 'row'; row.dataset.key = key;
    row.innerHTML = `<div class="rlabel"><span>${label}</span><span class="hint" data-f="camp"></span></div>` +
      (isLive ? `<input type="text" class="time num" id="tm-${c.id}-${key}" placeholder="time">` : '<span></span>') +
      `<span class="spend"><span class="muted">$</span><input type="number" min="0" step="0.01" inputmode="decimal" id="sp-${c.id}-${key}" placeholder="0.00"></span><span></span>`;
    const mk = (v) => key === 'post' ? { post: v } : { lives: { [key]: v } };
    const sp = row.querySelector('input[type=number]'), tm = row.querySelector('input.time');
    let t; sp.oninput = () => { clearTimeout(t); t = setTimeout(() => patch(c.id, mk({ spend: sp.value === '' ? 0 : Number(sp.value) })), 600); };
    if (tm) { let tt; tm.oninput = () => { clearTimeout(tt); tt = setTimeout(() => patch(c.id, mk({ time: tm.value })), 700); }; }
    return row;
  }

  function refreshValues() {
    let spend = 0, total = 0, done = 0, lives = 0, withSpend = 0, posts = 0;
    for (const c of active()) {
      const e = entry(c.id), s = stats(c, e);
      spend += s.spend; total += s.total; done += s.done; if (s.spend > 0) withSpend++;
      if (hasLive(c)) lives += Object.values(e.lives || {}).filter((l) => l && Number(l.spend) > 0).length;
      if (hasPost(c) && Number((e.post || {}).spend) > 0) posts++;
      const card = document.querySelector(`.card[data-cid="${c.id}"]`); if (!card) continue;
      card.classList.toggle('is-done', s.spend > 0);
      card.querySelector('[data-f=spent]').textContent = money(s.spend);
      card.querySelector('[data-f=synced]').hidden = !e.syncedAt;
      card.querySelectorAll('.row').forEach((row) => {
        const key = row.dataset.key; const v = key === 'post' ? (e.post || {}) : ((e.lives || {})[key] || {});
        const sp = row.querySelector('input[type=number]'), tm = row.querySelector('input.time');
        row.classList.toggle('done', Number(v.spend) > 0);
        if (document.activeElement !== sp) sp.value = v.spend ? v.spend : '';
        if (tm && document.activeElement !== tm) tm.value = v.time || '';
        row.querySelector('[data-f=camp]').textContent = v.campaigns ? `· ${v.campaigns} campaign${v.campaigns > 1 ? 's' : ''}` : '';
      });
      const note = card.querySelector('[data-f=note]'); if (document.activeElement !== note) note.value = e.note || '';
      const rep = card.querySelector('[data-f=rep]');
      if (rep) {
        const sent = e.reportSent && e.reportSent.at;
        rep.classList.toggle('sent', !!sent);
        rep.querySelector('span').textContent = sent ? '✓ Sent ' + new Date(sent).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : 'Send report';
        rep.title = sent ? `Report sent by ${e.reportSent.by || 'you'} — tap to send again` : 'Preview and send this day\'s report to the client\'s Telegram group';
      }
    }
    countTo($('sSpend'), spend, money); countTo($('sLives'), lives, intF);
    countTo($('sDone'), posts, intF); countTo($('sActive'), withSpend, (v) => Math.round(v) + ' / ' + active().length);
    $('listTitle').textContent = nice(date).replace(/ \d{4}$/, '');
    $('listHint').textContent = withSpend ? `${lives} live${lives === 1 ? '' : 's'} · ${posts} boost post${posts === 1 ? '' : 's'} · ${money(spend)}` : 'No boost spend yet';
  }

  async function loadMonth() {
    const ym = date.slice(0, 7);
    $('monthTitle').textContent = parse(date).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    let rows = [];
    try { rows = await api('/month/' + ym); } catch (_) { return; }
    const per = {};
    for (const r of rows) {
      const c = clients.find((x) => x.id === r.client_id); if (!c) continue;
      const s = stats(c, r.data); if (!(s.spend > 0)) continue;
      const p = per[c.id] || (per[c.id] = { c, days: 0, spend: 0, lives: 0 });
      p.days++; p.spend += s.spend;
      if (hasLive(c)) p.lives += Object.values(r.data.lives || {}).filter((l) => l && Number(l.spend) > 0).length;
    }
    const list = Object.values(per).sort((a, b) => b.spend - a.spend);
    let T = 0, L = 0, D = 0;
    $('monthBody').innerHTML = list.length ? list.map((p) => { T += p.spend; L += hasLive(p.c) ? p.lives : 0; return `<tr><td>${esc(p.c.name)}</td><td class="r num">${p.days}</td><td class="r num">${hasLive(p.c) ? p.lives : '–'}</td><td class="r num">${money(p.spend)}</td><td class="r num">${money(p.spend / p.days)}</td></tr>`; }).join('') : '<tr><td colspan="5" class="muted">Nothing logged this month yet.</td></tr>';
    $('monthFoot').innerHTML = list.length ? `<tr><td>Total</td><td></td><td class="r num">${L}</td><td class="r num">${money(T)}</td><td></td></tr>` : '';
  }

  async function loadCheck() {
    let c = null; try { c = await api('/sync-check'); } catch (_) {}
    const el = $('syncCheck');
    if (!c || !c.checks || !c.from || !c.to) { el.textContent = ''; return; }
    const gaps = c.checks.filter((x) => x.missing > (x.tol != null ? x.tol : Math.max(0.5, x.meta * 0.003))); // small gaps = spend that came in during the sync, or cent rounding
    const t = new Date(c.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    if (!gaps.length) { status(el, `✓ Checked at ${t}: all spend from ${c.checks.length} ad account${c.checks.length === 1 ? '' : 's'} was found (${nice(c.from).replace(/^\w+, /, '')} – ${nice(c.to).replace(/^\w+, /, '')}).`); return; }
    // A gap while today is in the range is Meta still settling the day: the account total updates faster
    // than the per-campaign rows, so while a live is running the rows lag by some dollars (the sync logs show
    // every campaign and ad row present). The next sync — within a few minutes — catches up. Only a gap that is
    // large, or on a range that ended before today, means spend is really missing.
    const settling = me && c.to >= me.today && gaps.every((g) => g.missing <= Math.max(25, g.meta * 0.10));
    if (settling) { status(el, `ⓘ Checked at ${t}: ${gaps.map((g) => `${g.account} is ${money(g.missing)} behind Meta's total`).join(' · ')} — Meta's per-campaign numbers lag the account total while ads are running today; the next sync (within a few minutes) catches up.`); return; }
    status(el, `⚠ Checked at ${t}: some spend was not found — ` + gaps.map((g) => `${g.account}: Meta ${money(g.meta)}, found ${money(g.found)} (missing ${money(g.missing)})`).join(' · ') + '. Tap Sync from Meta; if it is still short tomorrow, check in Ad accounts that every campaign of that account is matched to a client.', true);
  }

  // ---------- checklist actions ----------
  // Live progress: accounts are ~85% of the work, saving the days the rest.
  let progTimer = null;
  function showProgress(p) {
    const box = $('syncProg'); box.hidden = false;
    let pct = 0, text = 'Starting…';
    if (p.phase === 'accounts' && !p.total) { pct = 2; text = 'Loading your ad accounts…'; }
    else if (p.phase === 'accounts' && p.total) { pct = (p.done / p.total) * 85; text = `Reading ad account ${p.done + 1} of ${p.total}: ${p.account}`; }
    else if (p.phase === 'saving' && p.total) { pct = 85 + (p.done / p.total) * 15; text = `Saving day ${p.done + 1} of ${p.total}…`; }
    $('syncProgBar').style.width = Math.max(3, pct) + '%';
    $('syncProgText').textContent = text;
    $('syncProgTime').textContent = (p.elapsed || 0) + 's';
  }
  function watchProgress() {
    clearInterval(progTimer);
    progTimer = setInterval(async () => {
      try { const p = await api('/sync-progress'); if (p.running) showProgress(p); } catch (_) {}
    }, 1000);
  }
  function stopProgress() { clearInterval(progTimer); progTimer = null; $('syncProg').hidden = true; }

  $('syncBtn').onclick = async () => {
    const b = $('syncBtn'); b.disabled = true; b.classList.add('syncing'); b.innerHTML = '<svg class="inf" viewBox="0 0 48 24" aria-hidden="true"><path d="M12 4a8 8 0 1 0 0 16c6 0 18-16 24-16a8 8 0 1 1 0 16C30 20 18 4 12 4Z"/></svg>Syncing 30 days…';
    let ok = false;
    status($('syncStatus'), '');
    showProgress({ phase: 'starting', elapsed: 0 }); watchProgress();
    const t0 = Date.now();
    try {
      const [vf, vt] = dDate ? dRange() : [date, date];
      const r = await api('/sync-recent', { method: 'POST', body: { around: date, from: vf, to: vt } });
      await loadDay(); loadPages(); loadCheck(); loadDash();
      try { accounts = await api('/accounts'); renderAccounts(); } catch (_) {}
      toast(`Synced ${nice(r.from).replace(/^\w+, /, '')} – ${nice(r.to).replace(/^\w+, /, '')} in ${Math.round((Date.now() - t0) / 1000)}s · ${r.daysWithSpend} days with spend`);
      ok = true;
    } catch (e) { status($('syncStatus'), e.message, true); }
    finally {
      stopProgress(); b.classList.remove('syncing');
      if (ok) {
        b.classList.add('synced'); b.innerHTML = '<svg class="chk" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>Synced'; // the check mark is enough: sync runs many times a day (confetti stays for reports sent and invoices paid)
        setTimeout(() => { b.classList.remove('synced'); b.textContent = 'Sync from Meta'; b.disabled = false; }, 1800);
      } else { b.disabled = false; b.textContent = 'Sync from Meta'; }
    }
  };
  // If a sync is already running (started by someone else or another tab), show it.
  (async () => { try { const p = await api('/sync-progress'); if (p.running) { showProgress(p); watchProgress(); const w = setInterval(async () => { const q = await api('/sync-progress').catch(() => ({})); if (!q.running) { clearInterval(w); stopProgress(); loadDay(); loadCheck(); } }, 1500); } } catch (_) {} })();
  const shift = (n) => { const d = parse(date); d.setDate(d.getDate() + n); date = iso(d); loadDay(); };
  $('prevDay').onclick = () => shift(-1); $('nextDay').onclick = () => shift(1);
  $('todayBtn').onclick = () => { date = me?.today || iso(new Date()); loadDay(); };
  $('dateInput').onchange = () => { if ($('dateInput').value) { date = $('dateInput').value; loadDay(); } };

  // ---------- ad accounts ----------
  let acctView = 'all', acctFilter = 'all', acctQuery = '';

  function renderAcctDrawer() {
    const drawer = $('acctProDrawer');
    if (!drawer) return;
    if (acctView === 'all') { drawer.hidden = true; return; }
    drawer.hidden = false;

    if (acctView === 'cards') {
      const byCard = {};
      for (const a of accounts) {
        const i = a.info || {};
        const c = i.card || 'No card synced yet (click Sync from Extension)';
        const g = byCard[c] || (byCard[c] = { card: c, count: 0, active: 0, balance: 0, spend: 0, items: [] });
        g.count++;
        if ([1, 201].includes(i.statusCode)) g.active++;
        g.balance += Number(i.balance) || 0;
        g.spend += Number(i.amountSpent) || 0;
        g.items.push(a);
      }
      const list = Object.values(byCard).sort((a, b) => b.balance - a.balance);
      drawer.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><b>💳 Extended Payment Cards (${list.length})</b><span class="hint">Grouped by payment method across your ad accounts</span></div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px">${list.map((g) => `
          <div style="border:1px solid var(--line,#e2e8f0);border-radius:12px;padding:12px;background:var(--bg2,#f8fafc)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <b>💳 ${esc(g.card)}</b>
              <span class="chip ok">${g.active}/${g.count} active</span>
            </div>
            <div style="margin-top:8px;font-size:13px;display:flex;justify-content:space-between">
              <span class="hint">Balance due: <b style="color:var(--fg,#0f172a)">${money(g.balance)}</b></span>
              <span class="hint">Lifetime: <b>${money(g.spend)}</b></span>
            </div>
          </div>`).join('')}</div>`;
    } else if (acctView === 'bm') {
      const byBm = {};
      for (const a of accounts) {
        const i = a.info || {};
        const b = i.business || 'Personal Ad Accounts';
        const g = byBm[b] || (byBm[b] = { bm: b, count: 0, active: 0, balance: 0, spend: 0 });
        g.count++;
        if ([1, 201].includes(i.statusCode)) g.active++;
        g.balance += Number(i.balance) || 0;
        g.spend += Number(i.amountSpent) || 0;
      }
      const list = Object.values(byBm).sort((a, b) => b.spend - a.spend);
      drawer.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><b>🏢 Business Managers (${list.length})</b><span class="hint">Accounts grouped by owning Business Manager</span></div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px">${list.map((g) => `
          <div style="border:1px solid var(--line,#e2e8f0);border-radius:12px;padding:12px;background:var(--bg2,#f8fafc)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <b>🏢 ${esc(g.bm)}</b>
              <span class="chip">${g.count} accts (${g.active} active)</span>
            </div>
            <div style="margin-top:8px;font-size:13px;display:flex;justify-content:space-between">
              <span class="hint">Balance due: <b>${money(g.balance)}</b></span>
              <span class="hint">Lifetime spend: <b>${money(g.spend)}</b></span>
            </div>
          </div>`).join('')}</div>`;
    } else if (acctView === 'share') {
      const ticked = accounts.filter((a) => a.enabled);
      drawer.innerHTML = `<div style="display:flex;flex-direction:column;gap:10px">
        <div><b>👥 Super Share — Bulk Grant / Revoke Account Roles</b><div class="hint">Applies to all <b>${ticked.length} ticked ad accounts</b> in the Sync column via the AdsCheck Connect Pro extension.</div></div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <input type="text" id="bdShareUids" placeholder="Facebook User IDs (comma separated)…" style="flex:1;min-width:220px">
          <select id="bdShareRole">
            <option value="281423141961500">Admin (Full control)</option>
            <option value="461336843905730">Advertiser (Campaigns)</option>
            <option value="498940650138739">Analyst (View only)</option>
          </select>
          <button type="button" class="primary" id="bdShareGrantBtn">Grant Role to Ticked</button>
          <button type="button" class="ghost" id="bdShareRevokeBtn">Remove User</button>
        </div>
        <div class="hint" id="bdShareMsg"></div>
      </div>`;
      const runShare = async (action) => {
        const uids = ($('bdShareUids')?.value || '').split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
        const role = $('bdShareRole')?.value || '281423141961500';
        const ids = accounts.filter((a) => a.enabled).map((a) => String(a.id).replace(/^act_/, ''));
        if (!uids.length) { toast('Enter at least 1 Facebook User ID'); return; }
        if (!window.AdsCheckBridge) { toast('Install or enable the AdsCheck Connect Pro extension first'); return; }
        $('bdShareMsg').textContent = `Running ${action} across ${ids.length} accounts…`;
        try {
          const r = await window.AdsCheckBridge.bulkAction({ action, accountIds: ids, userIds: uids, role });
          const okCount = Array.isArray(r?.results) ? r.results.filter((x) => x.ok).length : ids.length;
          $('bdShareMsg').textContent = `✓ Completed on ${okCount}/${ids.length} accounts.`;
          toast(`Super Share finished (${okCount}/${ids.length} accounts)`);
        } catch (e) { $('bdShareMsg').textContent = e.message; }
      };
      if ($('bdShareGrantBtn')) $('bdShareGrantBtn').onclick = () => runShare('ADD_USER');
      if ($('bdShareRevokeBtn')) $('bdShareRevokeBtn').onclick = () => runShare('REMOVE_USER');
    } else if (acctView === 'pixel') {
      const ticked = accounts.filter((a) => a.enabled);
      drawer.innerHTML = `<div style="display:flex;flex-direction:column;gap:10px">
        <div><b>🔗 Bulk Share Meta Pixel / Dataset</b><div class="hint">Shares your Pixel ID with all <b>${ticked.length} ticked ad accounts</b> via the AdsCheck Connect Pro extension.</div></div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <input type="text" id="bdPixelId" placeholder="Meta Pixel ID (e.g. 948102938471625)…" style="min-width:220px">
          <input type="text" id="bdPixelBm" placeholder="Owning Business Manager ID…" style="min-width:200px">
          <button type="button" class="primary" id="bdPixelRunBtn">Share Pixel to Ticked Accounts</button>
        </div>
        <div class="hint" id="bdPixelMsg"></div>
      </div>`;
      if ($('bdPixelRunBtn')) $('bdPixelRunBtn').onclick = async () => {
        const pixelId = ($('bdPixelId')?.value || '').trim();
        const businessId = ($('bdPixelBm')?.value || '').trim();
        const ids = accounts.filter((a) => a.enabled).map((a) => String(a.id).replace(/^act_/, ''));
        if (!pixelId) { toast('Enter a Meta Pixel ID'); return; }
        if (!window.AdsCheckBridge) { toast('Install or enable the AdsCheck Connect Pro extension first'); return; }
        $('bdPixelMsg').textContent = `Sharing Pixel ${pixelId} to ${ids.length} accounts…`;
        try {
          const r = await window.AdsCheckBridge.bulkAction({ action: 'SHARE_PIXEL', accountIds: ids, pixelId, businessId });
          const okCount = Array.isArray(r?.results) ? r.results.filter((x) => x.ok).length : ids.length;
          $('bdPixelMsg').textContent = `✓ Shared Pixel ${pixelId} to ${okCount}/${ids.length} accounts.`;
          toast(`Pixel shared to ${okCount} accounts`);
        } catch (e) { $('bdPixelMsg').textContent = e.message; }
      };
    }
  }

  let smitSortCol = '';
  let smitSortAsc = true;
  const smitNum = (v, zeroAsZero = true) => {
    if (v == null || v === '' || Number.isNaN(Number(v))) return zeroAsZero ? '0' : '-';
    const n = Math.round(Number(v) * 100) / 100;
    if (n === 0 && !zeroAsZero) return '-';
    return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  };

  function renderAccounts() {
    $('acctList').innerHTML = accounts.map((a) => `<option value="${esc(a.name)}"></option>`).join('');
    let act = 0, bad = 0, today = 0;
    for (const a of accounts) {
      const i = a.info || {};
      const ok = [1, 201].includes(i.statusCode);
      if (ok) act++; else bad++;
      today += Number(i.todaySpend) || 0;
    }
    const q = acctQuery.trim().toLowerCase();
    // Old = disabled or closed, nothing to pay and no spend today — hidden from "All" (review 27 Nov: 92 of 239 were like this).
    // Unsettled accounts (money owed) never count as old. Same rule as the admin Ad accounts page.
    const isOld = (a) => { const i = a.info || {}; return [2, 101].includes(i.statusCode) && !(Number(i.balance) > 0) && !(Number(i.todaySpend) > 0); };
    const nOld = accounts.filter(isOld).length;
    const ob = document.querySelector('#acctFilterSeg [data-af="old"]'); if (ob) { ob.hidden = !nOld && acctFilter !== 'old'; ob.textContent = `Old · ${nOld}`; }
    const filtered = accounts.filter((a) => {
      const i = a.info || {};
      const ok = [1, 201].includes(i.statusCode);
      if (acctFilter === 'old') { if (!isOld(a)) return false; }
      else if (isOld(a) && !acctQuery.trim()) return false; // a search still finds old accounts
      if (acctFilter === 'active' && !ok) return false;
      if (acctFilter === 'bad' && ok) return false;
      if (q) {
        const hay = `${a.name || ''} ${a.id || ''} ${i.originalId || ''} ${i.business || ''} ${i.card || ''} ${i.status || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (smitSortCol) {
      const dir = smitSortAsc ? 1 : -1;
      filtered.sort((a, b) => {
        const ia = a.info || {}, ib = b.info || {};
        if (smitSortCol === 'status') return ((ia.statusCode || 99) - (ib.statusCode || 99)) * dir;
        if (smitSortCol === 'name') return String(a.name || '').localeCompare(String(b.name || '')) * dir;
        if (smitSortCol === 'originalId') return String(ia.originalId || '').localeCompare(String(ib.originalId || '')) * dir;
        if (smitSortCol === 'balance') return ((Number(ia.balance) || 0) - (Number(ib.balance) || 0)) * dir;
        if (smitSortCol === 'threshold') return ((Number(ia.threshold) || -1) - (Number(ib.threshold) || -1)) * dir;
        if (smitSortCol === 'remain') {
          const ra = ia.threshold != null ? Number(ia.threshold) - (Number(ia.balance) || 0) : -1e9;
          const rb = ib.threshold != null ? Number(ib.threshold) - (Number(ib.balance) || 0) : -1e9;
          return (ra - rb) * dir;
        }
        if (smitSortCol === 'limit') return ((Number(ia.dailyLimit || ia.spendCap) || -1) - (Number(ib.dailyLimit || ib.spendCap) || -1)) * dir;
        if (smitSortCol === 'spent') return ((Number(ia.amountSpent) || 0) - (Number(ib.amountSpent) || 0)) * dir;
        return 0;
      });
    }

    let totBalance = 0;
    let totThreshold = 0;
    let totLimit = 0;
    let totSpent = 0;

    $('acctBody').innerHTML = filtered.map((a) => {
      const i = a.info || {};
      const ok = [1, 201].includes(i.statusCode), warn = [9, 3, 7, 8, 100].includes(i.statusCode);
      const statusLabel = ok ? 'Active' : (i.status || 'Disabled');
      const numId = String(a.id || '').replace(/^act_/, '');
      const origId = i.originalId || i.businessId || '-';
      const hasOrig = origId && origId !== '-' && /^\d+$/.test(String(origId));
      const adsManagerUrl = 'https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=' + encodeURIComponent(numId);
      const billingUrl = 'https://business.facebook.com/billing_hub/accounts/details?asset_id=' + encodeURIComponent(numId) + (hasOrig ? '&business_id=' + encodeURIComponent(origId) : '');
      const origUrl = hasOrig ? 'https://business.facebook.com/settings/ad-accounts?business_id=' + encodeURIComponent(origId) : adsManagerUrl;
      const statusUrl = ok ? adsManagerUrl : 'https://business.facebook.com/accountquality/?landing_page=overview&act=' + encodeURIComponent(numId);
      const ttHtml = `<a class="smit-tt ${ok ? 'is-active' : warn ? 'is-warn' : 'is-disabled'}" href="${esc(statusUrl)}" target="_blank" rel="noopener" title="${esc(i.disableReason || statusLabel)} — Click to open ${ok ? 'Ads Manager' : 'Account Quality'}"><i class="smit-dot"></i>${esc(statusLabel)}</a>`;
      const bal = Number(i.balance) || 0;
      const th = i.threshold != null && Number(i.threshold) > 0 ? Number(i.threshold) : null;
      const rem = th != null ? Math.round(th - bal) : null;
      const lim = i.dailyLimit != null && Number(i.dailyLimit) > 0 ? Number(i.dailyLimit) : (i.spendCap != null && Number(i.spendCap) > 0 ? Number(i.spendCap) : null);
      const spent = Number(i.amountSpent) || 0;

      totBalance += bal;
      if (th != null) totThreshold += th;
      if (lim != null) totLimit += lim;
      totSpent += spent;

      return `<tr data-smit-row="${esc(numId)}">
        <td class="smit-td-chk"><input type="checkbox" data-acct="${esc(a.id)}" ${a.enabled ? 'checked' : ''} aria-label="Include in sync"></td>
        <td>${ttHtml}</td>
        <td>
          <a class="smit-acct-link" href="${esc(adsManagerUrl)}" target="_blank" rel="noopener" title="Open ${esc(a.name)} (${esc(numId)}) in Facebook Ads Manager">
            <div class="smit-acct-name">${esc(a.name)}</div>
            <div class="smit-acct-id">${esc(numId)}</div>
          </a>
        </td>
        <td class="smit-td-orig" data-smit-cell="orig">${hasOrig ? `<a class="smit-orig-link" href="${esc(origUrl)}" target="_blank" rel="noopener" title="Open Business / Owner ${esc(origId)}">${esc(origId)}</a>` : esc(origId)}</td>
        <td class="smit-td-num" data-smit-cell="balance"><a class="smit-billing-link" href="${esc(billingUrl)}" target="_blank" rel="noopener" title="Open Billing &amp; Payment details for ${esc(a.name)}">${smitNum(bal, true)}</a></td>
        <td class="smit-td-num" data-smit-cell="threshold"><a class="smit-billing-link" href="${esc(billingUrl)}" target="_blank" rel="noopener" title="Open Billing Threshold for ${esc(a.name)}">${th != null ? smitNum(Math.round(th * 100) / 100, false) : '-'}</a></td>
        <td class="smit-td-num" data-smit-cell="remain"><a class="smit-billing-link" href="${esc(billingUrl)}" target="_blank" rel="noopener" title="Open Billing &amp; Payment details for ${esc(a.name)}">${rem != null ? smitNum(rem, true) : '-'}</a></td>
        <td class="smit-td-num" data-smit-cell="limit"><a class="smit-acct-link-num" href="${esc(adsManagerUrl)}" target="_blank" rel="noopener" title="Open Ads Manager for ${esc(a.name)}">${lim != null ? smitNum(lim, false) : '-'}</a></td>
        <td class="smit-td-num" data-smit-cell="spent"><a class="smit-acct-link-num" href="${esc(adsManagerUrl)}" target="_blank" rel="noopener" title="Open Ads Manager for ${esc(a.name)}">${smitNum(spent, true)}</a></td>
      </tr>`;
    }).join('') || '<tr><td colspan="9" class="muted" style="text-align:center;padding:24px">No matching ad accounts.</td></tr>';

    if ($('acctFoot')) {
      const totRemain = Math.round(totThreshold - totBalance);
      $('acctFoot').innerHTML = `<tr>
        <td colspan="2" style="text-align:center">
          <span class="smit-logo-badge"><span class="s1">S</span><span class="s2">M</span><span class="s3">I</span><span class="s4">T</span></span>
        </td>
        <td><b>${filtered.length} Advertising Account</b></td>
        <td></td>
        <td class="smit-td-num"><b>${smitNum(totBalance, true)}</b></td>
        <td class="smit-td-num"><b>${smitNum(Math.round(totThreshold * 100) / 100, true)}</b></td>
        <td class="smit-td-num"><b>${smitNum(totRemain, true)}</b></td>
        <td class="smit-td-num"><b>${smitNum(totLimit, true)}</b></td>
        <td class="smit-td-num"><b>${smitNum(totSpent, true)}</b></td>
      </tr>`;
    }

    $('aCount').textContent = accounts.length; $('aActive').textContent = act; $('aBad').textContent = bad;
    $('aBad').classList.toggle('over', bad > 0); $('aToday').textContent = money(today);
    const seen = accounts.map((a) => a.seen_at).sort().pop();
    const tAt = accounts.map((a) => a.info && a.info.todayAt).filter(Boolean).sort().pop();
    if (seen) $('acctUpdated').textContent = (tAt ? "Today's spend as of " + new Date(tAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' (updates with every sync). ' : '') + 'Ticked accounts are included in Sync.';
    document.querySelectorAll('[data-acct]').forEach((cb) => cb.onchange = () => {
      const acc = accounts.find((x) => x.id === cb.dataset.acct);
      if (acc) acc.enabled = cb.checked;
      api('/accounts/' + encodeURIComponent(cb.dataset.acct), { method: 'PATCH', body: { enabled: cb.checked } }).then(() => toast(cb.checked ? 'Included in sync' : 'Left out of sync')).catch((e) => toast(e.message));
    });
    renderAcctDrawer();
  }

  // SMIT table column sorting & banner controls
  document.querySelectorAll('#smitAccountsTable th[data-smit-sort]').forEach((th) => {
    th.onclick = () => {
      const col = th.dataset.smitSort;
      if (smitSortCol === col) smitSortAsc = !smitSortAsc;
      else { smitSortCol = col; smitSortAsc = false; }
      renderAccounts();
    };
  });
  if ($('smitSelectAll')) {
    $('smitSelectAll').onchange = (e) => {
      const checked = e.target.checked;
      document.querySelectorAll('#acctBody input[data-acct]').forEach((cb) => {
        if (cb.checked !== checked) {
          cb.checked = checked;
          cb.dispatchEvent(new Event('change'));
        }
      });
    };
  }
  if ($('smitBannerRow')) {
    try {
      if (localStorage.getItem('smit-banner-hide') === '1') $('smitBannerRow').hidden = true;
    } catch (_) {}
    if ($('smitBannerClose')) {
      $('smitBannerClose').onclick = () => {
        if ($('smitBannerDontShow')?.checked) {
          try { localStorage.setItem('smit-banner-hide', '1'); } catch (_) {}
        }
        $('smitBannerRow').hidden = true;
      };
    }
    if ($('smitBannerSyncLink')) {
      $('smitBannerSyncLink').onclick = (e) => {
        e.preventDefault();
        if ($('extBox')) $('extBox').hidden = false;
      };
    }
  }
  window.addEventListener('adscheck:accounts-updated', () => {
    api('/accounts').then((list) => {
      if (Array.isArray(list)) {
        accounts = list;
        renderAccounts();
      }
    }).catch(() => {});
  });

  // Sub-view & filter controls
  if ($('acctViewSeg')) {
    $('acctViewSeg').querySelectorAll('button[data-av]').forEach((btn) => {
      btn.onclick = () => {
        acctView = btn.dataset.av || 'all';
        $('acctViewSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        renderAcctDrawer();
      };
    });
  }
  if ($('acctFilterSeg')) {
    $('acctFilterSeg').querySelectorAll('button[data-af]').forEach((btn) => {
      btn.onclick = () => {
        acctFilter = btn.dataset.af || 'all';
        $('acctFilterSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        renderAccounts();
      };
    });
  }
  if ($('acctSearch')) {
    $('acctSearch').oninput = (e) => { acctQuery = e.target.value || ''; renderAccounts(); };
  }

  // Direct Web-to-Extension Bridge sync (AdsCheck Connect Pro)
  async function syncFromExtensionBridge(silent = false) {
    const bridge = window.AdsCheckBridge;
    if (!bridge) {
      if (!silent) toast('Extension bridge not loaded');
      return false;
    }
    const btn = $('extBridgeSyncBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Syncing from Extension…'; }
    try {
      const res = await bridge.syncAccounts(true);
      if (res && res.ok && Array.isArray(res.accounts) && res.accounts.length > 0) {
        const saved = await api('/accounts/ext-sync', { method: 'POST', body: { accounts: res.accounts } });
        if (saved && Array.isArray(saved.accounts)) {
          accounts = saved.accounts;
          renderAccounts();
        }
        if ($('extBtn')) $('extBtn').innerHTML = '🟢 AdsCheck Pro Connected';
        if (!silent) toast(`Synced thresholds & cards for ${res.accounts.length} accounts from Extension!`);
        return true;
      } else if (!silent) {
        toast(res?.error || 'Open Facebook in another tab and make sure AdsCheck Connect Pro is enabled.');
      }
    } catch (e) {
      if (!silent) toast(e.message || 'Extension not detected — click Download Extension (.zip) to install.');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '⚡ Sync from Browser Extension'; }
    }
    return false;
  }

  if ($('extBridgeSyncBtn')) {
    $('extBridgeSyncBtn').onclick = () => syncFromExtensionBridge(false);
  }
  if (window.AdsCheckBridge) {
    window.AdsCheckBridge.onReady(() => {
      if ($('extBtn')) $('extBtn').innerHTML = '🟢 AdsCheck Pro Connected';
      syncFromExtensionBridge(true);
    });
  }

  $('refreshAccts').onclick = async () => {
    const b = $('refreshAccts'); b.disabled = true; b.textContent = 'Refreshing…';
    try {
      accounts = await api('/accounts/refresh', { method: 'POST' });
      if (window.AdsCheckBridge && window.AdsCheckBridge.isInstalled()) {
        await syncFromExtensionBridge(true);
      }
      renderAccounts();
      toast("Ad accounts and today's spend updated");
      if (date === me.today) loadDay();
    }
    catch (e) { toast(e.message); } finally { b.disabled = false; b.textContent = 'Refresh from Meta'; }
  };
  // Threshold extension setup: reveal the per-user endpoint + key to paste into Check My Ads.
  let extLoaded = false;
  $('extBtn').onclick = async () => {
    const box = $('extBox'); const show = box.hidden; box.hidden = !show;
    if (show && !extLoaded) {
      try { const r = await api('/ext/key'); $('extUrl').value = r.url; $('extKey').value = r.key; extLoaded = true; }
      catch (e) { toast(e.message); $('extKey').value = ''; $('extKey').placeholder = 'Could not load key'; }
    }
  };
  const copy = (sel, label) => { const el = $(sel); if (!el.value) return; el.select(); navigator.clipboard?.writeText(el.value).then(() => toast(label + ' copied'), () => toast('Select and copy manually')); };
  $('extCopyUrl').onclick = () => copy('extUrl', 'URL');
  $('extCopyKey').onclick = () => copy('extKey', 'Key');

  // ---------- clients ----------
  // Chip list of Facebook Page names with an input to add more.
  function pageEditor(el, pages, idBase, onChange) {
    el.innerHTML = '';
    pages.forEach((p, i) => {
      const chip = document.createElement('span'); chip.className = 'pchip';
      const t = document.createElement('span'); t.textContent = p;
      const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove ' + p);
      x.onclick = () => onChange(pages.filter((_, j) => j !== i));
      chip.append(t, x); el.appendChild(chip);
    });
    const inp = document.createElement('input'); inp.type = 'text'; inp.id = idBase + '-add'; inp.setAttribute('list', 'pageList');
    inp.placeholder = pages.length ? '+ another Page' : '+ add Page';
    const add = () => { const v = inp.value.trim(); if (v && !pages.includes(v)) onChange([...pages, v]); inp.value = ''; };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
    inp.onchange = add;
    el.appendChild(inp);
  }
  async function loadPages() {
    try {
      const pages = await api('/pages');
      $('pageList').innerHTML = pages.map((p) => `<option value="${esc(p.name)}"></option>`).join('');
    } catch (_) {}
  }
  const isId = (p) => /^\d{6,}$/.test(p);
  const typeTags = (t) => (t === 'live' || t === 'both' ? '<span class="chip live">Live</span>' : '') + (t === 'post' || t === 'both' ? '<span class="chip post">Post</span>' : '');

  // This month's spend per client, shown on the cards.
  let cOrdQ = null, cMonth = {}, cOrd = {}, cOrdY = {}, cTodo = null, cWork = {}, cSel = null, cPicked = false;
  let cpoMaxMap = null; // break-even cost per order per client id (src/cpoMax.js), loaded once
  const loadCpoMax = () => { if (cpoMaxMap) return; cpoMaxMap = {}; api('/cpo-max').then((m) => { cpoMaxMap = m || {}; if (cSel) renderClientDetail(); }).catch(() => {}); };
  let cSort = (() => { try { return localStorage.getItem('cSort') || 'attention'; } catch (_) { return 'attention'; } })();
  // Period for the numbers on a client (Today / 7 days / This month): the month comes from the list's data, the others are fetched once.
  let cPer = (() => { try { return ['day', 'yday', 'week', 'month'].includes(localStorage.getItem('cPer')) ? localStorage.getItem('cPer') : 'month'; } catch (_) { return 'month'; } })();
  const cPerData = {};
  async function loadClientPeriod(per) {
    const t0 = (me && me.today) || iso(new Date()), t = per === 'yday' ? addD(t0, -1) : t0, from = per === 'day' || per === 'yday' ? t : addD(t, -6); // yday = yesterday only (30 Nov 2026)
    cPerData[per] = null;
    try {
      const [d, r] = await Promise.all([api(`/dashboard?from=${from}&to=${t}`), api(`/orders/report?from=${from}&to=${t}`).catch(() => ({ clients: [] }))]);
      cPerData[per] = { from, to: t, month: Object.fromEntries(d.clients.map((c) => [c.id, c])), ord: Object.fromEntries((r.clients || []).map((c) => [c.id, c])) };
    } catch (_) { cPerData[per] = { from, to: t, month: {}, ord: {} }; }
    if (cPer === per) renderClientDetail();
  }
  async function loadClientMonth() {
    delete cPerData.day; delete cPerData.yday; delete cPerData.week;
    const t = (me && me.today) || iso(new Date()), ym = t.slice(0, 7);
    try {
      const d = await api(`/dashboard?from=${ym}-01&to=${t}`);
      cMonth = Object.fromEntries(d.clients.map((c) => [c.id, c]));
      renderClients();
    } catch (_) {}
    api(`/orders/report?from=${ym}-01&to=${t}`).then((r) => { cOrd = Object.fromEntries((r.clients || []).map((c) => [c.id, c])); cOrdQ = r.quality || null; renderClients(); }).catch(() => {});
    api('/todo').then((r) => { cTodo = r; renderClients(); }).catch(() => {});
    api('/clients-status').then((r) => { ctMineData = r; ctMineAt = Date.now(); renderClients(); }).catch(() => {}); // who is boosting now: those come first
    api('/clients-work').then((r) => { cWork = r.clients || {}; renderClients(); }).catch(() => {});
    const y = addD(t, -1); api(`/orders/report?from=${y}&to=${y}`).then((r) => { cOrdY = Object.fromEntries((r.clients || []).map((c) => [c.id, c])); renderClientDetail(); }).catch(() => {});
  }

  // What needs doing for a client today: to-dos not ticked yet + open tasks; "urgent" = a warning or a report to send.
  function attentionOf(c) {
    const w = cWork[c.id] || { openTasks: 0, ticked: [] }; // the number is the client's own open tasks for today; what the system finds is in the client's status
    return { n: w.openTasks || 0, urgent: false };
  }
  // ---- Boosts: one row per post in a boost plan, across every client (the team's old status sheet, filled by itself) ----
  let cView = 'clients', bstData = null, bstTab = 'run', bstQ = '', bstKind = 'post', bstLive = null, bstLiveP = 't';
  function setCView(v) {
    cView = v; $('cViewSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
    $('cWrap').hidden = v !== 'clients'; $('cBoosts').hidden = v !== 'boosts'; if ($('cSortSeg')) $('cSortSeg').hidden = v !== 'clients'; // the sort is for the clients list only $('cSortSeg') && ($('cSearch').placeholder = v === 'boosts' ? 'Search post, client or ad account' : 'Search client or Page');
    if (v === 'boosts') loadBoosts(); else renderClients();
  }
  async function loadBoosts() {
    const host = $('cBoosts'); if (!bstData) host.innerHTML = '<div class="panel"><div class="sk"></div><div class="sk"></div><div class="sk"></div></div>';
    const lv = api('/boosts/lives').then((x) => { bstLive = x; }).catch(() => {}); // the Live table loads beside the post table; a failure there does not block posts
    try { bstData = await api('/boosts'); } catch (e) { host.innerHTML = `<div class="panel"><div class="muted">${esc(e.message)}</div></div>`; return; }
    await lv; paintBoosts();
  }
  function paintBoosts() {
    const host = $('cBoosts'), d = bstData; if (!d) return;
    const q = ($('cSearch').value || '').trim().toLowerCase(), n = { run: d.rows.filter((r) => r.state === 'active' || r.state === 'new' || r.state === 'nodate').length, ended: d.rows.filter((r) => r.state === 'ended').length, all: d.rows.length };
    const rank = { active: 0, new: 1, nodate: 2, ended: 3 };
    const rows = d.rows.filter((r) => (bstTab === 'all' || (bstTab === 'ended' ? r.state === 'ended' : r.state !== 'ended')) && (!q || [r.post, r.client, r.account].some((x) => String(x).toLowerCase().includes(q))))
      .sort((a, b) => (rank[a.state] - rank[b.state]) || (a.state === 'ended' ? String(b.end).localeCompare(String(a.end)) : String(a.end || '9').localeCompare(String(b.end || '9'))) || a.client.localeCompare(b.client));
    const pill = (r) => r.noSpend ? '<span class="pill bad"><i></i>No spend</span>' : r.state === 'active' ? '<span class="pill ok"><i></i>Active</span>' : r.state === 'new' ? '<span class="pill mute">New</span>' : r.state === 'ended' ? '<span class="pill mute">Ended</span>' : '<span class="pill warn"><i></i>No start date</span>';
    const left = (r) => r.left == null ? '–' : r.state === 'ended' ? `ended ${-r.left} day${r.left === -1 ? '' : 's'} ago` : r.state === 'new' ? `starts in ${Math.round((Date.parse(r.start) - Date.parse(d.today)) / 864e5)} d` : r.left === 0 ? '<b class="is-warn">ends today</b>' : r.left <= 2 ? `<b class="is-warn">${r.left} day${r.left === 1 ? '' : 's'} left</b>` : `${r.left} days left`;
    const lvT = ((bstLive && bstLive.rows) || []).filter((r) => r.day === d.today).length;
    const kindSeg = `<div class="bst-kind" role="group" aria-label="Post or Live"><button type="button" data-bstkind="post" aria-pressed="${bstKind === 'post'}">Post boosts <i>${n.run}</i></button><button type="button" data-bstkind="live" aria-pressed="${bstKind === 'live'}"><span class="bst-dot" aria-hidden="true"></span>Live boosts <i>${lvT}</i></button></div>`;
    const kindWire = () => host.querySelectorAll('[data-bstkind]').forEach((b) => b.onclick = () => { bstKind = b.dataset.bstkind; paintBoosts(); });
    if (bstKind === 'live') { paintLiveBoosts(host, kindSeg, q); kindWire(); return; }
    host.innerHTML = `<section class="panel bst-card"><div class="bst-h"><h2>Boosts</h2>${kindSeg}<span class="hint">one row per post in a boost plan · state and spend fill in by themselves</span><span class="spacer"></span><button type="button" class="primary sm" id="bstAdd">+ Add boost</button>
        <div class="seg" role="group" aria-label="Which boosts"><button type="button" data-bst="run" aria-pressed="${bstTab === 'run'}">Running · ${n.run}</button><button type="button" data-bst="ended" aria-pressed="${bstTab === 'ended'}">Ended · ${n.ended}</button><button type="button" data-bst="all" aria-pressed="${bstTab === 'all'}">All · ${n.all}</button></div></div>
      ${d.noPlan.length ? `<div class="note bst-np"><b>${d.noPlan.length} client${d.noPlan.length === 1 ? ' is' : 's are'} boosting without a plan</b> — no end date, no budget and no “no spend” alert for ${d.noPlan.length === 1 ? 'it' : 'them'}: ${d.noPlan.slice(0, 12).map((c) => `<button type="button" class="linkbtn" data-bstopen="${c.id}">${esc(c.name)}</button>`).join(', ')}${d.noPlan.length > 12 ? ` … +${d.noPlan.length - 12}` : ''}. Open a client and add its posts under “Boost plan”.</div>` : ''}
      ${(d.found || []).length ? `<details class="bst-found" ${bstFoundOpen ? 'open' : ''}><summary><b>Found on Meta today, not in a plan · ${d.found.length}</b><span class="hint">campaigns that are spending but could not be added by themselves (no budget or number of days) — add them by hand</span></summary>
        ${d.found.map((f, k) => `<div class="bst-f"><div class="bst-fn"><b>${esc(f.name || 'Campaign ' + f.camp)}</b><span class="hint">${esc(f.client)}${f.accountName ? ' · ' + esc(f.accountName) : ''} · ${money(f.spend)} today</span></div><button type="button" class="sm" data-bstfound="${k}">Add to plan</button></div>`).join('')}</details>` : ''}
      ${rows.length ? `<div class="tablewrap"><table class="bst-t"><thead><tr><th scope="col">Post</th><th scope="col">Client</th><th scope="col" class="num">$ / day</th><th scope="col">Ad account</th><th scope="col">Start</th><th scope="col">End</th><th scope="col">State</th><th scope="col" class="num">Post spend today</th><th scope="col">Client's plan used</th><th scope="col">Sent to client</th></tr></thead><tbody>
        ${rows.map((r) => `<tr class="${r.state}"><td class="bst-p">${r.link ? `<a href="${esc(r.link)}" target="_blank" rel="noopener">${esc(r.post)}</a>` : `<b>${esc(r.post)}</b>`}<span class="hint">${money(r.budget)} · ${r.days} day${r.days === 1 ? '' : 's'}${r.auto ? ` · <span class="is-warn" title="${r.auto === 'meta' ? 'Budget and days come from the campaign on Meta' : 'Budget and days come from the campaign name'}">added by itself — please check</span>` : ''}</span></td>
          <td><button type="button" class="linkbtn" data-bstopen="${r.clientId}">${esc(r.client)}</button>${r.telegram ? '' : '<span class="hint">no Telegram group</span>'}</td>
          <td class="num">${money(r.daily)}</td><td>${esc(r.account || '–')}</td><td>${r.start ? esc(shortDay(r.start)) : '–'}</td><td>${r.end ? esc(shortDay(r.end)) : '–'}<span class="hint">${left(r)}</span></td>
          <td>${pill(r)}</td><td class="num">${r.state !== 'active' ? '–' : r.campSpend != null ? `${money(r.campSpend)}<span class="hint">this post</span>` : `${money(r.postToday)}<span class="hint">all the client's posts</span>`}</td>
          <td>${r.planPct != null ? `<span class="bst-pl"><i class="ct-bar${r.planPct > 100 ? ' over' : ''}" aria-hidden="true"><i style="width:${Math.min(100, Math.max(0, r.planPct))}%"></i></i>${r.planPct}%</span><span class="hint">${money(r.planSpent)} of ${money(r.planBudget)}</span>` : '–'}</td>
          <td>${r.sent ? esc(new Date(r.sent).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) : '<span class="is-warn">not sent</span>'}</td></tr>`).join('')}</tbody></table></div>`
        : `<div class="empty">${d.rows.length ? 'No boost matches.' : '<b>No boost plan yet.</b><br>Open a client and add the posts you boost under “Boost plan” — they show up here.'}</div>`}</section>`;
    host.querySelectorAll('[data-bst]').forEach((b) => b.onclick = () => { bstTab = b.dataset.bst; paintBoosts(); }); kindWire();
    if ($('bstAdd')) $('bstAdd').onclick = () => openBoostAdd(null);
    host.querySelectorAll('[data-bstfound]').forEach((b) => b.onclick = () => openBoostAdd(d.found[Number(b.dataset.bstfound)]));
    const fd = host.querySelector('.bst-found'); if (fd) fd.addEventListener('toggle', () => { bstFoundOpen = fd.open; });
    host.querySelectorAll('[data-bstopen]').forEach((b) => b.onclick = () => { setCView('clients'); try { selectClient(Number(b.dataset.bstopen)); } catch (_) {} });
  }
  // Live boosts: one row per boosted Live. A Live has no plan, so the columns are start time, budget on Meta, spend, comments,
  // messages and whether the client's report for that day was sent.
  function paintLiveBoosts(host, kindSeg, q) {
    const d = bstLive, all = (d && d.rows) || [], inP = (r, p) => p === 't' ? r.day === d.today : p === 'y' ? r.day === d.yesterday : true;
    const cnt = (p) => all.filter((r) => inP(r, p)).length, sum = (rs, f) => Math.round(rs.reduce((a, r) => a + (Number(r[f]) || 0), 0) * 100) / 100;
    const per = all.filter((r) => inP(r, bstLiveP)), rows = per.filter((r) => !q || [r.client, r.page, r.account].some((x) => String(x || '').toLowerCase().includes(q)));
    const prev = bstLiveP === 't' ? all.filter((r) => inP(r, 'y')) : null, days = new Set(per.map((r) => r.clientId + '|' + r.day)), sentDays = new Set(per.filter((r) => r.sent).map((r) => r.clientId + '|' + r.day));
    const sp = sum(per, 'spend'), cm = sum(per.filter((r) => r.comments != null), 'comments'), cmSp = sum(per.filter((r) => r.comments), 'spend'), nCl = new Set(per.map((r) => r.clientId)).size;
    const od = per.filter((r) => r.orders != null), odN = sum(od, 'orders'), odSp = sum(od.filter((r) => r.orders), 'spend');
    const pName = bstLiveP === 't' ? 'today' : bstLiveP === 'y' ? 'yesterday' : 'in 7 days';
    const tm = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const pill = (r) => r.state === 'on' ? '<span class="pill bad"><i></i>On now</span>' : r.state === 'ended' ? '<span class="pill mute">Ended</span>' : '';
    host.innerHTML = `<section class="panel bst-card"><div class="bst-h"><h2>Boosts</h2>${kindSeg}<span class="hint">one row per Live · spend and comments fill in by themselves</span><span class="spacer"></span>
        <div class="seg" role="group" aria-label="Which days"><button type="button" data-bstlp="t" aria-pressed="${bstLiveP === 't'}">Today · ${cnt('t')}</button><button type="button" data-bstlp="y" aria-pressed="${bstLiveP === 'y'}">Yesterday · ${cnt('y')}</button><button type="button" data-bstlp="w" aria-pressed="${bstLiveP === 'w'}">7 days · ${cnt('w')}</button></div></div>
      ${!d ? '<div class="empty">The Live table could not be loaded. Reload the page.</div>' : `<div class="bst-lsum">
        <div><small>Clients on Live ${pName}</small><b>${nCl}</b>${prev ? `<span>yesterday ${new Set(prev.map((r) => r.clientId)).size}</span>` : ''}</div>
        <div><small>Live spend ${pName}</small><b>${money(sp)}</b>${prev ? `<span>yesterday ${money(sum(prev, 'spend'))}</span>` : ''}</div>
        <div><small>Comments</small><b>${cm.toLocaleString('en-US')}</b><span>${cm ? '$' + (cmSp / cm).toFixed(3) + ' per comment' : 'no comment counted'}</span></div>
        <div><small>Orders in Live</small><b>${od.length ? odN.toLocaleString('en-US') : '–'}</b><span>${!od.length ? 'Page not connected' : odN ? money(odSp / odN) + ' per order' : 'no order counted'}${od.length && od.length < per.length ? ` · ${od.length} of ${per.length} Lives` : ''}</span></div>
        <div><small>Report to client</small><b>${sentDays.size} of ${days.size} sent</b><span>${days.size - sentDays.size ? (days.size - sentDays.size) + ' not sent yet' : days.size ? 'all sent' : '–'}</span></div></div>
      ${rows.length ? `<div class="tablewrap"><table class="bst-t bst-lt"><thead><tr><th scope="col">Live</th><th scope="col">Client</th><th scope="col">Ad account</th><th scope="col">Started</th><th scope="col" class="num">Budget</th><th scope="col" class="num">Spend</th><th scope="col" class="num">Comments</th><th scope="col" class="num">Messages</th><th scope="col" class="num">$ / comment</th><th scope="col" class="num">Orders</th><th scope="col">Report</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td class="bst-p"><b>${esc(r.page || r.client)}${r.time ? ' — Live ' + esc(r.time) : ''}</b><span class="hint">${r.camps} campaign${r.camps === 1 ? '' : 's'} ${pill(r)}</span></td>
          <td><button type="button" class="linkbtn" data-bstopen="${r.clientId}">${esc(r.client)}</button></td><td>${esc(r.account || '–')}</td>
          <td>${r.time ? esc(r.time) : '–'}${bstLiveP === 't' ? '' : `<span class="hint">${esc(shortDay(r.day))}</span>`}</td>
          <td class="num">${r.budget != null ? `${money(r.budget)}<span class="hint">from Meta</span>` : '–<span class="hint">not known</span>'}</td>
          <td class="num"><b>${money(r.spend)}</b>${r.budget ? `<span class="hint">${Math.round(r.spend / r.budget * 100)}% of budget</span>` : ''}</td>
          <td class="num">${r.comments != null ? r.comments.toLocaleString('en-US') : '–'}</td><td class="num">${r.messages != null ? r.messages.toLocaleString('en-US') : '–'}</td>
          <td class="num">${r.perComment != null ? '$' + Number(r.perComment).toFixed(3) : '–'}</td>
          <td class="num">${r.orders == null ? '–<span class="hint">Page not connected</span>' : `<b>${r.orders.toLocaleString('en-US')}</b>${r.orders ? `<span class="hint">${money(r.spend / r.orders)} per order</span>` : ''}`}</td>
          <td>${r.sent ? `<span class="is-ok">sent ${esc(tm(r.sent))}</span>` : '<span class="is-warn">not sent</span>'}</td></tr>`).join('')}</tbody></table></div>`
        : `<div class="empty">${per.length ? 'No Live matches.' : `<b>No boosted Live ${pName}.</b><br>A Live shows up here by itself after the next sync from Meta.`}</div>`}`}</section>`;
    host.querySelectorAll('[data-bstlp]').forEach((b) => b.onclick = () => { bstLiveP = b.dataset.bstlp; paintBoosts(); });
    host.querySelectorAll('[data-bstopen]').forEach((b) => b.onclick = () => { setCView('clients'); try { selectClient(Number(b.dataset.bstopen)); } catch (_) {} });
  }
  // Client link: one read-only page per client with their own results (/r/<token>). Copy it, make a new one (the old stops
  // working), or turn it off. Once made, the link is also added under each Telegram report.
  async function openClientLink(c) {
    let dlg = $('clDlg'); if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'clDlg'; dlg.className = 'ho-dlg'; document.body.appendChild(dlg); dlg.addEventListener('click', (ev) => { if (ev.target === dlg || ev.target.closest('[data-clclose]')) dlg.close(); }); }
    const paint = (l) => {
      dlg.innerHTML = `<div class="ho-dw"><div class="ho-dh"><h2>🔗 Client link · ${esc(c.name)}</h2><button type="button" class="ghost sm" data-clclose aria-label="Close">✕</button></div>
        <p class="hint">A page only this client sees: spend, lives, posts, orders and cost per order by day, and their invoices. No login. Once made, the link is added under every Telegram report too.</p>
        ${l ? `<p><code class="lcode" data-copy="${esc(l.url)}">${esc(l.url)}</code></p><p class="hint">Made ${esc(ago(l.at))}.</p>
          <div class="sc-a"><button type="button" class="sm primary" data-cl="copy">Copy link</button><a class="sm ghost btn" href="${esc(l.url)}" target="_blank" rel="noopener">Open</a><button type="button" class="sm ghost" data-cl="new">New link</button><button type="button" class="sm ghost danger-t" data-cl="off">Turn off</button></div>`
        : '<div class="sc-a"><button type="button" class="sm primary" data-cl="new">Make a link</button></div>'}</div>`;
      dlg.querySelectorAll('[data-cl]').forEach((b) => b.onclick = async () => {
        const k = b.dataset.cl;
        try {
          if (k === 'copy') { await navigator.clipboard.writeText(l.url); successBadge('Link copied'); return; }
          if (k === 'new') { if (l && !confirm('Make a new link? The old one stops working.')) return; const r = await api(`/clients/${c.id}/link`, { method: 'POST' }); paint(r.link); try { await navigator.clipboard.writeText(r.link.url); successBadge('Link made and copied'); } catch (_) { successBadge('Link made'); } return; }
          if (k === 'off') { if (!confirm('Turn this link off? The client can no longer open it.')) return; await api(`/clients/${c.id}/link`, { method: 'DELETE' }); paint(null); toast('Link turned off'); }
        } catch (e) { toast(e.message); }
      });
    };
    try { paint((await api(`/clients/${c.id}/link`)).link); dlg.showModal(); } catch (e) { toast(e.message); }
  }
  // A cost per order 10× the average is almost always orders that were not counted (Page not connected for orders, comments
  // not read), not a real cost — say so instead of showing it as if it were true (e.g. $194 against an average of $3.23).
  const cpoOdd = (cpo, avg) => cpo != null && avg != null && avg > 0 && cpo >= avg * 10;
  const CPO_ODD = '<span class="is-warn" title="Far above the average — usually orders that Boost Desk did not count. Check that the client\'s Pages are connected for orders.">⚠ Orders may be missing — check order tracking</span>';
  // Admin website: invoices and Live boosts of every team (read only).
  const admTeamSeg = (rows, cur, attr) => { const ts = [...new Set(rows.map((r) => r.team))].sort(); return ts.length > 1 ? `<div class="adm-seg" role="group" aria-label="Team"><button type="button" ${attr}="" aria-pressed="${!cur}">All teams</button>${ts.map((t) => `<button type="button" ${attr}="${esc(t)}" aria-pressed="${cur === t}">${esc(t)}</button>`).join('')}</div>` : ''; };
  let allPayD = null, allPayT = '', allLiveD = null, allLiveT = '', allPayF = 'open', allLiveF = 'all';
  // ---- the Admin redesign's shared parts (owner, 14 Dec 2026): one KPI card, one filter bar (team select + status), one status pill ----
  const isV2 = () => document.documentElement.classList.contains('admin-v2');
  const v2Card = (label, big, sub, tone, attr, on) => `<button type="button" class="ca ${tone || ''}" ${attr || ''}${attr ? ` aria-pressed="${!!on}"` : ''}><span class="ca-l">${label}</span><b class="num">${big}</b><small>${sub}</small></button>`;
  const v2Team = (rows, cur, id) => { const ts = [...new Set(rows.map((r) => r.team))].sort(), pm = (t) => [...new Set(rows.filter((r) => r.team === t).map((r) => r.pm || r.team))].join(' + ');
    return `<label class="v2-sel">Team <select id="${id}" aria-label="Team"><option value="">All teams (${ts.length})</option>${ts.map((t) => `<option value="${esc(t)}"${cur === t ? ' selected' : ''}>${esc(pm(t))}</option>`).join('')}</select></label>`; };
  const v2Seg = (opts, cur, attr) => `<div class="v2-seg" role="group" aria-label="Show">${opts.map(([k, l, n]) => `<button type="button" class="rp-f" ${attr}="${k}" aria-pressed="${cur === k}">${l}${n != null ? ` <b>${n}</b>` : ''}</button>`).join('')}</div>`;
  const v2Pill = (cls, text) => `<span class="rp-st ${cls}">${text}</span>`;
  async function loadAllPay() { const host = $('allPayBody'); if (!host) return; try { allPayD = await api('/admin/invoices'); allPayD.abInv = await api('/admin/adsbox-invoices').catch(() => null); } catch (e) { host.innerHTML = `<div class="panel"><div class="muted">${esc(e.message)}</div></div>`; return; } paintAllPay(); }
  // «New customers from ADS BOX» on Admin (owner, 22 Dec 2026): an invoice made in ADS BOX for a customer no team has yet.
  // It goes to the team of its code, else to the PM who made it; one made by Sales waits here until Admin / COO picks the
  // PM — then only that PM sees it in Payments, so PMs of different teams never mix up customers.
  function abGiveHtml() {
    const ab = allPayD && allPayD.abInv; if (!ab || !ab.unmatched || !ab.unmatched.length) return '';
    const pms = ab.pms || [], name = (id) => (pms.find((p) => p.id === id) || {}).name || '';
    const wait = ab.unmatched.filter((r) => !r.assigned).length;
    const how = (r) => !r.assigned ? '<span class="is-bad">no PM yet — pick one</span>' : r.assignedHow === 'team' ? 'team code' : r.assignedHow === 'issuer' ? 'made by this PM in ADS BOX' : 'given by Admin';
    return `<section class="panel adm-p ab-give"><div class="thead"><h2>New customers from ADS BOX</h2><span class="hint">${wait ? `<b class="is-bad">${wait} waiting for a PM</b> · ` : ''}each one goes to one PM only · made by Sales → pick the PM here</span></div>
      <div class="tablewrap"><table class="mtt adm-t"><thead><tr><th scope="col">Invoice · customer</th><th scope="col">Made by (ADS BOX)</th><th scope="col" class="num">Amount</th><th scope="col">PM</th><th scope="col">Why</th></tr></thead><tbody>${ab.unmatched.map((r) => `<tr>
        <td data-l="Invoice"><b>${esc(r.number)}</b><span class="hint">${esc(r.customer || '–')}${r.page && r.page !== r.customer ? ' · ' + esc(r.page) : ''}${r.phone ? ' · ' + esc(r.phone) : ''}</span>${r.note && /already used/.test(r.note) ? `<span class="hint is-bad">${esc(r.note)}</span>` : ''}</td>
        <td data-l="Made by">${esc(r.by || '–')}</td><td data-l="Amount" class="num">${money(r.balance || r.total)}</td>
        <td data-l="PM"><select class="ab-sel" data-abgive="${esc(r.id)}" aria-label="PM for ${esc(r.customer)}"><option value="">— pick the PM —</option>${pms.map((p) => `<option value="${esc(p.id)}"${p.id === r.assigned ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>${r.assigned && !pms.some((p) => p.id === r.assigned) ? `<span class="hint">${esc(name(r.assigned) || r.assigned)}</span>` : ''}</td>
        <td data-l="Why" class="hint">${how(r)}</td></tr>`).join('')}</tbody></table></div></section>`;
  }
  function paintAllPayV2() {
    const host = $('allPayBody'), all = allPayD.rows, can = !!allPayD.canMark, staleN = allPayD.stale || 45, byTeam = all.filter((r) => !allPayT || r.team === allPayT);
    const open = byTeam.filter((r) => !r.paid), late = open.filter((r) => r.days > 14), old = open.filter((r) => r.days > staleN), paid = byTeam.filter((r) => r.paid), sum = (rs) => rs.reduce((t, r) => t + r.total, 0);
    const rows = allPayF === 'open' ? open : allPayF === 'paid' ? paid : allPayF === 'late' ? late : allPayF === 'old' ? old : byTeam, slips = can && rows.some((r) => r.adsBox);
    const st = (r) => r.paid ? v2Pill('ok', '✓ Paid') : r.days > 14 ? v2Pill('bad', `Not paid · ${r.days} days`) : v2Pill('warn', `Waiting · ${r.days} days`);
    const ab = allPayD.adsBox, tools = ab && can ? `<details class="v2-tools"><summary>⋯ ADS BOX tools</summary><div class="v2-tools-in"><div class="hint">Last pull: ${ab.last ? `${esc(new Date(ab.last.at).toLocaleString('en-GB'))} · ${ab.last.rows} due · ${ab.last.made} new invoices` : 'not yet'} · runs by itself at 08:30 and 13:01</div>${allPayD.abInv ? `<div class="hint">Invoices made in ADS BOX: last read ${allPayD.abInv.at ? esc(new Date(allPayD.abInv.at).toLocaleString('en-GB')) : 'not yet'} · ${allPayD.abInv.all} kept · ${Array.isArray(allPayD.abInv.unmatched) ? allPayD.abInv.unmatched.length : allPayD.abInv.unmatched} new customers not linked${allPayD.abInv.error ? ` · <span class="is-bad">last try failed: ${esc(allPayD.abInv.error)}</span>` : ''} · every 5 minutes</div>` : ''}<div class="inv-acts"><button type="button" class="sm" data-abinv="1">Read ADS BOX invoices now</button><button type="button" class="sm" data-abrun="pull">Pull from ADS BOX now</button><button type="button" class="sm" data-abrun="list">Send PM lists now</button><button type="button" class="sm ghost" data-abrun="paid">Check paid now</button></div></div></details>` : '';
    const un = ab && ab.unmatched.length ? `<details class="panel adm-p v2-unl"><summary><b>${ab.unmatched.length} ADS BOX customers are not linked to a Boost Desk client</b><span class="hint"> · no invoice until linked · show ▾</span></summary><div class="hint">Open the client in Payments → Service fee and type its ADS BOX code.</div><div class="tablewrap"><table class="mtt adm-t"><thead><tr><th scope="col">Customer</th><th scope="col">Code</th><th scope="col">Page</th><th scope="col">PM (ADS BOX)</th><th scope="col">Pay date</th></tr></thead><tbody>${ab.unmatched.map((u) => `<tr><td data-l="Customer">${esc(u.customer || '–')}</td><td data-l="Code">${esc(u.code || '–')}</td><td data-l="Page">${esc(u.page || '–')}</td><td data-l="PM">${esc(u.lead || '–')}</td><td data-l="Pay date">${esc(shortDay(u.pay_date))}</td></tr>`).join('')}</tbody></table></div></details>` : '';
    host.innerHTML = `<div class="ar-tiles">${v2Card('Not paid', money(sum(open)), `${open.length} invoices`, '', 'data-apf="open"', allPayF === 'open')}${v2Card('Older than 14 days', money(sum(late)), `${late.length} invoices`, late.length ? 'amber' : '', 'data-apf="late"', allPayF === 'late')}${v2Card(`Older than ${staleN} days`, money(sum(old)), `${old.length} · reminders stopped — check the bank`, old.length ? 'red' : '', 'data-apf="old"', allPayF === 'old')}${v2Card('Paid', money(sum(paid)), `${paid.length} invoices`, '', 'data-apf="paid"', allPayF === 'paid')}</div>
      ${abGiveHtml()}
      <div class="v2-fbar">${v2Team(all, allPayT, 'apTeamSel')}${v2Seg([['open', 'Not paid', open.length], ['paid', 'Paid', paid.length], ['all', 'All', byTeam.length]], allPayF, 'data-apf')}<span class="spacer"></span><button type="button" class="primary sm" id="apOONew">+ Invoice for another customer</button>${tools}</div>
      ${un}<section class="panel adm-p v2-tbl">${rows.length ? `<div class="tablewrap"><table class="mtt adm-t"><thead><tr><th scope="col">Invoice · client</th><th scope="col">PM</th><th scope="col">Date</th><th scope="col" class="num">Amount</th><th scope="col">Sent</th><th scope="col">Status</th>${slips ? '<th scope="col">ABA slip</th>' : ''}</tr></thead><tbody>${rows.map((r) => `<tr><td data-l="Invoice"><b>${esc(r.number)}</b><span class="hint">${esc(r.client || '–')}</span></td><td data-l="PM">${esc(r.pm || r.team)}</td><td data-l="Date">${esc(shortDay(r.date))}</td><td class="num" data-l="Amount"><b>${money(r.total)}</b></td><td data-l="Sent">${r.sent ? v2Pill('ok', 'Sent') : v2Pill('info', 'Not sent')}</td><td data-l="Status">${st(r)}${!r.paid && r.days > staleN ? '<span class="hint">reminders stopped</span>' : ''}${r.oneOff ? `<div class="inv-acts oo-acts"><button type="button" class="sm" data-apoo="${esc(r.owner)}|${r.id}">Open · send</button><button type="button" class="sm${r.paid ? ' paidbtn' : ''}" data-apoopaid="${esc(r.owner)}|${r.id}|${r.paid ? 0 : 1}">${r.paid ? '✓ Paid' : 'Mark paid'}</button></div>` : ''}</td>${slips ? `<td data-l="Slip">${r.adsBox && !r.paid ? `<a class="btn sm" href="${esc(r.adsBox)}" target="_blank" rel="noopener">🧾 ADS BOX</a>` : ''}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<div class="empty">No invoice in this filter.</div>'}</section>`;
    host.querySelectorAll('[data-apf]').forEach((b) => b.onclick = () => { allPayF = b.dataset.apf; paintAllPay(); });
    host.querySelectorAll('[data-abgive]').forEach((sel) => sel.onchange = async () => { sel.disabled = true;
      try { await api(`/admin/adsbox-invoices/${encodeURIComponent(sel.dataset.abgive)}/assign`, { method: 'POST', body: { owner: sel.value } }); toast(sel.value ? 'Given to ' + sel.options[sel.selectedIndex].text + ' — only this PM sees it' : 'Back to «no PM yet»'); allPayD.abInv = await api('/admin/adsbox-invoices').catch(() => allPayD.abInv); paintAllPay(); }
      catch (e) { toast(e.message); sel.disabled = false; } });
    host.querySelectorAll('[data-abinv]').forEach((b) => b.onclick = async () => { b.disabled = true;
      try { const r = await api('/admin/adsbox-invoices/sync', { method: 'POST' }); toast(`ADS BOX invoices: ${r.got || 0} read · ${r.unmatched} new customers not linked`); loadAllPay(); } catch (e) { toast(e.message); b.disabled = false; } });
    const sel = $('apTeamSel'); if (sel) sel.onchange = () => { allPayT = sel.value; paintAllPay(); };
    // one-off invoices (owner, 22 Dec 2026): customers in neither Boost Desk nor ADS BOX
    if ($('apOONew')) $('apOONew').onclick = () => openOtherInvoice({ admin: true, after: loadAllPay });
    host.querySelectorAll('[data-apoo]').forEach((b) => b.onclick = async () => { const [owner, id] = b.dataset.apoo.split('|');
      try { const inv = await api(`/admin/invoices/other/${id}?owner=${encodeURIComponent(owner)}`); openOtherInvoice({ admin: true, owner, saved: inv, after: loadAllPay }); } catch (e) { toast(e.message); } });
    host.querySelectorAll('[data-apoopaid]').forEach((b) => b.onclick = async () => { const [owner, id, on] = b.dataset.apoopaid.split('|'); b.disabled = true;
      try { await api(`/admin/invoices/other/${id}?owner=${encodeURIComponent(owner)}`, { method: 'PATCH', body: { paid: on === '1' } }); if (on === '1') toast('Marked paid'); loadAllPay(); } catch (e) { toast(e.message); b.disabled = false; } });
    host.querySelectorAll('[data-abrun]').forEach((b) => b.onclick = async () => { b.disabled = true;
      try { const r = await api('/admin/adsbox/run', { method: 'POST', body: { step: b.dataset.abrun } });
        toast(b.dataset.abrun === 'pull' ? `ADS BOX: ${r.made} new invoices · ${r.unmatched || 0} not linked` : b.dataset.abrun === 'list' ? `PM lists sent: ${r.sent}` : `Closed (paid / stopped): ${r.closed}`); loadAllPay();
      } catch (e) { toast(e.message); b.disabled = false; } });
  }
  function paintAllPay() { if (isV2()) return paintAllPayV2(); const host = $('allPayBody'), all = allPayD.rows, rows = all.filter((r) => !allPayT || r.team === allPayT), open = rows.filter((r) => !r.paid), late = open.filter((r) => r.days > 14), staleN = allPayD.stale || 45, old = open.filter((r) => r.days > staleN), can = !!allPayD.canMark;
    const sum = (rs) => rs.reduce((t, r) => t + r.total, 0), st = (r) => r.paid ? '<span class="is-ok">paid</span>' : r.days > 14 ? `<span class="is-bad">not paid · ${r.days} days</span>` : `<span class="is-warn">waiting · ${r.days} days</span>`;
    host.innerHTML = `${admTeamSeg(all, allPayT, 'data-apt')}<div class="adm-tiles"><div><span class="lb-lab">Not paid</span><b>${money(sum(open))}</b><span class="hint">${open.length} open</span></div><div><span class="lb-lab">Older than 14 days</span><b>${money(sum(late))}</b><span class="hint">${late.length} late</span></div><div><span class="lb-lab">Paid</span><b>${money(sum(rows.filter((r) => r.paid)))}</b><span class="hint">${rows.filter((r) => r.paid).length} paid</span></div><div><span class="lb-lab">Older than ${staleN} days</span><b>${money(sum(old))}</b><span class="hint">${old.length} · no more reminders — check the bank${can ? ' and tap Paid' : ''}</span></div></div>
      ${allPayD.adsBox && can ? `<section class="panel adm-p"><b>ADS BOX</b><div class="hint">Last pull: ${allPayD.adsBox.last ? `${esc(new Date(allPayD.adsBox.last.at).toLocaleString('en-GB'))} · ${allPayD.adsBox.last.rows} due · ${allPayD.adsBox.last.made} new invoices` : 'not yet'} · runs by itself at 08:30 (pull) and 09:00 (PM lists)</div><div class="inv-acts" style="margin-top:8px"><button type="button" class="sm" data-abrun="pull">1 · Pull from ADS BOX now</button><button type="button" class="sm" data-abrun="list">2 · Send PM lists now</button><button type="button" class="sm ghost" data-abrun="paid">Check paid now</button></div></section>` : ''}${allPayD.adsBox && allPayD.adsBox.unmatched.length ? `<section class="panel adm-p"><b>ADS BOX customers due, not linked to a Boost Desk client (${allPayD.adsBox.unmatched.length})</b><div class="hint">No invoice is made for them. Open the client in Payments → Service fee and type its ADS BOX code.</div><div class="tablewrap"><table class="mtt adm-t"><thead><tr><th scope="col">Customer</th><th scope="col">Code</th><th scope="col">Page</th><th scope="col">PM (ADS BOX)</th><th scope="col">Pay date</th><th scope="col">Why</th></tr></thead><tbody>${allPayD.adsBox.unmatched.map((u) => `<tr><td data-l="Customer">${esc(u.customer || '–')}</td><td data-l="Code">${esc(u.code || '–')}</td><td data-l="Page">${esc(u.page || '–')}</td><td data-l="PM">${esc(u.lead || '–')}</td><td data-l="Pay date">${esc(shortDay(u.pay_date))}</td><td data-l="Why" class="hint">${esc(u.why || '')}</td></tr>`).join('')}</tbody></table></div></section>` : ''}<section class="panel adm-p">${rows.length ? `<div class="tablewrap"><table class="mtt adm-t"><thead><tr><th scope="col">Invoice</th><th scope="col">Client</th><th scope="col">Team</th><th scope="col">Date</th><th scope="col" class="num">Amount</th><th scope="col">Sent</th><th scope="col">Status</th>${can ? '<th scope="col">Mark</th>' : ''}</tr></thead><tbody>${rows.map((r) => `<tr><td data-l="Invoice"><b>${esc(r.number)}</b></td><td data-l="Client">${esc(r.client || '–')}</td><td data-l="Team">${esc(r.team)}</td><td data-l="Date">${esc(shortDay(r.date))}</td><td class="num" data-l="Amount">${money(r.total)}</td><td data-l="Sent">${r.sent ? 'sent' : '<span class="is-warn">not sent</span>'}</td><td data-l="Status">${st(r)}${!r.paid && r.days > staleN ? ' <span class="hint">· reminders stopped</span>' : ''}</td>${can ? `<td data-l="">${r.adsBox ? (r.paid ? '<span class="hint">ADS BOX</span>' : `<a class="btn sm" href="${esc(r.adsBox)}" target="_blank" rel="noopener" title="Paid follows the ABA slip in ADS BOX">🧾 ADS BOX</a>`) : (r.paid ? '<span class="hint">✓ Paid</span>' : '')}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<div class="empty">No invoice in the last 120 days.</div>'}</section>`;
    host.querySelectorAll('[data-apt]').forEach((b) => b.onclick = () => { allPayT = b.dataset.apt; paintAllPay(); });
    host.querySelectorAll('[data-abrun]').forEach((b) => b.onclick = async () => { b.disabled = true;
      try { const r = await api('/admin/adsbox/run', { method: 'POST', body: { step: b.dataset.abrun } });
        toast(b.dataset.abrun === 'pull' ? `ADS BOX: ${r.made} new invoices · ${r.unmatched || 0} not linked` : b.dataset.abrun === 'list' ? `PM lists sent: ${r.sent}` : `Closed (paid / stopped): ${r.closed}`); loadAllPay();
      } catch (e) { toast(e.message); b.disabled = false; } });
    host.querySelectorAll('[data-appaid]').forEach((b) => b.onclick = async () => { const [owner, id, on] = b.dataset.appaid.split('|'); b.disabled = true;
      try { await api('/admin/invoices/paid', { method: 'POST', body: { owner, id: Number(id), paid: on === '1' } }); const r = allPayD.rows.find((x) => x.owner === owner && x.id === Number(id)); if (r) { r.paid = on === '1'; if (r.paid) r.days = 0; } paintAllPay(); if (on === '1') toast(`${r ? r.number : 'Invoice'} marked paid`); } catch (e) { toast(e.message); b.disabled = false; } }); }
  async function loadAllLive() { const host = $('allLiveBody'); if (!host) return; try { allLiveD = await api('/admin/lives'); } catch (e) { host.innerHTML = `<div class="panel"><div class="muted">${esc(e.message)}</div></div>`; return; } paintAllLive(); }
  function paintAllLiveV2() {
    const host = $('allLiveBody'), all = allLiveD.rows, byTeam = all.filter((r) => !allLiveT || r.team === allLiveT), sum = (f) => Math.round(byTeam.reduce((t, r) => t + (Number(r[f]) || 0), 0) * 100) / 100;
    const tm = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), cl = new Set(byTeam.map((r) => r.team + '|' + r.client)), sentC = new Set(byTeam.filter((r) => r.sent).map((r) => r.team + '|' + r.client));
    const onNow = byTeam.filter((r) => r.state === 'on'), unsent = byTeam.filter((r) => !r.sent), rows = allLiveF === 'on' ? onNow : allLiveF === 'unsent' ? unsent : byTeam, cm = sum('comments');
    host.innerHTML = `<div class="ar-tiles">${v2Card('Clients on Live today', cl.size, `${byTeam.length} Lives`)}${v2Card('Live spend today', money(sum('spend')), onNow.length ? `${onNow.length} on now` : 'none on now')}${v2Card('Comments', cm.toLocaleString('en-US'), cm ? `${money(sum('spend') / cm)} per comment` : '–')}${v2Card('Report to client', `${sentC.size} <small>/ ${cl.size}</small>`, cl.size - sentC.size ? `${cl.size - sentC.size} not sent` : 'all sent ✓', cl.size - sentC.size ? 'blue' : '', 'data-alf="unsent"', allLiveF === 'unsent')}</div>
      <div class="v2-fbar">${v2Team(all, allLiveT, 'alTeamSel')}${v2Seg([['all', 'All', byTeam.length], ['on', 'On now', onNow.length], ['unsent', 'Report not sent', unsent.length]], allLiveF, 'data-alf')}</div>
      <section class="panel adm-p v2-tbl">${rows.length ? `<div class="tablewrap"><table class="mtt adm-t"><thead><tr><th scope="col">Live · Page</th><th scope="col">PM</th><th scope="col">Started</th><th scope="col" class="num">Spend</th><th scope="col" class="num">Comments</th><th scope="col" class="num">Messages</th><th scope="col" class="num">$ / comment</th><th scope="col">Report</th></tr></thead><tbody>${rows.map((r) => `<tr><td data-l="Live"><b>${esc(r.page || r.client)}</b><span class="hint">${esc(r.client)}${r.state === 'ended' ? ' · ended' : ''}</span>${r.state === 'on' ? v2Pill('bad', '● On now') : ''}</td><td data-l="PM">${esc(r.pm || r.team)}</td><td data-l="Started">${esc(r.time || '–')}</td><td class="num" data-l="Spend"><b>${money(r.spend)}</b></td><td class="num" data-l="Comments">${r.comments != null ? r.comments.toLocaleString('en-US') : '–'}</td><td class="num" data-l="Messages">${r.messages != null ? r.messages.toLocaleString('en-US') : '–'}</td><td class="num" data-l="$ / comment">${r.perComment != null ? money(r.perComment) : '–'}</td><td data-l="Report">${r.sent ? v2Pill('ok', `✓ Sent ${esc(tm(r.sent))}`) : v2Pill('info', 'Not sent')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><b>No boosted Live in this filter.</b><br>A Live shows up here by itself after the next sync from Meta.</div>'}</section>`;
    host.querySelectorAll('[data-alf]').forEach((b) => b.onclick = () => { allLiveF = allLiveF === b.dataset.alf && b.dataset.alf !== 'all' ? 'all' : b.dataset.alf; paintAllLive(); });
    const sel = $('alTeamSel'); if (sel) sel.onchange = () => { allLiveT = sel.value; paintAllLive(); };
  }
  function paintAllLive() { if (isV2()) return paintAllLiveV2(); const host = $('allLiveBody'), all = allLiveD.rows, rows = all.filter((r) => !allLiveT || r.team === allLiveT), sum = (f) => Math.round(rows.reduce((t, r) => t + (Number(r[f]) || 0), 0) * 100) / 100;
    const tm = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), cl = new Set(rows.map((r) => r.team + '|' + r.client)), sent = new Set(rows.filter((r) => r.sent).map((r) => r.team + '|' + r.client));
    host.innerHTML = `${admTeamSeg(all, allLiveT, 'data-alt')}<div class="adm-tiles"><div><span class="lb-lab">Clients on Live today</span><b>${cl.size}</b><span class="hint">Lives: ${rows.length}</span></div><div><span class="lb-lab">Live spend today</span><b>${money(sum('spend'))}</b></div><div><span class="lb-lab">Comments</span><b>${sum('comments').toLocaleString('en-US')}</b></div><div><span class="lb-lab">Report to client</span><b>${sent.size} of ${cl.size} sent</b></div></div>
      <section class="panel adm-p">${rows.length ? `<div class="tablewrap"><table class="mtt adm-t"><thead><tr><th scope="col">Live</th><th scope="col">Team</th><th scope="col">Started</th><th scope="col" class="num">Spend</th><th scope="col" class="num">Comments</th><th scope="col" class="num">Messages</th><th scope="col" class="num">$ / comment</th><th scope="col">Report</th></tr></thead><tbody>${rows.map((r) => `<tr><td data-l="Live"><b>${esc(r.page || r.client)}</b><span class="hint">${esc(r.client)} ${r.state === 'on' ? '<span class="pill bad"><i></i>On now</span>' : r.state === 'ended' ? '<span class="pill mute">Ended</span>' : ''}</span></td><td data-l="Team">${esc(r.team)}</td><td data-l="Started">${esc(r.time || '–')}</td><td class="num" data-l="Spend"><b>${money(r.spend)}</b></td><td class="num" data-l="Comments">${r.comments != null ? r.comments.toLocaleString('en-US') : '–'}</td><td class="num" data-l="Messages">${r.messages != null ? r.messages.toLocaleString('en-US') : '–'}</td><td class="num" data-l="$ / comment">${r.perComment != null ? '$' + Number(r.perComment).toFixed(3) : '–'}</td><td data-l="Report">${r.sent ? `<span class="is-ok">sent ${esc(tm(r.sent))}</span>` : '<span class="is-warn">not sent</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><b>No boosted Live today.</b><br>A Live shows up here by itself after the next sync from Meta.</div>'}</section>`;
    host.querySelectorAll('[data-alt]').forEach((b) => b.onclick = () => { allLiveT = b.dataset.alt; paintAllLive(); }); }
  // Add one post to a client's boost plan without leaving the Boosts page. From "found on Meta" the campaign, the client and
  // the ad account are filled in already; only the $ per day and the number of days are left to type.
  let bstFoundOpen = true;
  function openBoostAdd(f) {
    let dlg = $('bstDlg'); if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'bstDlg'; dlg.className = 'ho-dlg'; document.body.appendChild(dlg); dlg.addEventListener('click', (ev) => { if (ev.target === dlg || ev.target.closest('[data-bstclose]')) dlg.close(); }); }
    const cs = clients.filter((c) => !c.archived).sort((a, b) => a.name.localeCompare(b.name)), accs = (accounts || []).filter((a) => a.enabled !== false);
    const t = (bstData && bstData.today) || (me && me.today) || iso(new Date());
    dlg.innerHTML = `<form class="ho-dw bst-form" id="bstForm"><div class="ho-dh"><h2>${f ? 'Add this campaign to the plan' : 'Add a boost'}</h2><button type="button" class="ghost sm" data-bstclose aria-label="Close">✕</button></div>
      ${f ? `<p class="hint">Found on Meta: <b>${esc(f.name)}</b> · ${money(f.spend)} today. Type the budget per day and how many days the client asked for.</p>` : '<p class="hint">It is added to the client’s Boost plan and shows up in this table.</p>'}
      <label for="bstC">Client</label><select id="bstC" required>${cs.map((c) => `<option value="${c.id}"${f && f.clientId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <label for="bstP">Post</label><input id="bstP" maxlength="120" required value="${esc(f ? f.name : '')}" placeholder="e.g. Serum video 20 Nov">
      <label for="bstL">Link to the post <span class="hint">optional</span></label><input id="bstL" type="url" maxlength="400" placeholder="https://www.facebook.com/…">
      <div class="bst-3"><div><label for="bstD">$ per day</label><input id="bstD" type="number" min="0.5" step="0.5" inputmode="decimal" required></div><div><label for="bstN">Days</label><input id="bstN" type="number" min="1" max="90" step="1" inputmode="numeric" required value="3"></div><div><label for="bstS">Start</label><input id="bstS" type="date" required value="${esc(t)}"></div></div>
      <label for="bstA">Ad account <span class="hint">optional — needed for the “ad account” alerts</span></label><select id="bstA"><option value="">–</option>${accs.map((a) => `<option value="${esc(a.id)}"${f && String(f.account).replace(/^act_/, '') === String(a.id).replace(/^act_/, '') ? ' selected' : ''}>${esc(a.name || a.id)}</option>`).join('')}</select>
      <div class="hint" id="bstSum" aria-live="polite"></div>
      <div class="st-end"><button type="button" class="ghost sm" data-bstclose>Cancel</button><button type="submit" class="primary sm" id="bstGo">Add to plan</button></div></form>`;
    const sum = () => { const dly = Number($('bstD').value) || 0, n = Number($('bstN').value) || 0; $('bstSum').textContent = dly && n && $('bstS').value ? `${money(dly * n)} in total · ends ${shortDay(addDaysIso($('bstS').value, n))}` : ''; };
    ['bstD', 'bstN', 'bstS'].forEach((id) => $(id).oninput = sum); sum();
    $('bstForm').onsubmit = async (ev) => {
      ev.preventDefault(); const c = clients.find((x) => x.id === Number($('bstC').value)); if (!c) return;
      const a = accs.find((x) => String(x.id) === $('bstA').value), line = { post: $('bstP').value.trim(), link: $('bstL').value.trim(), daily: Number($('bstD').value), days: Number($('bstN').value), start: $('bstS').value, account: a ? a.id : '', accountName: a ? a.name || '' : (f && f.accountName) || '', camp: f ? f.camp : '' };
      const btn = $('bstGo'); btn.disabled = true; btn.textContent = 'Adding…';
      try { await api(`/clients/${c.id}/boost-plan`, { method: 'PUT', body: { lines: [...((c.plan && c.plan.lines) || []), line], tax: !!(c.plan && c.plan.tax) } }); dlg.close(); clients = await api('/clients'); ctMineData = null; await loadBoosts(); successBadge(`Added to ${c.name}’s plan`); }
      catch (e) { toast(e.message); btn.disabled = false; btn.textContent = 'Add to the plan'; }
    };
    dlg.showModal(); (f ? $('bstD') : $('bstP')).focus();
  }
  let cQuietOpen = false;
  function renderClients() {
    if (cView === 'boosts') { if (bstData) paintBoosts(); return; }
    const q = ($('cSearch').value || '').trim().toLowerCase();
    const att = Object.fromEntries(clients.map((c) => [c.id, attentionOf(c)]));
    // Boosting now first (spend today or yesterday, or a plan line that runs today), then the clients that are not boosting now.
    // Owner's decision (27 Nov 2026): a client with no spend for 30 days is paused by itself — folded into its own group at the
    // bottom. It is NOT archived: archived clients get no spend matched, so a client that boosts again would lose it. This
    // one comes back to "Boosting now" by itself on the day it spends again. New clients (under 30 days) are never folded.
    const stMap = Object.fromEntries(((ctMineData && ctMineData.clients) || []).map((x) => [x.id, x])), today0 = (ctMineData && ctMineData.today) || (me && me.today) || iso(new Date()),
      quiet = (c) => !c.archived && !!stMap[c.id] && stMap[c.id].level === 'idle' && !stMap[c.id].lastBoost && !stMap[c.id].follow && (!c.created_at || String(c.created_at).slice(0, 10) <= addDaysIso(today0, -30)),
      grp = (c) => (c.archived ? 3 : !stMap[c.id] ? 0 : quiet(c) ? 2 : stMap[c.id].level === 'idle' ? 1 : 0), lvl = (c) => { const x = stMap[c.id] || {}; return x.level === 'warn' && x.seen && x.checked ? 1.5 : ({ bad: 0, warn: 1, ok: 2 }[x.level] ?? 2); };
    const nAct = clients.filter((c) => !c.archived && stMap[c.id] && stMap[c.id].level !== 'idle').length, nQuiet = clients.filter(quiet).length, nIdle = clients.filter((c) => !c.archived && stMap[c.id] && stMap[c.id].level === 'idle').length - nQuiet;
    const list = clients.filter((c) => !q || [c.name, ...(c.pages || [])].some((x) => String(x).toLowerCase().includes(q)))
      .sort((a, b) => (a.archived - b.archived) || (grp(a) - grp(b)) || (cSort === 'attention' ? (lvl(a) - lvl(b)) : 0) || (cSort === 'attention' ? ((att[b.id].urgent - att[a.id].urgent) || (att[b.id].n - att[a.id].n)) : 0) || ((cMonth[b.id]?.spend || 0) - (cMonth[a.id]?.spend || 0)) || a.name.localeCompare(b.name));
    if ($('cSortSeg')) $('cSortSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === cSort)));
    $('cCount').textContent = clients.filter((c) => !c.archived).length;
    if (cSel && !clients.some((c) => c.id === cSel)) cSel = null;
    if ((!cSel || !cPicked) && list.length && matchMedia('(min-width: 901px)').matches) cSel = list[0].id; // until someone picks, show the top client
    $('cGrid').innerHTML = list.map((c, i) => {
      if (!q && quiet(c)) { if (i && grp(list[i - 1]) === 2) return cQuietOpen ? cRow(c, i) : '';
        return `<button type="button" class="cg-h cg-quiet" id="cQuietTg" aria-expanded="${cQuietOpen}">${cQuietOpen ? '▾' : '▸'} Paused automatically · no spend for 30 days · ${nQuiet}<span class="hint"> — they come back by themselves when they spend again</span></button>${cQuietOpen ? cRow(c, i) : ''}`; }
      return cRow(c, i);
    }).join('') || `<div class="empty">${clients.length ? 'No client matches your search.' : '<b>No clients yet.</b><br>Tap <b>+ Add client</b>, or tap <b>Sync from Meta</b> on the Dashboard and add the Pages it finds.'}</div>`;
    if ($('cQuietTg')) $('cQuietTg').onclick = () => { cQuietOpen = !cQuietOpen; renderClients(); };
    function cRow(c, i) {
      const m = cMonth[c.id], o = cOrd[c.id], cpo = o && o.orders && o.spend ? ordSpendOf(o) / o.orders : null, sx = stMap[c.id], idle = !!sx && sx.level === 'idle';
      const head = !q && !quiet(c) && (nAct + nIdle) && !c.archived && sx && (i === 0 || grp(list[i - 1]) !== grp(c)) ? `<div class="cg-h" role="presentation">${idle ? `Not boosting now · ${nIdle}` : `Boosting now · ${nAct}`}</div>` : '';
      return `${head}<button type="button" class="crow${c.archived ? ' paused' : ''}${c.id === cSel ? ' on' : ''}" role="option" aria-selected="${c.id === cSel}" data-csel="${c.id}" style="--i:${Math.min(i, 14)}">
        <span class="cr-av" aria-hidden="true">${esc(String(c.name || '?').trim().slice(0, 1).toUpperCase())}${pagePic(clientPageId(c), 'av')}</span>
        <span class="cr-n"><b>${esc(c.name)}${att[c.id].n ? `<span class="cr-badge${att[c.id].urgent && !idle ? ' urgent' : ''}" title="${att[c.id].n} thing${att[c.id].n === 1 ? '' : 's'} to do today">${att[c.id].n}</span>` : ''}</b><span class="cr-tags">${typeTags(c.type)}${c.archived ? '<span class="chip meta">Paused</span>' : ''}${!c.telegram ? '<span class="chip nogroup" title="No Telegram group — reports can\'t be sent">No group</span>' : ''}</span><span class="cr-status">${(() => { const ps = c.plan && c.plan.lines && c.plan.lines.length && !c.plan.hidden && hasPostType(c) ? planStatus(c) : null; const w = cWork[c.id]; const parts = []; if (c.archived) parts.push('Paused'); else if (idle) parts.push(sx.follow ? `<span class="is-warn">${esc(sx.follow.text)}</span>` : 'not boosting now'); else if (sx && sx.level === 'bad') parts.push('<span class="is-danger">urgent</span>'); else if (sx && ctSeen(sx)) parts.push('<span class="hint">checked ✓</span>'); else if (sx && sx.level === 'warn') parts.push('<span class="is-warn">to watch</span>'); else if (!sx && att[c.id].urgent) parts.push('<span class="is-danger">needs attention</span>'); else if (ps && ps[1] === 'bp-bad') parts.push('<span class="is-danger">over plan</span>'); else if (ps && ps[1] === 'bp-draft') parts.push('<span class="is-warn">plan not sent</span>'); if (w && w.openTasks) parts.push(`${w.openTasks} task${w.openTasks === 1 ? '' : 's'} left`); else if (w && !w.openTasks && (w.ticked || []).length) parts.push('<span class="is-ok">all done</span>'); return parts.join(' · '); })()}</span>${c.plan && c.plan.lines && c.plan.lines.length && !c.plan.hidden && hasPostType(c) ? (() => { const [st, cls] = planStatus(c); return `<span class="cr-plan ${cls}" title="Boost plan">🎯 ${money(planTotals(c.plan).total)} · ${esc(st)}</span>`; })() : ''}</span>
        <span class="cr-v"><b class="num">${m && m.spend ? money(m.spend) : '–'}</b><span class="hint">${o && o.orders ? `${o.orders.toLocaleString('en-US')} orders${cpo ? ' · ' + money(cpo) : ''}` : 'this month'}</span></span>
      </button>`;
    }
    document.querySelectorAll('#cGrid [data-csel]').forEach((b) => b.onclick = () => selectClient(Number(b.dataset.csel)));
    $('cWrap').classList.toggle('show-detail', !!cSel && $('cWrap').classList.contains('show-detail'));
    renderClientDetail();
  }
  // The client's main Facebook Page (its picture is the client's avatar): the Page with most spend, else a Page ID typed on the client.
  function clientPageId(c) {
    const o = cOrd[c.id]; const top = o && (o.pages || []).filter((p) => p.pageId).sort((a, b) => b.spend - a.spend)[0];
    if (c.picId) cPic[c.id] = c.picId; // kept: a client object from a save does not carry it
    return top ? top.pageId : (c.pages || []).map(String).find((x) => /^\d{5,20}$/.test(x)) || c.picId || cPic[c.id] || '';
  }
  const cPic = {};
  // Owner's decision (27 Nov 2026): opening a client that is "to watch" counts as "Checked today" — few people tapped the
  // button (5 of 78). Urgent clients are not marked: those still need "I'm on it". Media buyers' opens count too.
  function autoChecked(id) {
    const x = ctMineData && (ctMineData.clients || []).find((k) => k.id === id);
    if (!x || x.level !== 'warn' || x.checked || (me && me.viewOnly)) return;
    x.checked = { by: (me && me.name) || '', at: new Date().toISOString() }; // at once, so a second tap does not send it again
    api(`/clients/${id}/checked`, { method: 'POST', body: { on: true } }).then((r) => { x.checked = r.checked; x.seen = !!r.checked; if (r.log) x.log = r.log; renderClients(); }).catch(() => { x.checked = null; });
  }
  function selectClient(id) {
    autoChecked(id);
    cSel = id; cPicked = true; cSetOpen = false; $('cWrap').classList.add('show-detail');
    document.querySelectorAll('#cGrid [data-csel]').forEach((b) => { const on = Number(b.dataset.csel) === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    renderClientDetail(true);
    if (!matchMedia('(min-width: 901px)').matches) window.scrollTo({ top: $('tab-clients').offsetTop - 70, behavior: calm ? 'auto' : 'smooth' });
  }
  // ---- client detail: numbers, today's work, AI suggestions, settings (the edit form lives here) ----
  const cAi = {}, cFormEl = document.getElementById('cForm'); // the edit form moves between the dialog and the detail panel
  const parkForm = () => { if (cFormEl.parentElement !== $('cDlg')) $('cDlg').appendChild(cFormEl); };
  const monthRange = () => { const t = (me && me.today) || iso(new Date()); return [t.slice(0, 8) + '01', t]; };
  let cSetOpen = false; // the settings form stays hidden until ⚙ is tapped
  const cWb = {}; // per client: { notes, tasks, ai, ticks, today } from /clients/:id/workbook
  const IC_TODO = { plan: '🎯', report: '📨', nogroup: '✈️', invoice: '🧾', unpaid: '⏳', missing: '🕒', quiet: '💤', high: '🔥', 'cpr-up': '📉', 'cpr-down': '📈', best: '🏆' };
  // ---- Clients page: ✨ AI advice and Spend by Page for the shown period (per the design canvas) ----
  const cdRange = () => { if (cPer === 'month') return monthRange(); const pd = cPerData[cPer]; return pd ? [pd.from, pd.to] : null; };
  const cdPerLabel = () => { const r = cdRange(); if (!r) return ''; return r[0] === r[1] ? nice(r[0]) : `${shortD(r[0])} – ${shortD(r[1])} ${r[1].slice(0, 4)}`; };
  const cdAi = {}, cdPg = {}; // AI answers / Page spend keyed by client + period + language
  const cdAiKey = (cid) => { const r = cdRange(); return r ? `${cid}|${r[0]}|${r[1]}|${aiLang}` : null; };
  // 🩺 Ad Doctor: weak ads of this client (Meta's numbers, last 7 / 14 days), why, and a first fix; then ✨ AI on how to fix.
  const cdDoc = {};
  function cdDocSection(c) {
    const st = cdDoc[c.id] || { days: 7 }, d = st.data, money2 = (n) => n == null ? '–' : money(n);
    const seg = `<div class="seg" role="group" aria-label="Days">${[7, 14].map((n) => `<button type="button" data-docdays="${n}" aria-pressed="${st.days === n}">${n} ថ្ងៃ</button>`).join('')}</div>`;
    const row = (a) => `<div class="doc-row ${a.level}">${a.thumb ? `<img class="doc-img" src="${esc(a.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="doc-img"></span>'}
      <div class="doc-main"><b>${esc(a.name || a.adId)}</b>${d.best.includes(a.adId) ? ' <span class="chip ok">⭐ ល្អបំផុត</span>' : ''}<div class="hint">${esc(a.campaign)}</div>
        <div class="doc-nums"><span>${money(a.spend)}</span><span>${a.results ? `${a.results} ${esc(a.resultType)} · ${money2(a.cpr)}` : '0 លទ្ធផល'}</span><span>CTR ${a.ctr.toFixed(2)}%</span><span>CPM ${money(a.cpm)}</span><span>Freq ${a.frequency.toFixed(1)}</span></div>
        ${(a.flags || []).map((f) => `<div class="doc-flag"><span class="chip ${f.level === 'bad' ? 'bad' : 'warn'}">${esc(f.title)}</span> <span class="hint">${esc(f.detail)}</span><div>${esc(f.fix)}</div></div>`).join('')}</div></div>`;
    let body;
    if (!d && !st.loading && !st.err) body = '<div class="hint">ពិនិត្យ ad នីមួយៗរបស់ភ្ញៀវនេះពី Meta៖ ad ណាថ្លៃ, គ្មានលទ្ធផល, audience ហត់ (frequency), CTR ទាប ឬ CPM ខ្ពស់ — ធៀបនឹង ad ល្អបំផុតរបស់ភ្ញៀវខ្លួនឯង។</div>';
    else if (st.loading) body = '<div class="ai-load"><span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span> កំពុងអានលេខពី Meta…</div>';
    else if (st.err) body = `<div class="note">${esc(st.err)}</div>`;
    else {
      const weak = d.ads.filter((a) => a.level !== 'ok'), ok = d.ads.filter((a) => a.level === 'ok'), t = d.totals;
      const ai = st.ai || null;
      body = `<div class="doc-sum">${t.ads} ads · <b class="${weak.length ? 'is-danger' : 'is-ok'}">${weak.length} មានបញ្ហា</b>${weak.length ? ` · ${money(t.weakSpend)} នៃ ${money(t.spend)} ចំណាយលើ ad ដែលមានបញ្ហា` : ' · ល្អទាំងអស់'}${d.skipped && d.skipped.length ? ` · <span class="is-warn">អាន ad account ${esc(d.skipped.join(', '))} មិនបាន</span>` : ''}</div>
        ${weak.slice(0, 8).map(row).join('')}${weak.length > 8 ? `<div class="hint">+${weak.length - 8} ទៀត</div>` : ''}
        ${ok.length ? `<details class="doc-ok"><summary class="hint">Ads ដែលដើរល្អ (${ok.length})</summary>${ok.slice(0, 12).map(row).join('')}</details>` : ''}
        ${weak.length ? `<div class="doc-ai"><div class="cd-sec-h"><h4>✨ AI៖ កែ Ad យ៉ាងម៉េច</h4><span class="spacer"></span>${aiReady === false ? '' : `<button type="button" class="sm ${ai && ai.text ? 'ghost' : 'primary'}" data-docai ${ai && ai.loading ? 'disabled' : ''}>${ai && ai.text ? '↻ ម្ដងទៀត' : 'សួរ AI'}</button>`}</div>
          ${!ai ? `<div class="hint">${aiReady === false ? 'AI មិនទាន់ដំឡើង — ម្ចាស់ app ដាក់ key ក្នុង Admin → Settings។' : 'AI មើលរូប, caption, audience និងលេខរបស់ ad ខ្សោយ ធៀបនឹង ad ល្អបំផុត ហើយប្រាប់ពីរបៀបកែ។ ប្រើ 1 AI request។'}</div>` : ai.loading ? '<div class="ai-load"><span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span> AI កំពុងមើល ads…</div>' : ai.err ? `<div class="note">${esc(ai.err)}</div>` : `<div class="ai-text">${mdLite(ai.text)}</div>${ai.cached ? '<div class="hint">ចម្លើយដែលរក្សាទុក</div>' : ''}`}</div>` : ''}`;
    }
    return `<section class="cd-sec docsec" id="cdDocSec"><div class="cd-sec-h"><h4>🩺 Ad Doctor</h4><span class="hint">${d ? `${esc(shortDay(d.from))} – ${esc(shortDay(d.to))}` : 'ពី Meta'}</span><span class="spacer"></span>${seg}<button type="button" class="sm ${d ? 'ghost' : 'primary'}" data-docgo ${st.loading ? 'disabled' : ''}>${d ? '↻' : 'ពិនិត្យ Ads'}</button></div>${body}</section>`;
  }
  // 🥊 Competitors: the PM adds Pages that sell the same thing (link, what they saw, two screenshots); AI compares them with this client.
  const cdComp = {};
  const compImg = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onerror = () => no(new Error('Could not read the picture.')); r.onload = () => { const im = new Image(); im.onerror = () => no(new Error('That file is not a picture.')); im.onload = () => {
    const go = (max, q) => { const k = Math.min(1, max / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', q); };
    let u = go(1024, 0.75); if (u.length > 440000) u = go(800, 0.6); if (u.length > 440000) u = go(640, 0.5); ok(u); }; im.src = r.result; }; r.readAsDataURL(file); });
  function cdCompSection(c) {
    const st = cdComp[c.id];
    if (!st) { cdComp[c.id] = { loading: true }; api(`/clients/${c.id}/competitors`).then((d) => { cdComp[c.id] = { data: d }; renderClientDetail(); }).catch((e) => { cdComp[c.id] = { err: e.message }; renderClientDetail(); }); }
    const head = (acts) => `<div class="cd-sec-h"><h4>🥊 គូប្រកួត</h4><span class="hint">ផេកដែលលក់ដូចភ្ញៀវនេះ</span><span class="spacer"></span>${acts || ''}</div>`;
    if (!st || st.loading) return `<section class="cd-sec compsec">${head()}<div class="hint">Loading…</div></section>`;
    if (st.err && !st.data) return `<section class="cd-sec compsec">${head()}<div class="note">${esc(st.err)}</div></section>`;
    const d = st.data, ai = st.ai || {};
    const pics = (arr, who) => `<div class="cmp-pics">${(arr || []).map((u, i) => `<span class="cmp-pic"><img src="${esc(u)}" alt=""><button type="button" class="ghost sm" data-cmpimgdel="${who}|${i}" aria-label="Remove picture">✕</button></span>`).join('')}${(arr || []).length < 2 ? `<label class="sm ghost btn cmp-add">+ រូប (screenshot)<input type="file" accept="image/*" hidden data-cmpimg="${who}"></label>` : ''}</div>`;
    const card = (x, i) => `<div class="cmp-card"><div class="cmp-row"><input type="text" maxlength="80" placeholder="ឈ្មោះផេក" value="${esc(x.name)}" data-cmpf="${i}|name"><button type="button" class="ghost sm danger-t" data-cmpdel="${i}" aria-label="Remove">✕</button></div>
      <input type="url" maxlength="300" placeholder="https://facebook.com/…" value="${esc(x.link)}" data-cmpf="${i}|link">
      <textarea rows="3" maxlength="1500" placeholder="តម្លៃ, ការផ្ដល់ជូន (promotion), ដឹកជញ្ជូន, Live ម៉ោងណា, រូប/វីដេអូបែបណា, comment ច្រើនឬតិច…" data-cmpf="${i}|note">${esc(x.note)}</textarea>${pics(x.images, i)}</div>`;
    const acts = `${d.list.length < 5 ? '<button type="button" class="sm ghost" data-cmpadd>+ បន្ថែមគូប្រកួត</button>' : ''}<button type="button" class="sm" data-cmpsave ${st.dirty && !st.saving ? '' : 'disabled'}>${st.saving ? 'Saving…' : st.dirty ? 'Save' : 'Saved'}</button>`;
    const an = d.analysis;
    return `<section class="cd-sec compsec" id="cdCompSec">${head(acts)}
      <div class="cmp-card ours"><b>ផេកយើង · ${esc(c.name)}</b><textarea rows="2" maxlength="1500" placeholder="អ្វីដែលអ្នកចង់ប្រៀបធៀបបន្ថែម (ស្រេចចិត្ត) — AI យកព័ត៌មានផេក និងលេខចំណាយ/Order 30 ថ្ងៃ ដោយខ្លួនឯង" data-cmpf="ours|note">${esc(d.ours.note)}</textarea>${pics(d.ours.images, 'ours')}</div>
      ${d.list.length ? d.list.map(card).join('') : '<div class="hint">មិនទាន់មានគូប្រកួត។ ចុច <b>+ បន្ថែមគូប្រកួត</b> ហើយដាក់ link ផេក, អ្វីដែលអ្នកឃើញ (តម្លៃ, promotion…) និង screenshot ad ឬ post របស់គេ។</div>'}
      ${st.err ? `<div class="note">${esc(st.err)}</div>` : ''}
      ${d.list.length ? `<div class="doc-ai"><div class="cd-sec-h"><h4>✨ AI៖ ចំណុចខ្លាំង/ខ្សោយ និងអ្វីដែលផេកយើងគួរធ្វើ</h4><span class="spacer"></span>${aiReady === false ? '' : `<button type="button" class="sm ${an ? 'ghost' : 'primary'}" data-cmpai ${ai.loading ? 'disabled' : ''}>${an ? '↻ វិភាគម្ដងទៀត' : 'វិភាគ'}</button>`}</div>
        ${ai.loading ? '<div class="ai-load"><span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span> AI កំពុងប្រៀបធៀប…</div>' : ai.err ? `<div class="note">${esc(ai.err)}</div>` : an ? `<div class="ai-text">${mdLite(an.text)}</div><div class="hint">${esc(ago(an.at))}${an.by ? ' · ' + esc(an.by) : ''} · ${an.competitors} គូប្រកួត</div>` : '<div class="hint">ប្រើ 1 AI request។ AI ប្រើតែអ្វីដែលអ្នកដាក់ (notes + screenshots) និងលេខពិតរបស់ភ្ញៀវ — មិនបង្កើតលេខដោយខ្លួនឯងទេ។</div>'}</div>` : ''}</section>`;
  }
  async function cdCompSave(cid) {
    const st = cdComp[cid]; if (!st || !st.data) return false; st.saving = true; st.err = ''; renderClientDetail();
    try { st.data = { ...(await api(`/clients/${cid}/competitors`, { method: 'PUT', body: { list: st.data.list, ours: st.data.ours } })) }; st.dirty = false; return true; }
    catch (e) { st.err = e.message; return false; } finally { st.saving = false; renderClientDetail(); }
  }
  async function cdCompAi(cid) {
    const st = cdComp[cid]; if (!st) return;
    if (st.dirty && !(await cdCompSave(cid))) return;
    st.ai = { loading: true }; renderClientDetail();
    try { const r = await api(`/clients/${cid}/competitors/ai`, { method: 'POST', body: { lang: aiLang } }); st.data.analysis = r.analysis; st.ai = {}; } catch (e) { st.ai = { err: e.message }; }
    renderClientDetail();
  }
  function cdCompWire(box, c) {
    const st = cdComp[c.id]; if (!st || !st.data) return; const d = st.data;
    const mark = () => { st.dirty = true; const b = box.querySelector('[data-cmpsave]'); if (b) { b.disabled = false; b.textContent = 'Save'; } };
    box.querySelectorAll('[data-cmpf]').forEach((el) => el.oninput = () => { const [i, f] = el.dataset.cmpf.split('|'); if (i === 'ours') d.ours[f] = el.value; else d.list[Number(i)][f] = el.value; mark(); });
    box.querySelectorAll('[data-cmpadd]').forEach((b) => b.onclick = () => { d.list.push({ name: '', link: '', note: '', images: [] }); st.dirty = true; renderClientDetail(); });
    box.querySelectorAll('[data-cmpdel]').forEach((b) => b.onclick = () => { if (!confirm('Remove this competitor?')) return; d.list.splice(Number(b.dataset.cmpdel), 1); st.dirty = true; renderClientDetail(); });
    box.querySelectorAll('[data-cmpimgdel]').forEach((b) => b.onclick = () => { const [w, i] = b.dataset.cmpimgdel.split('|'); (w === 'ours' ? d.ours : d.list[Number(w)]).images.splice(Number(i), 1); st.dirty = true; renderClientDetail(); });
    box.querySelectorAll('[data-cmpimg]').forEach((inp) => inp.onchange = async () => { const f = inp.files[0]; if (!f) return; const w = inp.dataset.cmpimg, t = w === 'ours' ? d.ours : d.list[Number(w)];
      try { (t.images = t.images || []).push(await compImg(f)); st.dirty = true; renderClientDetail(); } catch (e) { toast(e.message); } });
    box.querySelectorAll('[data-cmpsave]').forEach((b) => b.onclick = async () => { if (await cdCompSave(c.id)) successBadge('Competitors saved'); });
    box.querySelectorAll('[data-cmpai]').forEach((b) => b.onclick = () => cdCompAi(c.id));
  }
  async function cdRunDoc(cid, fresh) {
    const st = cdDoc[cid] = { days: (cdDoc[cid] || {}).days || 7, loading: true }; renderClientDetail();
    try { st.data = await api(`/clients/${cid}/ad-doctor?days=${st.days}${fresh ? '&fresh=1' : ''}`); } catch (e) { st.err = e.message; }
    st.loading = false; renderClientDetail();
  }
  async function cdRunDocAi(cid) {
    const st = cdDoc[cid]; if (!st || !st.data) return; const fresh = !!(st.ai && st.ai.text);
    st.ai = { loading: true }; renderClientDetail();
    try { const r = await api(`/clients/${cid}/ad-doctor/ai`, { method: 'POST', body: { days: st.days, lang: aiLang, fresh } }); st.ai = { text: r.text, cached: r.cached }; } catch (e) { st.ai = { err: e.message }; }
    renderClientDetail();
  }
  // ✨ AI tab (redesign 27 Nov): one bar — AI status, one language switch, five parts — and only the picked part below.
  let cAiTab = (() => { try { return localStorage.getItem('cAiTab') || 'advice'; } catch (_) { return 'advice'; } })();
  let aiStat = null, aiStatAt = 0;
  const loadAiStat = (force) => { if (!force && Date.now() - aiStatAt < 60e3) return; aiStatAt = Date.now(); api('/ai/status').then((x) => { const was = !!(aiStat && aiStat.noCredit), first = !aiStat; aiStat = x; aiReady = !!x.hasKey; if ((cTab === 'ai' && $('cdAiBar')) || (cSel && (first || was !== !!x.noCredit) && x.noCredit !== was)) renderClientDetail(); }).catch(() => {}); };
  // No Anthropic credit (owner's decision, 27 Nov 2026): the AI parts that cannot work are hidden until credit is back.
  const aiOff = () => !!(aiStat && aiStat.noCredit);
  const cdProf = {};
  const PF = [
    ['sells', 'ផេកលក់អ្វី', 'input', 'ឧ. អាវឈុតនារី ក្រណាត់ត្រជាក់', 300],
    ['price', 'តម្លៃ', 'input', 'ឧ. $8 / ឈុត · 2 ឈុត $15', 200],
    ['points', 'ចំណុចពិសេសរបស់ផេក', 'textarea', 'ហេតុអ្វីភ្ញៀវទិញពីយើង៖ គុណភាព, ដឹកលឿន, សាកមុនបង់, ប្ដូរបាន, ម៉ូដែលពិត…', 1500],
    ['audience', 'អ្នកទិញភាគច្រើន', 'input', 'ឧ. នារី 22–40 ឆ្នាំ ភ្នំពេញ និងខេត្ត, បុគ្គលិកការិយាល័យ', 600],
    ['offer', 'Promotion · ដឹកជញ្ជូន · Live', 'textarea', 'ឧ. ដឹកឥតគិតថ្លៃពី 2 ឈុត · Live រាល់យប់ 19:00 · ប្ដូរទំហំបាន 7 ថ្ងៃ', 800],
    ['avoid', 'កុំនិយាយ / កុំធ្វើ', 'input', 'ឧ. កុំចុះតម្លៃ · កុំប្រៀបធៀបឈ្មោះផេកផ្សេង', 600],
    ['notes', 'ប្រវត្តិ និងកំណត់ចំណាំផ្សេងៗ', 'textarea', 'ម្ចាស់ផេកចូលចិត្តអ្វី, budget ដែលព្រមព្រៀង, អ្វីដែលធ្លាប់ដើរ/មិនដើរ…', 2000],
  ];
  const profFilled = (d) => !!d && PF.some(([k]) => d[k]);
  function ensureProf(c) {
    if (cdProf[c.id]) return cdProf[c.id];
    cdProf[c.id] = { loading: true };
    api(`/clients/${c.id}/profile`).then((d) => { cdProf[c.id] = { data: d }; }).catch((e) => { cdProf[c.id] = { err: e.message }; }).finally(() => { if (cSel === c.id && cTab === 'ai') renderClientDetail(); });
    return cdProf[c.id];
  }
  function cdProfSection(c) {
    const st = ensureProf(c);
    const head = (acts) => `<div class="cd-sec-h"><h4>📄 ព័ត៌មានផេក</h4><span class="hint">AI ប្រើព័ត៌មាននេះក្នុងដំបូន្មាន, ផែនការថ្ងៃ, Ad Doctor, គូប្រកួត និងយុទ្ធសាស្ត្រសប្តាហ៍</span><span class="spacer"></span>${acts || ''}</div>`;
    if (st.loading) return `<section class="cd-sec pfsec">${head()}<div class="sk"></div></section>`;
    if (st.err && !st.data) return `<section class="cd-sec pfsec">${head()}<div class="note">${esc(st.err)}</div></section>`;
    const d = st.data;
    const fld = ([k, label, kind, ph, max]) => `<label class="pf-f${kind === 'textarea' ? ' wide' : ''}"><span>${label}</span>${kind === 'textarea' ? `<textarea rows="3" maxlength="${max}" placeholder="${esc(ph)}" data-pff="${k}">${esc(d[k] || '')}</textarea>` : `<input type="text" maxlength="${max}" placeholder="${esc(ph)}" value="${esc(d[k] || '')}" data-pff="${k}">`}</label>`;
    const acts = `<button type="button" class="sm primary" data-pfsave ${st.dirty && !st.saving ? '' : 'disabled'}>${st.saving ? 'Saving…' : st.dirty ? 'រក្សាទុក' : 'រក្សាទុករួច'}</button>`;
    return `<section class="cd-sec pfsec" id="cdPfSec">${head(acts)}
      ${profFilled(d) ? '' : '<div class="pf-tip">សរសេរម្ដងគត់ — AI នឹងសរសេរ hook, caption និងដំបូន្មានសម្រាប់ផេកនេះពិតៗ ជំនួសការទាយ។ មិនចាំបាច់បំពេញគ្រប់ប្រអប់ទេ។</div>'}
      <div class="pf-grid">${PF.map(fld).join('')}</div>
      ${st.err ? `<div class="note">${esc(st.err)}</div>` : ''}
      <div class="hint">${d.at ? `កែចុងក្រោយ ${esc(ago(d.at))}${d.by ? ' · ' + esc(d.by) : ''}` : 'មិនទាន់មាន'} · ក្រុមរបស់អ្នកឃើញ និងកែបាន</div></section>`;
  }
  async function cdProfSave(cid) {
    const st = cdProf[cid]; if (!st || !st.data) return false; st.saving = true; st.err = ''; renderClientDetail();
    try { st.data = await api(`/clients/${cid}/profile`, { method: 'PUT', body: st.data }); st.dirty = false; return true; }
    catch (e) { st.err = e.message; return false; } finally { st.saving = false; renderClientDetail(); }
  }
  function cdProfWire(box, c) {
    const st = cdProf[c.id]; if (!st || !st.data) return;
    box.querySelectorAll('[data-pff]').forEach((el) => el.oninput = () => { st.data[el.dataset.pff] = el.value; if (!st.dirty) { st.dirty = true; const b = box.querySelector('[data-pfsave]'); if (b) { b.disabled = false; b.textContent = 'រក្សាទុក'; } } });
    box.querySelectorAll('[data-pfsave]').forEach((b) => b.onclick = async () => { if (await cdProfSave(c.id)) successBadge('Page profile saved — AI uses it from now on'); });
  }
  function cdAiPane(c) {
    if (me && me.aiOn === false) return '<section class="cd-sec"><div class="hint">AI is switched off in Settings.</div></section>';
    loadAiStat(); wkLang = aiLang; const pf = ensureProf(c), pfOk = pf.data ? profFilled(pf.data) : true;
    const doc = cdDoc[c.id] && cdDoc[c.id].data, weak = doc ? doc.ads.filter((a) => a.level !== 'ok').length : 0;
    const comp = cdComp[c.id] && cdComp[c.id].data, nComp = comp ? comp.list.length : 0;
    // Owner, 3 Dec 2026: two AI buttons. ✨ ដំបូន្មាន holds the advice for the period (with Ask), the 7-day weekly
    // strategy (Monday switch inside) and the comparison with competitors; Ad Doctor stays on its own. Page profile is gone.
    const ADV = ['advice', 'week', 'comp'];
    if (!['advice', 'week', 'comp', 'ads'].includes(cAiTab)) cAiTab = 'advice';
    const TABS = [
      ['advice', '✨', 'ដំបូន្មាន', 'Advice', ''],
      ['ads', '🩺', 'Ad Doctor', 'ad ខ្សោយ', weak ? `<span class="aib-n bad">${weak}</span>` : ''],
    ];
    if (aiOff()) { TABS.splice(0, 1); if (ADV.includes(cAiTab)) cAiTab = 'ads'; } // need AI to work at all

    const used = aiStat && aiStat.used != null ? aiStat.used : null, lim = (aiStat && aiStat.limit) || 60;
    const chip = aiReady === false ? '<span class="aib-chip off">AI មិនទាន់ដំឡើង</span>' : aiStat && aiStat.noCredit ? '<span class="aib-chip bad">AI អស់ credit</span>' : used != null ? `<span class="aib-chip${used >= lim ? ' bad' : used >= lim * 0.8 ? ' warn' : ''}" title="AI requests you used today">AI ${used} / ${lim} ថ្ងៃនេះ</span>` : '';
    const lang = `<div class="seg ai-lang" role="group" aria-label="ភាសា AI"><button type="button" data-ailangall="km" aria-pressed="${aiLang === 'km'}">ខ្មែរ</button><button type="button" data-ailangall="en" aria-pressed="${aiLang === 'en'}">English</button></div>`;
    const warn = aiStat && aiStat.noCredit ? `<div class="aib-warn" role="alert"><b>AI អស់ credit</b><span>ដំបូន្មាន AI, ផែនការពេលព្រឹក និងយុទ្ធសាស្ត្រសប្តាហ៍ ត្រូវបានលាក់ សិន។ ${me && me.isOwner ? 'បន្ថែម credit នៅ console.anthropic.com → Plans &amp; Billing ហើយវាត្រឡប់មកវិញដោយខ្លួនឯង ក្រោយផែនការពេលព្រឹកលើកក្រោយ។' : 'ប្រាប់ម្ចាស់ app ឱ្យបន្ថែម credit។'} Ad Doctor (ពិនិត្យដោយច្បាប់) គូប្រកួត និងព័ត៌មានផេក នៅប្រើបាន។</span></div>` : '';
    const nudge = '';
    const sub = ADV.includes(cAiTab) ? `<div class="seg aib-sub" role="group" aria-label="ដំបូន្មាន">${[['advice', 'ថ្ងៃដែលជ្រើស'], ['week', '7 ថ្ងៃ · Weekly'], ['comp', `ប្រៀបធៀបគូប្រកួត${nComp ? ' (' + nComp + ')' : ''}`]].map(([k, t]) => `<button type="button" data-aitab="${k}" aria-pressed="${cAiTab === k}">${t}</button>`).join('')}</div>` : '';
    const part = sub + { advice: () => cdAiSection(c), ads: () => cdDocSection(c), comp: () => cdCompSection(c), week: () => cdWeeklySection(c) }[cAiTab]();
    return `<section class="aib" id="cdAiBar"><div class="aib-h"><div class="aib-t"><b>AI របស់ ${esc(c.name)}</b><span class="hint">ផ្អែកលើលេខពិតក្នុង Boost Desk${pfOk && pf.data ? ' + ព័ត៌មានផេក' : ''}</span></div><span class="spacer"></span>${chip}${lang}</div>
      ${warn}
      <div class="aib-tabs" role="group" aria-label="AI parts">${TABS.map(([k, ic, km, en, badge]) => `<button type="button" data-aitab="${k}" aria-pressed="${k === 'advice' ? ADV.includes(cAiTab) : cAiTab === k}"><span aria-hidden="true">${ic}</span><span class="aib-km">${km}</span><small>${en}</small>${badge}</button>`).join('')}</div>
      ${nudge}</section>
      <div class="aib-part">${part}</div>`;
  }
  function wireAiPane(box, c) {
    box.querySelectorAll('[data-aitab]').forEach((b) => b.onclick = () => { cAiTab = b.dataset.aitab; try { localStorage.setItem('cAiTab', cAiTab); } catch (_) {} renderClientDetail(); });
    box.querySelectorAll('[data-ailangall]').forEach((b) => b.onclick = (ev) => { ev.stopPropagation(); const had = !!cdAi[cdAiKey(c.id)]; aiLang = wkLang = b.dataset.ailangall; try { localStorage.setItem('aiLang', aiLang); localStorage.setItem('wkLang', wkLang); } catch (_) {} if (cAiTab === 'advice' && had && !cdAi[cdAiKey(c.id)]) cdRunAi(c.id); else renderClientDetail(); });
    cdProfWire(box, c);
  }
  function cdAiSection(c) {
    if (me && me.aiOn === false) return ''; // Settings → AI advice off
    const k = cdAiKey(c.id), st = k ? cdAi[k] : null;
    const body = !st ? `<div class="hint">${aiReady === false ? (me && me.isOwner ? 'Add a Gemini or Claude key in <b>Admin → Settings → AI advice</b> to get advice here.' : 'AI advice is not set up yet — ask the app owner.') : 'What to change for this client, from its spend, lives, posts and orders in this period.'}</div>`
      : st.loading ? '<div class="ai-load"><span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span> Reading this client\'s numbers…</div>'
      : st.err ? `<div class="note">${esc(st.err)}</div>` : `<div class="ai-text">${mdLite(st.text)}</div>`;
    return `<section class="cd-sec aisec" id="cdAiSec"><div class="cd-sec-h"><h4>✨ ដំបូន្មាន AI</h4><span class="hint">${esc(cdPerLabel())}${st && st.cached ? ' · saved answer' : ''}</span><span class="spacer"></span><button type="button" class="${st ? 'ghost ' : 'primary '}sm" id="cdAiGo" ${st && st.loading ? 'disabled' : ''}>${st ? '↻ New answer' : '✨ Get advice'}</button></div>${body}
      ${aiReady !== false && !(st && st.loading) ? `<form class="ai-ask" id="cdAiAsk"><input type="text" maxlength="300" placeholder="Ask about this client… e.g. Which live time works best?" aria-label="Ask about this client"><button type="submit" class="sm">Ask</button></form>` : ''}</section>`;
  }
  // 📅 Weekly strategy: for clients the PM picks; a draft for the team in Khmer and English; the PM may send it to the client.
  const wkDay = (iso) => { try { return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); } catch (_) { return iso; } };
  const cdWk = {}; let wkLang = (() => { try { return localStorage.getItem('wkLang') || 'km'; } catch (_) { return 'km'; } })();
  // The client's status on top of the client page: why it is green / amber / red, who looked today, and a short history.
  let cdStLoading = false;
  // "ដោះស្រាយរួច" (owner, 30 Nov): one line of what was done; the client goes back to normal until it gets worse or a new problem comes.
  async function resolveClient(id, name) {
    const t = prompt(`${name}: បានធ្វើអ្វីខ្លះ? (មួយបន្ទាត់)\nឧ. ផ្អាក Boost ហើយ · ភ្ញៀវយល់ព្រមបន្ថែម $30 · ផ្ញើ report រួច`, '');
    if (t === null) return false;
    try { await api(`/clients/${id}/resolved`, { method: 'POST', body: { on: true, note: t } }); ctMineData = await api('/clients-status'); ctMineAt = Date.now(); renderClients(); if (cSel === id) renderClientDetail(); try { paintCtMine(); } catch (_) {} successBadge(`${name}: ដោះស្រាយរួច — ត្រឡប់ទៅធម្មតា`); return true; }
    catch (e) { toast(e.message); return false; }
  }
  function cdStatusSection(c) {
    if (c.archived) return '';
    if ((!ctMineData || Date.now() - ctMineAt > 120e3) && !cdStLoading) { cdStLoading = true; api('/clients-status').then((d) => { ctMineData = d; ctMineAt = Date.now(); }).catch(() => {}).finally(() => { cdStLoading = false; const sec = $('cdStSec'); if (sec && ctMineData) { sec.outerHTML = cdStatusSection(c) || '<span id="cdStSec" hidden></span>'; wireCdStatus(c); } else if (sec) sec.remove(); }); }
    const x = ctMineData && (ctMineData.clients || []).find((k) => k.id === c.id);
    if (!x) return ctMineData ? '' : '<section class="cd-st" id="cdStSec"><div class="sk"></div></section>';
    if (x.level === 'idle') return `<section class="cd-st idle" id="cdStSec" aria-label="Client status"><div class="cd-st-h"><h4>Status today</h4><span class="pill mute">Not boosting now</span><span class="hint">${ctAgo(x.lastBoost, ctMineData.today)}${x.follow ? ` · <b>${esc(x.follow.text)}</b>${x.follow.detail ? ' — ' + esc(x.follow.detail) : ''}` : ' · nothing to follow up'}. No alerts are sent while the client is not boosting.</span></div></section>`;
    const pill = x.level === 'bad' ? '<span class="pill bad"><i></i>Urgent</span>' : ctSeen(x) ? '<span class="pill mute">Checked ✓</span>' : x.level === 'warn' ? '<span class="pill warn"><i></i>Watch</span>' : '<span class="pill ok"><i></i>Fine</span>';
    const go = { accounts: ['accounts', 'Open Ad accounts'], plan: ['', 'See the Boost plan below'] };
    const why = x.reasons.map((r) => `<div class="cd-st-why ${r.level}"><span class="ct-dot" aria-hidden="true"></span><div><b>${esc(r.text)}</b>${r.detail ? `<span class="hint">${esc(r.detail)}</span>` : ''}</div>${go[r.action] && go[r.action][0] ? `<button type="button" class="linkbtn" data-cdstgo="${go[r.action][0]}">${go[r.action][1]}</button>` : /^report/.test(r.kind || '') ? '<button type="button" class="sm" data-cdstsend>Send</button>' : ''}</div>`).join('');
    const LOG = { resolved: (l) => `${esc(l.by)} ដោះស្រាយរួច${l.text ? ' — ' + esc(l.text) : ''}`, reopened: (l) => `${esc(l.by)} បើកបញ្ហាវិញ`, checked: (l) => `${esc(l.by)} checked this client`, onIt: (l) => `${esc(l.by)} took the problem`, alert: (l) => `Alert sent on Telegram${l.text ? ' — ' + esc(l.text) : ''}`, solved: () => 'Problem solved', escalated: () => 'Nobody took it in 30 minutes — sent to the leaders' };
    const when = (at) => { try { const d = new Date(at); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Phnom_Penh' }) + ' · ' + ctTime(at); } catch (_) { return ''; } };
    const log = (x.log || []).filter((l) => LOG[l.kind]);
    return `<section class="cd-st ${ctSeen(x) ? 'seen' : x.level}" id="cdStSec" aria-label="Client status"><div class="cd-st-h"><h4>Status today</h4>${pill}<span class="hint">${x.reasons.length ? '' : 'Nothing needs attention. '}${x.onIt ? `<span class="is-ok">${esc(x.onIt.by)} is on it since ${ctTime(x.onIt.at)}</span>` : x.level === 'bad' ? '<span class="is-danger">Nobody is on it yet</span>' : ''}${x.checked ? `${x.onIt || x.level === 'bad' ? ' · ' : ''}Checked by ${esc(x.checked.by)} at ${ctTime(x.checked.at)}` : `${x.onIt || x.level === 'bad' ? ' · ' : ''}Not checked yet today`}</span><span class="spacer"></span>
        ${x.level === 'bad' ? `<button type="button" class="sm${x.onIt ? '' : ' primary'}" id="cdStOn" aria-pressed="${!!x.onIt}">${x.onIt ? 'On it ✓' : 'I’m on it'}</button><button type="button" class="sm ok" id="cdStRes">✓ ដោះស្រាយរួច</button>` : ''}<button type="button" class="sm" id="cdStChk" aria-pressed="${!!x.checked}">${x.checked ? 'Checked ✓' : 'Checked today'}</button></div>
      ${x.resolved ? `<div class="cd-st-res"><span>✓ <b>${esc(x.resolved.by)}</b> ដោះស្រាយរួច ${ctTime(x.resolved.at)}${x.resolved.note ? ' — ' + esc(x.resolved.note) : ''}</span>${(x.handled || []).length ? `<span class="hint">${x.handled.map((r) => esc(r.text)).join(' · ')} — លោតជា urgent វិញ បើកាន់តែធ្ងន់ ឬមានបញ្ហាថ្មី</span>` : ''}<button type="button" class="linkbtn" id="cdStReopen">បើកវិញ</button></div>` : ''}
      ${why}${log.length ? `<details class="cd-st-log"><summary>History (${log.length})</summary>${log.map((l) => `<div class="cd-st-l"><span class="hint num">${when(l.at)}</span><span>${LOG[l.kind](l)}</span></div>`).join('')}</details>` : ''}</section>`;
  }
  function wireCdStatus(c) {
    const x = ctMineData && (ctMineData.clients || []).find((k) => k.id === c.id); if (!x || !$('cdStSec')) return;
    const post = async (what, on) => { try { const r = await api(`/clients/${c.id}/${what}`, { method: 'POST', body: { on } }); x.checked = r.checked; x.onIt = r.onIt; x.seen = x.level === 'warn' && !!r.checked; if (r.log) x.log = r.log; renderClients(); const sec = $('cdStSec'); if (sec) { sec.outerHTML = cdStatusSection(c); wireCdStatus(c); } if ($('ctMine') && !$('ctMine').hidden) paintCtMine(); } catch (e) { toast(e.message); } };
    const k = $('cdStChk'); if (k) k.onclick = () => post('checked', k.getAttribute('aria-pressed') !== 'true');
    const o = $('cdStOn'); if (o) o.onclick = () => post('on-it', o.getAttribute('aria-pressed') !== 'true');
    const rs = $('cdStRes'); if (rs) rs.onclick = () => resolveClient(c.id, c.name);
    const ro = $('cdStReopen'); if (ro) ro.onclick = async () => { try { await api(`/clients/${c.id}/resolved`, { method: 'POST', body: { on: false } }); ctMineData = null; renderClients(); renderClientDetail(); } catch (e) { toast(e.message); } };
    document.querySelectorAll('#cdStSec [data-cdstgo]').forEach((b) => b.onclick = () => { location.hash = b.dataset.cdstgo; showTab(b.dataset.cdstgo); });
    document.querySelectorAll('#cdStSec [data-cdstsend]').forEach((b) => b.onclick = () => { const k = $('cdSendBtn'); if (k && !k.disabled) k.click(); });
  }
  function cdWeeklySection(c) {
    if (me && me.aiOn === false) return '';
    const st = cdWk[c.id];
    if (!st) { cdWk[c.id] = { loading: true }; api(`/clients/${c.id}/strategy`).then((d) => { cdWk[c.id] = { d }; }).catch((e) => { cdWk[c.id] = { err: e.message }; }).finally(() => { const sec = $('cdWkSec'); if (sec) { sec.outerHTML = cdWeeklySection(c); wireWeekly(c); } }); }
    const cur = cdWk[c.id], d = cur.d, w = d && d.weekly, pm = d && d.canSend;
    const txt = w ? (wkLang === 'en' ? w.en : w.km) || w.km : '';
    const body = cur.loading ? '<div class="sk"></div>' : cur.err ? `<div class="note">${esc(cur.err)}</div>`
      : cur.busy ? '<div class="ai-load"><span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span> Reading last week\'s numbers…</div>'
      : !w ? `<div class="hint">${aiReady === false ? 'AI is not set up yet — the app owner adds a key in Admin → Settings.' : d.on ? 'Switched on. The first strategy is written on Monday at 7:00 — or write one now.' : 'A short plan from last week\'s spend and orders: what worked, what to change and three actions. For the team first; you decide whether the client gets it.'}</div>`
      : cur.edit ? `<textarea id="wkEdit" rows="12" aria-label="Weekly strategy text">${esc(txt)}</textarea><div class="st-end"><button type="button" class="ghost sm" id="wkEditX">Cancel</button><button type="button" class="primary sm" id="wkEditOk">Save</button></div>`
      : `<div class="ai-text">${mdLite(wkLang === 'en' ? txt : txt.replace(/^##\s*Last week\s*$/mi, '## សប្ដាហ៍មុន').replace(/^##\s*What worked\s*$/mi, '## អ្វីដែលដំណើរការល្អ').replace(/^##\s*What to change\s*$/mi, '## អ្វីដែលគួរប្ដូរ').replace(/^##\s*This week\s*$/mi, '## សប្ដាហ៍នេះ'))}</div>
         <div class="wk-meta hint">${esc(wkDay(w.from))} – ${esc(wkDay(w.to))}${w.edited ? ' · edited' : ''} · ${w.sent ? `<span class="is-ok">sent to the client ${esc(new Date(w.sent.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))} by ${esc(w.sent.by)}</span>` : 'draft — only your team sees it'}${w.tasksAt ? ' · actions added to Clients Task' : ''}</div>`;
    const acts = !w || cur.edit || cur.busy || w.empty || !pm ? '' : `<div class="wk-acts"><button type="button" class="sm" id="wkEditBtn">Edit</button><button type="button" class="sm" id="wkTasks" ${w.tasksAt ? 'disabled' : ''}>Add the 3 actions to Clients Task</button><span class="spacer"></span><button type="button" class="sm primary" id="wkSend">Send to the client…</button></div>`;
    return `<section class="cd-sec aisec" id="cdWkSec"><div class="cd-sec-h"><h4>📅 Weekly strategy</h4>${d && pm ? `<label class="switch" title="Write one every Monday for this client"><input type="checkbox" id="wkOn" aria-label="Write a weekly strategy every Monday" ${d.on ? 'checked' : ''}><i></i><b class="wk-lbl">Every Monday</b></label>` : d && d.on ? '<span class="pill ok">Every Monday</span>' : ''}<span class="spacer"></span>${d && pm && !cur.busy && !cur.edit ? `<button type="button" class="${w ? 'ghost ' : ''}sm" id="wkRun">${w ? '↻ Write again' : '✨ Write now'}</button>` : ''}</div>${body}${acts}</section>`;
  }
  function wireWeekly(c) {
    const st = cdWk[c.id]; if (!st || !st.d) return;
    const redraw = () => { const sec = $('cdWkSec'); if (sec) { sec.outerHTML = cdWeeklySection(c); wireWeekly(c); } };
    const call = async (path, opts, after) => { try { const r = await api(`/clients/${c.id}/strategy${path}`, opts); if ('on' in r) st.d.on = r.on; if ('weekly' in r) st.d.weekly = r.weekly; if (after) after(r); } catch (e) { toast(e.message); } st.busy = false; redraw(); };
    document.querySelectorAll('#cdWkSec [data-wklang]').forEach((b) => b.onclick = () => { wkLang = b.dataset.wklang; try { localStorage.setItem('wkLang', wkLang); } catch (_) {} redraw(); });
    const on = $('wkOn'); if (on) on.onchange = () => call('', { method: 'PUT', body: { on: on.checked } }, (r) => successBadge(r.on ? 'A weekly strategy every Monday for this client' : 'Weekly strategy off for this client'));
    const run = $('wkRun'); if (run) run.onclick = () => { if (aiReady === false) return toast('AI is not set up yet — the app owner adds a key in Admin → Settings.'); st.busy = true; redraw(); call('/run', { method: 'POST', body: { force: !!st.d.weekly } }); };
    const eb = $('wkEditBtn'); if (eb) eb.onclick = () => { st.edit = true; redraw(); };
    const ex = $('wkEditX'); if (ex) ex.onclick = () => { st.edit = false; redraw(); };
    const eo = $('wkEditOk'); if (eo) eo.onclick = () => { const text = $('wkEdit').value; st.edit = false; call('', { method: 'PUT', body: { lang: wkLang, text } }, () => successBadge('Saved')); };
    const tk = $('wkTasks'); if (tk) tk.onclick = () => call('/tasks', { method: 'POST', body: { lang: wkLang } }, (r) => successBadge(r.added ? `${r.added} action${r.added === 1 ? '' : 's'} added to Clients Task` : 'Those actions are already in Clients Task'));
    const sd = $('wkSend'); if (sd) sd.onclick = () => openWeeklySend(c, st, redraw);
  }
  function openWeeklySend(c, st, redraw) {
    let dlg = $('wkDlg'); if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'wkDlg'; dlg.className = 'ho-dlg'; document.body.appendChild(dlg); dlg.addEventListener('click', (ev) => { if (ev.target === dlg || ev.target.closest('[data-wkclose]')) dlg.close(); }); }
    const w = st.d.weekly;
    dlg.innerHTML = `<div class="ho-dw"><div class="ho-dh"><h2>Send this strategy to ${esc(c.name)}?</h2><button type="button" class="ghost sm" data-wkclose aria-label="Close">✕</button></div>
      <p class="hint">It goes to the client's Telegram group${c.telegram_title ? ` <b>${esc(c.telegram_title)}</b>` : ''} exactly as shown in Boost Desk. Read it first — the client will act on these numbers.${w.sent ? ` It was already sent on ${esc(new Date(w.sent.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}.` : ''}</p>
      <label class="fld">Language<select id="wkSendLang"><option value="km" ${wkLang === 'km' ? 'selected' : ''}>ខ្មែរ</option><option value="en" ${wkLang === 'en' ? 'selected' : ''}>English</option><option value="both">ខ្មែរ + English</option></select></label>
      ${(w.editedLangs || []).length === 1 ? `<div class="note" id="wkOneLang" hidden>You edited only the ${w.editedLangs[0] === 'en' ? 'English' : 'Khmer'} text. The ${w.editedLangs[0] === 'en' ? 'Khmer' : 'English'} text is still the AI's — check that both say the same before sending both.</div>` : ''}
      <div class="st-end"><button type="button" class="ghost" data-wkclose>Cancel</button><button type="button" class="primary" id="wkSendGo">Send to the client</button></div></div>`;
    dlg.showModal();
    const one = $('wkOneLang'), sl = $('wkSendLang'); if (one) { const up = () => { one.hidden = sl.value !== 'both'; }; sl.onchange = up; up(); }
    $('wkSendGo').onclick = async () => { const b = $('wkSendGo'); b.disabled = true; b.textContent = 'Sending…';
      try { const r = await api(`/clients/${c.id}/strategy/send`, { method: 'POST', body: { lang: $('wkSendLang').value } }); st.d.weekly = r.weekly; dlg.close(); successBadge(`Sent to ${c.name}`); redraw(); } catch (e) { toast(e.message); b.disabled = false; b.textContent = 'Send to the client'; } };
  }
  async function cdRunAi(cid, { fresh = false, question = '' } = {}) {
    const r = cdRange(); if (!r) return; const k = cdAiKey(cid);
    if (aiReady === false) return toast(me && me.isOwner ? 'Add a Claude or Gemini key in Admin → Settings → AI advice first.' : 'AI advice is not set up yet — ask the app owner.');
    cdAi[k] = { loading: true }; renderClientDetail();
    try { const x = await api(`/ai/client/${cid}`, { method: 'POST', body: { from: r[0], to: r[1], lang: aiLang, fresh, question } }); cdAi[k] = { text: x.text, cached: x.cached }; }
    catch (e) { cdAi[k] = { err: e.message }; }
    aiStatAt = 0; loadAiStat();
    renderClientDetail();
  }
  function cdPagesSection(c) {
    const r = cdRange(); if (!r) return '';
    const k = `${r[0]}|${r[1]}`;
    if (!cdPg[k]) { cdPg[k] = { loading: true }; api(`/dashboard/pages?from=${r[0]}&to=${r[1]}`).then((d) => { cdPg[k] = { data: d || {} }; renderClientDetail(); }).catch(() => { cdPg[k] = { data: {} }; }); return ''; }
    const l = ((cdPg[k].data || {})[c.id] || []).filter((p) => p.spend > 0.0049).sort((a, b) => b.spend - a.spend);
    if (!l.length) return '';
    const tot = l.reduce((a, p) => a + p.spend, 0) || 1;
    return `<section class="cd-sec pgsec"><div class="cd-sec-h"><h4>Spend by Page</h4><span class="hint">${esc(cdPerLabel())}${l.length > 1 ? ' · a report for one Page leaves the others out' : ''}</span></div>
      <div class="cd-pages">${l.map((p) => `<div class="cd-page"><div class="cd-page-n"><b>${pageLabel(p)}</b><span class="hint">${[p.live > 0 ? 'Live ' + money(p.live) : '', p.post > 0 ? 'Post ' + money(p.post) : ''].filter(Boolean).join(' · ')}${l.length > 1 ? ` · ${Math.round(p.spend / tot * 100)}%` : ''}</span><div class="pgbar"><i style="width:${Math.max(2, p.spend / tot * 100).toFixed(1)}%"></i></div></div>
        <b class="num cd-page-v">${money(p.spend)}</b>${c.archived ? '' : `<button type="button" class="sm cd-page-rep" data-cdrep="${esc(p.page)}" title="Send this Page's report to the client's Telegram group">Report → client group</button>`}</div>`).join('')}</div></section>`;
  }
  function cdSendPage(c, page) {
    const r = cdRange(); if (!r) return;
    const k = `${r[0]}|${r[1]}`, l = ((cdPg[k] && cdPg[k].data || {})[c.id] || []).filter((p) => p.spend > 0.0049);
    const skip = []; for (const p of l) if (p.page !== page) { if (p.pageId) skip.push(p.pageId); skip.push(p.page); }
    openReportDlg({ kind: 'client', cid: c.id, from: r[0], to: r[1], label: cdPerLabel(), only: '', parts: null, skip: skip.length ? skip : null });
  }
  // The ad accounts that ran this client's ads in the chosen period (from the dashboard data).
  function cdAccounts(m) {
    const list = (m && m.accounts) || []; if (!list.length) return '';
    const chip = (a) => `<span class="chip acct" title="${esc(a.id)}">💳 ${esc(a.name)}${list.length > 1 ? ` <small>${money(a.spend)}</small>` : ''}</span>`;
    if (list.length <= 2) return `<div class="cd-accts" title="Ad accounts that ran this client's ads in this period">${list.map(chip).join('')}</div>`;
    // three or more (owner's redesign, 20 Nov): one line with the total; the chips open on a tap, so they no longer push the buttons down
    return `<details class="cd-accts cd-accts-more" title="Ad accounts that ran this client's ads in this period"><summary>💳 ${list.length} Ad accounts · ${money(list.reduce((t, a) => t + (Number(a.spend) || 0), 0))} <span class="linkbtn">show</span></summary><div class="cd-accts-list">${list.map(chip).join('')}</div></details>`;
  }
  // Merge a duplicate client into this one (after two accounts were merged the same client can be there twice).
  function openClientMerge(c) {
    let dlg = $('cmDlg'); if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'cmDlg'; dlg.className = 'ho-dlg'; document.body.appendChild(dlg); dlg.addEventListener('click', (ev) => { if (ev.target === dlg || ev.target.closest('[data-cmclose]')) dlg.close(); }); }
    const k = String(c.name || '').trim().toLowerCase(), others = clients.filter((x) => x.id !== c.id).sort((a, b) => (String(b.name).trim().toLowerCase() === k) - (String(a.name).trim().toLowerCase() === k) || String(a.name).localeCompare(String(b.name)));
    const mo = (x) => (cMonth[x.id] && cMonth[x.id].spend ? money(cMonth[x.id].spend) + ' this month' : 'no spend this month');
    dlg.innerHTML = `<div class="ho-dw"><div class="ho-dh"><h2>Merge a duplicate into ${esc(c.name)}</h2><button type="button" class="ghost sm" data-cmclose aria-label="Close">✕</button></div>
      <p class="hint"><b>${esc(c.name)}</b> stays (${mo(c)}). The client you pick is removed; its Pages, saved days, invoices, notes, open tasks and boost plans move here, and all spend is matched again. This cannot be undone.</p>
      <label for="cmFrom">Duplicate to merge in</label><select id="cmFrom">${others.map((x) => `<option value="${x.id}">${esc(x.name)}${String(x.name).trim().toLowerCase() === k ? ' (same name)' : ''} — ${esc(x.type || '')} · ${mo(x)}${x.archived ? ' · paused' : ''}</option>`).join('')}</select>
      <div class="st-end"><button type="button" class="ghost sm" data-cmclose>Cancel</button><button type="button" class="primary sm" id="cmGo">Merge into ${esc(c.name)}</button></div></div>`;
    $('cmGo').onclick = async () => {
      const from = Number($('cmFrom').value), b = clients.find((x) => x.id === from); if (!b) return;
      if (!confirm(`Merge “${b.name}” into “${c.name}”? “${b.name}” is removed.`)) return;
      const btn = $('cmGo'); btn.disabled = true; btn.textContent = 'Merging… (matching spend again)';
      try { await api(`/clients/${c.id}/merge-from`, { method: 'POST', body: { from } }); dlg.close(); clients = await api('/clients'); ctMineData = null; renderClients(); loadClientMonth(); successBadge(`${b.name} merged into ${c.name}`); }
      catch (e) { toast(e.message); btn.disabled = false; btn.textContent = `Merge into ${c.name}`; }
    };
    dlg.showModal();
  }
  let cTab = 'today', cTabFor = 0; // the client page's three parts; a newly opened client starts on Today
  function renderClientDetail(fresh) {
    loadCpoMax();
    if (cSel !== cTabFor) { cTabFor = cSel; cTab = 'today'; }
    const box = $('cDetail'), c = clients.find((x) => x.id === cSel);
    if (!c) { parkForm(); box.innerHTML = '<div class="cd-empty"><b>Pick a client</b><span class="hint">See this month\'s numbers, today\'s plan from AI, your notes and tasks, and the client\'s settings in one place.</span></div>'; return; }
    const pd = cPer === 'month' ? null : cPerData[cPer]; if (cPer !== 'month' && !pd) loadClientPeriod(cPer);
    const m = (pd ? pd.month[c.id] : cMonth[c.id]) || {}, o = (pd ? pd.ord[c.id] : cOrd[c.id]) || {}, cpo = o.orders && o.spend ? ordSpendOf(o) / o.orders : null;
    const perLbl = { day: 'today', yday: 'yesterday', week: 'last 7 days', month: 'this month' }[cPer], perTitle = { day: 'Spent today', yday: 'Spent yesterday', week: 'Spent · 7 days', month: 'Spent this month' }[cPer];
    const keepForm = !!box.querySelector('#cdForm') && cFormEl.parentElement === box.querySelector('#cdForm') && !fresh && box.querySelector('.cd-in') && Number(box.querySelector('.cd-in').dataset.cdid) === c.id;
    const notesVal = keepForm && $('cdNotes') ? $('cdNotes').value : null; // keep what is being typed
    parkForm(); // rescue the form before the panel is redrawn
    box.innerHTML = `<div class="cd-in" data-cdid="${c.id}">
      <div class="cd-head"><button type="button" class="ghost sm cd-back" id="cdBack">← All clients</button>
        <div class="cd-head-row"><div class="cd-title"><span class="cr-av lg" aria-hidden="true">${esc(String(c.name || '?').trim().slice(0, 1).toUpperCase())}${pagePic(clientPageId(c), 'av')}</span><div class="cd-tw"><div class="cd-tline"><h3>${esc(c.name)}</h3><div class="cr-tags">${typeTags(c.type)}${c.archived ? '<span class="chip meta">Paused</span>' : ''}${c.telegram ? `<span class="tgok">✈ ${esc(c.telegram_title || 'Telegram group')}</span>` : '<span class="cr-warn">No Telegram group</span>'}</div></div>${cdAccounts(m)}</div></div>
          <div class="cd-acts"><button type="button" class="sm primary" id="cdSendBtn" ${c.archived ? 'disabled' : ''}>✈ Send report</button><button type="button" class="sm" id="cdInvBtn">Invoice</button>${me && !me.buyer ? '<button type="button" class="sm" id="cdLinkBtn" title="A read-only page with this client\'s own results, to share with the client">🔗 Client link</button>' : ''}<button type="button" class="sm cd-setbtn" id="cdSetBtn" aria-expanded="${cSetOpen}" aria-controls="cdSettings" title="Client settings">⚙ Edit</button></div></div></div>
      <section class="cd-settings" id="cdSettings" ${cSetOpen ? '' : 'hidden'}><div class="cd-sec-h"><h4>⚙ Client settings</h4><span class="spacer"></span>${me && !me.buyer && clients.length > 1 ? '<button type="button" class="ghost sm" id="cdMergeBtn">Merge a duplicate…</button>' : ''}<button type="button" class="ghost sm" id="cdSetClose" aria-label="Close settings">✕</button></div><div id="cdForm"></div></section>
      ${(() => { const k = String(c.name || '').trim().toLowerCase(), n = clients.filter((x) => x.id !== c.id && String(x.name || '').trim().toLowerCase() === k).length; return n && me && !me.buyer ? `<div class="note cd-dup">${n === 1 ? 'Another client has' : n + ' other clients have'} the same name “${esc(c.name)}”. <button type="button" class="linkbtn" id="cdDupBtn">Merge them into this one…</button></div>` : ''; })()}
      <div class="cd-tabrow"><div class="seg cd-tabs" id="cdTabs" role="group" aria-label="Client page parts"><button type="button" data-cdtab="today" aria-pressed="${cTab === 'today'}">Today<small>Status · Boost plan · Tasks</small></button><button type="button" data-cdtab="ai" aria-pressed="${cTab === 'ai'}">AI<small>Advice · Ads · Competitors · Weekly</small></button><button type="button" data-cdtab="more" aria-pressed="${cTab === 'more'}">History and settings<small>Notes · Reports · Settings</small></button></div><div class="cd-per"${cTab === 'today' ? '' : ' hidden'}><div class="seg" id="cdPer" role="group" aria-label="Period"><button type="button" data-per="day" aria-pressed="${cPer === 'day'}">Today</button><button type="button" data-per="yday" aria-pressed="${cPer === 'yday'}">Yesterday</button><button type="button" data-per="week" aria-pressed="${cPer === 'week'}">7 days</button><button type="button" data-per="month" aria-pressed="${cPer === 'month'}">This month</button></div><span class="hint">${pd ? esc(nice(pd.from).replace(/ \d{4}$/, '')) + (pd.from === pd.to ? '' : ' – ' + esc(nice(pd.to).replace(/ \d{4}$/, ''))) : esc(nice(monthRange()[0]).replace(/ \d{4}$/, '')) + ' – today'}${cPer !== 'month' && !pd ? ' · loading…' : ''}</span></div></div>
      <div class="cd-pane" data-cdpane="today"${cTab === 'today' ? '' : ' hidden'}>
      <div class="cd-top2">${cdStatusSection(c)}${workSection(c)}</div>
      <div class="cd-stats">
        <div class="cd-stat hero"><span class="lbl">${perTitle}</span><b class="num">${money(m.spend || 0)}</b>${m.spend && taxRate() ? `<span class="sub">+tax ${money(withTax(m.spend))}</span>` : ''}</div>
        ${(() => { const all = Object.values(cOrd).filter((x) => x.orders && x.spend), avg = all.length ? all.reduce((t, x) => t + ordSpendOf(x), 0) / all.reduce((t, x) => t + x.orders, 0) : null, tn = cpo == null || avg == null ? '' : cpo <= avg * 0.8 ? 'good' : cpo >= avg * 1.5 ? 'bad' : 'mid', y = cOrdY[c.id], ycpo = y && y.orders && y.spend ? ordSpendOf(y) / y.orders : null;
          // Break-even (src/cpoMax.js): when the PM set one, it decides the colour — above it the client loses money.
          const mx = cpoMaxMap && cpoMaxMap[c.id], tn2 = mx && cpo ? (cpo > mx ? 'bad' : 'good') : tn;
          const be = me && !me.viewOnly ? `<button type="button" class="linkbtn cpo-be" id="cdCpoMax" title="The cost per order at which this client breaks even">${mx ? `ចំណុចរួចខ្លួន ${money(mx)}${cpo ? (cpo > mx ? ' · <b class="is-danger">លើស — ខាត</b>' : ' · <b class="is-ok">ក្រោម — ចំណេញ</b>') : ''} ✎` : '+ កំណត់ចំណុចរួចខ្លួន'}</button>` : mx ? `<span class="hint">ចំណុចរួចខ្លួន ${money(mx)}</span>` : '';
          return `<div class="cd-stat cpo ${tn2}"><span class="lbl">Cost per order</span><b class="num">${cpo ? money(cpo) : '–'}</b><span class="sub">${cpoOdd(cpo, avg) ? CPO_ODD : ycpo ? 'Yesterday ' + money(ycpo) : y && y.spend ? 'Yesterday: no orders' : avg ? 'Average ' + money(avg) : 'from chats &amp; comments'}</span>${be}</div>`; })()}
        <div class="cd-stat"><span class="lbl">Orders</span><b class="num">${o.orders ? o.orders.toLocaleString('en-US') : '–'}</b><span class="sub">${cOrdY[c.id] && cOrdY[c.id].orders ? 'Yesterday ' + cOrdY[c.id].orders.toLocaleString('en-US') : perLbl}${cOrdQ && cOrdQ.estimate ? ` · <span title="Days before Boost Desk counted orders itself (before 20 Nov 2026) come from the old counter and may be too high">${cOrdQ.estimate} day${cOrdQ.estimate === 1 ? '' : 's'} estimated</span>` : ''}</span></div>
        <div class="cd-stat"><span class="lbl">Lives · posts</span><b class="num">${m.lives || 0} · ${money(m.postSpend || 0)}</b><span class="sub">${money(m.liveSpend || 0)} on lives · ${m.days || 0} day${m.days === 1 ? '' : 's'}</span></div>
      </div>
      ${planStrip(c)}
      </div>
      <div class="cd-pane" data-cdpane="ai"${cTab === 'ai' ? '' : ' hidden'}>
          ${cdAiPane(c)}
      </div>
      <div class="cd-pane" data-cdpane="more"${cTab === 'more' ? '' : ' hidden'}>
      <div class="cd-cols">
        <div class="cd-col">
          <section class="cd-sec notesec"><div class="cd-sec-h"><h4>📝 Notes</h4><span class="hint" id="cdNotesSt">${cWb[c.id] && cWb[c.id].notesAt ? 'Saved ' + esc(ago(cWb[c.id].notesAt)) : 'Only you see your notes'}</span></div>
            <textarea id="cdNotes" rows="5" maxlength="5000" placeholder="Notes about this client — what they like, budget agreed, best live times, things to remember…">${esc(notesVal != null ? notesVal : (cWb[c.id] && cWb[c.id].notes) || '')}</textarea></section>
          ${cdPagesSection(c)}
        </div>
        <div class="cd-col">${histSection(c)}</div>
      </div>
      <details class="cd-sec cd-summary"><summary class="cd-sec-h"><h4>Settings</h4><span class="hint">${c.type === 'both' ? 'Live + post' : c.type === 'post' ? 'Boost posts' : 'Live'} · ${esc(c.account || 'no ad account')} · ${c.telegram ? 'Telegram ✓' : 'no Telegram group'} — tap to see all</span></summary>
        <div class="cd-sum-grid">
          <div><span class="hint">Boost type</span><b>${c.type === 'both' ? 'Live + post' : c.type === 'post' ? 'Boost posts' : 'Live'}</b></div>
          <div><span class="hint">Ad account</span><b>${esc(c.account || '—')}</b></div>
          <div><span class="hint">Pages</span><b>${(c.pages || []).length ? esc((c.pages || []).slice(0, 3).join(' · ')) + ((c.pages || []).length > 3 ? ` +${c.pages.length - 3}` : '') : '—'}</b></div>
          <div><span class="hint">Report to</span><b>${c.telegram ? 'Telegram · ' + esc(c.telegram_title || 'group') : '<span class="is-warn">No Telegram group</span>'}</b></div>
          <div><span class="hint">Service fee</span><b>${c.service && Number(c.service.price) > 0 ? money(c.service.price) + (c.service.day ? ' · pay day ' + esc(String(c.service.day)) : '') : '—'}</b></div>
          <div><span class="hint">Status</span><b>${c.archived ? 'Paused' : 'Active'}</b></div>
        </div></details>
      </div>
    </div>`;
    box.querySelectorAll('#cdTabs [data-cdtab]').forEach((b) => b.onclick = () => { cTab = b.dataset.cdtab; box.querySelectorAll('#cdTabs [data-cdtab]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); box.querySelectorAll('[data-cdpane]').forEach((x) => { x.hidden = x.dataset.cdpane !== cTab; }); const pr = box.querySelector('.cd-tabrow .cd-per'); if (pr) pr.hidden = cTab !== 'today'; });
    box.querySelectorAll('#cdPer button').forEach((b) => b.onclick = () => { cPer = b.dataset.per; try { localStorage.setItem('cPer', cPer); } catch (_) {} renderClientDetail(); });
    const setOpen = (on) => { cSetOpen = on; $('cdSettings').hidden = !on; $('cdSetBtn').setAttribute('aria-expanded', String(on)); if (on && !calm && $('cdSettings').animate) $('cdSettings').animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' }); };
    $('cdSetBtn').onclick = () => setOpen(!cSetOpen); $('cdSetClose').onclick = () => setOpen(false);
    if ($('cdMergeBtn')) $('cdMergeBtn').onclick = () => openClientMerge(c);
    if ($('cdDupBtn')) $('cdDupBtn').onclick = () => openClientMerge(c);
    const sendB = $('cdSendBtn'); if (sendB) sendB.onclick = () => { const r = cdRange() || monthRange(); openReportDlg({ kind: 'client', cid: c.id, from: r[0], to: r[1], label: cdPerLabel() || 'this month', only: '', parts: null, skip: null }); };
    const lnB = $('cdLinkBtn'); if (lnB) lnB.onclick = () => openClientLink(c);
    const cmx = $('cdCpoMax'); if (cmx) cmx.onclick = async () => {
      const cur = cpoMaxMap && cpoMaxMap[c.id];
      const v = prompt(`ចំណុចរួចខ្លួន (break-even) ថ្លៃ/Order របស់ ${c.name} ជាដុល្លារ — លើសនេះ ភ្ញៀវខាត។\nឧ. 3 ឬ 2.50 · ទុកទទេ ដើម្បីលុប`, cur ? String(cur) : '');
      if (v === null) return;
      try { const r = await api(`/clients/${c.id}/cpo-max`, { method: 'PUT', body: { value: v.trim() } }); cpoMaxMap = { ...(cpoMaxMap || {}) }; if (r.value) cpoMaxMap[c.id] = r.value; else delete cpoMaxMap[c.id]; renderClientDetail(); successBadge(r.value ? `ចំណុចរួចខ្លួន ${money(r.value)} — Boost Desk នឹងប្រាប់ពេលលើស` : 'បានលុបចំណុចរួចខ្លួន'); } catch (e) { toast(e.message); }
    };
    const invB = $('cdInvBtn'); if (invB) invB.onclick = () => { location.hash = 'payments'; showTab('payments'); setTimeout(() => { const q = $('paySearch'); if (q) { q.value = c.name; q.dispatchEvent(new Event('input')); } }, 400); };
    box.querySelectorAll('[data-docgo]').forEach((b) => b.onclick = () => cdRunDoc(c.id, !!(cdDoc[c.id] && cdDoc[c.id].data)));
    box.querySelectorAll('[data-docdays]').forEach((b) => b.onclick = () => { const n = Number(b.dataset.docdays), st = cdDoc[c.id] || (cdDoc[c.id] = {}); if (st.days === n) return; st.days = n; if (st.data) cdRunDoc(c.id); else renderClientDetail(); });
    box.querySelectorAll('[data-docai]').forEach((b) => b.onclick = () => cdRunDocAi(c.id));
    cdCompWire(box, c); wireAiPane(box, c);
    const aiGo = $('cdAiGo'); if (aiGo) aiGo.onclick = () => cdRunAi(c.id, { fresh: !!cdAi[cdAiKey(c.id)] });
    wireWeekly(c); wireCdStatus(c);
    box.querySelectorAll('[data-cdlang]').forEach((b) => b.onclick = () => { const had = !!cdAi[cdAiKey(c.id)]; aiLang = b.dataset.cdlang; try { localStorage.setItem('aiLang', aiLang); } catch (_) {} if (had && !cdAi[cdAiKey(c.id)]) cdRunAi(c.id); else renderClientDetail(); });
    const aiAsk = $('cdAiAsk'); if (aiAsk) aiAsk.onsubmit = (ev) => { ev.preventDefault(); const q = aiAsk.querySelector('input').value.trim(); if (q) cdRunAi(c.id, { question: q }); };
    box.querySelectorAll('[data-cdrep]').forEach((b) => b.onclick = () => cdSendPage(c, b.dataset.cdrep));
    $('cdBack').onclick = () => { $('cWrap').classList.remove('show-detail'); window.scrollTo({ top: $('tab-clients').offsetTop - 70, behavior: calm ? 'auto' : 'smooth' }); };
    let nt; $('cdNotes').oninput = () => { $('cdNotesSt').textContent = 'Saving…'; clearTimeout(nt); nt = setTimeout(async () => { try { const r = await api(`/clients/${c.id}/notes`, { method: 'PUT', body: { notes: $('cdNotes').value } }); if (cWb[c.id]) { cWb[c.id].notes = $('cdNotes').value; cWb[c.id].notesAt = r.notesAt; } if ($('cdNotesSt')) $('cdNotesSt').textContent = 'Saved'; } catch (e) { if ($('cdNotesSt')) $('cdNotesSt').textContent = e.message; } }, 700); };
    if (!keepForm || cEdit !== c) openClientDlg(c, null, { inline: true }); else $('cdForm').appendChild(cFormEl);
    if (!calm && fresh && box.animate) box.animate([{ opacity: 0, transform: 'translateX(10px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' });
    bindWork(c); bindPlan(c); if (fresh || !(c.id in planProg)) loadPlanProg(c);
    if (!cWb[c.id]) loadWorkbook(c.id);
  }
  // ---- post boost plan: posts ($/day × days), tax, total to pay — sent to the client before boosting ----
  const planOpen = {}; // client id → 'edit' | 'send'
  const planProg = {}; // client id → progress from the server (post spend since the plan starts)
  const planSend = { lang: 'en', to: 'client', topic: '', text: '', err: '', only: [], edited: null };
  let planDraft = null; // lines being edited
  const hasPostType = (c) => c.type === 'post' || c.type === 'both';
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  function planTotals(plan, lines) {
    const ls = lines || (plan && plan.lines) || [], budget = r2(ls.reduce((t, l) => t + (Number(l.daily) || 0) * (Number(l.days) || 0), 0));
    const rate = plan && plan.tax ? taxRate() : 0, tax = r2(budget * rate / 100);
    return { budget, rate, tax, total: r2(budget + tax) };
  }
  const shortDay = (d) => d ? nice(d).replace(/ \d{4}$/, '') : '';
  // A plan sent to the client's group can be taken back for 48 hours (Telegram's limit for a bot deleting its messages).
  const planSentMsgs = (c) => { const m = c.plan && c.plan.sentMsgs; return m && Array.isArray(m.ids) && m.ids.length && Date.now() - Date.parse(m.at) < 48 * 36e5 ? m : null; };
  const hhmmOf = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  function planStatus(c) {
    const p = planProg[c.id];
    if (p && p.done) return ['Finished', 'bp-done'];
    if (p && p.started) return [p.spent > p.budget * 1.02 ? 'Over plan' : 'Boosting', p.spent > p.budget * 1.02 ? 'bp-bad' : 'bp-run'];
    return c.plan && c.plan.sentAt ? ['Sent ' + shortDay(c.plan.sentAt.slice(0, 10)), 'bp-sent'] : ['Not sent yet', 'bp-draft'];
  }
  // Ad accounts for the plan's picker: the ticked (working) ones first, then the rest.
  function planAcctOpts(sel) {
    const opt = (a) => { const st = (a.info || {}).statusCode, off = st && ![1, 201].includes(st); return `<option value="${esc(a.id)}"${a.id === sel ? ' selected' : ''}>${esc(a.name || a.id)}${off ? ' — not active' : ''}</option>`; };
    const on = accounts.filter((a) => a.enabled), rest = accounts.filter((a) => !a.enabled);
    const gone = sel && !accounts.some((a) => a.id === sel) ? `<option value="${esc(sel)}" selected>${esc(sel)}</option>` : '';
    if (!accounts.length && !gone) return '<option value="">No ad accounts yet — connect Facebook in Ad accounts</option>';
    return `<option value="">Choose the ad account…</option>${gone}${on.length && rest.length ? `<optgroup label="In use">${on.map(opt).join('')}</optgroup><optgroup label="Other accounts">${rest.map(opt).join('')}</optgroup>` : [...on, ...rest].map(opt).join('')}`;
  }
  function planEditor(c) {
    const ls = planDraft || [], t = planTotals({ tax: planDraft && planDraft.tax != null ? planDraft.tax : c.plan && c.plan.tax }, ls);
    return `<form class="bp-edit" id="bpForm"><div class="bp-rows">
        ${ls.map((l, i) => `<div class="bp-row" data-i="${i}">
          <button type="button" class="bp-pic${l.img ? ' has' : ''}" data-bppic="${i}" aria-label="${l.img ? 'Change' : 'Add'} picture for post ${i + 1}">${l.img ? `<img src="/api/post-img/${esc(l.img)}" alt="">` : l.loading ? '<span class="bp-spin" aria-hidden="true"></span>' : '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 8"/></svg><small>Picture</small>'}</button>
          <div class="bp-f">
            <input type="url" data-f="link" maxlength="400" placeholder="Paste the post link (or several links at once) — picture and name fill in" value="${esc(l.link || '')}" aria-label="Post ${i + 1} link" class="bp-link">
            ${(l.extra || []).map((x, j) => `<div class="bp-xl" data-j="${j}">${x.img ? `<img class="bp-xth" src="/api/post-img/${esc(x.img)}" alt="">` : `<span class="bp-xth none${x.loading ? ' spin' : ''}"></span>`}<input type="url" data-xl="${j}" maxlength="400" placeholder="Another post link under the same budget" value="${esc(x.link || '')}" aria-label="Post ${i + 1} extra link ${j + 1}"><button type="button" class="ghost sm" data-xrm="${j}" aria-label="Remove link">✕</button></div>`).join('')}
            <button type="button" class="linkbtn bp-xadd" data-xadd="${i}">+ Add another link to this post</button>
            <div class="bp-f2">
              <input type="text" data-f="post" maxlength="160" placeholder="Post ${i + 1} name" value="${esc(l.post || '')}" aria-label="Post ${i + 1} name">
              <label><span>$ / day</span><input type="number" data-f="daily" min="0" step="0.5" inputmode="decimal" value="${l.daily || ''}" placeholder="10"></label>
              <label><span>Days</span><input type="number" data-f="days" min="1" max="365" step="1" value="${l.days || ''}" placeholder="5"></label>
              <label><span>Start</span><input type="date" data-f="start" value="${esc(l.start || '')}"></label>
              <b class="num bp-amt">${money(r2((Number(l.daily) || 0) * (Number(l.days) || 0)))}</b>
            </div>
            <label class="bp-acct"><span>Ad account</span><select data-f="account" aria-label="Ad account for post ${i + 1}">${planAcctOpts(l.account)}</select></label>
            ${l.note ? `<span class="hint bp-note">${esc(l.note)}</span>` : ''}
          </div>
          <button type="button" class="ghost sm bp-x" data-bprm="${i}" aria-label="Remove post ${i + 1}">✕</button></div>`).join('')}
      </div>
      <button type="button" class="sm bp-add" data-bp="addline">+ Add boost</button>
      <label class="bp-chk"><input type="checkbox" id="bpTax" ${(planDraft.tax != null ? planDraft.tax : c.plan && c.plan.tax) ? 'checked' : ''}> Add tax ${taxRate()}%</label>
      <div class="bp-tot"><span>Ad budget <b class="num">${money(t.budget)}</b></span>${t.rate ? `<span>Tax ${t.rate}% <b class="num">${money(t.tax)}</b></span>` : ''}<span class="bp-big">Total to pay <b class="num">${money(t.total)}</b></span></div>
      <div class="bp-btns"><button type="submit" class="primary sm">Save plan</button><button type="button" class="ghost sm" data-bp="close">Cancel</button>${c.plan && c.plan.lines && c.plan.lines.length ? '<button type="button" class="ghost sm bp-rm" data-bp="clear">Delete plan</button>' : ''}</div></form>`;
  }
  // Shrink a picked picture to at most 1280px JPEG before upload.
  function shrinkImg(file) {
    return new Promise((ok, bad) => { const fr = new FileReader(); fr.onerror = () => bad(new Error('Could not read that file')); fr.onload = () => { const im = new Image(); im.onerror = () => bad(new Error('That file is not a picture')); im.onload = () => {
      const k = Math.min(1, 1280 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); ok(cv.toDataURL('image/jpeg', 0.85)); }; im.src = fr.result; }; fr.readAsDataURL(file); });
  }
  // Plans made before the current one: kept when a new plan is made or the plan is deleted.
  const unent = (x) => String(x == null ? '' : x).replace(/&#x([0-9a-f]{1,6});/gi, (m, h) => { const n = parseInt(h, 16); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }).replace(/&#(\d{1,7});/g, (m, d) => { const n = Number(d); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }).replace(/&amp;/g, '&');
  function planPast(c) {
    const past = (c.plan && c.plan.past) || []; if (!past.length) return '';
    const span = (pl) => { const st = pl.lines.map((l) => l.start).filter(Boolean).sort(), en = pl.lines.filter((l) => l.start).map((l) => addDaysIso(l.start, Math.max(1, Number(l.days) || 1))).sort(); return st.length ? `${shortDay(st[0])} – ${shortDay(en[en.length - 1])}` : 'no dates'; };
    return `<details class="bp-past"><summary>Past plans (${past.length})</summary>${past.map((pl, i) => `<div class="bp-pp"><div class="bp-pp-h"><b>${esc(span(pl))}</b><span class="hint">${money(planTotals(pl).total)} · ${pl.lines.length} post${pl.lines.length === 1 ? '' : 's'}${pl.by ? ' · kept by ' + esc(pl.by) : ''}</span><span class="spacer"></span><button type="button" class="ghost sm" data-bpback="${i}">Bring back</button><button type="button" class="ghost sm bp-rm" data-bpforget="${i}" aria-label="Remove this past plan">✕</button></div>
      ${pl.lines.map((l, k) => `<div class="hint bp-pp-l">${esc(unent(l.post) || 'Post ' + (k + 1))} — ${money(l.daily)}/day × ${l.days} day${l.days === 1 ? '' : 's'}${l.start ? ' · from ' + esc(shortDay(l.start)) : ''}</div>`).join('')}</div>`).join('')}</details>`;
  }
  function planStrip(c) {
    if (!hasPostType(c)) return '';
    const open = planOpen[c.id], lines = (c.plan && c.plan.lines) || [];
    if (c.plan && c.plan.hidden && open !== 'edit') return `<section class="bplan bp-hidden"><div class="bp-top"><b>Boost plan hidden</b><span class="hint">${lines.length ? money(planTotals(c.plan).total) + ' · ' + lines.length + ' post' + (lines.length === 1 ? '' : 's') : 'No plan yet'}</span><button type="button" class="sm" data-bp="show">Show plan</button></div></section>`;
    if (!lines.length && open !== 'edit') return `<section class="bplan none"><div class="bp-top"><b>📣 Boost plan</b><span class="hint">Plan the posts to boost and send the client the total to pay before you start.</span><button type="button" class="ghost sm" data-bp="hide">Hide</button><button type="button" class="sm primary" data-bp="new">+ New plan</button></div>${planPast(c)}</section>`;
    if (open === 'edit') return `<section class="bplan"><div class="bp-top"><b>📣 Boost plan</b><span class="hint">$ a day × days for each post</span></div>${planEditor(c)}</section>`;
    const t = planTotals(c.plan), [st, cls] = planStatus(c), p = planProg[c.id];
    if (open === 'send' && planSend.to === 'client' && !c.telegram) planSend.to = 'copy';
    const pickPosts = lines.length > 1 ? `<fieldset class="bp-pick"><legend>Posts to send</legend>${lines.map((l, i) => `<label><input type="checkbox" data-bponly="${i}" ${planSend.only.includes(i) ? 'checked' : ''}> <span>${esc(unent(l.post) || 'Post ' + (i + 1))} · ${money((Number(l.daily) || 0) * (Number(l.days) || 0))}</span>${l.sent ? `<span class="hint">sent ${esc(new Date(l.sent).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</span>` : '<span class="pill warn">not sent yet</span>'}</label>`).join('')}<span class="hint">The message and the total cover only the posts you tick.</span></fieldset>` : '';
    const send = open === 'send' ? `<div class="bp-send">${pickPosts}<div class="bp-edh"><b>សារដែលនឹងផ្ញើ</b><span class="hint">ចុចលើអក្សរ ដើម្បីកែមុនផ្ញើ</span><span class="spacer"></span><span class="bp-edst" id="bpEdSt"${planSend.edited ? '' : ' hidden'}>✎ បានកែ</span><button type="button" class="ghost sm" id="bpReset"${planSend.edited ? '' : ' hidden'}>↺ ដូចដើមវិញ</button></div>
        <textarea class="bp-msg" id="bpMsg" aria-label="Message to send — you can edit it" spellcheck="false" ${planSend.err || !planSend.text ? 'readonly' : ''}>${esc(planSend.err || (planSend.edited != null ? planSend.edited : planSend.text) || 'Loading…')}</textarea>
        <div class="hint bp-edhint">${(c.plan.lines || []).some((l) => l.img) ? 'បើកែ៖ រូបនៃ Post នីមួយៗផ្ញើមុន (មានលេខ 1., 2.… ដូចបន្ទាត់ក្នុងសារ) បន្ទាប់មកសារទាំងមូលតាមដែលអ្នកកែ។ ' : ''}ប្ដូរភាសា ឬ Post ដែលធីក នឹងសរសេរសារថ្មី ហើយការកែត្រូវបាត់។</div>
        <div class="bp-opts"><div class="seg bp-lang" role="group" aria-label="Language"><button type="button" data-bpl="en" aria-pressed="${planSend.lang === 'en'}">English</button><button type="button" data-bpl="km" aria-pressed="${planSend.lang === 'km'}">ខ្មែរ</button></div>
          ${(() => { const n = (c.plan.lines || []).filter((l) => l.img).length; return n ? `<span class="hint">📷 ${n} picture${n === 1 ? '' : 's'} — each post is sent as its picture with its line under it, then the total.</span>` : ''; })()}
          <span class="hint">Send to</span>
          ${c.telegram ? `<label><input type="radio" name="bpTo" value="client" ${planSend.to === 'client' ? 'checked' : ''}> Client's group · ${esc(c.telegram_title || 'Telegram')}</label>${(() => {
            // the group's topics (seen by the bot, or already used for a Page's reports) → send the plan into one of them
            const g = String(c.telegram).split(':')[0], seen = new Map();
            for (const t of tgChats) if (t.type === 'topic' && String(t.id).split(':')[0] === g) seen.set(t.id, t.topic || String(t.title).split(' › ').pop());
            for (const v of Object.values(c.topics || {})) if (v && v.id && String(v.id).split(':')[0] === g && !seen.has(v.id)) seen.set(v.id, String(v.title || v.id).split(' › ').pop());
            if (!seen.size) return '';
            return `<label class="bp-topic"><span class="hint">Topic</span><select id="bpTopic"><option value="">Main chat${c.telegram.includes(':') ? ' (the topic set on the client)' : ''}</option>${[...seen].map(([id, n]) => `<option value="${esc(id)}" ${planSend.topic === id ? 'selected' : ''}># ${esc(n)}</option>`).join('')}</select></label>`; })()}` : '<span class="hint bp-nogroup">No Telegram group yet — link one in ⚙ Settings to send it there.</span>'}
          ${me && me.telegram && me.telegram.teamGroup ? `<label><input type="radio" name="bpTo" value="team" ${planSend.to === 'team' ? 'checked' : ''}> My team group</label>` : ''}
          <label><input type="radio" name="bpTo" value="copy" ${planSend.to === 'copy' ? 'checked' : ''}> Just copy the text</label>
          ${(() => { const m = planSentMsgs(c); return m && c.telegram ? `<label class="bp-repl"><input type="checkbox" id="bpReplace" ${planSend.replace !== false ? 'checked' : ''}> លុបផែនការដែលផ្ញើម៉ោង ${hhmmOf(m.at)} ចេញពី group មុន — ភ្ញៀវឃើញតែផែនការថ្មី</label>` : ''; })()}
          <button type="button" class="primary sm" id="bpGo">${planSend.to === 'copy' ? 'Copy text' : 'Send now'}</button></div></div>` : '';
    const today = (ctMineData && ctMineData.today) || (me && me.today) || new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10), endOf = (l) => (l.start ? addDaysIso(l.start, Math.max(1, Number(l.days) || 1)) : ''), starts = lines.map((l) => l.start).filter(Boolean).sort(), ends = lines.map(endOf).filter(Boolean).sort();
    const nEnd = lines.filter((l) => endOf(l) === today).length, nAuto = lines.filter((l) => l.auto).length;
    if (planView.id !== c.id) planView = { id: c.id, f: 'all', all: false };
    if ((planView.f === 'end' && !nEnd) || (planView.f === 'auto' && !nAuto)) planView.f = 'all';
    const rows = lines.map((l, i) => ({ l, i })).filter(({ l }) => (planView.f === 'end' ? endOf(l) === today : planView.f === 'auto' ? !!l.auto : true)), CAP = 6, shown = planView.all ? rows : rows.slice(0, CAP);
    const sd = (d) => shortDay(d).replace(/^[A-Za-z]+,\s*/, ''); // "20 Nov" — the weekday takes a column's worth of room in a table
    const chipB = (k, lab, n) => `<button type="button" class="bp-chip" data-bpf="${k}" aria-pressed="${planView.f === k}">${lab} · ${n}</button>`;
    return `<section class="bplan ${cls}"><div class="bp-top"><b>📣 Boost plan</b><span class="hint">${lines.length} post${lines.length === 1 ? '' : 's'}</span>
        <span class="bp-st">${esc(st)}</span><button type="button" class="ghost sm" data-bp="hide">Hide</button><button type="button" class="ghost sm" data-bp="edit">Edit</button><button type="button" class="ghost sm" data-bp="new">New plan</button><button type="button" class="ghost sm bp-rm" data-bp="clear" title="Delete this plan">Delete</button><button type="button" class="sm" data-bp="send">📤 Send plan</button></div>
      ${(() => { const m = planSentMsgs(c); return m && open !== 'send' ? `<div class="bp-sentbar"><span>✈ ផ្ញើទៅ group ភ្ញៀវ ${esc(shortDay(m.at.slice(0, 10)))} ម៉ោង ${hhmmOf(m.at)} · ${m.ids.length} សារ</span><span class="hint">ផែនការខុស? លុបចេញពី group បានក្នុង 48 ម៉ោង</span><span class="spacer"></span><button type="button" class="ghost sm" data-bp="send">✎ កែ ហើយផ្ញើម្ដងទៀត</button><button type="button" class="ghost sm bp-rm" id="bpUnsend">🗑 លុបចេញពី group</button></div>` : ''; })()}
      <div class="bp-sum">
        <div class="bp-sbox"><span class="lbl">Total to pay</span><b class="num">${money(t.total)}</b><span class="hint">Ad budget ${money(t.budget)}${t.rate ? ` + tax ${t.rate}% ${money(t.tax)}` : ''}</span></div>
        <div class="bp-sbox"><span class="lbl">Post spend</span>${p && p.started ? `<b class="num">${money(p.spent)} <small>of ${money(p.budget)} · ${p.pct}%</small></b><div class="bp-bar" role="img" aria-label="Spent ${p.pct}% of the plan"><i style="width:${Math.min(100, p.pct)}%"></i></div><span class="hint">since ${esc(shortDay(p.from))}</span>` : '<b class="num">–</b><span class="hint">The plan has not started</span>'}</div>
        <div class="bp-sbox"><span class="lbl">Dates</span><b class="num">${starts.length ? esc(shortDay(starts[0])) + ' – ' + esc(shortDay(ends[ends.length - 1])) : '–'}</b><span class="hint">${lines.length} Post${nEnd ? ` · ${nEnd} end today` : ''}</span></div>
      </div>
      ${lines.length > 3 && (nEnd || nAuto) ? `<div class="bp-chips" role="group" aria-label="Which posts">${chipB('all', 'All', lines.length)}${nEnd ? chipB('end', 'Ends today', nEnd) : ''}${nAuto ? chipB('auto', 'Added by itself', nAuto) : ''}</div>` : ''}
      <div class="bp-tw"><table class="bp-tbl"><thead><tr><th scope="col">Post</th><th scope="col" class="num">$ / day × days</th><th scope="col">Start – end</th><th scope="col">Ad account</th><th scope="col" class="num">Total</th></tr></thead><tbody>${shown.map(({ l, i }) => `<tr><td><div class="bp-pc">${l.img ? `<img class="bp-th" src="/api/post-img/${esc(l.img)}" alt="">` : '<span class="bp-th none" aria-hidden="true"></span>'}<span class="bp-pn">${l.link ? `<a href="${esc(l.link)}" target="_blank" rel="noopener">${esc(unent(l.post) || 'Post ' + (i + 1))}</a>` : esc(unent(l.post) || 'Post ' + (i + 1))}</span>${l.auto ? '<span class="bp-tag" title="Added by itself from Meta — please check">Auto</span>' : ''}</div></td><td class="num">${money(l.daily)} × ${l.days}</td><td>${l.start ? esc(sd(l.start)) + (Number(l.days) > 1 ? ' – ' + esc(sd(endOf(l))) : '') : '–'}${endOf(l) === today ? ' <span class="bp-tag warn">ends today</span>' : ''}</td><td><span class="bp-ac" title="Ad account">${esc(l.accountName || l.account || '–')}</span></td><td class="num"><b>${money(l.daily * l.days)}</b></td></tr>`).join('')}</tbody></table></div>
      ${rows.length > CAP ? `<div class="bp-more"><button type="button" class="sm" data-bpall aria-expanded="${planView.all}">${planView.all ? 'Show fewer' : `Show ${rows.length - CAP} more posts`}</button></div>` : ''}${send}${planPast(c)}</section>`;
  }
  let planView = { id: 0, f: 'all', all: false }; // the plan table: which posts, and whether all of them are open
  function redrawPlan(c) { const sec = document.querySelector('#cDetail .bplan'); if (!sec) return; sec.outerHTML = planStrip(c); bindPlan(c); }
  async function loadPlanMsg(c) {
    planSend.text = ''; planSend.err = ''; planSend.edited = null;
    const ta = $('bpMsg'); if (ta) { ta.readOnly = true; ta.value = 'Loading…'; } if ($('bpEdSt')) $('bpEdSt').hidden = true; if ($('bpReset')) $('bpReset').hidden = true;
    const n = ((c.plan && c.plan.lines) || []).length, part = planSend.only.length && planSend.only.length < n;
    try { planSend.text = (await api(`/clients/${c.id}/boost-plan/message?lang=${planSend.lang}${part ? '&only=' + planSend.only.join(',') : ''}`)).text; } catch (e) { planSend.err = e.message; }
    const el = $('bpMsg'); if (el && cSel === c.id) { el.value = planSend.err || planSend.text; el.readOnly = !!planSend.err; fitMsg(el); }
  }
  const fitMsg = (el) => { el.style.height = 'auto'; el.style.height = Math.min(640, el.scrollHeight + 4) + 'px'; };
  async function loadPlanProg(c) {
    if (!(c.plan && c.plan.lines && c.plan.lines.length)) { delete planProg[c.id]; return; }
    try { planProg[c.id] = await api(`/clients/${c.id}/boost-plan/progress`); if (cSel === c.id && planOpen[c.id] !== 'edit') redrawPlan(c); } catch (_) {}
  }
  async function savePlan(c, body) {
    const u = await api(`/clients/${c.id}/boost-plan`, { method: 'PUT', body });
    clients = clients.map((x) => x.id === u.id ? u : x); planOpen[c.id] = null; planDraft = null;
    renderClients(); loadPlanProg(u); return u;
  }
  function readDraft() {
    document.querySelectorAll('#bpForm .bp-row[data-i]').forEach((r) => { const l = planDraft[Number(r.dataset.i)]; r.querySelectorAll('[data-f]').forEach((x) => { l[x.dataset.f] = x.value; }); r.querySelectorAll('[data-xl]').forEach((x) => { const e = (l.extra = l.extra || [])[Number(x.dataset.xl)]; if (e) e.link = x.value; }); });
    if ($('bpTax')) planDraft.tax = $('bpTax').checked;
  }
  function bindPlan(c) {
    document.querySelectorAll('#cDetail .bplan [data-bpf]').forEach((b) => b.onclick = () => { planView.f = b.dataset.bpf; planView.all = false; redrawPlan(c); });
    document.querySelectorAll('#cDetail .bplan [data-bpall]').forEach((b) => b.onclick = () => { planView.all = !planView.all; redrawPlan(c); });
    const sec = document.querySelector('#cDetail .bplan'); if (!sec) return;
    sec.querySelectorAll('[data-bpback]').forEach((b) => b.onclick = async () => { const has = ((c.plan && c.plan.lines) || []).length; if (has && !confirm('Bring this plan back? The current plan moves to Past plans.')) return; try { await savePlan(c, { restore: Number(b.dataset.bpback) }); toast('Plan brought back'); } catch (e) { toast(e.message); } });
    sec.querySelectorAll('[data-bpforget]').forEach((b) => b.onclick = async () => { if (!confirm('Remove this past plan for good?')) return; try { await savePlan(c, { forget: Number(b.dataset.bpforget) }); toast('Past plan removed'); } catch (e) { toast(e.message); } });
    const lastAcct = () => { const l = (planDraft || []).slice().reverse().find((x) => x.account); if (l) return l.account; try { const v = localStorage.getItem('bpAcct:' + c.id) || ''; return accounts.some((a) => a.id === v) ? v : ''; } catch (_) { return ''; } };
    const blank = () => ({ post: '', link: '', img: '', daily: '', days: '', start: '', account: lastAcct() });
    sec.querySelectorAll('[data-bp]').forEach((b) => b.onclick = async () => {
      const k = b.dataset.bp;
      if (k === 'clear') { if (!confirm('Remove this boost plan? It is kept under Past plans.')) return; try { await savePlan(c, { lines: [], sentAt: null }); toast('Plan moved to Past plans'); } catch (e) { toast(e.message); } return; }
      if (k === 'hide' || k === 'show') { try { await savePlan(c, { hidden: k === 'hide' }); toast(k === 'hide' ? 'Plan hidden — Show plan brings it back' : 'Plan shown'); } catch (e) { toast(e.message); } return; }
      if (k === 'addline') { readDraft(); planDraft.push(blank()); redrawPlan(c); const rows = document.querySelectorAll('#bpForm .bp-row[data-i] input[data-f="post"]'); if (rows.length) rows[rows.length - 1].focus(); return; }
      if (k === 'new' || k === 'edit') {
        planDraft = k === 'new' ? [blank()] : ((c.plan && c.plan.lines) || []).map((l) => ({ ...l }));
        planDraft.tax = c.plan && c.plan.tax; planDraft.isNew = k === 'new'; if (!planDraft.length) planDraft.push(blank());
        planOpen[c.id] = 'edit'; redrawPlan(c); const f = document.querySelector('#bpForm input[data-f="post"]'); if (f) f.focus();
        if (!accounts.length) api('/accounts').then((a) => { accounts = a || []; if (accounts.length && planOpen[c.id] === 'edit' && planDraft) { readDraft(); redrawPlan(c); } }).catch(() => {});
        return;
      }
      if (k === 'close') { planOpen[c.id] = null; planDraft = null; redrawPlan(c); return; }
      if (k === 'send') {
        planOpen[c.id] = planOpen[c.id] === 'send' ? null : 'send';
        if (planOpen[c.id]) { planSend.lang = (c.plan && c.plan.lang) || planSend.lang; planSend.to = c.telegram ? 'client' : 'copy';
          const ls = (c.plan && c.plan.lines) || [], fresh = ls.map((l, i) => (l.sent ? -1 : i)).filter((i) => i >= 0); planSend.only = fresh.length && fresh.length < ls.length ? fresh : ls.map((_, i) => i); // the posts the client has not been sent yet are ticked
          redrawPlan(c); loadPlanMsg(c); } else redrawPlan(c);
      }
    });
    if ($('bpForm')) {
      const form = $('bpForm');
      const retotal = () => { readDraft(); const t = planTotals({ tax: planDraft.tax }, planDraft); form.querySelectorAll('.bp-row[data-i]').forEach((r) => { const l = planDraft[Number(r.dataset.i)]; r.querySelector('.bp-amt').textContent = money(r2((Number(l.daily) || 0) * (Number(l.days) || 0))); }); form.querySelector('.bp-tot').innerHTML = `<span>Ad budget <b class="num">${money(t.budget)}</b></span>${t.rate ? `<span>Tax ${t.rate}% <b class="num">${money(t.tax)}</b></span>` : ''}<span class="bp-big">Total to pay <b class="num">${money(t.total)}</b></span>`; };
      form.oninput = retotal; form.onchange = retotal;
      form.querySelectorAll('[data-bppic]').forEach((b) => b.onclick = () => {
        const i = Number(b.dataset.bppic), inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/jpeg,image/png,image/webp';
        inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return; readDraft(); const l = planDraft[i]; l.loading = true; l.note = ''; redrawPlan(c);
          try { l.img = (await api('/post-img', { method: 'POST', body: { data: await shrinkImg(f) } })).id; } catch (e) { l.note = e.message; } l.loading = false; if (planOpen[c.id] === 'edit') redrawPlan(c); };
        inp.click();
      });
      const fetchLine = async (l) => {
        const url = (l.link || '').trim(); if (!/^https:\/\//.test(url) || l.fetched === url) return;
        l.fetched = url; l.loading = true; l.note = 'Reading the post…'; if (planOpen[c.id] === 'edit') redrawPlan(c);
        try { const r = await api('/post-preview', { method: 'POST', body: { url } }); if (r.img) l.img = r.img; if (r.title && !l.post) l.post = r.title; l.note = ''; }
        catch (e) { l.note = e.message; }
        l.loading = false; if (planOpen[c.id] === 'edit') redrawPlan(c);
      };
      // An extra link (another post boosted under the same budget): read its picture in.
      const fetchExtra = async (x) => {
        const url = (x.link || '').trim(); if (!/^https:\/\//.test(url) || x.fetched === url) return;
        x.fetched = url; x.loading = true; if (planOpen[c.id] === 'edit') redrawPlan(c);
        try { const r = await api('/post-preview', { method: 'POST', body: { url } }); if (r.img) x.img = r.img; } catch (_) {}
        x.loading = false; if (planOpen[c.id] === 'edit') redrawPlan(c);
      };
      // Several links pasted at once (one per line, or separated by spaces) → the first is the post's
      // link, the rest become extra links of the same post, every picture read in.
      const urlsIn = (t) => [...new Set(String(t || '').match(/https?:\/\/[^\s,]+/g) || [])];
      const spread = (i, urls) => {
        readDraft(); const l = planDraft[i]; l.link = urls[0]; l.fetched = ''; l.extra = l.extra || [];
        const more = urls.slice(1).map((u) => ({ link: u, img: '' })); l.extra.push(...more); redrawPlan(c);
        Promise.all([fetchLine(l), ...more.map(fetchExtra)]).catch(() => {});
      };
      form.querySelectorAll('input[data-f="link"]').forEach((x) => {
        x.onpaste = (ev) => { const urls = urlsIn(ev.clipboardData && ev.clipboardData.getData('text')); if (urls.length < 2) return; ev.preventDefault(); spread(Number(x.closest('[data-i]').dataset.i), urls); };
        x.onchange = () => { readDraft(); const i = Number(x.closest('[data-i]').dataset.i), urls = urlsIn(planDraft[i].link); if (urls.length > 1) return spread(i, urls); fetchLine(planDraft[i]); };
      });
      form.querySelectorAll('input[data-xl]').forEach((x) => {
        x.onpaste = (ev) => { const urls = urlsIn(ev.clipboardData && ev.clipboardData.getData('text')); if (urls.length < 2) return; ev.preventDefault(); readDraft(); const l = planDraft[Number(x.closest('[data-i]').dataset.i)], j = Number(x.dataset.xl); l.extra[j].link = urls[0]; const more = urls.slice(1).map((u) => ({ link: u, img: '' })); l.extra.splice(j + 1, 0, ...more); redrawPlan(c); Promise.all([l.extra[j], ...more].map(fetchExtra)).catch(() => {}); };
        x.onchange = () => { readDraft(); const l = planDraft[Number(x.closest('[data-i]').dataset.i)]; fetchExtra(l.extra[Number(x.dataset.xl)]); };
      });
      form.querySelectorAll('[data-xadd]').forEach((b) => b.onclick = () => { readDraft(); const l = planDraft[Number(b.dataset.xadd)]; (l.extra = l.extra || []).push({ link: '', img: '' }); redrawPlan(c); const inp = document.querySelector(`#bpForm .bp-row[data-i="${b.dataset.xadd}"] input[data-xl="${l.extra.length - 1}"]`); if (inp) inp.focus(); });
      form.querySelectorAll('[data-xrm]').forEach((b) => b.onclick = () => { readDraft(); const l = planDraft[Number(b.closest('[data-i]').dataset.i)]; l.extra.splice(Number(b.dataset.xrm), 1); redrawPlan(c); });
      form.querySelectorAll('[data-bprm]').forEach((b) => b.onclick = () => { readDraft(); planDraft.splice(Number(b.dataset.bprm), 1); if (!planDraft.length) planDraft.push(blank()); redrawPlan(c); });
      form.onsubmit = async (ev) => {
        ev.preventDefault(); readDraft();
        const lines = planDraft.filter((l) => Number(l.daily) > 0).map((l) => ({ post: (l.post || '').trim(), link: (l.link || '').trim(), img: l.img || '', extra: (l.extra || []).filter((x) => x.link || x.img).map((x) => ({ link: (x.link || '').trim(), img: x.img || '' })), daily: Number(l.daily), days: Number(l.days) || 1, start: l.start, account: l.account || '' }));
        try { const a = lines.map((l) => l.account).filter(Boolean).pop(); if (a) localStorage.setItem('bpAcct:' + c.id, a); } catch (_) {}
        if (!lines.length) { toast('Add a $ a day for at least one post'); return; }
        try { await savePlan(c, { lines, tax: !!planDraft.tax, ...(planDraft.isNew ? { sentAt: null } : {}) }); successBadge('Boost plan saved — tap Send plan'); } catch (e) { toast(e.message); }
      };
    }
    sec.querySelectorAll('[data-bponly]').forEach((b) => b.onchange = () => { planSend.only = [...sec.querySelectorAll('[data-bponly]:checked')].map((x) => Number(x.dataset.bponly)); const el = $('bpMsg'); if (!planSend.only.length) { if (el) { el.value = 'Tick at least one post to send.'; el.readOnly = true; } return; } loadPlanMsg(c); });
    sec.querySelectorAll('[data-bpl]').forEach((b) => b.onclick = () => { planSend.lang = b.dataset.bpl; sec.querySelectorAll('[data-bpl]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); api(`/clients/${c.id}/boost-plan`, { method: 'PUT', body: { lang: planSend.lang } }).then((u) => { clients = clients.map((x) => x.id === u.id ? u : x); }).catch(() => {}); loadPlanMsg(c); });
    sec.querySelectorAll('input[name="bpTo"]').forEach((r) => r.onchange = () => { planSend.to = r.value; $('bpGo').textContent = r.value === 'copy' ? 'Copy text' : 'Send now'; });
    if ($('bpTopic')) $('bpTopic').onchange = () => { planSend.topic = $('bpTopic').value; const r = sec.querySelector('input[name="bpTo"][value="client"]'); if (r) { r.checked = true; planSend.to = 'client'; $('bpGo').textContent = 'Send now'; } };
    const msgEl = $('bpMsg');
    if (msgEl) { fitMsg(msgEl); msgEl.oninput = () => { if (msgEl.readOnly) return; planSend.edited = msgEl.value === planSend.text ? null : msgEl.value; const on = planSend.edited != null; $('bpEdSt').hidden = !on; $('bpReset').hidden = !on; fitMsg(msgEl); }; }
    if ($('bpReset')) $('bpReset').onclick = () => { planSend.edited = null; msgEl.value = planSend.text; $('bpEdSt').hidden = true; $('bpReset').hidden = true; fitMsg(msgEl); msgEl.focus(); };
    if ($('bpGo')) $('bpGo').onclick = async () => {
      const b = $('bpGo');
      if (planSend.to === 'copy') { try { await navigator.clipboard.writeText(planSend.edited != null ? planSend.edited : planSend.text); toast('Copied — paste it to the client'); } catch (_) { toast('Could not copy — select the text and copy it'); } return; }
      b.disabled = true; b.textContent = 'Sending…';
      try {
        const tp = $('bpTopic'); planSend.topic = tp ? tp.value : '';
        if (!planSend.only.length) { b.disabled = false; b.textContent = 'Send now'; return toast('Tick at least one post to send.'); }
        const only = planSend.only.slice();
        if (planSend.edited != null && !planSend.edited.trim()) { b.disabled = false; b.textContent = 'Send now'; return toast('The message is empty — write something or tap ↺ to get it back.'); }
        const replace = planSend.to === 'client' && !!planSentMsgs(c) && !!($('bpReplace') && $('bpReplace').checked), was = replace ? planSentMsgs(c).at : null;
        const r = await api(`/clients/${c.id}/boost-plan/send`, { method: 'POST', body: { to: planSend.to, lang: planSend.lang, topic: planSend.to === 'client' ? planSend.topic : '', only, replace, ...(planSend.edited != null ? { text: planSend.edited } : {}) } });
        planSend.edited = null; planSend.replace = true;
        if (planSend.to === 'client') { const now = (r.sentMsgs && r.sentMsgs.at) || new Date().toISOString(); clients = clients.map((x) => x.id === c.id ? { ...x, plan: { ...x.plan, sentAt: now, sentMsgs: r.sentMsgs || null, lines: x.plan.lines.map((l, i) => (only.includes(i) ? { ...l, sent: now } : was && l.sent === was ? { ...l, sent: '' } : l)) } } : x); c = clients.find((x) => x.id === c.id); renderClients(); }
        planOpen[c.id] = null; redrawPlan(c); successBadge(planSend.to === 'team' ? 'Plan sent to your team group' : (replace ? 'Old plan deleted · new plan sent to ' : 'Plan sent to ') + c.name);
      } catch (e) { toast(e.message); b.disabled = false; b.textContent = 'Send now'; }
    };
    if ($('bpReplace')) $('bpReplace').onchange = () => { planSend.replace = $('bpReplace').checked; };
    if ($('bpUnsend')) $('bpUnsend').onclick = async () => {
      const m = planSentMsgs(c); if (!m) return;
      if (!confirm(`លុបផែនការដែលផ្ញើម៉ោង ${hhmmOf(m.at)} ចេញពី Telegram group របស់ ${c.name}? (${m.ids.length} សារ) ភ្ញៀវនឹងមិនឃើញវាទៀតទេ។`)) return;
      const b = $('bpUnsend'); b.disabled = true; b.textContent = 'កំពុងលុប…';
      try {
        const r = await api(`/clients/${c.id}/boost-plan/unsend`, { method: 'POST' });
        clients = clients.map((x) => (x.id === c.id ? { ...x, plan: r.plan } : x)); c = clients.find((x) => x.id === c.id); renderClients(); redrawPlan(c);
        if (r.failed) toast(`លុបបាន ${r.deleted} សារ · ${r.failed} សារលុបមិនបាន — សូមលុបក្នុង group ដោយដៃ`); else successBadge(`បានលុប ${r.deleted} សារចេញពី group — កែផែនការ ហើយផ្ញើម្ដងទៀតបាន`);
      } catch (e) { toast(e.message); b.disabled = false; b.textContent = '🗑 លុបចេញពី group'; }
    };
  }
  async function loadWorkbook(cid) {
    cWb[cid] = { loading: true, tasks: [], ticks: {} };
    try { cWb[cid] = await api(`/clients/${cid}/workbook`); } catch (e) { cWb[cid] = { tasks: [], ticks: {}, err: e.message }; }
    if (cid === cSel) { paintWork(); paintAi(); const n = $('cdNotes'); if (n && !n.value && cWb[cid].notes && document.activeElement !== n) n.value = cWb[cid].notes; }
    const w = cWb[cid];
    // (Today's plan from AI is no longer shown on the client; the right column is the done history.)
  }
  // Today's work (from the rules) + tasks (AI plan and your own), all tickable.
  let showDoneWork = false; // Clients Task: ticked items are hidden (reset view) unless "Done today" is tapped
  function workSection(c) {
    const w = cWb[c.id] || { tasks: [], ticks: {} }, today = w.today || (cTodo && cTodo.today) || me.today;
    // Suggestions reset every day: each morning every client gets today's suggestions fresh and unticked (ticks are per day).
    // What the system finds by itself (report not sent, over plan, no boost…) is shown in one place only: "Status today"
    // at the top of the client page. Clients Task holds the tasks people wrote (owner, 20 Nov) — no more ticking a thing twice.
    const todo = [];
    const tick = (k) => !!(w.ticks || {})[today + ':' + k];
    // Reset every day: a task finished on an earlier day drops off; repeating tasks come back unticked each day.
    const upcoming = (w.tasks || []).filter((t) => !t.done && (t.day || '') > today).sort((a, b) => (a.day || '').localeCompare(b.day || ''));
    const tasks = (w.tasks || []).filter((t) => (t.day || '') <= today && (t.repeat || !t.done || !t.doneDay || t.doneDay >= today) && !(t.from === 'ai' && !t.done && t.day < addDaysIso(today, -3))).sort((a, b) => (a.done - b.done) || (!!b.repeat - !!a.repeat) || (b.day || '').localeCompare(a.day || ''));
    const open = todo.filter((x) => !tick(x.kind)).length + tasks.filter((t) => !t.done).length;
    const box = '<span class="tbox" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>';
    const doneN = todo.filter((x) => tick(x.kind)).length + tasks.filter((t) => t.done).length; // ticked items drop out of the list (they're in Done history); "Show" brings them back for a look
    const rows = [
      ...todo.filter((x) => showDoneWork || !tick(x.kind)).map((x) => `<div class="task ${tick(x.kind) ? 'done' : ''} ${esc(x.level || '')}"><button type="button" class="tcheck" role="checkbox" aria-checked="${tick(x.kind)}" data-ctick="${esc(x.kind)}" data-ctitle="${esc(x.title)}" aria-label="Done">${box}</button><span class="todo-ic" aria-hidden="true">${IC_TODO[x.kind] || '•'}</span><div class="todo-t"><b>${esc(x.title)}</b><span class="hint">${esc(x.detail || '')}</span>${x.action === 'report' && !tick(x.kind) ? `<button type="button" class="sm primary task-act" data-cdrep="${c.id}">ផ្ញើរបាយការណ៍</button>` : ''}</div></div>`),
      ...tasks.filter((t) => showDoneWork || !t.done).map((t) => `<div class="task ${t.done ? 'done' : ''}"><button type="button" class="tcheck" role="checkbox" aria-checked="${!!t.done}" data-ctask="${esc(t.id)}" aria-label="Done">${box}</button><span class="todo-ic" aria-hidden="true">${t.repeat ? '🔁' : t.from === 'ai' ? '✨' : '✍️'}</span><div class="todo-t"><b>${esc(t.text)}</b><span class="hint">${t.to ? `<span class="to-chip">→ ${esc(t.to.name)}${t.sentAt ? ' · sent ✈' : ' · not sent'}</span> ` : ''}${t.kpi && kpiNames[t.kpi] ? `<span class="kpi-chip" title="Counts toward this KPI">KPI · ${esc(kpiNames[t.kpi])}</span> ` : ''}${t.repeat ? 'Every day' : t.from === 'ai' ? 'AI plan' : t.to ? '' : 'Your task'}${!t.repeat && t.day && t.day !== today ? ' · ' + esc(nice(t.day).replace(/ \d{4}$/, '')) : ''}${t.done && t.doneAt ? ' · done ' + esc(ago(t.doneAt)) + (t.doneBy && t.to && t.doneBy === t.to.name ? ' by ' + esc(t.doneBy) : '') : ''}</span>${Number(t.target) > 0 ? (() => { const k = t.repeat ? today : t.day, r = Number((t.hit || {})[k]) || 0, pct = Math.min(100, Math.round(r / t.target * 100)); return `<div class="ttgt ${pct >= 100 ? 'hit' : ''}"><span class="ttgt-bar"><i style="width:${pct}%"></i></span><label class="ttgt-in"><span class="vh">Reached</span><input type="number" min="0" step="1" inputmode="numeric" value="${r || ''}" placeholder="0" data-ctreach="${esc(t.id)}" aria-label="Reached"></label><span class="ttgt-of">/ ${t.target}${t.unit ? ' ' + esc(t.unit) : ''} · ${pct}%</span></div>`; })() : ''}</div>${t.from !== 'ai' ? `<button type="button" class="ghost sm trep${t.repeat ? ' on' : ''}" data-ctrep="${esc(t.id)}" aria-pressed="${!!t.repeat}" title="${t.repeat ? 'Repeats every day — tap to stop' : 'Repeat every day'}" aria-label="Repeat every day">🔁</button>` : ''}<button type="button" class="ghost sm tdel" data-ctdel="${esc(t.id)}" aria-label="Delete task">✕</button></div>`),
    ];
    return `<section class="cd-sec worksec"><div class="cd-sec-h"><h4>✅ Clients Task</h4><span class="countpill">${open}</span>${doneN ? `<button type="button" class="ghost sm" data-showdone aria-pressed="${showDoneWork}">${showDoneWork ? 'Hide done' : `Done today · ${doneN}`}</button>` : ''}${histOff() ? '<span class="spacer"></span><button type="button" class="ghost sm hist-show" data-histshow>Show history</button>' : ''}</div>
      <form class="ai-ask task-new" id="cdTaskForm"><div class="task-main"><input type="text" maxlength="200" placeholder="+ Add a task for this client" aria-label="Add a task"><button type="button" class="sm task-more" id="cdTaskMore" aria-expanded="false" aria-controls="cdTaskOpts" title="Give this task to a media buyer">Media buyer ▾</button><button type="submit" class="sm primary">Add</button></div>
        <div class="task-opts" id="cdTaskOpts" hidden><select id="cdTaskTo" aria-label="Who does this task" hidden>${mbOptions()}</select><div class="mb-pick" role="group" aria-label="Who does this task">${mbChips()}</div>
          <div class="mb-pick day-pick" role="group" aria-label="Which day"><span class="hint">Day</span><button type="button" data-daypick="" aria-pressed="${!taskDay}">Today</button><button type="button" data-daypick="${esc(addDaysIso(today, 1))}" aria-pressed="${taskDay === addDaysIso(today, 1)}">Tomorrow</button><label class="day-other"><input type="date" id="cdTaskDay" min="${esc(addDaysIso(today, 1))}" max="${esc(addDaysIso(today, 60))}" value="${esc(taskDay && taskDay !== addDaysIso(today, 1) ? taskDay : '')}" aria-label="Another day"></label></div></div></form>
      <div class="cd-todo">${rows.join('') || `<div class="todo-done">🎉 ${doneN ? `All ${doneN} done for this client today.` : 'Nothing to do for this client today.'}</div>`}</div>
      ${upcoming.length ? `<div class="upcoming"><div class="up-h"><b>📅 Planned</b><span class="hint">${upcoming.length} task${upcoming.length === 1 ? '' : 's'} for later days</span></div>${upcoming.map((t) => `<div class="task up"><span class="up-day">${esc(nice(t.day).replace(/ \d{4}$/, ''))}</span><div class="todo-t"><b>${esc(t.text)}</b><span class="hint">${t.to ? `<span class="to-chip">→ ${esc(t.to.name)}</span> · sent that morning` : 'Your task'}</span></div><button type="button" class="ghost sm tdel" data-ctdel="${esc(t.id)}" aria-label="Remove">✕</button></div>`).join('')}</div>` : ''}</section>`;
  }
  function paintWork() {
    const sec = document.querySelector('#cDetail .worksec'), c = clients.find((x) => x.id === cSel); if (!sec || !c) return;
    const w = cWb[c.id]; if (w && w.tasks) { cWork[c.id] = { openTasks: w.tasks.filter((t) => !t.done).length, ticked: Object.keys(w.ticks || {}).filter((k) => k.startsWith((w.today || '') + ':')).map((k) => k.slice(11)) }; paintBadge(c); }
    sec.outerHTML = workSection(c); bindWork(c); paintAi();
  }
  // Refresh one client's badge in the list without redrawing the list.
  function paintBadge(c) {
    const row = document.querySelector(`#cGrid [data-csel="${c.id}"] .cr-n b`); if (!row) return;
    const a = attentionOf(c); row.querySelectorAll('.cr-badge').forEach((x) => x.remove());
    if (a.n) row.insertAdjacentHTML('beforeend', `<span class="cr-badge${a.urgent ? ' urgent' : ''}">${a.n}</span>`);
  }
  const histOff = () => { try { return localStorage.getItem('bd-hist') === 'off'; } catch (_) { return false; } };
  const histFull = () => { try { return localStorage.getItem('bd-histfull') === 'on'; } catch (_) { return false; } };
  document.addEventListener('click', (ev) => { const b = ev.target.closest('#cDetail [data-histfull]'); if (!b) return; try { localStorage.setItem('bd-histfull', b.dataset.histfull); } catch (_) {} if (!b.dataset.hday) paintAi(); });
  const applyHist = () => document.documentElement.classList.toggle('hist-off', histOff());
  applyHist();
  document.addEventListener('click', (ev) => {
    const h = ev.target.closest('[data-histhide]'), sh = ev.target.closest('[data-histshow]'); if (!h && !sh) return;
    try { localStorage.setItem('bd-hist', h ? 'off' : 'on'); } catch (_) {}
    applyHist(); if (typeof paintWork === 'function' && cSel) paintWork();
  });
  function bindWork(c) {
    const sd = document.querySelector('#cDetail [data-showdone]'); if (sd) sd.onclick = () => { showDoneWork = !showDoneWork; paintWork(); };
    document.querySelectorAll('#cDetail [data-ctreach]').forEach((inp) => inp.onchange = async () => { try { cWb[c.id] = await api(`/clients/${c.id}/tasks/${inp.dataset.ctreach}`, { method: 'PATCH', body: { reached: Number(inp.value) || 0 } }); paintWork(); } catch (e) { toast(e.message); } });
    if ($('cdTaskTo')) { $('cdTaskTo').value = mbLast; $('cdTaskTo').onchange = () => { if ($('cdTaskTo').value === '__manage') { $('cdTaskTo').value = mbLast; openMbDlg(); } else mbLast = $('cdTaskTo').value; fillTaskKpis(); }; }
    fillTaskKpis();
    const more = $('cdTaskMore'); if (more) { more.textContent = mbLabel() + ' ▾'; more.classList.toggle('on', !!mbLast); more.onclick = () => { const o = $('cdTaskOpts'), open = o.hidden; o.hidden = !open; more.setAttribute('aria-expanded', String(open)); more.textContent = mbLabel() + (open ? ' ▴' : ' ▾'); }; }
    const dayLabel = () => (!taskDay ? '' : taskDay === addDaysIso(today0(), 1) ? ' · Tomorrow' : ' · ' + nice(taskDay).replace(/ \d{4}$/, ''));
    const paintDay = () => { document.querySelectorAll('#cdTaskOpts [data-daypick]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.daypick === taskDay))); if (more) { more.textContent = mbLabel() + dayLabel() + ' ▾'; more.classList.toggle('on', !!mbLast || !!taskDay); } };
    document.querySelectorAll('#cdTaskOpts [data-daypick]').forEach((b) => b.onclick = () => { taskDay = b.dataset.daypick; const di = $('cdTaskDay'); if (di) di.value = ''; paintDay(); });
    if ($('cdTaskDay')) $('cdTaskDay').onchange = () => { taskDay = $('cdTaskDay').value || ''; paintDay(); };
    paintDay();
    document.querySelectorAll('#cdTaskOpts [data-mbpick]').forEach((b) => b.onclick = () => {
      const v = b.dataset.mbpick; if (v === '__manage') return openMbDlg();
      mbLast = v; if ($('cdTaskTo')) $('cdTaskTo').value = v;
      document.querySelectorAll('#cdTaskOpts [data-mbpick]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.mbpick === v)));
      if (more) { more.textContent = mbLabel() + ' ▾'; more.classList.toggle('on', !!v); } $('cdTaskOpts').hidden = true; more && more.setAttribute('aria-expanded', 'false');
      $('cdTaskForm').querySelector('input[type=text]').focus();
    });
    const f = $('cdTaskForm'); if (f) f.onsubmit = async (ev) => {
      ev.preventDefault(); const inp = f.querySelector('input'), text = inp.value.trim(); if (!text) return; inp.disabled = true;
      const to = $('cdTaskTo') ? $('cdTaskTo').value : '', b = mbList.find((x) => x.id === to);
      try {
        const r = await api(`/clients/${c.id}/tasks`, { method: 'POST', body: { text, day: taskDay || '', repeat: !!($('cdTaskRep') && $('cdTaskRep').checked), to: b ? b.id : '', target: $('cdTaskTgt') ? Number($('cdTaskTgt').value) || 0 : 0, unit: $('cdTaskUnit') ? $('cdTaskUnit').value : '', kpi: $('cdTaskKpi') ? $('cdTaskKpi').value : '' } });
        const { warn, ...wb } = r; cWb[c.id] = wb; paintWork();
        if (warn) toast('Task added, but not sent: ' + warn); else if (taskDay) successBadge('Planned for ' + nice(taskDay).replace(/ \d{4}$/, '') + (b ? ' — ' + b.name + ' gets it that morning' : '')); else if (b) successBadge('Sent to ' + b.name + ' on Telegram');
        taskDay = '';
        setTimeout(() => $('cdTaskForm') && $('cdTaskForm').querySelector('input').focus(), 0);
      } catch (e) { toast(e.message); inp.disabled = false; }
    };
    const rb = document.querySelector('#cDetail [data-cdrep]'); if (rb) rb.onclick = () => openReportDlg({ kind: 'client', cid: c.id, from: (cTodo && cTodo.today) || me.today, to: (cTodo && cTodo.today) || me.today, label: nice((cTodo && cTodo.today) || me.today) });
  }
  async function runClientAi(cid, force = false) {
    const k = cid + '|' + aiLang;
    cAi[k] = { loading: true }; if (cid === cSel) paintAi();
    try { const r = await api(`/clients/${cid}/plan`, { method: 'POST', body: { lang: aiLang, force } }); cWb[cid] = r; cAi[k] = { done: true }; if (cid === cSel) paintWork(); }
    catch (e) { cAi[k] = { err: e.message }; if (/not set up/i.test(e.message)) aiReady = false; }
    if (cid === cSel) paintAi();
  }
  function aiSection(c) {
    const st = cAi[c.id + '|' + aiLang], w = cWb[c.id] || {}, plan = w.ai && w.ai.lang === aiLang ? w.ai : null;
    const body = aiReady === false ? `<div class="hint">${me && me.isOwner ? 'Add a Gemini or Claude key in <b>Admin → Settings → AI advice</b> to get a plan here every morning.' : 'AI plans are not set up yet — ask the app owner.'}</div>`
      : st && st.loading ? '<div class="ai-load"><span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span> Making today\'s plan…</div>'
      : st && st.err ? `<div class="note">${esc(st.err)}</div>`
      : plan ? `<div class="ai-text">${mdLite(plan.text)}</div>` : w.loading || !w.today ? '<div class="ai-load"><span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span> Loading…</div>' : '<div class="hint">No plan yet for today.</div>';
    const when = plan ? (plan.day === w.today ? 'Today · made ' + new Date(plan.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : 'From ' + nice(plan.day).replace(/ \d{4}$/, '')) : 'Made every morning at 06:40';
    return `<section class="cd-sec aisec"><div class="cd-sec-h"><h4>✨ Today's plan</h4><span class="hint">${esc(when)}</span><span class="spacer"></span>
        <div class="seg ai-lang" role="group" aria-label="Language"><button type="button" data-cdlang="en" aria-pressed="${aiLang === 'en'}">EN</button><button type="button" data-cdlang="km" aria-pressed="${aiLang === 'km'}">ខ្មែរ</button></div>
        ${aiReady === false ? '' : `<button type="button" class="ghost sm" data-cdai="${c.id}" ${st && st.loading ? 'disabled' : ''}>↻ New</button>`}</div>${body}
        ${plan && plan.taskCount ? `<div class="hint ai-tnote">✨ ${plan.taskCount} task${plan.taskCount === 1 ? '' : 's'} from this plan were added to <b>Today's work & tasks</b>.</div>` : ''}</section>`;
  }
  // Repaint only one section, so the form and notes keep what is being typed.
  function paintAi() {
    const sec = document.querySelector('#cDetail .histsec'), c = clients.find((x) => x.id === cSel);
    if (sec && c) sec.outerHTML = histSection(c);
  }
  // ---- media buyers: tasks for them go to their Telegram with a Done button ----
  let mbList = [], mbBot = false, mbLast = '', taskDay = '';
  const today0 = () => (me && me.today) || new Date().toISOString().slice(0, 10);
  const addDaysIso = (d, n) => { const x = parse(d); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const mbChips = () => `<button type="button" data-mbpick="" aria-pressed="${!mbLast}">Me</button>${mbList.map((b) => `<button type="button" data-mbpick="${esc(b.id)}" aria-pressed="${mbLast === b.id}" title="${b.linked ? 'Connected on Telegram' : 'Not connected yet'}">${b.photo ? `<img src="/mb-pic/${esc(b.id)}" alt="">` : ''}${esc(b.name)}${b.linked ? '' : ' <small>(not connected)</small>'}</button>`).join('')}<button type="button" class="mb-pick-manage" data-mbpick="__manage">＋ Manage</button>`;
  const mbLabel = () => { const b = mbList.find((x) => x.id === mbLast); return b ? b.name : 'Media buyer'; };
  const mbOptions = () => `<option value="">Me</option>${mbList.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}${b.linked ? '' : ' (not connected)'}</option>`).join('')}<option value="__manage">＋ Media buyers…</option>`;
  async function loadMb() { try { const r = await api('/media-buyers'); mbList = r.buyers || []; mbBot = !!r.bot; } catch (_) {} const s = $('cdTaskTo'); if (s) { s.innerHTML = mbOptions(); s.value = mbList.some((b) => b.id === mbLast) ? mbLast : ''; } if ($('mbDlg') && $('mbDlg').open) drawMb(); }
  function drawMb() {
    $('mbBody').innerHTML = (mbBot ? '' : '<div class="note">The Telegram bot is not set up on the server yet, so media buyers can\'t be messaged.</div>')
      + (mbList.length ? mbList.map((b) => `<div class="mb-row">${mbAvatar(b)}<div class="mb-n"><b>${esc(b.name)}${b.alias && b.alias !== b.name ? ` <span class="hint">(${esc(b.alias)})</span>` : ''}</b>${b.linked ? `<span class="mb-ok">✓ Connected on Telegram · name and picture sync from there <button type="button" class="ghost sm" data-mbsync="${esc(b.id)}" title="Re-read name and picture from Telegram now">↻</button></span>` : `<span class="mb-wait">Not connected yet — send them the invite link</span>`}</div>${b.linked ? '' : `<button type="button" class="sm" data-mbcopy="${esc(b.link)}">Copy invite link</button>`}<button type="button" class="ghost sm" data-mbdel="${esc(b.id)}" aria-label="Remove ${esc(b.name)}">✕</button></div>`).join('') : '<div class="hint">No media buyers yet.</div>');
    $('mbBody').querySelectorAll('[data-mbcopy]').forEach((x) => x.onclick = async () => { try { await navigator.clipboard.writeText(x.dataset.mbcopy); toast('Invite link copied — send it to them on Telegram'); } catch (_) { prompt('Copy this link', x.dataset.mbcopy); } });
    $('mbBody').querySelectorAll('[data-mbsync]').forEach((x) => x.onclick = async () => { x.disabled = true; try { await api('/media-buyers/' + x.dataset.mbsync + '/sync', { method: 'POST' }); await loadMb(); drawMb(); toast('Profile updated from Telegram'); } catch (e) { toast(e.message); x.disabled = false; } });
    $('mbBody').querySelectorAll('[data-mbdel]').forEach((x) => x.onclick = async () => { if (!confirm('Remove this media buyer? Tasks already given to them stay.')) return; try { await api('/media-buyers/' + x.dataset.mbdel, { method: 'DELETE' }); await loadMb(); drawMb(); } catch (e) { toast(e.message); } });
  }
  function openMbDlg() {
    let d = $('mbDlg');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'mbDlg'; d.className = 'dlg';
      d.innerHTML = `<div class="dlg-in mb-dlg"><div class="dlg-head"><h2>Media buyers</h2><button type="button" class="ghost" id="mbClose" aria-label="Close">✕</button></div>
        <p class="hint">Tasks you give a media buyer go to their Telegram with a <b>✅ Done</b> button. They don't need a Boost Desk login: add them here, copy their invite link and send it to them. They tap it, then tap <b>Start</b> in Telegram.</p>
        <div id="mbBody" class="mb-list"></div>
        <form id="mbForm" class="mb-add"><input type="text" id="mbName" maxlength="60" placeholder="Media buyer's name" aria-label="Media buyer's name" required><button type="submit" class="primary">Add</button></form>
        <div class="dlg-foot"><span class="hint">Connected status updates within a minute after they tap Start.</span><span class="spacer"></span><button type="button" id="mbRefresh">↻ Refresh</button></div></div>`;
      document.body.appendChild(d);
      $('mbClose').onclick = () => d.close();
      d.addEventListener('click', (ev) => { if (ev.target === d) d.close(); });
      d.addEventListener('close', () => { const s = $('cdTaskTo'); if (s) { s.innerHTML = mbOptions(); s.value = mbList.some((b) => b.id === mbLast) ? mbLast : ''; } });
      $('mbRefresh').onclick = () => loadMb();
      $('mbForm').onsubmit = async (ev) => { ev.preventDefault(); const n = $('mbName').value.trim(); if (!n) return; try { const b = await api('/media-buyers', { method: 'POST', body: { name: n } }); $('mbName').value = ''; await loadMb(); mbLast = b.id; drawMb(); toast('Added — now copy the invite link and send it to ' + b.name); } catch (e) { toast(e.message); } };
    }
    drawMb(); if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    loadMb();
  }
  loadMb();
  // ---- done history: what was ticked off in Today's work & tasks, day by day, one month at a time ----
  const histMonth = {}, histDay = {}; // client id → 'YYYY-MM' shown, and a picked day (or none)
  function histItems(c) {
    const w = cWb[c.id] || {}, seen = new Set(), out = [];
    for (const x of w.log || []) { out.push(x); seen.add(x.id); }
    for (const t of w.tasks || []) if (t.done && t.doneAt && t.doneDay && !seen.has('t:' + t.id + ':' + t.doneDay)) out.push({ id: 't:' + t.id + ':' + t.doneDay, day: t.doneDay, at: t.doneAt, by: t.doneBy, text: t.text, kind: t.repeat ? 'repeat' : t.from === 'ai' ? 'ai' : 'me' });
    return out;
  }
  const HK = { report: ['RP', 'Report sent', 'rp'], repeat: ['DY', 'Every-day task', 'dy'], me: ['ME', 'Your task', 'me'], ai: ['AI', 'AI plan task', 'ai'] };
  function histSection(c) {
    const w = cWb[c.id] || {}, today = w.today || me.today, ym = histMonth[c.id] || today.slice(0, 7);
    const all = histItems(c), inMonth = all.filter((x) => x.day.slice(0, 7) === ym), byDay = {};
    for (const x of inMonth) (byDay[x.day] = byDay[x.day] || []).push(x);
    const [y, m] = ym.split('-').map(Number), dim = new Date(Date.UTC(y, m, 0)).getUTCDate(), first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
    const pick = histDay[c.id] && histDay[c.id].slice(0, 7) === ym ? histDay[c.id] : '';
    const sofar = ym === today.slice(0, 7) ? Number(today.slice(8, 10)) : ym < today.slice(0, 7) ? dim : 0;
    // streak: days in a row with something done, up to today (today may still be empty)
    const doneDays = new Set(all.map((x) => x.day)); let streak = 0, d0 = doneDays.has(today) ? today : addD(today, -1); while (doneDays.has(d0)) { streak++; d0 = addD(d0, -1); }
    const cells = [...Array(first).fill('<span class="hc-pad" aria-hidden="true"></span>'), ...Array.from({ length: dim }, (_, i) => {
      const d = `${ym}-${String(i + 1).padStart(2, '0')}`, n = (byDay[d] || []).length;
      return `<button type="button" class="hc-d${n ? ' has' : ''}${d === today ? ' today' : ''}${d === pick ? ' on' : ''}" data-hday="${d}" ${d > today ? 'disabled' : ''} aria-label="${esc(nice(d))}: ${n} done" aria-pressed="${d === pick}"><span>${i + 1}</span><i aria-hidden="true">${'<b></b>'.repeat(Math.min(n, 4))}</i></button>`;
    })].join('');
    const days = Object.keys(byDay).filter((d) => !pick || d === pick).sort().reverse();
    const dTitle = (d) => d === today ? 'Today' : d === addD(today, -1) ? 'Yesterday' : new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    const item = (x) => { const k = HK[x.kind] || ['CK', 'Check', 'ck']; return `<div class="hl-it"><span class="hl-tm">${x.at ? esc(new Date(x.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })) : ''}</span><span class="hl-tag ${k[2]}" aria-hidden="true">${k[0]}</span><div class="hl-tx"><b>${esc(x.text)}</b><span class="hint">${esc(k[1])}${x.by ? ' · ' + esc(x.by) : ''}</span></div></div>`; };
    const list = days.map((d) => `<div class="hl-day">${pick ? '' : `<div class="hl-h"><span>${esc(dTitle(d))}</span><i></i><em>${byDay[d].length} done</em></div>`}${byDay[d].slice().sort((a, b) => String(a.at).localeCompare(String(b.at))).map(item).join('')}</div>`).join('');
    const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    const monthName = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
    const pickN = pick ? (byDay[pick] || []).length : 0;
    if (!histFull()) { // compact card: numbers + last 7 days; the calendar and the list open on demand
      const last7 = Array.from({ length: 7 }, (_, i) => addD(today, i - 6)), hasAny = all.length > 0;
      const recent = all.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 3);
      return `<section class="cd-sec histsec compact"><div class="hs-head"><span class="hs-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span><h4>Done history</h4><button type="button" class="ghost sm" data-histfull="on">Calendar ▾</button><button type="button" class="ghost sm hs-toggle" data-histhide title="Hide this panel">Hide</button></div>
        <div class="hs-stats"><div><span>Done</span><b>${inMonth.length}</b><small>this month</small></div><div><span>Active days</span><b>${Object.keys(byDay).length}</b><small>of ${sofar} so far</small></div><div><span>Streak</span><b>${streak}</b><small>day${streak === 1 ? '' : 's'} in a row</small></div></div>
        <div class="hs-week" aria-label="Last 7 days">${last7.map((d) => { const n = all.filter((x) => x.day === d).length; return `<button type="button" class="hw-d${n ? ' has' : ''}${d === today ? ' today' : ''}" data-histfull="on" data-hday="${d}" title="${esc(nice(d))}: ${n} done"><small>${new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2)}</small><b>${n || '·'}</b></button>`; }).join('')}</div>
        ${recent.length ? `<div class="hs-recent">${recent.map((x) => { const k = HK[x.kind] || ['CK', 'Check', 'ck']; return `<div class="hl-it"><span class="hl-tm">${esc(dTitle(x.day).slice(0, 3))}</span><span class="hl-tag ${k[2]}" aria-hidden="true">${k[0]}</span><div class="hl-tx"><b>${esc(x.text)}</b><span class="hint">${esc(k[1])}${x.by ? ' · ' + esc(x.by) : ''}</span></div></div>`; }).join('')}</div>` : `<div class="hl-empty">${hasAny ? 'Nothing this month yet.' : w.today ? 'Ticked tasks show up here, day by day.' : 'Loading…'}</div>`}</section>`;
    }
    return `<section class="cd-sec histsec"><div class="hs-head"><span class="hs-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span><h4>Done history</h4><span class="hint hs-hint">What got ticked, day by day — tap a day to see it.</span><button type="button" class="ghost sm" data-histfull="off">Less ▴</button><button type="button" class="ghost sm hs-toggle" data-histhide title="Hide this panel">Hide</button>
        <div class="hm-nav"><button type="button" data-hmon="-1" aria-label="Previous month"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m15 6-6 6 6 6"/></svg></button><b>${esc(label)}</b><button type="button" data-hmon="1" aria-label="Next month" ${ym >= today.slice(0, 7) ? 'disabled' : ''}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg></button></div></div>
      <div class="hs-stats"><div><span>Done</span><b>${inMonth.length}</b><small>this month</small></div><div><span>Active days</span><b>${Object.keys(byDay).length}</b><small>of ${sofar} so far</small></div><div><span>Streak</span><b>${streak}</b><small>day${streak === 1 ? '' : 's'} in a row</small></div></div>
      <div class="hcal-w"><div class="hcal"><span class="hc-w">Mon</span><span class="hc-w">Tue</span><span class="hc-w">Wed</span><span class="hc-w">Thu</span><span class="hc-w">Fri</span><span class="hc-w">Sat</span><span class="hc-w">Sun</span>${cells}</div>
        <div class="hc-leg"><span><i class="d"></i>1 dot = 1 done</span><span><i class="t"></i>today</span><span class="r">Tap a day to see it</span></div></div>
      <div class="hlist"><div class="hl-top"><b>${pick ? esc(dTitle(pick)) : esc(monthName)}</b><span class="hint">${pick ? pickN + ' done' : inMonth.length + ' done · newest first'}</span>${pick ? '<button type="button" class="linkish" data-hday="">Whole month</button>' : ''}</div>
        ${list || `<div class="hl-empty">${pick ? 'Nothing was ticked off on this day.' : w.today ? 'Ticked tasks show up here, day by day.' : 'Loading…'}</div>`}</div></section>`;
  }
  document.addEventListener('click', (ev) => {
    const mb = ev.target.closest('#cDetail [data-hmon]'), db_ = ev.target.closest('#cDetail [data-hday]'); if (!mb && !db_) return;
    const c = clients.find((x) => x.id === cSel); if (!c) return; const today = (cWb[c.id] && cWb[c.id].today) || me.today;
    if (mb) { const [y, m] = (histMonth[c.id] || today.slice(0, 7)).split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + Number(mb.dataset.hmon), 1)); histMonth[c.id] = d.toISOString().slice(0, 7); histDay[c.id] = ''; }
    else { histDay[c.id] = db_.dataset.hday === histDay[c.id] ? '' : db_.dataset.hday; if (histDay[c.id]) histMonth[c.id] = histDay[c.id].slice(0, 7); }
    paintAi();
  });
  document.addEventListener('click', async (ev) => {
    const a = ev.target.closest('[data-cdai]'); if (a) { runClientAi(Number(a.dataset.cdai), true); return; }
    const l = ev.target.closest('[data-cdlang]'); if (l) { aiLang = l.dataset.cdlang; try { localStorage.setItem('aiLang', aiLang); } catch (_) {} const w = cWb[cSel]; if (w && w.ai && w.ai.lang === aiLang && w.ai.day === w.today) paintAi(); else runClientAi(cSel); return; }
    const c = clients.find((x) => x.id === cSel); if (!c || !ev.target.closest('#cDetail')) return;
    const tk = ev.target.closest('[data-ctick]'), ts = ev.target.closest('[data-ctask]'), td = ev.target.closest('[data-ctdel]'), tr = ev.target.closest('[data-ctrep]');
    try {
      if (tk) { const on = tk.getAttribute('aria-checked') !== 'true'; tk.closest('.task').classList.toggle('done', on); cWb[c.id] = await api(`/clients/${c.id}/tick`, { method: 'PUT', body: { key: tk.dataset.ctick, title: tk.dataset.ctitle || '', done: on } }); paintWork(); if (on) successBadge('Done ✓'); }
      else if (ts) { const on = ts.getAttribute('aria-checked') !== 'true'; ts.closest('.task').classList.toggle('done', on); cWb[c.id] = await api(`/clients/${c.id}/tasks/${ts.dataset.ctask}`, { method: 'PATCH', body: { done: on } }); paintWork(); }
      else if (tr) { const on = tr.getAttribute('aria-pressed') !== 'true'; cWb[c.id] = await api(`/clients/${c.id}/tasks/${tr.dataset.ctrep}`, { method: 'PATCH', body: { repeat: on } }); paintWork(); toast(on ? 'Repeats every day — it comes back unticked each morning' : 'No longer repeats'); }
      else if (td) { cWb[c.id] = await api(`/clients/${c.id}/tasks/${td.dataset.ctdel}`, { method: 'DELETE' }); paintWork(); }
    } catch (e) { toast(e.message); paintWork(); }
  });
  $('cSearch').oninput = () => renderClients();
  if ($('cViewSeg')) $('cViewSeg').querySelectorAll('button').forEach((b) => b.onclick = () => setCView(b.dataset.v));
  document.querySelectorAll('#cSortSeg button').forEach((b) => b.onclick = () => { cSort = b.dataset.k; try { localStorage.setItem('cSort', cSort); } catch (_) {} renderClients(); });

  // Add / edit dialog
  let cEdit = null, cDraft = null, cInline = false;
  // Pages as cards: name, ID, remove, and (when the group has topics) which topic its report goes to.
  let pnKnown = {};
  async function loadDlgPageNames() {
    const ids = cDraft.pages.filter((p) => isId(p) && !(p in pnKnown));
    if (!ids.length) return;
    try { Object.assign(pnKnown, await api('/page-names?ids=' + ids.join(','))); drawDlgPages(); } catch (_) {}
  }
  const groupTopics = () => {
    if (!cDraft.telegram) return [];
    const g = String(cDraft.telegram).split(':')[0];
    const list = tgChats.filter((t) => t.type === 'topic' && String(t.id).split(':')[0] === g);
    for (const v of Object.values(cDraft.topics || {})) if (v && v.id && String(v.id).split(':')[0] === g && !list.some((t) => t.id === v.id)) list.push({ id: v.id, title: v.title || v.id, topic: String(v.title || '').split(' › ').pop(), type: 'topic' });
    return list;
  };
  const topicName = (t) => t.topic || String(t.title).split(' › ').pop();
  const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9ក-៿]+/g, '');
  function drawDlgPages() {
    const topics = groupTopics();
    const label = (p) => (isId(p) ? pnKnown[p] || '' : p);
    // A Page with no topic yet takes the topic whose name matches it.
    for (const p of cDraft.pages) {
      if ((cDraft.topics[p] || {}).id || !topics.length) continue;
      const n = norm(label(p)); if (n.length < 3) continue;
      const t = topics.find((x) => { const tn = norm(topicName(x)); return tn.length >= 3 && (tn.includes(n) || n.includes(tn)); });
      if (t) cDraft.topics[p] = { id: t.id, title: t.title };
    }
    $('cPageCards').innerHTML = cDraft.pages.map((p, i) => {
      const name = label(p), cur = (cDraft.topics[p] || {}).id || '';
      return `<div class="pcard" style="--i:${i}">
        <div class="pcard-h"><span class="pcard-ic" aria-hidden="true">📄</span>
          <div class="pcard-n">${name ? `<b title="${esc(name)}">${esc(name)}</b>` : `<b class="muted">Page without a name</b>`}${isId(p) ? `<span class="hint num">ID …${esc(p.slice(-6))}</span>` : ''}</div>
          ${isId(p) ? `<a class="btn sm" href="https://www.facebook.com/${encodeURIComponent(p)}" target="_blank" rel="noopener" title="Open the Page on Facebook">Open ↗</a><button type="button" class="sm" data-prn="${i}">Rename</button>` : ''}
          <button type="button" class="ghost pcard-x" data-rm="${i}" aria-label="Remove this Page">✕</button></div>
        ${topics.length ? `<label class="pcard-t"><span>Report to</span><select data-tp="${i}"><option value="">Main group chat</option>${topics.map((t) => `<option value="${esc(t.id)}" ${cur === t.id ? 'selected' : ''}># ${esc(topicName(t))}</option>`).join('')}</select></label>` : ''}
      </div>`;
    }).join('') || '<div class="pcard-empty">No Page yet — add the Facebook Page this client boosts from.</div>';
    // Rename a Page (a wrong name someone saved, or a Page Meta does not name) — or ask Meta for the real name again.
    $('cPageCards').querySelectorAll('[data-prn]').forEach((b) => b.onclick = () => {
      const p = cDraft.pages[Number(b.dataset.prn)], card = b.closest('.pcard'), box = document.createElement('div'); if (card.querySelector('.pcard-rn')) return;
      box.className = 'pcard-rn'; box.innerHTML = `<input type="text" maxlength="120" aria-label="Page name" value="${esc(pnKnown[p] || '')}"><button type="button" class="sm primary" data-a="save">Save</button><button type="button" class="sm" data-a="ask">Ask Meta</button><button type="button" class="ghost sm" data-a="x">Cancel</button>`;
      card.appendChild(box); const inp = box.querySelector('input'); inp.focus(); inp.select();
      const done = (name) => { pnKnown[p] = name; drawDlgPages(); };
      box.querySelector('[data-a=x]').onclick = () => box.remove();
      box.querySelector('[data-a=save]').onclick = async () => { const v = inp.value.trim(); if (!v) { toast('Type the Page name'); return; } try { await api('/page-names/' + p, { method: 'PUT', body: { name: v } }); done(v); successBadge('Page renamed'); } catch (e) { toast(e.message); } };
      box.querySelector('[data-a=ask]').onclick = async (ev) => { ev.target.disabled = true; try { const r = await api('/page-names/' + p + '/ask', { method: 'POST' }); if (r.name) { done(r.name); successBadge('Meta says: ' + r.name); } else { toast('Meta does not give this Page’s name — open the Page and type its name'); ev.target.disabled = false; } } catch (e) { toast(e.message); ev.target.disabled = false; } };
      inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); box.querySelector('[data-a=save]').click(); } };
    });
    $('cPageCards').querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { const p = cDraft.pages[Number(b.dataset.rm)]; cDraft.pages = cDraft.pages.filter((x) => x !== p); delete cDraft.topics[p]; drawDlgPages(); });
    $('cPageCards').querySelectorAll('[data-tp]').forEach((sel) => sel.onchange = () => {
      const p = cDraft.pages[Number(sel.dataset.tp)], t = topics.find((x) => x.id === sel.value);
      if (t) cDraft.topics[p] = { id: t.id, title: t.title }; else cDraft.topics[p] = { id: '', title: '' }; // '' = chosen main chat, don't auto-match again
    });
    pageEditor($('cPages'), [], 'cpg', (add) => { const v = add[0]; if (v && !cDraft.pages.includes(v)) { cDraft.pages = [...cDraft.pages, v]; drawDlgPages(); loadDlgPageNames(); } });
    $('cpg-add').placeholder = cDraft.pages.length ? '+ Add another Page (name or ID)' : '+ Add a Page (name or ID)';
  }
  function drawDlgTopics() { /* topics now live inside each Page card */ }
  function drawDlgType() { document.querySelectorAll('#cType button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === cDraft.type))); }
  document.querySelectorAll('#cType button').forEach((b) => b.onclick = () => { cDraft.type = b.dataset.v; drawDlgType(); drawPlanSec(); setDirty(); });
  const setDirty = () => { if ($('cDirty')) $('cDirty').textContent = cEdit ? 'Unsaved changes' : ''; };
  $('cForm').addEventListener('input', setDirty); $('cForm').addEventListener('change', setDirty);
  function drawPlanSec() {
    const c = cEdit, on = !!c && cDraft.type !== 'live';
    $('cPlanSec').hidden = !on; if (!on) return;
    $('cPlanShowHint').textContent = $('cPlanShow').checked ? 'Shown under the numbers on the Clients page' : 'Hidden — tap Show plan on the client to bring it back';
  }
  $('cPlanShow').addEventListener('change', drawPlanSec);
  function drawTgStatus() {
    const el = $('cTgStatus'); if (!el) return; const on = !!cDraft.telegram;
    el.className = 'csf-tg ' + (on ? 'on' : 'off');
    el.innerHTML = `<span class="csf-tgic" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M21.5 4.5 2.5 11.8l6.2 2.1 2.3 6.6 3.4-4.1 5 3.7Z"/><path d="m8.7 13.9 9.5-6.8"/></svg></span><span><b>${on ? esc(cDraft.telegram_title || 'Telegram group') : 'No group yet'}</b><small>${on ? 'Reports and plans go here' : 'Reports and boost plans can only be copied until a group is picked'}</small></span>`;
  }
  function drawDlgTg() {
    const box = $('cTgBox'); drawTgStatus();
    if (!me || !me.telegram || !me.telegram.bot) { box.innerHTML = '<div class="note">The Telegram bot is not set up on the server yet (TELEGRAM_BOT_TOKEN in Railway), so groups can’t be picked. Reports can still be copied.</div>'; return; }
    const opts = tgChats.filter((t) => t.type !== 'topic');
    if (cDraft.telegram && !opts.some((o) => o.id === cDraft.telegram)) opts.push({ id: cDraft.telegram, title: cDraft.telegram_title || cDraft.telegram });
    box.innerHTML = `<div class="tgrow"><select id="cTg"><option value="">No group</option>${opts.map((o) => `<option value="${esc(o.id)}" ${o.id === cDraft.telegram ? 'selected' : ''}>${esc(o.title)}</option>`).join('')}</select><button type="button" id="cTgRefresh" title="Refresh list">↻ Refresh</button></div>
      <details class="linkhelp-d"><summary>How to connect a group or topic?</summary><div class="linkhelp"> add ${tgBot ? '<b>@' + esc(tgBot) + '</b>' : 'the bot'} to the client's Telegram group, send <code class="lcode" title="Tap to copy">/link${tgBot ? '@' + esc(tgBot) : ''} ${esc(tgCode)}</code> in the group, then tap <b>Refresh list</b>. Only people who linked a group see it, and teammates can each link the same group. To remove yourself, send <code>/unlink${tgBot ? '@' + esc(tgBot) : ''} ${esc(tgCode)}</code>. If nothing happens, make the bot an <b>admin</b> of the group. For a group with topics, also send the <b>/link</b> code inside each topic so it shows next to the Pages above.</div></details>`;
    const lc = box.querySelector('.lcode'); if (lc) lc.onclick = async () => { try { await navigator.clipboard.writeText(lc.textContent); toast('Copied — paste it in the Telegram group'); } catch (_) {} };
    $('cTg').onchange = () => { const o = opts.find((x) => x.id === $('cTg').value); cDraft.telegram = $('cTg').value; cDraft.telegram_title = o ? o.title : ''; drawDlgPages(); drawTgStatus(); };
    $('cTgRefresh').onclick = async () => { await loadChats(); drawDlgTg(); drawDlgPages(); toast(tgChats.length ? `${tgChats.length} group${tgChats.length > 1 ? 's' : ''} found` : 'No groups yet — add the bot to a group and send a message there.'); };
  }
  function openClientDlg(c, preset, opts = {}) {
    cEdit = c || null; cInline = !!opts.inline;
    cDraft = c ? { name: c.name, type: c.type, pages: [...new Set([...(c.pages || []), c.match].filter(Boolean))], telegram: c.telegram || '', telegram_title: c.telegram_title || '', topics: { ...(c.topics || {}) } }
      : { name: '', type: 'live', pages: [], telegram: '', telegram_title: '', topics: {}, ...(preset || {}) };
    $('cDlgTitle').textContent = c ? 'Edit ' + c.name : 'Add client';
    $('cName').value = cDraft.name; $('cSave').textContent = c ? 'Save changes' : 'Add client';
    $('cDel').hidden = !c; $('cPause').hidden = !c; if (c) $('cPause').textContent = c.archived ? 'Resume' : 'Pause';
    $('cDel').textContent = 'Delete'; $('cDel').dataset.arm = '';
    drawDlgType(); drawDlgPages(); drawDlgTg(); loadDlgPageNames();
    $('cDanger').hidden = !c; $('cDirty').textContent = '';
    $('cPlanShow').checked = !(c && c.plan && c.plan.hidden); $('cPlanTax').checked = !!(c && c.plan && c.plan.tax); drawPlanSec();
    $('cCancel').textContent = cInline ? 'Undo changes' : 'Cancel';
    const formEl = document.getElementById('cForm') || cFormEl;
    if (cInline && $('cdForm')) { $('cdForm').appendChild(formEl); return; } // shown inside the Clients tab's detail panel
    if (formEl.parentElement !== $('cDlg')) $('cDlg').appendChild(formEl);
    const d = $('cDlg'); if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    setTimeout(() => (c ? $('cpg-add') : $('cName')).focus(), 60);
  }
  // ---------- auto daily report ----------
  let arSet = null;
  function drawArState() { const el = $('cAutoState'); if (!arSet) { el.textContent = ''; return; } el.textContent = arSet.on ? arSet.time : 'Off'; el.classList.toggle('on', !!arSet.on); }
  async function loadAr() { try { arSet = await api('/auto-report'); drawArState(); } catch (_) {} }
  function drawAr() {
    $('arOn').checked = !!arSet.on; $('arOnTxt').textContent = arSet.on ? 'On' : 'Off'; $('arTime').value = arSet.time; $('arImg').checked = arSet.withImage !== false; if ($('arWeekly')) { $('arWeekly').checked = !!arSet.weekly; $('arMonthly').checked = !!arSet.monthly; }
    const list = clients.filter((c) => !c.archived).sort((a, b) => (!!b.telegram - !!a.telegram) || a.name.localeCompare(b.name));
    $('arList').innerHTML = list.map((c) => c.telegram
      ? `<label><input type="checkbox" data-ar="${c.id}" ${arSet.skip.includes(c.id) ? '' : 'checked'}><b>${esc(c.name)}</b><small>✈ ${esc(c.telegram_title || 'Telegram group')}</small></label>`
      : `<label class="off"><input type="checkbox" disabled><b>${esc(c.name)}</b><small>No Telegram group</small></label>`).join('') || '<div class="empty">No clients yet.</div>';
    const count = () => { $('arCount').textContent = `${document.querySelectorAll('#arList [data-ar]:checked').length} of ${list.filter((c) => c.telegram).length} with a group`; };
    document.querySelectorAll('#arList [data-ar]').forEach((x) => x.onchange = count); count();
    const l = arSet.last, t = (x) => new Date(x).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    $('arNote').innerHTML = !arSet.bot ? 'The Telegram bot is not set up on the server yet, so reports can’t be sent.'
      : l && l.at ? `<b>Last run ${esc(t(l.at))}:</b> sent ${l.sent.length}${l.sent.length ? ' (' + esc(l.sent.join(', ')) + ')' : ''}${l.already && l.already.length ? ` · ${l.already.length} already sent by hand` : ''}${l.noSpend ? ` · ${l.noSpend} with no spend` : ''}${l.failed && l.failed.length ? `<br>⚠ Failed: ${esc(l.failed.map((f) => f.name + ' — ' + f.error).join('; '))}` : ''}`
      : `Clients with no boost spend that day get nothing. A report you already sent by hand is not sent again. Time zone: ${esc(arSet.tz || me.tz)}.`;
  }
  const arBody = () => ({ on: $('arOn').checked, time: $('arTime').value, withImage: $('arImg').checked, weekly: !!($('arWeekly') && $('arWeekly').checked), monthly: !!($('arMonthly') && $('arMonthly').checked), skip: [...document.querySelectorAll('#arList [data-ar]')].filter((x) => !x.checked).map((x) => Number(x.dataset.ar)) });
  $('arOn').onchange = () => { $('arOnTxt').textContent = $('arOn').checked ? 'On' : 'Off'; };
  $('cAutoBtn').onclick = async () => {
    if (!arSet) await loadAr(); if (!arSet) return toast('Could not load the auto report settings.');
    drawAr(); const d = $('arDlg'); if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); } else d.setAttribute('open', '');
  };
  $('arSave').onclick = async () => {
    try { arSet = { ...arSet, ...(await api('/auto-report', { method: 'PUT', body: arBody() })) }; drawArState(); $('arDlg').close(); successBadge(arSet.on ? `Auto report on · ${arSet.time} every day` : 'Auto report off'); }
    catch (e) { toast(e.message); }
  };
  $('arRun').onclick = async () => {
    const b = $('arRun'); b.disabled = true; b.textContent = 'Sending…';
    try {
      const scr = arBody(), keep = arSet.on; const saved = await api('/auto-report', { method: 'PUT', body: { ...scr, on: keep } }); // use the ticks on screen
      const r = await api('/auto-report/run', { method: 'POST' });
      arSet = { ...arSet, ...saved, last: r }; drawAr(); $('arOn').checked = scr.on; $('arOnTxt').textContent = scr.on ? 'On' : 'Off';
      toast((r.warn ? `Numbers were NOT refreshed from Meta (${r.warn}) — ` : '') + (r.sent.length ? `Sent ${r.sent.length} report${r.sent.length === 1 ? '' : 's'}${r.noGroup && r.noGroup.length ? ` · ${r.noGroup.length} with spend but no Telegram group` : ''}${r.differs && r.differs.length ? ` · ${r.differs.length} differ from Meta` : ''}` : r.already.length ? 'Today’s reports were already sent.' : 'No client has boost spend today.'));
    } catch (e) { toast(e.message); } finally { b.disabled = false; b.textContent = 'Send now'; }
  };
  loadAr();

  // ---------- «ស្ថានភាពភ្ញៀវ PM» (owner, 11 Dec 2026): every PM's ADS BOX customers, the work done for them, the PM's notes ----------
  //   «I made this to follow the real state of our work with each client: when we work well, they pay on time.»
  let pcData = null, pcG = '', pcPM = '', pcUnl = false, pcBd = false, pcDbl = false; // pcDbl: «⚠ ហានិភ័យទ្វេ» — late / due ≤3 days and our work weak or mid // pcBd: «Client ក្នុង Boost Desk» checked against ADS BOX (owner, 11 Dec 2026)
  // owner, 11 Dec 2026: «only the clients linked to Boost Desk, and show how many are not linked yet» — the unlinked ones
  // are counted on a button that lists only them (so they can be linked); everything else counts the linked ones only
  // owner, 11 Dec 2026: the PM chips group by the Boost Desk account that owns the client (the real PM), not ADS BOX's
  // «PM» text — so «(គ្មាន PM)» and misspelled names (Phat Sophy) are no chips of their own
  const pcPmOf = (r) => (r.client && r.client.ownerName) || r.pm;
  const pcRows = () => ((pcData && pcData.rows) || []).filter((r) => (pcUnl ? !r.client : !!r.client));
  const pcMineMode = () => (document.body.dataset.site === 'pm' || document.body.dataset.site === 'mb') && !!me; // a PM's own list (/projectmanager «ភ្ញៀវរបស់ខ្ញុំ»); their MB too (owner, 13 Dec 2026)
  const PC_G = { over: ['🔴 ហួសកំណត់ មិនទាន់បង់', 'red', 'PM ត្រូវទាក់ទងឥឡូវ'], soon: ['🔴 ត្រូវបង់ក្នុង 3 ថ្ងៃ', 'red', 'ផ្ញើវិក្កយបត្រ / រំលឹក'], week: ['🟠 ត្រូវបង់ 4–7 ថ្ងៃ', 'org', 'ផ្ញើវិក្កយបត្រមុន 3 ថ្ងៃ'],
    new: ['🟡 ភ្ញៀវថ្មី ខែដំបូង', 'yel', 'ធានាបន្តខែទី 2'], miss: ['⚪ ទិន្នន័យខ្វះ', '', 'កែក្នុង ADS BOX / Boost Desk'], noab: ['🔗 Boost ខែនេះ តែមិនភ្ជាប់ ADS BOX', '', 'ជ្រើសភ្ញៀវ ADS BOX ហើយ «ភ្ជាប់»'], ok: ['🟢 ធម្មតា', 'ok', ''] };
  // ADS BOX customers to link a Boost Desk client to; one already linked can take another Page (owner, 11 Dec 2026: «2–3 Pages in Boost Desk, 1 in ADS BOX»)
  const pcAbOpts = () => ((pcData && pcData.rows) || []).filter((r) => !r.bdOnly && r.code).sort((a, b) => a.name.localeCompare(b.name))
    .map((r) => `<option value="${esc(r.key)}">${esc(r.code)} · ${esc(r.name)}${pcMineMode() ? '' : ` · ${esc(r.pm)}`}${r.client ? ' · + Page' : ''}</option>`).join('');
  const pcLinkBox = (cid) => `<div class="pc-link" data-lcid="${cid}"><select data-bdkey aria-label="ADS BOX customer"><option value="">ជ្រើសភ្ញៀវ ADS BOX…</option>${pcAbOpts()}</select><button type="button" class="sm" data-bdgo>ភ្ជាប់</button></div>`;
  function pcWireLinks(host) {
    host.querySelectorAll('[data-bdgo]').forEach((b) => b.onclick = async () => {
      const box = b.closest('[data-lcid]'), key = box.querySelector('[data-bdkey]').value; if (!key) { toast('ជ្រើសភ្ញៀវ ADS BOX ជាមុនសិន'); return; }
      b.disabled = true;
      try { pcData = await api(pcMineMode() ? '/pm-clients/link' : '/admin/pm-clients/link', { method: 'POST', body: { key, clientId: Number(box.dataset.lcid) } }); paintPmClients(); toast('បានភ្ជាប់'); }
      catch (e) { toast(e.message); b.disabled = false; }
    });
  }
  const PC_WORK = { good: ['ok', 'ការងារល្អ'], mid: ['warn', 'មធ្យម'], weak: ['bad', 'ការងារខ្សោយ'], idle: ['idle', 'មិនទាន់ Boost ខែនេះ'], none: ['idle', 'មិនភ្ជាប់ Boost Desk'] };
  const pcSafeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : ''); // review 11 Dec 2026: no javascript: links from ADS BOX
  const pcDouble = (r) => (r.group === 'over' || r.group === 'soon') && r.work && (r.work.level === 'weak' || r.work.level === 'mid');
  const pcRed = (r) => r.group === 'over' || r.group === 'soon' || r.group === 'week';
  const pcDmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '–');
  const pcWhen = (r) => r.daysLeft == null ? '' : r.paid ? '' : r.daysLeft < 0 ? `ហួស ${-r.daysLeft} ថ្ងៃ` : r.daysLeft === 0 ? 'ថ្ងៃនេះ' : `នៅ ${r.daysLeft} ថ្ងៃ`;
  // ---------- Owner view (owner, 13 Dec 2026: «I only want to know, team by team, which clients have a problem and what I should help with») ----------
  let pcOpenTeam = '', pcOwnerInit = false;
  const pcAsk = (r) => !!(r.note && /ជួយ/.test(r.note.help || ''));
  const pcRisky = (r) => !!(r.note && /ចង់ឈប់|ស្ទាក់ស្ទើរ|យឺតបង់/.test(r.note.real || ''));
  const pcProblem = (r) => pcRed(r) || pcRisky(r) || pcAsk(r);
  const pcAgo = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 60 ? `${Math.max(1, m)} នាទីមុន` : m < 1440 ? `${Math.round(m / 60)} ម៉ោងមុន` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
  function paintPcOwner(d, mine) {
    const host = $('pcOwner'), all = $('pcAll'), sum = $('pcAllSum');
    host.hidden = mine; sum.hidden = mine; if (mine) { all.open = true; all.classList.remove('pc-ownerall'); return; }
    // owner, 14 Dec 2026: «move the table below into the box above, and remove the box above» — the detailed table now sits
    // under the team cards, open, showing the chosen team; it is taken out before the view is redrawn and put back after
    all.open = true; if (all.parentElement !== host.parentElement) host.after(all);
    const rows = (d.rows || []).filter((r) => !r.paid || pcAsk(r));
    const probs = rows.filter(pcProblem), noAct = probs.filter((r) => !(r.note && r.note.action));
    const asks = rows.filter(pcAsk).sort((a, b) => (a.note.ack ? 1 : 0) - (b.note.ack ? 1 : 0) || String(b.note.at).localeCompare(String(a.note.at)));
    const waiting = asks.filter((r) => !r.note.ack).length;
    // teams: one card each, the ones with work left first; teams with no problem in one line
    const teams = {};
    for (const r of rows) { const t = pcPmOf(r) || '(គ្មាន PM)'; (teams[t] = teams[t] || []).push(r); }
    const list = Object.entries(teams).map(([t, rs]) => { const p = rs.filter(pcProblem); return { t, p, open: p.filter((r) => !(r.note && r.note.action)).length, dbl: p.filter(pcDouble).length, ask: p.filter(pcAsk).length }; })
      .sort((a, b) => b.ask - a.ask || b.open - a.open || b.p.length - a.p.length || a.t.localeCompare(b.t));
    const withP = list.filter((x) => x.p.length), clean = list.filter((x) => !x.p.length && x.t !== '(គ្មាន PM)');
    // the chosen team = the table's PM (set by a team card or the table's PM select); first time: the team with most to do
    if (pcOwnerInit) pcOpenTeam = pcPM;
    else { if (!withP.some((x) => x.t === pcOpenTeam)) pcOpenTeam = withP[0] ? withP[0].t : ''; pcOwnerInit = true; pcPM = pcOpenTeam; }
    const card = (x) => { const on = x.t === pcOpenTeam, done = x.p.length - x.open;
      return `<button type="button" class="pco-card${on ? ' on' : ''}" data-team="${esc(x.t)}" aria-pressed="${on}"><span class="pco-ch"><b>${esc(x.t)}</b>${x.ask ? `<span class="pco-n bad">🆘 ${x.ask}</span>` : ''}</span>
        <span class="pco-big">${x.p.length} <small>មានបញ្ហា</small></span><span class="pco-bar"><i style="width:${x.p.length ? Math.round(done / x.p.length * 100) : 0}%"></i></span>
        <span class="pco-cs${x.open ? ' bad' : ' ok'}">${x.open ? `${x.open} មិនទាន់មានសកម្មភាព` : 'មានសកម្មភាពគ្រប់'}${x.dbl ? ` · ⚠ ${x.dbl}` : ''}</span></button>`; };
    const recent = rows.filter((r) => r.note && r.note.at && (r.note.action || r.note.real)).sort((a, b) => String(b.note.at).localeCompare(String(a.note.at))).slice(0, 6);
    const v2 = isV2(); // the Admin redesign (owner, 14 Dec 2026): the 4 cards and a table of teams, as on the other Admin pages
    const kp = v2 ? `<div class="ar-tiles">${v2Card('ភ្ញៀវមានបញ្ហា', probs.length, 'ហួស / ជិតដល់ថ្ងៃបង់ · ស្ទាក់ស្ទើរ · ចង់ឈប់')}${v2Card('មិនទាន់មានសកម្មភាព', noAct.length, 'PM ត្រូវសរសេរមុនម៉ោង 16:30', noAct.length ? 'red' : '')}${v2Card('ហានិភ័យទ្វេ', probs.filter(pcDouble).length, 'ហួសថ្ងៃបង់ + ការងារយើងខ្សោយ', probs.filter(pcDouble).length ? 'amber' : '')}${v2Card('សុំជំនួយ រង់ចាំ', waiting, `${asks.length} សំណើ${asks.length && !waiting ? ' · ទទួលទាំងអស់' : ''}`, waiting ? 'red' : '')}</div>` : '';
    const trow = (x) => { const on = x.t === pcOpenTeam, done = x.p.length - x.open, pct = x.p.length ? Math.round(done / x.p.length * 100) : 0;
      return `<tr class="${on ? 'on' : ''}"><th scope="row"><span class="v2-team"><span class="avatar lb-tav">${initials(x.t)}</span><b>${esc(x.t)}</b></span></th><td class="num"><b>${x.p.length}</b></td><td><span class="v2-prog"><span class="num">${done} / ${x.p.length} មានសកម្មភាព</span><span class="v2-bar"><i class="ok" style="width:${Math.max(pct, 2)}%"></i></span></span></td><td class="num">${x.dbl || '–'}</td><td>${x.ask ? v2Pill('bad', `🆘 ${x.ask} សុំជំនួយ`) : x.open ? v2Pill('warn', `${x.open} គ្មានសកម្មភាព`) : v2Pill('ok', 'រួចរាល់')}</td><td><button type="button" class="ghost sm" data-team="${esc(x.t)}" aria-pressed="${on}">${on ? 'កំពុងមើល' : 'មើល'}</button></td></tr>`; };
    const teamsHtml = v2 ? `<section class="panel v2-teams"><div class="v2-th"><h2>ក្រុម · មានបញ្ហាច្រើននៅខាងលើ</h2>${clean.length ? `<span class="hint">គ្មានបញ្ហា៖ ${clean.map((x) => esc(x.t)).join(' · ')}</span>` : ''}</div><div class="tablewrap"><table class="v2-table"><thead><tr><th scope="col">ក្រុម (PM)</th><th scope="col">បញ្ហា</th><th scope="col">សកម្មភាព</th><th scope="col">ហានិភ័យទ្វេ</th><th scope="col">ស្ថានភាព</th><th scope="col"><span class="sr">មើល</span></th></tr></thead><tbody>${withP.map(trow).join('') || '<tr><td colspan="6" class="hint">គ្មានក្រុមណាមានបញ្ហាទេ</td></tr>'}</tbody></table></div></section>` : '';
    host.innerHTML = `${v2 ? kp : ''}<div class="pco-kpis"${v2 ? ' hidden' : ''}>
        <div class="pco-k"><span class="l">ភ្ញៀវមានបញ្ហា</span><b>${probs.length}</b><span class="hint">ហួស / ជិតដល់ថ្ងៃបង់ · ស្ទាក់ស្ទើរ · ចង់ឈប់</span></div>
        <div class="pco-k${noAct.length ? ' bad' : ''}"><span class="l">មិនទាន់មានសកម្មភាព</span><b>${noAct.length}</b><span class="hint">PM ត្រូវសរសេរមុនម៉ោង 16:30</span></div>
        <div class="pco-k"><span class="l">⚠ ហានិភ័យទ្វេ</span><b>${probs.filter(pcDouble).length}</b><span class="hint">ហួសថ្ងៃបង់ + ការងារយើងខ្សោយ</span></div>
        <div class="pco-k${waiting ? ' bad' : ' ok'}"><span class="l">សុំជំនួយ រង់ចាំ</span><b>${waiting}</b><span class="hint">${asks.length} សំណើ${asks.length && !waiting ? ' · ទទួលទាំងអស់' : ''}</span></div></div>
      <div class="pco-cols"><div class="pco-main">
        ${teamsHtml}<section class="pco-sec"${v2 ? ' hidden' : ''}><div class="pco-h"><h2>ក្រុមនីមួយៗ</h2><span class="hint">ក្រុមដែលមានការងារមិនទាន់ធ្វើ នៅខាងលើ · ចុចក្រុម ដើម្បីមើលភ្ញៀវ</span></div>
          <div class="pco-cards">${withP.map(card).join('') || '<div class="hint">គ្មានក្រុមណាមានបញ្ហាទេ 🎉</div>'}</div>
          ${clean.length ? `<p class="pco-clean">✅ គ្មានបញ្ហា៖ ${clean.map((x) => esc(x.t)).join(' · ')}</p>` : ''}</section>
        <div class="pco-slot" id="pcAllSlot"></div>

      </div><aside class="pco-side">
        <section class="pco-box"><h2>សុំជំនួយ</h2>${asks.length ? asks.map((r) => `<div class="pco-ask"><b>${esc(r.name)}</b><span class="hint">${esc(pcPmOf(r))} · ${esc(r.note.help)}${r.note.real ? ' · ' + esc(r.note.real) : ''}${r.note.reason ? ' · ' + esc(r.note.reason) : ''}</span>${r.note.action ? `<span class="hint">សកម្មភាព: ${esc(r.note.action)}</span>` : ''}
          ${r.note.ack ? `<span class="pco-ok">✓ ${esc(r.note.ack.by)} នឹងជួយ</span>` : `<button type="button" class="primary sm" data-ack="${esc(r.key)}">✋ ខ្ញុំនឹងជួយ</button>`}</div>`).join('') : '<p class="hint">គ្មាន PM ឬ MB សុំជំនួយទេ</p>'}
          <p class="hint pco-foot">សំណើថ្មីផ្ញើទៅ Telegram របស់អ្នកភ្លាមៗ</p></section>
        <section class="pco-box"><h2>PM / MB ទើបសរសេរ</h2>${recent.length ? recent.map((r) => `<div class="pco-rec"><span class="hint">${pcAgo(r.note.at)}</span><span><b>${esc(r.note.by || '')}</b> · ${esc(r.name)}<br><span class="hint">${esc(r.note.action || r.note.real)}</span></span></div>`).join('') : '<p class="hint">មិនទាន់មាន</p>'}</section>
      </aside></div>`;
    $('pcAllSlot').append(all); sum.hidden = true;
    // owner, 14 Dec 2026: the table sits in the empty space under the team cards, without its two filter rows (status
    // chips; 🗂 / 🔗 / PM / search / ticks) — the team card is the only choice; filters kept at their defaults
    all.classList.add('pc-ownerall'); pcG = ''; pcDbl = false; pcUnl = false; pcBd = false;
    ['pcQ'].forEach((id) => { if ($(id)) $(id).value = ''; }); ['pcNoAct', 'pcHelp', 'pcWeak', 'pcOk'].forEach((id) => { if ($(id)) $(id).checked = false; });
    host.querySelectorAll('[data-team]').forEach((b) => b.onclick = () => { pcOpenTeam = b.dataset.team; pcPM = pcOpenTeam; pcG = ''; paintPmClients(); });
    host.querySelectorAll('[data-ack]').forEach((b) => b.onclick = async () => { b.disabled = true;
      try { const a = await api('/admin/pm-clients/ack', { method: 'POST', body: { key: b.dataset.ack } }); const r = pcData.rows.find((x) => x.key === b.dataset.ack); if (r && r.note) r.note.ack = a; paintPcOwner(pcData, false); toast('PM នឹងឃើញថាលោកអ្នកនឹងជួយ'); }
      catch (e) { toast(e.message); b.disabled = false; } });
  }
  async function loadPmClients(fresh) {
    if (!me || (!me.canAdmin && !pcMineMode())) return;
    try { pcData = pcMineMode() ? await api('/pm-clients') : fresh ? await api('/admin/pm-clients/refresh', { method: 'POST' }) : await api('/admin/pm-clients'); }
    catch (e) { $('pcAlert').hidden = false; $('pcAlert').textContent = e.message; if (!pcData) $('pcBody').innerHTML = `<tr><td colspan="6" class="hint">${esc(e.message)}</td></tr>`; return; }
    paintPmClients();
  }
  function paintPmClients() {
    const d = pcData; if (!d) return;
    const mine = pcMineMode(); $('tab-pmclients').querySelector('h1').textContent = mine ? 'My clients' : 'ស្ថានភាពភ្ញៀវ PM'; // owner, 14 Dec 2026: the name in English; Khmer mode still says ភ្ញៀវរបស់ខ្ញុំ (i18n) $('pcRefresh').hidden = mine; $('pcPms').hidden = mine;
    paintPcOwner(d, mine);
    const at = d.at ? new Date(d.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    $('pcSub').textContent = !d.on ? 'ADS BOX មិនទាន់ភ្ជាប់ (ADS_BOX_KEY)' : d.at ? `ទិន្នន័យពី ADS BOX · ខែនេះ · ទាញ ${at} (ស្វ័យប្រវត្តិរៀងរាល់ 15 នាទី) · ការងារពី Boost Desk` : 'មិនទាន់ទាញពី ADS BOX — ចុច ⟳';
    const al = $('pcAlert'); al.hidden = !d.error; if (d.error) al.textContent = `⚠ ADS BOX មិនឆ្លើយ (${d.error.error}) — បង្ហាញបញ្ជីចុងក្រោយ`;
    const inPm = (r) => !pcPM || pcPmOf(r) === pcPM, rows = pcRows();
    const unl = (d.rows || []).filter((r) => !r.client && inPm(r)).length, ub = $('pcUnl');
    ub.hidden = !unl && !pcUnl; ub.classList.toggle('on', pcUnl); ub.setAttribute('aria-pressed', String(pcUnl));
    // owner, 11 Dec 2026: «only clients boosting this month» — a client with no Boost spend this month is not listed or counted
    const bd = (d.bdClients || []).filter((c) => c.spend > 0 && (!pcPM || (c.ownerName || '') === pcPM)), bdOff = bd.filter((c) => !c.adsBox.length).length, bb = $('pcBd');
    bb.hidden = !d.bdClients; bb.classList.toggle('on', pcBd); bb.setAttribute('aria-pressed', String(pcBd));
    bb.innerHTML = pcBd ? '← ត្រឡប់ទៅភ្ញៀវ ADS BOX' : `🗂 Client Boost ខែនេះ ${bd.length} · មិនភ្ជាប់ ADS BOX <b>${bdOff}</b>`; bb.onclick = () => { pcBd = !pcBd; paintPmClients(); };
    $('pcMainPanel').hidden = pcBd; $('pcBdPanel').hidden = !pcBd; ub.hidden = ub.hidden || pcBd;
    // one line to check against the Dashboard (operations plan 6.1, 11 Dec 2026)
    { const lk = bd.length - bdOff, rr = rows.filter((r) => pcRed(r) && inPm(r)), ra = rr.filter((r) => r.note && r.note.action).length, dbl = rows.filter((r) => pcDouble(r) && inPm(r)).length;
      $('pcSum').innerHTML = `<span>Boost ខែនេះ <b>${bd.length}</b></span><span>✓ ភ្ជាប់ ADS BOX <b>${lk}</b></span><span class="${bdOff ? 'bad' : ''}">✗ មិនភ្ជាប់ <b>${bdOff}</b></span><span class="${rr.length && ra < rr.length ? 'bad' : 'ok'}">🔴🟠 មានសកម្មភាព <b>${ra}/${rr.length}</b>${rr.length ? ` (${Math.round(ra / rr.length * 100)}%)` : ''}</span>`
        + (dbl || pcDbl ? `<button type="button" class="pc-dbl${pcDbl ? ' on' : ''}" id="pcDblBtn" aria-pressed="${pcDbl}">⚠ ហានិភ័យទ្វេ <b>${dbl}</b> — ហួស + ការងារយើងមិនទាន់ល្អ</button>` : '');
      const db = $('pcDblBtn'); if (db) db.onclick = () => { pcDbl = !pcDbl; pcG = ''; paintPmClients(); };
      $('pcSum').hidden = true; } // owner, 13 Dec 2026: the same numbers are on top and in the filters
    if (pcBd) pcBdTable(bd);
    ub.innerHTML = pcUnl ? '← ត្រឡប់ទៅភ្ញៀវដែលភ្ជាប់ Boost Desk' : `🔗 មិនទាន់ភ្ជាប់ Boost Desk <b>${unl}</b>`; ub.onclick = () => { pcUnl = !pcUnl; pcG = ''; paintPmClients(); };
    const n = (g) => rows.filter((r) => r.group === g && inPm(r)).length;
    const need = rows.filter((r) => pcRed(r) && inPm(r)), done = need.filter((r) => r.note && r.note.action).length;
    const lateWeak = rows.filter((r) => (r.group === 'over' || r.group === 'soon') && inPm(r) && (r.work.level === 'weak' || r.work.level === 'mid')).length;
    // owner, 13 Dec 2026: «remove what is not important, merge what can be merged» — the five tiles, ⚠ and the progress are one row of filters
    const dblN = rows.filter((r) => pcDouble(r) && inPm(r)).length, SHORT = { over: '🔴 ហួសកំណត់', soon: '🔴 ក្នុង 3 ថ្ងៃ', week: '🟠 4–7 ថ្ងៃ', new: '🟡 ភ្ញៀវថ្មី', miss: '⚪ ទិន្នន័យខ្វះ' };
    $('pcTiles').innerHTML = `<span class="pc-fl">ស្ថានភាព</span><button type="button" class="pc-f${!pcG && !pcDbl ? ' on' : ''}" data-g="" aria-pressed="${!pcG && !pcDbl}">ទាំងអស់</button>`
      + ['over', 'soon', 'week', 'new', 'miss'].map((g) => `<button type="button" class="pc-f ${PC_G[g][1]}${pcG === g ? ' on' : ''}" data-g="${g}" aria-pressed="${pcG === g}" title="${esc(PC_G[g][2])}">${SHORT[g]} <b>${n(g)}</b></button>`).join('')
      + (dblN ? `<button type="button" class="pc-f red${pcDbl ? ' on' : ''}" id="pcDblChip" aria-pressed="${pcDbl}" title="ហួស / ជិតដល់ថ្ងៃបង់ + ការងារយើងមិនទាន់ល្អ">⚠ ហានិភ័យទ្វេ <b>${dblN}</b></button>` : '')
      + (mine ? `<span class="pc-fprog">🔴🟠 មានសកម្មភាព <b>${done} / ${need.length}</b></span>` : '');
    { const dc = $('pcDblChip'); if (dc) dc.onclick = () => { pcDbl = !pcDbl; pcG = ''; paintPmClients(); }; }
    $('pcTiles').querySelectorAll('[data-g]').forEach((b) => b.onclick = () => { pcG = b.dataset.g && pcG !== b.dataset.g ? b.dataset.g : ''; if (!b.dataset.g) pcDbl = false; paintPmClients(); });
    const by = {}; for (const r of rows) { const x = by[pcPmOf(r)] = by[pcPmOf(r)] || { n: 0, red: 0 }; x.n++; if (r.group === 'over' || r.group === 'soon') x.red++; }
    $('pcPms').innerHTML = `<button type="button" class="pc-chip${!pcPM ? ' on' : ''}" data-pm="">PM ទាំងអស់ (${rows.length})</button>` + Object.entries(by).sort((a, b) => b[1].red - a[1].red || b[1].n - a[1].n || a[0].localeCompare(b[0]))
      .map(([p, v]) => `<button type="button" class="pc-chip${pcPM === p ? ' on' : ''}" data-pm="${esc(p)}">${esc(p)} · ${v.n}${v.red ? ` <b>🔴 ${v.red}</b>` : ''}</button>`).join('');
    $('pcPms').querySelectorAll('[data-pm]').forEach((b) => b.onclick = () => { pcPM = b.dataset.pm; paintPmClients(); });
    { const sel = $('pcPmSel'); $('pcPms').hidden = true; sel.hidden = mine; // the PM chips are one select now (owner, 13 Dec 2026)
      sel.innerHTML = `<option value="">PM ទាំងអស់ (${rows.length})</option>` + Object.entries(by).sort((a, b) => a[0].localeCompare(b[0])).map(([p, v]) => `<option value="${esc(p)}"${pcPM === p ? ' selected' : ''}>${esc(p)} · ${v.n}${v.red ? ` · 🔴 ${v.red}` : ''}</option>`).join('');
      sel.onchange = () => { pcPM = sel.value; paintPmClients(); }; }
    pcTable();
  }
  // every Boost Desk client, ✓ linked to an ADS BOX customer or ✗ not; ✗ with spend this month first; link from here
  function pcBdTable(all) {
    const q = $('pcQ').value.trim().toLowerCase(), bd = q ? all.filter((c) => [c.name, c.ownerName, ...c.adsBox.map((a) => a.code + ' ' + a.name)].join(' ').toLowerCase().includes(q)) : all;
    const free = ((pcData && pcData.rows) || []).filter((r) => !r.bdOnly && r.code);
    $('pcBdBody').innerHTML = bd.map((c) => `<tr data-cid="${c.id}">
      <td><b>${esc(c.name)}</b>${c.telegram ? '' : ' <span class="pc-pill idle">គ្មានគ្រុប</span>'}</td>
      <td>${esc(c.ownerName || '–')}</td>
      <td>${c.adsBox.length ? c.adsBox.map((a) => `<div><span class="pc-pill ok">✓</span> ${esc(a.code || '–')} · ${esc(a.name)}${a.main === false ? ' <span class="hint">(Page បន្ថែម)</span>' : ''}</div>`).join('') + (c.adsBox.length > 1 ? `<div><span class="pc-pill warn">ADS BOX ${c.adsBox.length} នាក់ → Client តែមួយ</span></div>` : '') : '<span class="pc-pill bad">✗ មិនភ្ជាប់ ADS BOX</span>'}${c.code && c.codeShared ? `<div><span class="pc-pill bad">កូដ ${esc(c.code)} នៅលើ Client 2 — ផ្ដាច់មួយ</span></div>` : c.code && !c.adsBox.length && !c.codeKnown ? `<div><span class="pc-pill warn">កូដ ${esc(c.code)} មិនមានក្នុង ADS BOX ខែនេះ</span></div>` : ''}${c.code ? `<div><button type="button" class="linkbtn pc-unlink" data-unlink="${c.id}">ផ្ដាច់ ${esc(c.code)}</button></div>` : ''}</td>
      <td class="r num">${c.spend > 0 ? `${money(c.spend)}<div class="hint">${c.spendDays} ថ្ងៃ</div>` : '<span class="hint">–</span>'}</td>
      <td>${!c.adsBox.length && !c.code && free.length ? pcLinkBox(c.id) : ''}</td></tr>`).join('')
      || '<tr><td colspan="5" class="hint">គ្មាន Client</td></tr>';
    pcWireLinks($('pcBdBody'));
    $('pcBdBody').querySelectorAll('[data-unlink]').forEach((b) => b.onclick = async () => {
      b.disabled = true;
      try { pcData = await api(pcMineMode() ? '/pm-clients/unlink' : '/admin/pm-clients/unlink', { method: 'POST', body: { clientId: Number(b.dataset.unlink) } }); paintPmClients(); toast('បានផ្ដាច់ · អាចភ្ជាប់ម្ដងទៀត'); }
      catch (e) { toast(e.message); b.disabled = false; }
    });
    $('pcCount').textContent = `${bd.length} Client`;
  }
  const pcSel = (k, list, v, ph) => `<select data-f="${k}" aria-label="${esc(ph)}"><option value="">${esc(ph)}</option>${list.map((x) => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
  function pcTable() {
    const d = pcData; if (!d) return;
    const q = $('pcQ').value.trim().toLowerCase(), noAct = $('pcNoAct').checked, help = $('pcHelp').checked, weak = $('pcWeak').checked, okToo = $('pcOk').checked || pcG === 'ok';
    const list = pcRows().filter((r) => (!pcDbl || pcDouble(r)) && (!pcG || r.group === pcG) && (okToo || r.group !== 'ok') && (!pcPM || pcPmOf(r) === pcPM) && (!noAct || !(r.note && r.note.action))
      && (!help || /ជួយ/.test((r.note && r.note.help) || '')) && (!weak || r.work.level === 'weak' || r.work.level === 'mid')
      && (!q || [r.name, r.code, r.mb, r.page].join(' ').toLowerCase().includes(q)));
    if (!pcBd) $('pcCount').textContent = `${list.length} នាក់`;
    let html = '';
    for (const g of d.groups) {
      const xs = list.filter((r) => r.group === g); if (!xs.length) continue;
      html += `<tr class="pc-grp"><td colspan="3">${PC_G[g][0]} · ${xs.length}</td></tr>` + xs.map((r) => {
        const w = r.work || {}, [wc, wl] = PC_WORK[w.level] || PC_WORK.none, nt = r.note || {};
        const workTxt = w.level === 'none' ? '' : `<div class="hint">Report ${w.reported || 0} / ${w.spendDays || 0} ថ្ងៃ Boost${w.lastReport ? ` · ចុងក្រោយ ${pcDmy(w.lastReport)}` : ''}</div><div class="hint">${w.orders != null ? `${w.orders} orders${w.cpo != null ? ` · ${money(w.cpo)}/order` : ''} · ` : ''}${money(w.spend || 0)} · ${w.telegram ? '✈ គ្រុប ✓' : '<span class="pc-no">✈ គ្មានគ្រុប</span>'}</div>`;
        return `<tr data-key="${esc(r.key)}">
          <td><b>${esc(r.name)}</b><div class="hint">${esc(r.code || '–')}${pcSafeUrl(r.link) ? ` · <a href="${esc(pcSafeUrl(r.link))}" target="_blank" rel="noopener">ផេក ↗</a>` : ''}${r.client ? ` · <button type="button" class="linkbtn pc-open" data-cid="${r.client.id}" data-owner="${esc(r.client.owner)}">Boost Desk</button>` : ''}</div>${r.pages && r.pages.length > 1 ? `<div class="hint" title="${esc(r.pages.map((c) => c.name).join(' · '))}">📄 ${r.pages.length} Page ក្នុង Boost Desk</div>` : ''}${r.dupCode ? '<div><span class="pc-pill bad">កូដនៅលើ Client 2 — ផ្ដាច់មួយក្នុង 🗂</span></div>' : ''}${r.missing.length ? `<div class="pc-miss">${r.missing.map((m) => `<span class="pc-pill idle">${esc(m)}</span>`).join('')}</div>` : ''}<div class="pc-who">${esc(r.pm)}${r.bdOnly || !r.mb || r.mb === '(គ្មាន)' ? '' : ` · MB ${esc(r.mb)}`}${r.service ? ` · ${esc(r.service)}` : ''}${r.status ? ` · ${esc(r.status)}` : ''}</div></td>
          <td><span class="pc-pill ${wc}">${wl}</span>${workTxt}${r.bdOnly ? `<div><span class="pc-pill idle">មិនមានក្នុង ADS BOX</span></div>${pcLinkBox(r.client.id)}` : ''}${!r.client && r.code && pcMineMode() ? `<div class="pc-link"><select data-link aria-label="ភ្ជាប់ទៅ Client"><option value="">ភ្ជាប់ទៅ Client…</option>${clients.filter((c) => !c.archived).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select><button type="button" class="sm" data-linkgo>ភ្ជាប់</button></div>` : ''}</td>
          <td class="pc-in"><div class="pc-ed">${pcSel('real', d.lists.real, nt.real, 'ស្ថានភាពភ្ញៀវ…')}<button type="button" class="pc-sos${/ជួយ/.test(nt.help || '') ? ' on' : ''}" data-sos aria-pressed="${/ជួយ/.test(nt.help || '')}" title="ផ្ញើទៅ OM / CEO តាម Telegram">🆘 សុំជំនួយ</button>
            <input class="w" data-f="action" maxlength="300" placeholder="សរសេរខ្លីៗ៖ បញ្ហា ឬអ្វីដែលបានធ្វើ…" value="${esc(nt.action || '')}" aria-label="សកម្មភាព">
            <input type="hidden" data-f="reason" value="${esc(nt.reason || '')}"><input type="hidden" data-f="follow" value="${esc(nt.follow || '')}"><input type="hidden" data-f="help" value="${esc(nt.help || '')}">
            ${nt.ack ? `<span class="pc-ack">✋ ${esc(nt.ack.by)} នឹងជួយ</span>` : ''}${nt.by ? `<span class="pc-saved">✓ ${esc(nt.by)} · ${esc(new Date(nt.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span>` : pcRed(r) ? '<span class="pc-todo">មិនទាន់មានសកម្មភាព</span>' : ''}</div></td></tr>`;
      }).join('');
    }
    $('pcBody').innerHTML = html || `<tr><td colspan="3" class="hint">${pcRows().length ? 'គ្មានភ្ញៀវតាមការជ្រើសនេះ' : 'មិនទាន់មានទិន្នន័យពី ADS BOX'}</td></tr>`;
    $('pcBody').querySelectorAll('tr[data-key]').forEach((tr) => {
      // owner, 13 Dec 2026: «too complicated — let them write or pick one or two things»: a status, one line of text, and 🆘
      const save = async () => {
        const body = { key: tr.dataset.key }; tr.querySelectorAll('[data-f]').forEach((x) => { body[x.dataset.f] = x.value; });
        try { const n = await api(pcMineMode() ? '/pm-clients/note' : '/admin/pm-clients/note', { method: 'PUT', body }); const r = pcData.rows.find((x) => x.key === body.key); if (r) r.note = n; paintPmClients(); toast(/ជួយ/.test(n.help || '') ? 'បានរក្សាទុក · បានសុំជំនួយ' : 'បានរក្សាទុក'); }
        catch (e) { toast(e.message); }
      };
      tr.querySelectorAll('[data-f]').forEach((el) => el.onchange = save);
      const sos = tr.querySelector('[data-sos]');
      if (sos) sos.onclick = () => { const h = tr.querySelector('[data-f=help]'); h.value = /ជួយ/.test(h.value) ? 'ទេ' : 'ចង់ឲ្យ OM ជួយ'; save(); };
    });
    pcWireLinks($('pcBody'));
    $('pcBody').querySelectorAll('[data-linkgo]').forEach((b) => b.onclick = async () => {
      const tr = b.closest('tr'), cid = Number(tr.querySelector('[data-link]').value); if (!cid) { toast('ជ្រើស Client ជាមុនសិន'); return; }
      b.disabled = true; try { pcData = await api('/pm-clients/link', { method: 'POST', body: { key: tr.dataset.key, clientId: cid } }); paintPmClients(); toast('បានភ្ជាប់ · ការងារខែនេះនឹងបង្ហាញ'); } catch (e) { toast(e.message); b.disabled = false; }
    });
    $('pcBody').querySelectorAll('.pc-open').forEach((b) => b.onclick = () => { if (b.dataset.owner === (me && me.id)) { showTab('clients'); selectClient(Number(b.dataset.cid)); } else toast('ភ្ញៀវនេះនៅក្នុង Boost Desk របស់ PM ផ្សេង'); });
  }
  ['pcQ', 'pcNoAct', 'pcHelp', 'pcWeak', 'pcOk'].forEach((id) => { $(id).oninput = () => (pcBd ? paintPmClients() : pcTable()); });
  $('pcRefresh').onclick = async () => { const b = $('pcRefresh'); b.disabled = true; b.textContent = 'កំពុងទាញ…'; try { await loadPmClients(true); } finally { b.disabled = false; b.textContent = '⟳ ទាញពី ADS BOX'; } };
  $('pcCsv').onclick = () => {
    if (!pcData) return;
    const cols = ['អាទិភាព', 'PM', 'MB ជួយ', 'កូដ', 'ឈ្មោះភ្ញៀវ', 'Link ផេក', 'សេវា', 'ស្ថានភាព (ប្រព័ន្ធ)', 'ការបង់ប្រាក់', 'ថ្ងៃបង់', 'ពេលវេលា', 'ទិន្នន័យខ្វះ', 'ការងារ', 'Report / ថ្ងៃ Boost', 'Orders', 'ស្ថានភាពពិត', 'មូលហេតុ', 'សកម្មភាព', 'ថ្ងៃតាមដាន', 'ត្រូវការជំនួយ?'];
    const cell = (v) => { let t = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; }; // no formulas when opened in Excel
    const lines = [cols.map(cell).join(',')].concat(pcRows().map((r) => { const w = r.work || {}, nt = r.note || {}; return [PC_G[r.group][0], r.pm, r.mb, r.code, r.name, r.link, r.service, r.status, r.paid ? (r.slip === 'pending' ? 'ស្លីប ABA រង់ចាំ' : 'បានបង់') : 'មិនទាន់បង់', r.payDate, pcWhen(r), r.missing.join('; '), (PC_WORK[w.level] || PC_WORK.none)[1], w.spendDays != null ? `${w.reported || 0}/${w.spendDays}` : '', w.orders != null ? w.orders : '', nt.real, nt.reason, nt.action, nt.follow, nt.help].map(cell).join(','); }));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })); a.download = `PM_Client_Status_${(pcData.today || '').replace(/-/g, '')}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // ---------- today's to-do (Dashboard) ----------
  const TODO_IC = { report: '📨', nogroup: '✈️', invoice: '🧾', unpaid: '⏳' };
  let todoHidden = false; try { todoHidden = localStorage.getItem('bd-todo') === 'hide'; } catch (_) {}
  // ---------- PM Dashboard home (owner, 11 Dec 2026): to-do ①–⑥, today's results, clients to look at, report trend, schedule ----------
  let pmHomeData = null, pmStatus = {};
  const PM_ST = { yest: ['warn', 'Report ម្សិលមិញ'], nogroup: ['bad', 'គ្មានគ្រុប Telegram'], sent: ['ok', '✓ Sent'], checked: ['idle', 'Checked'], missing: ['brand', 'មិនទាន់ Boost'] };
  async function loadPmHome(fresh) {
    const site = document.body.dataset.site;
    if (site !== 'pm' && site !== 'mb') return;
    const host = $('pmHome'); if (!host) return;
    host.hidden = false; document.body.classList.add('pm-home');
    // owner, 11 Dec redesign: now banner → today's work → period bar + one numbers strip → Clients table | trend + Live
    const tbl = $('dTableTitle') && $('dTableTitle').closest('.panel'), prow = host.querySelector('.pmh-row');
    if (tbl && prow && tbl.parentElement !== prow) { prow.prepend(tbl); tbl.classList.add('pmh-clients'); }
    const per = document.querySelector('#tab-dashboard .perbar'), sum = $('dSpend') && $('dSpend').closest('.summary');
    if (prow && per && per.parentElement !== host) { prow.before(per); if (sum) prow.before(sum); }
    if (!loadPmHome.idleSet) { loadPmHome.idleSet = true; const hi = $('dShowIdle'); if (hi && !hi.checked) { hi.checked = true; renderDash(); } }
    const ab = $('dAttBtn'); if (ab) ab.hidden = true;
    let d; try { d = await api('/pm-home' + (fresh ? '?fresh=1' : '')); } catch (e) { $('pmhAttBody').innerHTML = `<tr><td colspan="4" class="hint">${esc(e.message)}</td></tr>`; return; }
    pmHomeData = d; paintPmHome(d);
  }
  function paintPmHome(d) {
    const t = d.todo, r = d.results, n = (x) => Number(x || 0).toLocaleString('en-US');
    const bar = (el, a, b) => { const p = b ? a / b : 1; el.style.width = Math.max(2, Math.round(p * 100)) + '%'; el.className = p >= 0.8 ? 'ok' : p >= 0.5 ? 'mid' : ''; };
    $('pmhUrgN').textContent = n(t.urgent); $('pmhUrg').classList.toggle('is-bad', t.urgent > 0);
    $('pmhUrgT').textContent = t.urgent ? t.urgentText : 'គ្មានភ្ញៀវ Urgent ទេ';
    $('pmhUrgGo').hidden = !t.urgentId;
    $('pmhUrgGo').onclick = () => { if (t.urgentId) { showTab('clients'); selectClient(t.urgentId); } };
    $('pmhChkN').textContent = n(t.checked); $('pmhChkD').textContent = n(t.active); bar($('pmhChkBar'), t.checked, t.active);
    $('pmhRepGo').hidden = !(t.yDue - t.ySent); $('pmhRepGo').onclick = () => { rpDay = d.yest; location.hash = 'reports'; showTab('reports'); };
    $('pmhRepN').textContent = n(t.ySent); $('pmhRepD').textContent = n(t.yDue); bar($('pmhRepBar'), t.ySent, t.yDue);
    $('pmhPriceN').textContent = n(t.noPrice); $('pmhPriceGo').hidden = !t.noPriceId;
    $('pmhPriceGo').onclick = () => { if (t.noPriceId) { showTab('clients'); selectClient(t.noPriceId); } };
    const tDue = t.tDue != null ? t.tDue : t.tUnsent || 0, tSent = t.tSent != null ? t.tSent : 0;
    $('pmhTodN').textContent = n(tSent); $('pmhTodD').textContent = n(tDue); bar($('pmhTodBar'), tSent, tDue);
    $('pmhTodGo').hidden = !t.tUnsent; $('pmhTodGo').onclick = () => { rpDay = d.today; location.hash = 'reports'; showTab('reports'); };
    $('pmhPaidN').textContent = t.unpaid == null ? '–' : n(t.unpaid); $('pmhPaidGo').onclick = () => { location.hash = 'pmclients'; showTab('pmclients'); };
    const cmp = (now, y, lowerIsBetter) => (y == null || now == null ? '' : now === y ? '' : (now < y) === !!lowerIsBetter ? 'good' : '');
    { $('pmhOrders').textContent = n(r.orders); $('pmhOrdersY').textContent = `ថ្ងៃនេះ · ម្សិលមិញ ${n(r.yOrders)}`; $('pmhCpo').textContent = r.cpo != null ? money(r.cpo) : '–'; }
    const cy = $('pmhCpoY'); cy.className = 'sub ' + cmp(r.cpo, r.yCpo, true);
    cy.textContent = 'ថ្ងៃនេះ · ' + (r.yCpo == null ? 'ម្សិលមិញ –' : r.cpo != null && r.cpo < r.yCpo ? `ថោកជាងម្សិលមិញ (${money(r.yCpo)})` : `ម្សិលមិញ ${money(r.yCpo)}`);
    $('pmhLives').textContent = n(r.lives); $('pmhCmts').textContent = n(r.comments);
    const lr = $('pmhLvRep'); lr.textContent = `${n(r.livesReported)} / ${n(r.lives)}`; lr.className = 'pmh-pill ' + (!r.lives || r.livesReported >= r.lives ? 'ok' : 'bad');
    const now = (typeof dData !== 'undefined' && dData ? dData.clients : []).filter((c) => { try { return hasL(c) && liveNow(c); } catch (_) { return false; } });
    $('pmhLvNow').innerHTML = now.map((c) => `<div class="pmh-lvrow"><span><span class="chip livenow">Live now</span> ${esc(c.name)}</span></div>`).join('');
    pmStatus = d.status || {}; if (typeof dData !== 'undefined' && dData) renderDash();
    // send all: yesterday's unsent first (due by 10:30), else today's
    const yLeft = t.yDue - t.ySent, sendDay = yLeft > 0 ? d.yest : d.today, left = yLeft > 0 ? yLeft : t.tUnsent;
    const sb = $('pmhSendAll'); sb.textContent = left ? `ផ្ញើរបាយការណ៍${yLeft > 0 ? 'ម្សិលមិញ' : 'ថ្ងៃនេះ'}ទាំងអស់ (${left})` : '✓ របាយការណ៍ផ្ញើរួច'; sb.disabled = !left;
    sb.onclick = () => { rpDay = sendDay; location.hash = 'reports'; showTab('reports'); };
    $('pmhAttN').textContent = d.attentionTotal ? `ភ្ញៀវត្រូវមើល ${d.attentionTotal}` : '';
    const pill = (a) => (a.level === 'bad' ? ['bad', 'Urgent'] : /report/.test(a.kind) ? ['', 'Report'] : a.kind === 'missing' ? ['idle', 'មិនទាន់ Boost'] : ['', 'Warning']);
    $('pmhAttBody').innerHTML = d.attention.length ? d.attention.map((a) => { const [c, l] = pill(a); return `<tr data-cid="${a.id}" tabindex="0" title="${esc(a.text)}"><td><span class="pmh-pill ${c}">${esc(l)}</span></td><td class="nm">${esc(a.name)}</td><td class="why">${esc(a.text)}</td><td class="r">${money(a.spend)}</td></tr>`; }).join('')
      : '<tr><td colspan="4" class="hint">🎉 គ្មានភ្ញៀវត្រូវមើលទេ</td></tr>';
    $('pmhAttBody').querySelectorAll('tr[data-cid]').forEach((tr) => { const go = () => { showTab('clients'); selectClient(Number(tr.dataset.cid)); }; tr.onclick = go; tr.onkeydown = (e) => { if (e.key === 'Enter') go(); }; });
    // 6-day report line, goal 80%
    const pts = d.days.map((x) => ({ day: x.day, rate: x.due ? x.sent / x.due : null, sent: x.sent, due: x.due }));
    const W = 300, X0 = 44, X1 = 284, yOf = (v) => 126 - (v || 0) * 120, xOf = (i) => (pts.length > 1 ? X0 + (X1 - X0) * i / (pts.length - 1) : X0);
    const p = pts.map((x, i) => [xOf(i), yOf(x.rate)]), pct = (v) => (v == null ? '–' : Math.round(v * 100) + '%');
    $('pmhTrSub').textContent = `${pts.length ? Number(pts[0].day.slice(8)) + '–' + Number(pts[pts.length - 1].day.slice(8)) : ''} · គោលដៅ 80%`;
    $('pmhChart').innerHTML = `<svg viewBox="0 0 ${W} 150" role="img" aria-label="Reports sent, last 6 days: ${pts.map((x) => pct(x.rate)).join(', ')}, goal 80%">
      <line x1="28" y1="30" x2="296" y2="30" stroke="var(--muted)" stroke-dasharray="4 4" opacity=".6"/><text x="0" y="34" font-size="10" fill="var(--muted)">80%</text>
      <line x1="28" y1="126" x2="296" y2="126" stroke="var(--line)"/><text x="6" y="130" font-size="10" fill="var(--muted)">0%</text>
      <polyline points="${p.map((q) => q.join(',')).join(' ')}" fill="none" stroke="var(--brand)" stroke-width="2.5"/>
      ${pts.map((x, i) => `<circle cx="${p[i][0]}" cy="${p[i][1]}" r="4" fill="${x.rate >= 0.8 ? 'var(--ok)' : i === pts.length - 1 && x.rate < 0.5 ? 'var(--live)' : 'var(--brand)'}"><title>${x.sent} / ${x.due}</title></circle><text x="${p[i][0]}" y="${p[i][1] - 9}" font-size="10" text-anchor="middle" fill="var(--ink)">${pct(x.rate)}</text><text x="${p[i][0]}" y="144" font-size="10" text-anchor="middle" fill="var(--muted)">${Number(x.day.slice(8))}</text>`).join('')}
    </svg>`;
    // the clock: time pills on ②③④ (late / next / done); the "now" banner was removed (owner, 11 Dec)
    const hm = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: (me && me.tz) || undefined });
    const chkLeft = t.active - t.checked, tLeft = t.tUnsent || 0;
    const steps = [
      { id: 'Chk', time: '09:30', left: chkLeft },
      { id: 'Rep', time: '10:30', left: yLeft }, // MB, before 10:30 (owner, 13 Dec 2026: MB 08:00–17:00, PM 13:00–21:00)
      { id: 'Tod', time: '19:00', left: tLeft },
    ];
    let next = null;
    for (const st of steps) {
      const late = st.left > 0 && hm > st.time, done = !st.left, el = $('pmh' + st.id + 'P');
      st.state = done ? 'done' : late ? 'late' : !next ? 'next' : 'later'; if (st.state === 'next') next = st;
      el.textContent = done ? '✓ ' + st.time : st.time; el.className = 'pmh-time ' + st.state;
      $('pmh' + st.id).classList.toggle('is-late', late); $('pmh' + st.id).classList.toggle('is-next', st.state === 'next');
    }
    $('pmhUrgP').textContent = t.urgent ? '!' : '✓'; $('pmhUrgP').className = 'pmh-time ' + (t.urgent ? 'late' : 'done');
  }

  async function loadTodo() {
    let d; try { d = await api('/todo'); } catch (_) { return; }
    const items = d.items, tips = d.tips || [], all = [...items, ...tips], panel = $('todoPanel');
    panel.hidden = !(document.body.dataset.site === 'pm' || document.body.dataset.site === 'owner') || !all.length; // PM / owner Dashboard: today's work in the side column (the design); hidden elsewhere
    $('todoCount').textContent = items.length || '✓';
    $('todoCount').classList.toggle('done', !items.length);
    $('todoToggle').textContent = todoHidden ? 'បង្ហាញ' : 'លាក់'; $('todoToggle').setAttribute('aria-expanded', String(!todoHidden));
    $('todoList').hidden = todoHidden;
    const btn = { plan: 'បើកអតិថិជន', report: 'ផ្ញើរបាយការណ៍', nogroup: 'ជ្រើសគ្រុប', invoice: 'បើកការទូទាត់', unpaid: 'បើកការទូទាត់', missing: 'បើកអតិថិជន', quiet: 'បើកអតិថិជន', high: 'បើកអតិថិជន', 'cpr-up': 'បើកអតិថិជន', 'cpr-down': 'បើកអតិថិជន', best: 'មើល Live' };
    const IC = { ...TODO_IC, plan: '🎯', missing: '🕒', quiet: '💤', high: '🔥', 'cpr-up': '📉', 'cpr-down': '📈', best: '🏆', 'setup-price': '🏷', 'setup-orders': '🛒' };
    const row = (it, i) => `<div class="todo-it ${it.level}${i >= items.length ? ' tip' : ''}" style="--i:${i}"><span class="todo-ic" aria-hidden="true">${IC[it.kind] || '•'}</span><div class="todo-t"><b>${esc(it.title)}</b><span class="hint">${esc(it.detail || '')}</span></div><button type="button" class="sm${it.kind === 'report' ? ' primary' : ''}" data-todo="${i}">${btn[it.kind] || 'បើក'}</button></div>`;
    $('todoList').innerHTML = (items.length ? items.map(row).join('') : '<div class="todo-done">🎉 ការងារអតិថិជនថ្ងៃនេះ រួចរាល់ហើយ</div>')
      + (tips.length ? `<div class="todo-sub">💡 ការណែនាំ</div>` + tips.map((t, j) => row(t, items.length + j)).join('') : '');
    $('todoList').querySelectorAll('[data-todo]').forEach((b) => b.onclick = () => {
      const it = all[Number(b.dataset.todo)], c = clients.find((x) => x.id === it.clientId);
      if (it.action === 'report' && c) openReportDlg({ kind: 'client', cid: c.id, from: d.today, to: d.today, label: nice(d.today) });
      else if (it.action === 'client' && c) { showTab('clients'); selectClient(c.id); }
      else if (it.action === 'payments') showTab('payments');
      else if (it.action === 'lives') showTab('lives');
      else if (it.action === 'orders') showTab('orders');
    });
  }
  $('todoToggle').onclick = () => { todoHidden = !todoHidden; try { localStorage.setItem('bd-todo', todoHidden ? 'hide' : 'show'); } catch (_) {} loadTodo(); };

  const closeClientDlg = () => { if ($('cDlg').open) $('cDlg').close(); };
  $('cAddBtn').onclick = () => openClientDlg(null);
  $('cClose').onclick = closeClientDlg;
  $('cCancel').onclick = () => { if (cInline && cEdit) { openClientDlg(cEdit, null, { inline: true }); toast('Changes undone'); } else closeClientDlg(); };
  $('cDlg').addEventListener('click', (ev) => { if (ev.target === $('cDlg')) closeClientDlg(); });
  $('cDlg').addEventListener('close', () => { if (!$('tab-clients').hidden) setTimeout(() => renderClientDetail(), 0); });
  $('cForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const pending = $('cpg-add') && $('cpg-add').value.trim(); if (pending && !cDraft.pages.includes(pending)) cDraft.pages.push(pending);
    const topics = {}, grp = String(cDraft.telegram || '').split(':')[0]; for (const p of cDraft.pages) { const v = cDraft.topics && cDraft.topics[p]; if (v && v.id && grp && String(v.id).split(':')[0] === grp) topics[p] = v; }
    const body = { name: $('cName').value.trim(), type: cDraft.type, pages: cDraft.pages, telegram: cDraft.telegram, telegram_title: cDraft.telegram_title, topics };
    if (!body.name) { $('cName').focus(); return; }
    const b = $('cSave'); b.disabled = true;
    try {
      if (cEdit) {
        let c = await api('/clients/' + cEdit.id, { method: 'PATCH', body: { ...body, match: '' } });
        if (body.type !== 'live') { const pl = c.plan || {}, hidden = !$('cPlanShow').checked, tax = $('cPlanTax').checked; if (!!pl.hidden !== hidden || !!pl.tax !== tax) c = await api(`/clients/${c.id}/boost-plan`, { method: 'PUT', body: { hidden, tax } }); }
        $('cDirty').textContent = '';
        clients = clients.map((x) => x.id === c.id ? c : x); toast('Saved ' + c.name);
      } else {
        const c = await api('/clients', { method: 'POST', body });
        clients.push(c); toast('Added ' + c.name + ' — matched to your synced days');
      }
      closeClientDlg(); renderClients(); structSig = ''; renderChecklist(); afterClientChange(); loadClientMonth();
    } catch (e) { toast(e.message); } finally { b.disabled = false; }
  });
  $('cPause').onclick = async () => {
    if (!cEdit) return;
    try { const c = await api('/clients/' + cEdit.id, { method: 'PATCH', body: { archived: !cEdit.archived } }); clients = clients.map((x) => x.id === c.id ? c : x); toast(c.archived ? c.name + ' paused' : c.name + ' resumed'); closeClientDlg(); renderClients(); structSig = ''; renderChecklist(); afterClientChange(); }
    catch (e) { toast(e.message); }
  };
  $('cDel').onclick = async () => {
    const del = $('cDel'); if (!cEdit) return;
    if (!del.dataset.arm) { del.dataset.arm = '1'; del.textContent = 'Tap again to delete'; setTimeout(() => { del.dataset.arm = ''; del.textContent = 'Delete'; }, 3000); return; }
    try { await api('/clients/' + cEdit.id, { method: 'DELETE' }); const n = cEdit.name; clients = clients.filter((c) => c.id !== cEdit.id); closeClientDlg(); renderClients(); structSig = ''; renderChecklist(); afterClientChange(); toast(n + ' deleted'); }
    catch (e) { toast(e.message); }
  };
  // After a client change the server re-matches all saved days, so reload what's on screen.
  function afterClientChange() { loadDay(); if (!$('tab-dashboard').hidden || dData) loadDash(); }
  async function saveClient(id, p) {
    try { const c = await api('/clients/' + id, { method: 'PATCH', body: p }); clients = clients.map((x) => x.id === id ? c : x); renderClients(); structSig = ''; renderChecklist(); afterClientChange(); toast('Saved'); }
    catch (e) { toast(e.message); }
  }

  // ---------- Main Dashboard (admins / COO): teams → their admins → Pages, with spend and orders ----------
  let mData = null, mSortK = 'spend', mTeam = null, mSug = null, mSugAt = 0, mSugAll = false; const mOpen = new Set();
  const SUG_IC = { unpaid: '⏳', missing: '🕒', quiet: '💤', high: '🔥', 'cpr-up': '📉', 'cpr-down': '📈', best: '🏆', expensive: '💸', cheap: '💎' };
  // Important suggestions for a team (COO view): money at risk and performance only — not day-to-day chores
  // like picking a Telegram group or sending a report.
  const SUG_KEEP = { high: 0, 'cpr-up': 1, quiet: 3, missing: 4, unpaid: 5, best: 7, 'cpr-down': 8 };
  function teamSug(members) {
    if (!mSug || !mSug.users) return [];
    const out = [], avg = mData ? cpoOf(mData.totals.ordSpend, mData.totals.orders) : null;
    for (const u of members) {
      const s2 = mSug.users[u.id];
      if (s2) [...s2.items, ...s2.tips].forEach((x) => { if (x.kind in SUG_KEEP) out.push({ ...x, who: u.name, rank: SUG_KEEP[x.kind] }); });
      // Pages where one order costs far more than the company average
      if (avg) for (const p of u.pages) {
        const c = cpoOf(p.spend, p.orders);
        if (c != null && p.spend >= 20 && c >= avg * 2) out.push({ kind: 'expensive', level: c >= avg * 4 ? 'bad' : 'warn', rank: 2, who: u.name, sort: -p.spend,
          title: `${p.page}${p.client ? ' (' + p.client + ')' : ''}: ${money(c)} per order — ${(c / avg).toFixed(1)}× the average`,
          detail: `${money(p.spend)} spent for ${p.orders.toLocaleString('en-US')} orders in this period · average ${money(avg)} · check the post, audience or price` });
      }
      // The team's cheapest Page with real volume: worth boosting more
      const best = u.pages.filter((p) => p.orders >= 20 && p.spend >= 20).map((p) => ({ p, c: p.spend / p.orders })).sort((a, b2) => a.c - b2.c)[0];
      if (best && avg && best.c <= avg * 0.7) out.push({ kind: 'cheap', level: 'good', rank: 6, who: u.name,
        title: `${best.p.page}${best.p.client ? ' (' + best.p.client + ')' : ''} gets orders cheap: ${money(best.c)} each`,
        detail: `${best.p.orders.toLocaleString('en-US')} orders for ${money(best.p.spend)} · ${Math.round((1 - best.c / avg) * 100)}% below the average — a good one to boost more` });
    }
    const lv = { bad: 0, warn: 1, todo: 2, good: 3 };
    return out.sort((a, b2) => (a.level === 'bad' ? 0 : 1) - (b2.level === 'bad' ? 0 : 1) || a.rank - b2.rank || (lv[a.level] ?? 2) - (lv[b2.level] ?? 2) || (a.sort || 0) - (b2.sort || 0)); // urgent first
  }
  const sugRow = (it, i) => `<div class="todo-it ${esc(it.level || '')}${it.tip ? ' tip' : ''}" style="--i:${Math.min(i, 12)}"><span class="todo-ic" aria-hidden="true">${SUG_IC[it.kind] || '•'}</span><div class="todo-t"><b>${esc(it.title)}</b><span class="hint">${esc(it.detail || '')}</span></div><span class="sug-who"><span class="mini-av">${esc(String(it.who || '?').split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase())}</span>${esc(it.who || '')}</span></div>`;
  let mPgAll = false, mPerson = null, mView = (() => { try { return localStorage.getItem('mView2') || 'list'; } catch (_) { return 'list'; } })();
  // ---- Company view (CEO / COO): one month of the whole company ----
  let coMonth = '', coData = null, mMode = localStorage.getItem('bd-main-mode') || 'company';
  const monLbl = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }); };
  const monAdd = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  function setMainMode(m) {
    mMode = m; localStorage.setItem('bd-main-mode', m);
    document.querySelectorAll('#mModeSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
    $('mCompany').hidden = m !== 'company'; $('mPagesView').hidden = m !== 'pages'; if ($('mTopKpis')) $('mTopKpis').hidden = m !== 'pages';
    $('mHint').textContent = m === 'company' ? 'Today\'s numbers, then every team, then this month\'s money.' : 'Every team and every Page it boosts — spend, orders and cost per order.';
    if (m === 'company') loadCompany(); else loadMainPages();
  }
  document.querySelectorAll('#mModeSeg button').forEach((b) => b.onclick = () => setMainMode(b.dataset.m));
  $('coPrev').onclick = () => { coMonth = monAdd(coMonth, -1); loadCompany(); };
  $('coNext').onclick = () => { if (coMonth < me.today.slice(0, 7)) { coMonth = monAdd(coMonth, 1); loadCompany(); } };
  async function loadCompany() {
    if (!coMonth) coMonth = me.today.slice(0, 7);
    $('coMonth').textContent = monLbl(coMonth); $('coNext').disabled = coMonth >= me.today.slice(0, 7);
    if (!coData) $('coKpis').innerHTML = '<div class="mk skel"></div>'.repeat(6);
    try { coData = await api('/company/summary?month=' + coMonth); renderCompany(); }
    catch (e) { $('coKpis').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }
  function renderCompany() {
    const d = coData; if (!d || d.month !== coMonth) return;
    // Pace: on day 17 of 30 a KPI at 57% is on track, so colours compare with where the month should be, not with 100%.
    const dim = new Date(Date.UTC(Number(d.month.slice(0, 4)), Number(d.month.slice(5, 7)), 0)).getUTCDate(), pace = d.isThisMonth ? Math.max(5, Math.round(Number(d.to.slice(8, 10)) / dim * 100)) : 100;
    const pc = (v) => (v == null ? '–' : v + '%'), col = (v) => (v == null ? '' : v >= pace ? 'good' : v >= pace * 0.6 ? 'mid' : 'bad');
    const paceTxt = (v) => (v == null || !d.isThisMonth ? '' : v >= pace ? 'on track' : `behind by ${pace - v} pts`);
    $('coSub').textContent = `${nice(d.from)} – ${nice(d.to)} · ${d.people.users} people · ${d.people.teams} teams · ${d.people.buyers} media buyers (${d.people.buyersLinked} on Telegram)`;
    { // What needs the leader first: five tiles, each jumps to where it is handled.
      const A = d.attention || {}, unsent = Math.max(0, (A.reportsDue || 0) - (A.reportsSent || 0)), fb = [...(A.fbExpired || []), ...(A.fbSoon || [])], late = (A.hour || 0) >= 20;
      const tile = (cls, n, label, sub, go) => `<button type="button" class="ca ${cls}" data-cago="${go}"><b class="num">${n}</b><span class="ca-l">${label}</span><span class="ca-s">${sub}</span></button>`;
      const tiles = [
        tile(unsent ? (late ? 'bad' : 'mid') : 'ok', unsent || '✓', unsent ? `report${unsent === 1 ? '' : 's'} not sent yet` : A.reportsDue ? 'All reports sent' : 'No reports due yet', `${A.reportsSent || 0} of ${A.reportsDue || 0} clients with spend today`, 'teams'),
        tile((A.fbExpired || []).length ? 'bad' : fb.length || (A.buyersUnlinked || []).length ? 'mid' : 'ok', fb.length + (A.buyersUnlinked || []).length || '✓', fb.length ? `Facebook login${fb.length === 1 ? '' : 's'} to renew` : (A.buyersUnlinked || []).length ? ((A.buyersUnlinked || []).length === 1 ? 'media buyer not on Telegram' : 'media buyers not on Telegram') : 'Logins and Telegram fine', fb.length ? esc(fb.slice(0, 3).join(', ')) + (fb.length > 3 ? '…' : '') : (A.buyersUnlinked || []).length ? esc(A.buyersUnlinked.slice(0, 3).join(', ')) : `${d.people.users} people · ${d.people.buyers} media buyers`, 'users'),
      ];
      $('coAttn').innerHTML = d.isThisMonth ? tiles.join('') : `<div class="ca-past">You are looking at ${esc($('coMonth').textContent || d.month)} — the tiles for today show on the current month.</div>`;
      $('coAttn').querySelectorAll('[data-cago]').forEach((b) => b.onclick = () => { const g = b.dataset.cago;
        if (g === 'users') { admSec = 'users'; showTab('admin'); try { history.replaceState(null, '', '#admin'); } catch (_) {} return; }
        const el = g === 'teams' ? document.querySelector('.co-teams') : $(g === 'overdue' ? 'coOdSec' : 'coAlSec'); if (el) { el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1200); } });
    }
    $('coKpis').innerHTML = `
      <div class="mk hero"><span class="lbl">Revenue · invoiced</span><b class="num">${money(d.money.revenue.invoiced)}</b><span class="sub">${money(d.money.revenue.paid)} paid · ${money(d.money.revenue.outstanding)} to collect · ${d.money.revenue.count} invoices</span></div>
      <div class="mk"><span class="lbl">Boost spend</span><b class="num">${money(d.money.spend)}</b><span class="sub">all teams, ${d.isThisMonth ? 'so far this month' : 'whole month'}</span></div>
      <div class="mk"><span class="lbl">Clients</span><b class="num">${d.clients.active}<small> active</small></b><span class="sub">${d.clients.new} new this month · ${d.clients.paused} paused</span></div>`;
    // Spend by team this month (20 Nov 2026): bars instead of the old "Teams today" table — today is on the team cards above.
    { const mx = Math.max(1, ...d.teams.map((t) => Number(t.spend) || 0));
      $('coTeams').innerHTML = d.teams.length ? `<div class="co-bars">${d.teams.slice().sort((x, y) => y.spend - x.spend).map((t) => `<div class="co-bar"><b>${esc(t.name)}</b><span class="co-bar-t" aria-hidden="true"><i style="width:${Math.max(1, Math.round((Number(t.spend) || 0) / mx * 100))}%"></i></span><span class="num">${money(t.spend)}</span><span class="hint">${t.clients} clients · revenue ${money(t.revenue)}</span></div>`).join('')}</div>` : '<div class="empty">No teams yet — make them in Admin → Teams.</div>'; }
    const K = d.kpis.rows; $('coTgHint').textContent = K.length ? `${K.length} KPIs with a target this month` : '';
    $('coTargets').innerHTML = K.length ? `<div class="co-list">${K.slice(0, 14).map((k) => `<div class="co-row"><div class="co-rt"><b>${esc(k.name)}</b><span class="hint">${esc(k.person)}${k.buyer ? ' · media buyer' : ''}</span></div><div class="co-rb"><i style="width:${Math.min(100, Math.round(k.score))}%" class="${col(k.score)}"></i></div><span class="num co-rv ${col(k.score)}">${k.unit === '%' ? `${k.result}%<small> · ${k.done || 0} of ${k.due || 0} done · target ${k.target}%</small>` : `${k.result}<small> / ${k.target}${k.unit ? ' ' + esc(k.unit) : ''}</small>`}</span><span class="kpi-score ${k.score >= 100 ? 'ok' : k.score >= 60 ? 'mid' : 'bad'}">${Math.round(k.score)}%</span></div>`).join('')}</div>` : '<div class="empty">No monthly KPIs with a target yet. People set them on their Dashboard (📊 My KPIs); the Target page shows everyone.</div>';
    $('coAlerts').innerHTML = d.alerts.length ? `<div class="co-list">${d.alerts.map((a) => `<div class="co-row al ${a.level}"><span class="co-dot"></span><div class="co-rt"><b>${esc(a.text)}</b><span class="hint">${esc(a.client)} · ${esc(a.person)}${a.detail ? ' · ' + esc(a.detail) : ''}</span></div></div>`).join('')}</div>` : '<div class="empty ok">✅ No critical alerts right now.</div>';
    { // Overdue, grouped by the person who has to do them (most first), so one look says who to talk to.
      const by = {}; for (const o of d.overdue) { const k = o.to || o.person; (by[k] = by[k] || { name: k, via: o.to ? o.person : '', items: [] }).items.push(o); }
      const groups = Object.values(by).sort((a, b) => b.items.length - a.items.length);
      $('coOdHint').textContent = d.overdue.length ? `${d.tasks.overdue} open from earlier days · ${groups.length} ${groups.length === 1 ? 'person' : 'people'}` : 'Open tasks from earlier days, by person';
      $('coOverdue').innerHTML = groups.length ? `<div class="co-od">${groups.map((g, gi) => `<details class="co-odg" ${gi === 0 ? 'open' : ''}><summary><span class="avatar">${initials(g.name)}</span><span class="co-odn"><b>${esc(g.name)}</b>${g.via ? `<span class="hint">media buyer · PM ${esc(g.via)}</span>` : ''}</span><span class="co-odc">${g.items.length}</span></summary>
        <div class="co-list">${g.items.slice(0, 8).map((o) => `<div class="co-row"><div class="co-rt"><b>${esc(o.text)}</b><span class="hint">${esc(o.client)} · since ${esc(nice(o.day).replace(/ \d{4}$/, ''))}</span></div></div>`).join('')}${g.items.length > 8 ? `<div class="hint co-more">+ ${g.items.length - 8} more</div>` : ''}</div></details>`).join('')}</div>` : '<div class="empty ok">✅ No overdue tasks.</div>'; }
    $('coNewHint').textContent = `${d.clients.new} added in ${monLbl(d.month)}`;
    $('coNew').innerHTML = d.clients.newList.length ? `<div class="co-list">${d.clients.newList.map((c) => `<div class="co-row"><div class="co-rt"><b>${esc(c.name)}</b><span class="hint">${esc(c.owner)}</span></div></div>`).join('')}</div>` : '<div class="empty">No new clients this month.</div>';
  }
  async function loadMain() { setMainMode(mMode); }
  async function loadMainPages() {
    if (!dDate) dDate = me.today;
    paintPeriod();
    const [from, to] = dRange();
    if (!mData) { $('mTeamList').innerHTML = '<div class="mtc skel"></div>'.repeat(4); $('mList').innerHTML = '<div class="pcards">' + '<div class="pcard skel"></div>'.repeat(6) + '</div>'; }
    if (!mSug || Date.now() - mSugAt > 120e3) api('/main/suggestions').then((x) => { mSug = x; mSugAt = Date.now(); renderMain(); }).catch(() => {});
    try { mData = await api(`/main/overview?from=${from}&to=${to}`); renderMain(); }
    catch (e) { $('mList').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }
  const ordSpendOf = (c) => (c && c.ordSpend != null ? c.ordSpend : c ? c.spend : 0); // spend on Pages that got orders
  const cpoOf = (spend, orders) => (orders > 0 && spend > 0 ? spend / orders : null);
  const mIni = (n) => String(n || '?').split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase();
  // Pages of some people, each Page once: a Page boosted from two accounts counts each campaign once and its orders once.
  function pagesOf(members) {
    const pg = new Map();
    for (const u of members) for (const p of u.pages) {
      const k = p.pageId || p.page, x = pg.get(k) || { ...p, camps: new Map(), people: [], clients: new Set(), live: 0, post: 0 };
      for (const [id, v] of p.camps || [[u.id + p.page, p.spend]]) if (!x.camps.has(id)) x.camps.set(id, v);
      if (!x.people.includes(u.name)) x.people.push(u.name);
      if (p.client) x.clients.add(p.client);
      x.live += p.live || 0; x.post += p.post || 0;
      pg.set(k, x);
    }
    return [...pg.values()].map((x) => { const spend = [...x.camps.values()].reduce((a, b) => a + b, 0); return { ...x, spend, client: [...x.clients].join(', '), cpo: cpoOf(spend, x.orders) }; });
  }
  // Teams with their members; people in no team go to "No team".
  function mTeams() {
    const d = mData, inTeam = new Set(), out = [];
    const agg = (t, members) => {
      const pages = pagesOf(members); let added = 0; for (const u of members) for (const p of u.pages) added += p.spend;
      let spend = 0, orders = 0, ordSpend = 0;
      for (const p of pages) { spend += p.spend; orders += p.orders; if (p.orders > 0) ordSpend += p.spend; }
      return { ...t, members, spend, orders, ordSpend, pages: pages.length, pageList: pages, shared: Math.max(0, added - spend), cpo: cpoOf(ordSpend, orders) };
    };
    for (const t of d.teams || []) { const ms = d.users.filter((u) => t.members.includes(u.id)); ms.forEach((u) => inTeam.add(u.id)); out.push(agg(t, ms)); }
    const rest = d.users.filter((u) => !inTeam.has(u.id));
    if (rest.length) out.push(agg({ id: '__none', name: (d.teams || []).length ? 'No team' : 'All accounts', members: [] }, rest));
    return out;
  }
  // Spend on Pages not linked to any client (it has no orders and is not in the totals above).
  const unlinkedRows = (u) => (u.unlinked && u.unlinked.spend > 0.5 ? `<div class="m-unl"><div class="m-unl-h"><b>⚠ Not linked to a client</b><span class="num">${money(u.unlinked.spend)}</span></div><div class="hint">Add these Pages to a client so their spend and orders count.</div>${u.unlinked.pages.map((p) => `<div class="m-unl-p"><span>${esc(p.page)}</span><span class="num">${money(p.spend)}</span></div>`).join('')}</div>` : '');
  function renderMain() {
    const d = mData; if (!d) return;
    const teams = mTeams(), team = mTeam && teams.find((t) => t.id === mTeam);
    if (mTeam && !team) mTeam = null;
    const avg = cpoOf(d.totals.ordSpend, d.totals.orders);
    const T = team || { id: '', name: 'All teams', members: d.users, spend: d.totals.spend, orders: d.totals.orders, ordSpend: d.totals.ordSpend, cpo: avg, pageList: pagesOf(d.users) };
    T.pages = T.pageList.length;
    const sg = mSug ? teamSug(T.members) : null;
    const tone = (c) => (c == null || avg == null ? '' : c <= avg * 0.8 ? 'good' : c >= avg * 1.5 ? 'bad' : 'mid');
    const toneTxt = { good: 'cheaper than average', mid: 'about average', bad: 'more than average' };
    const people = T.members.filter((u) => u.spend > 0);
    if (mPerson && !people.some((u) => u.id === mPerson)) mPerson = null;
    // ---- headline numbers
    rollTo($('mSpend'), money(T.spend)); rollTo($('mOrders'), T.orders.toLocaleString('en-US')); rollTo($('mCpo'), T.cpo != null ? money(T.cpo) : '–');
    rollTo($('mPagesN'), String(T.pages)); rollTo($('mUrgent'), sg ? String(sg.filter((x) => x.level === 'bad').length) : '–');
    $('mSpendSub').textContent = team ? `${esc(team.name)} · ${d.totals.spend > 0 ? Math.round(team.spend / d.totals.spend * 100) : 0}% of all spend` : periodLabel();
    $('mCpoSub').className = 'sub ' + (team ? tone(T.cpo) : ''); $('mCpoSub').textContent = T.cpo == null ? 'no orders yet' : team ? `${toneTxt[tone(T.cpo)] || ''} · avg ${money(avg)}` : 'average, all teams';
    $('mPeopleSub').textContent = `${people.length} ${people.length === 1 ? 'person' : 'people'} boosting`;
    $('mUrgentK').classList.toggle('bad', !!(sg && sg.some((x) => x.level === 'bad')));
    { // notes: older days are estimates
      const q = d.quality || {}, msg = [];
      if (q.estimate) msg.push(`ⓘ ${q.estimate} of ${q.estimate + (q.kept || 0)} days are order estimates and may be too high.`);
      $('mNote').hidden = !msg.length; $('mNote').innerHTML = msg.map(esc).join('<br>');
    }
    // ---- teams: share of spend + one card per team
    const COL = ['#6D4AFF', '#12A36B', '#F08A24', '#E5484D', '#0EA5E9', '#D946EF', '#84CC16', '#F5B041', '#64748B'];
    const colOf = (id) => COL[Math.max(0, teams.findIndex((x) => x.id === id)) % COL.length];
    const tot = teams.reduce((a, x) => a + x.spend, 0) || 1;
    $('mShare').innerHTML = `<div class="ms-bar">${teams.filter((x) => x.spend > 0).map((x) => `<i style="flex:${x.spend.toFixed(2)};background:${colOf(x.id)}" title="${esc(x.name)} · ${money(x.spend)} · ${Math.round(x.spend / tot * 100)}%" class="${mTeam && mTeam !== x.id ? 'dim' : ''}"></i>`).join('')}</div>`;
    const tcard = (x, i) => { const on = (mTeam || '') === (x.id || ''), u = mSug ? teamSug(x.members).filter((y) => y.level === 'bad').length : 0, ms = x.members.filter((m) => m.spend > 0);
      return `<button type="button" class="mtc${on ? ' on' : ''}" data-mteam="${esc(x.id || '')}" style="--c:${x.id ? colOf(x.id) : 'var(--brand)'};--i:${i}" aria-pressed="${on}">
        <span class="mtc-h"><i class="mtc-dot"></i><b>${esc(x.name)}</b>${u ? `<span class="pill bad">${u}</span>` : ''}</span>
        <span class="mtc-v num">${money(x.spend)}</span>
        <span class="mtc-s">${x.id ? `${Math.round(x.spend / tot * 100)}% · ` : ''}${x.orders.toLocaleString('en-US')} orders · <b class="${tone(x.cpo)}">${x.cpo != null ? money(x.cpo) : '–'}</b></span>
        <span class="mtc-ppl">${ms.slice(0, 5).map((m) => `<span class="mini-av" title="${esc(m.name)}">${esc(mIni(m.name))}</span>`).join('')}${ms.length > 5 ? `<span class="mini-av more">+${ms.length - 5}</span>` : ''}</span>
      </button>`; };
    // teams as a table (like the redesign): share of spend, orders, cost per order, status
    const trow = (x) => { const on = (mTeam || '') === (x.id || ''), u = mSug ? teamSug(x.members).filter((y) => y.level === 'bad').length : 0;
      return `<tr class="mtr${on ? ' on' : ''}" style="--c:${x.id ? colOf(x.id) : 'var(--brand)'}">
        <td><button type="button" class="mtr-b" data-mteam="${esc(x.id || '')}" aria-pressed="${on}"><i class="mtc-dot"></i><b>${esc(x.name)}</b><span class="hint">${x.pages != null ? x.pages + ' Page' + (x.pages === 1 ? '' : 's') : ''}</span></button></td>
        <td class="r num"><b>${money(x.spend)}</b></td>
        <td class="r num">${x.id ? Math.round(x.spend / tot * 100) + '%' : '100%'}</td>
        <td class="r num">${x.orders.toLocaleString('en-US')}</td>
        <td class="r num"><b class="${tone(x.cpo)}">${x.cpo != null ? money(x.cpo) : '–'}</b></td>
        <td class="r">${mSug ? (u ? `<span class="pill bad">${u} urgent</span>` : '<span class="pill ok">On track</span>') : ''}</td>
      </tr>`; };
    $('mTeamList').innerHTML = `<div class="tablewrap"><table class="mtt"><thead><tr><th>Team</th><th class="r">Spend</th><th class="r">Share</th><th class="r">Orders</th><th class="r">Per order</th><th class="r">Status</th></tr></thead><tbody>`
      + trow({ id: '', name: 'All teams', members: d.users, spend: d.totals.spend, orders: d.totals.orders, cpo: avg, pages: d.totals.pages })
      + teams.slice().sort((a, b) => b.spend - a.spend).map((x) => trow(x)).join('') + '</tbody></table></div>';
    // ---- Pages
    document.querySelectorAll('#mSortSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === mSortK)));
    document.querySelectorAll('#mViewSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === mView)));
    const q = ($('mSearch').value || '').trim().toLowerCase(), has = (x) => String(x || '').toLowerCase().includes(q);
    const pName = mPerson ? (people.find((u) => u.id === mPerson) || {}).name : '';
    const cmp = { spend: (a, b) => b.spend - a.spend, orders: (a, b) => b.orders - a.orders, cpo: (a, b) => (a.cpo ?? 1e9) - (b.cpo ?? 1e9), costly: (a, b) => (b.cpo ?? -1) - (a.cpo ?? -1) }[mSortK];
    const pages = T.pageList.filter((p) => (!pName || p.people.includes(pName)) && (!q || has(p.page) || has(p.guess) || has(p.client) || p.people.some(has))).sort((a, b) => cmp(a, b) || b.spend - a.spend);
    const top = Math.max(0.01, ...pages.map((p) => p.spend)), show = mPgAll || q ? pages : pages.slice(0, mView === 'cards' ? 24 : 40);
    $('mPgTitle').innerHTML = `Pages <span class="countpill">${pages.length}</span>${pName ? ` <button type="button" class="pchip-x" data-mperson="">${esc(pName)} ✕</button>` : ''}`;
    const av = (p, cls = '') => `<span class="pgav ${cls}" aria-hidden="true">${esc(String(p.guess || p.page || '?').replace(/^Page …/, '').trim().slice(0, 1).toUpperCase())}${pagePic(p.pageId, 'av')}</span>`;
    const split = (p) => (p.live > 0 && p.post > 0 ? `Live ${money(p.live)} · Post ${money(p.post)}` : p.live > 0 ? 'Live' : 'Post');
    let html;
    if (!pages.length) html = `<div class="empty">${q || pName ? 'No Page matches.' : 'No boost spend in this period.'}</div>`;
    else if (mView === 'cards') html = `<div class="pcards">${show.map((p, i) => `<article class="pcard ${tone(p.cpo)}" style="--i:${Math.min(i, 18)}">
        <header>${av(p, 'lg')}<div class="pc-n"><b>${pageName(p)}</b><span class="hint">${p.client ? esc(p.client) : 'No client'}</span></div><span class="pc-rk">#${i + 1}</span></header>
        <div class="pc-m"><div><span class="lbl">Spend</span><b class="num">${money(p.spend)}</b></div><div><span class="lbl">Orders</span><b class="num">${p.orders ? p.orders.toLocaleString('en-US') : '–'}</b></div><div class="pc-cpo"><span class="lbl">Per order</span><b class="num">${p.cpo != null ? money(p.cpo) : '–'}</b></div></div>
        <i class="pc-bar"><i style="width:${Math.max(2, p.spend / top * 100).toFixed(1)}%"></i></i>
        <footer><span class="pc-ppl">${p.people.map((n) => `<span class="mini-av" title="${esc(n)}">${esc(mIni(n))}</span>`).join('')}<span class="hint">${esc(p.people.join(', '))}</span></span><span class="hint">${split(p)}</span></footer>
      </article>`).join('')}</div>`;
    else html = `<div class="pgtable"><div class="mrow mhead"><span>Page</span><span class="r">Spend</span><span class="r">Orders</span><span class="r">Per order</span></div>${show.map((p, i) => `<div class="mrow" style="--i:${Math.min(i, 14)}">
          <span class="mp"><b class="mp-n">${av(p)}<span>${pageName(p)}</span></b><span class="hint">${p.client ? esc(p.client) : 'No client'} · ${esc(p.people.join(', '))} · ${split(p)}</span><i class="mbar"><i style="width:${Math.max(2, p.spend / top * 100).toFixed(1)}%"></i></i></span>
          <span class="r num" data-l="Spend"><b>${money(p.spend)}</b></span>
          <span class="r num" data-l="Orders">${p.orders ? p.orders.toLocaleString('en-US') : '<span class="muted">–</span>'}</span>
          <span class="r num ${tone(p.cpo)}" data-l="Per order"><b>${p.cpo != null ? money(p.cpo) : '–'}</b></span></div>`).join('')}
        <div class="mrow mfoot"><span class="mp"><b>${pages.length} Page${pages.length === 1 ? '' : 's'}</b></span><span class="r num" data-l="Spend"><b>${money(pages.reduce((a, p) => a + p.spend, 0))}</b></span><span class="r num" data-l="Orders"><b>${pages.reduce((a, p) => a + p.orders, 0).toLocaleString('en-US')}</b></span><span class="r num"></span></div></div>`;
    if (pages.length > show.length) html += `<button type="button" class="ghost sm mpg-more" id="mPgMore">Show all ${pages.length} Pages</button>`;
    $('mList').innerHTML = html;
    // ---- side: needs attention, people, not linked
    const crit = sg ? sg.filter((x) => x.level === 'bad' || x.level === 'warn') : null;
    $('mAttn').innerHTML = `<div class="ms-h"><h3>🚨 Needs attention</h3>${crit && crit.length ? `<span class="countpill">${crit.length}</span>` : ''}</div>`
      + (!crit ? '<div class="muted">Loading…</div>' : !crit.length ? '<div class="todo-done">🎉 Nothing urgent.</div>' : `<div class="todolist msug">${(mSugAll ? crit : crit.slice(0, 5)).map(sugRow).join('')}</div>${crit.length > 5 ? `<button type="button" class="linkbtn" id="mSugMore">${mSugAll ? 'Show less' : `See all ${crit.length}`}</button>` : ''}`)
      + (sg && sg.some((x) => x.level === 'good') ? `<div class="ms-good">${sg.filter((x) => x.level === 'good').slice(0, 2).map(sugRow).join('')}</div>` : '');
    const pmax = Math.max(0.01, ...people.map((u) => u.spend));
    $('mPeople').innerHTML = `<div class="ms-h"><h3>👥 People</h3><span class="hint">tap to see their Pages</span></div><div class="mpl">${people.sort((a, b) => b.spend - a.spend).map((u, i) => { const c = cpoOf(u.ordSpend, u.orders), tm = (d.teams || []).find((x) => x.members.includes(u.id));
      return `<button type="button" class="mpp${mPerson === u.id ? ' on' : ''}" data-mperson="${esc(u.id)}"><span class="mpp-r num">${i + 1}</span><span class="avatar">${esc(mIni(u.name))}</span><span class="mpp-n"><b>${esc(u.name)}</b><span class="hint">${tm ? esc(tm.name) + ' · ' : ''}${u.pages.length} Page${u.pages.length === 1 ? '' : 's'}</span><i class="mpp-bar"><i style="width:${(u.spend / pmax * 100).toFixed(1)}%"></i></i></span><span class="mpp-v"><b class="num">${money(u.spend)}</b><span class="num ${tone(c)}">${c != null ? money(c) : '–'}</span></span></button>`; }).join('') || '<div class="hint">No one boosted in this period.</div>'}</div>`;
    const unl = T.members.filter((u) => u.unlinked && u.unlinked.spend > 0.5);
    $('mUnl').hidden = !unl.length;
    $('mUnl').innerHTML = unl.length ? `<div class="ms-h"><h3>⚠ Not linked to a client</h3><span class="num">${money(unl.reduce((a, u) => a + u.unlinked.spend, 0))}</span></div><div class="hint">Not counted above — add these Pages to a client.</div>${unl.map((u) => `<div class="m-unl-u"><b>${esc(u.name)}</b>${u.unlinked.pages.map((p) => `<div class="m-unl-p"><span>${esc(p.page)}</span><span class="num">${money(p.spend)}</span></div>`).join('')}</div>`).join('')}` : '';
  }
  // clicks
  $('tab-main').addEventListener('click', (ev) => {
    const tb = ev.target.closest('[data-mteam]');
    if (tb) { mTeam = tb.dataset.mteam || null; mPerson = null; mSugAll = false; mPgAll = false; renderMain(); return; }
    const pp = ev.target.closest('[data-mperson]');
    if (pp) { mPerson = pp.dataset.mperson && mPerson !== pp.dataset.mperson ? pp.dataset.mperson : null; mPgAll = false; renderMain(); if (mPerson && innerWidth <= 1100) $('mPgSec').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' }); return; }
    const b = ev.target.closest('button'); if (!b) return;
    if (b.id === 'mSugMore') { mSugAll = !mSugAll; renderMain(); return; }
    if (b.id === 'mPgMore') { mPgAll = true; renderMain(); return; }
    if (b.closest('#mSortSeg')) { mSortK = b.dataset.k; renderMain(); return; }
    if (b.closest('#mViewSeg')) { mView = b.dataset.v; try { localStorage.setItem('mView2', mView); } catch (_) {} renderMain(); }
  });
  $('mSearch').oninput = () => renderMain();

  // ---------- Clients Board (admins): every client of every team, like the Clients page but read-only ----------
  let bData = null, bTeam = '', bF = 'all', bSortK = 'attn', bAt = 0, bSel = null, bPicked = false;
  async function loadBoard(force) {
    if (!bData) { $('bList').innerHTML = '<div class="crow skel-card"></div>'.repeat(6); $('bDetail').innerHTML = '<div class="cd-empty"><div class="muted">Loading…</div></div>'; }
    try { bData = await api('/main/board' + (force ? '?fresh=1' : '')); bAt = Date.now(); renderBoard(); }
    catch (e) { if (!bData) $('bDetail').innerHTML = `<div class="cd-empty">${esc(e.message)}</div>`; }
  }
  const bState = (c) => { const work = c.tasks.filter((t) => t.from !== 'ai'), open = work.filter((t) => !t.done), urgent = open.filter((t) => t.from === 'work' && t.level === 'bad').length, ai = c.tasks.filter((t) => t.from === 'ai' && !t.done).length; return { total: work.length, done: work.length - open.length, open: open.length, urgent, ai }; }; // AI ideas are counted apart: they are suggestions, not duties
  const bCpo = (x) => (x && x.orders > 0 && x.spend > 0 ? (x.ordSpend || x.spend) / x.orders : null);
  const bKey = (c) => c.owner + ':' + c.id;
  function renderBoard() {
    const d = bData; if (!d) return;
    const teamName = Object.fromEntries(d.teams.map((t) => [t.id, t.name]));
    const q = ($('bSearch').value || '').trim().toLowerCase(), has = (x) => String(x || '').toLowerCase().includes(q);
    const all = d.clients.map((c) => ({ ...c, st: bState(c), cpo: bCpo(c.month), cpoY: bCpo(c.yest) }));
    const inTeam = (c) => !bTeam || (bTeam === '__none' ? !c.team : c.team === bTeam);
    const scope = all.filter(inTeam), sum = (f) => scope.reduce((a, c) => a + f(c), 0);
    const tot = { clients: scope.length, total: sum((c) => c.st.total), done: sum((c) => c.st.done), urgent: sum((c) => c.st.urgent), spend: sum((c) => c.month.spend), busy: scope.filter((c) => c.st.open).length, ai: sum((c) => c.st.ai) };
    const pct = tot.total ? Math.round(tot.done / tot.total * 100) : 0;
    const ords = scope.filter((c) => c.month.orders > 0), avg = ords.length ? ords.reduce((a, c) => a + (c.month.ordSpend || c.month.spend), 0) / ords.reduce((a, c) => a + c.month.orders, 0) : null;
    const v2 = isV2(); $('bKpis').className = v2 ? 'ar-tiles' : 'bkpis';
    if (v2) $('bKpis').innerHTML = v2Card('Clients', tot.clients, `${tot.busy} with work left`) + v2Card('Done today', `${tot.done} <small>/ ${tot.total}</small>`, `${pct}% of menu &amp; tasks`) + v2Card('Urgent', tot.urgent, tot.urgent ? 'unpaid, overspend…' : 'nothing urgent', tot.urgent ? 'red' : '', 'data-f="urgent"', bF === 'urgent') + v2Card('Spent this month', money(tot.spend), avg != null ? 'avg ' + money(avg) + ' per order' : 'this month');
    else $('bKpis').innerHTML = `
      <div class="bk bk-ring"><span class="ring" style="--p:${pct}"><b class="num">${pct}%</b></span><span><span class="lbl">Done today</span><b class="num">${tot.done}<small>/${tot.total}</small></b><span class="sub">menu &amp; tasks${tot.ai ? ` · ✨ ${tot.ai} AI idea${tot.ai === 1 ? '' : 's'}` : ''}</span></span></div>
      <div class="bk"><span class="lbl">Clients</span><b class="num">${tot.clients}</b><span class="sub">${tot.busy} with work left</span></div>
      <div class="bk ${tot.urgent ? 'bad' : ''}"><span class="lbl">Urgent</span><b class="num">${tot.urgent}</b><span class="sub">${tot.urgent ? 'unpaid, overspend…' : 'nothing urgent'}</span></div>
      <div class="bk"><span class="lbl">Spent this month</span><b class="num">${money(tot.spend)}</b><span class="sub">${avg != null ? 'avg ' + money(avg) + ' per order' : esc(nice(d.from).replace(/ \d{4}$/, '')) + ' – today'}</span></div>`;
    const cnt = (id) => all.filter((c) => (id === '__none' ? !c.team : c.team === id)).length;
    const chips = [['', 'All teams', all.length], ...d.teams.map((t) => [t.id, t.name, cnt(t.id)]), ...(cnt('__none') ? [['__none', 'No team', cnt('__none')]] : [])];
    if (v2) { const pmOf = (id) => [...new Set(all.filter((c) => (id === '__none' ? !c.team : c.team === id)).map((c) => c.ownerName))].join(' + ');
      $('bTeams').innerHTML = `<label class="v2-sel">Team <select id="bTeamSel" aria-label="Team">${chips.filter(([id, , k]) => !id || k).map(([id, n, k]) => `<option value="${esc(id)}"${bTeam === id ? ' selected' : ''}>${esc(id ? (id === '__none' ? 'No team' : pmOf(id) || n) : n)} (${k})</option>`).join('')}</select></label>`;
      $('bTeamSel').onchange = () => { bTeam = $('bTeamSel').value; bPicked = false; renderBoard(); }; }
    else $('bTeams').innerHTML = chips.map(([id, n, k]) => `<button type="button" class="bchip" data-bteam="${esc(id)}" aria-pressed="${bTeam === id}">${esc(n)} <span class="num">${k}</span></button>`).join('');
    document.querySelectorAll('#bFilter button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === bF)));
    document.querySelectorAll('#bSortSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === bSortK)));
    let list = scope.filter((c) => bF === 'all' || (bF === 'open' ? c.st.open > 0 : bF === 'urgent' ? c.st.urgent > 0 : c.st.total > 0 && !c.st.open))
      .filter((c) => !q || has(c.name) || has(c.ownerName) || has(c.group) || c.tasks.some((t) => has(t.text)));
    const srt = bSortK === 'attn' ? (a, b) => b.st.urgent - a.st.urgent || b.st.open - a.st.open || b.month.spend - a.month.spend : (a, b) => b.month.spend - a.month.spend;
    const tOrder = [...d.teams.map((t) => t.id), null];
    list.sort((a, b) => (bTeam ? 0 : tOrder.indexOf(a.team) - tOrder.indexOf(b.team)) || srt(a, b) || a.name.localeCompare(b.name));
    if (bSel && !list.some((c) => bKey(c) === bSel)) bSel = null;
    if ((!bSel || !bPicked) && list.length && matchMedia('(min-width: 901px)').matches) bSel = bKey(list[0]);
    let lastTeam;
    $('bList').innerHTML = list.map((c, i) => {
      const head = !bTeam && c.team !== lastTeam ? `<div class="bl-team">${esc(c.team ? teamName[c.team] || 'Team' : 'No team')}</div>` : ''; lastTeam = c.team;
      return `${head}<button type="button" class="crow${bKey(c) === bSel ? ' on' : ''}" role="option" aria-selected="${bKey(c) === bSel}" data-bsel="${esc(bKey(c))}" style="--i:${Math.min(i, 14)}">
        <span class="cr-av" aria-hidden="true">${esc(String(c.name || '?').trim().slice(0, 1).toUpperCase())}${pagePic(c.pageId, 'av')}</span>
        <span class="cr-n"><b>${esc(c.name)}${c.st.open ? `<span class="cr-badge${c.st.urgent ? ' urgent' : ''}${v2 ? ' v2' : ''}" title="${c.st.open} left to do today">${v2 ? (c.st.urgent ? `${c.st.urgent} urgent` : `${c.st.open} to do`) : c.st.open}</span>` : c.st.total ? '<span class="cr-done" title="All done today">✓</span>' : ''}</b><span class="cr-tags">${typeTags(c.type)}<span class="cr-owner">${esc(c.ownerName)}</span>${!c.hasGroup ? '<span class="chip nogroup">No group</span>' : ''}</span></span>
        <span class="cr-v"><b class="num">${c.month.spend ? money(c.month.spend) : '–'}</b><span class="hint">${c.month.orders ? `${c.month.orders.toLocaleString('en-US')} orders${c.cpo ? ' · ' + money(c.cpo) : ''}` : 'this month'}</span></span>
      </button>`;
    }).join('') || `<div class="empty">${q ? 'Nothing matches your search.' : bF !== 'all' ? 'No client in this view.' : 'No clients yet.'}</div>`;
    $('bUpdated').textContent = 'Updated ' + new Date(bAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    // ---- detail: the picked client, like the Clients page (read-only)
    const c = list.find((x) => bKey(x) === bSel);
    if (!c) { $('bDetail').innerHTML = '<div class="cd-empty"><b>Pick a client</b><span class="hint">See this month\'s numbers, today\'s work &amp; tasks and the AI plan.</span></div>'; return; }
    const tn = c.cpo == null || avg == null ? '' : c.cpo <= avg * 0.8 ? 'good' : c.cpo >= avg * 1.5 ? 'bad' : 'mid';
    const box = '<span class="tbox" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>';
    const tasks = [...c.tasks].sort((a, b) => a.done - b.done || ({ work: 0, ai: 1, me: 2 }[a.from] - { work: 0, ai: 1, me: 2 }[b.from]));
    const plan = c.plan, planToday = plan && plan.day === d.today;
    $('bDetail').innerHTML = `<div class="cd-in">
      <div class="cd-head"><button type="button" class="ghost sm cd-back" id="bBack">← All clients</button>
        <div class="cd-head-row"><div class="cd-title"><span class="cr-av lg" aria-hidden="true">${esc(String(c.name || '?').trim().slice(0, 1).toUpperCase())}${pagePic(c.pageId, 'av')}</span><div><h3>${esc(c.name)}</h3><div class="cr-tags">${typeTags(c.type)}${c.archived ? '<span class="chip meta">Paused</span>' : ''}${c.hasGroup ? `<span class="tgok">✈ ${esc(c.group || 'Telegram group')}</span>` : '<span class="cr-warn">No Telegram group</span>'}</div></div></div>
          <span class="bd-owner"><span class="mini-av lg">${esc(mIni(c.ownerName))}</span><span><b>${esc(c.ownerName)}</b><span class="hint">${esc(c.team ? teamName[c.team] || 'Team' : 'No team')}</span></span></span></div></div>
      <div class="cd-stats">
        <div class="cd-stat hero"><span class="lbl">Spent this month</span><b class="num">${money(c.month.spend)}</b>${c.month.spend && d.taxRate ? `<span class="sub">+tax ${money(c.month.spend * (1 + d.taxRate / 100))}</span>` : ''}</div>
        <div class="cd-stat cpo ${tn}"><span class="lbl">Cost per order</span><b class="num">${c.cpo != null ? money(c.cpo) : '–'}</b><span class="sub">${cpoOdd(c.cpo, avg) ? CPO_ODD : c.cpoY != null ? 'Yesterday ' + money(c.cpoY) : c.yest.spend ? 'Yesterday: no orders' : avg ? 'Average ' + money(avg) : 'from chats &amp; comments'}</span></div>
        <div class="cd-stat"><span class="lbl">Orders</span><b class="num">${c.month.orders ? c.month.orders.toLocaleString('en-US') : '–'}</b><span class="sub">${c.yest.orders ? 'Yesterday ' + c.yest.orders.toLocaleString('en-US') : 'this month'}</span></div>
        <div class="cd-stat"><span class="lbl">Lives · posts</span><b class="num">${c.month.lives || 0} · ${money(c.month.postSpend || 0)}</b><span class="sub">${money(c.month.liveSpend || 0)} on lives · ${c.month.days || 0} day${c.month.days === 1 ? '' : 's'}</span></div>
      </div>
      <div class="cd-cols">
        <div class="cd-col"><section class="cd-sec worksec"><div class="cd-sec-h"><h4>✅ Clients Task</h4><span class="countpill">${c.st.open}</span>${c.st.total ? `<span class="spacer"></span><span class="hint">${c.st.done}/${c.st.total} done</span>` : ''}</div>
          <div class="cd-todo bc-todo">${tasks.map((t) => `<div class="task${t.done ? ' done' : ''}${t.from === 'work' ? ' ' + esc(t.level || 'todo') : ''}"><span class="tcheck" role="checkbox" aria-checked="${!!t.done}" aria-readonly="true" aria-label="${t.done ? 'Done' : 'Not done'}">${box}</span><span class="todo-ic" aria-hidden="true">${t.from === 'work' ? (IC_TODO[t.kind] || '📋') : t.from === 'ai' ? '✨' : '✍️'}</span><div class="todo-t"><b>${esc(t.text)}</b><span class="hint">${[t.from === 'work' ? (t.detail || '') : t.from === 'ai' ? 'AI plan' : 'Own task', t.late ? 'from ' + nice(t.day).replace(/ \d{4}$/, '') : '', t.done && t.doneAt ? 'done ' + new Date(t.doneAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + (t.doneBy && t.doneBy !== c.ownerName ? ' by ' + t.doneBy : '') : ''].filter(Boolean).map(esc).join(' · ')}</span></div></div>`).join('') || '<div class="todo-done">🎉 Nothing to do for this client today.</div>'}</div>
          <div class="hint bd-ro">Only ${esc(c.ownerName)} ticks these, in their Clients page.</div></section></div>

      </div>
    </div>`;
    $('bWrap').classList.toggle('show-detail', $('bWrap').classList.contains('show-detail') && !!c);
  }
  $('tab-board').addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-bteam]'); if (t) { bTeam = t.dataset.bteam; bPicked = false; renderBoard(); return; }
    const kf = ev.target.closest('#bKpis [data-f]'); if (kf) { bF = bF === kf.dataset.f ? 'all' : kf.dataset.f; bPicked = false; renderBoard(); return; }
    const f = ev.target.closest('#bFilter [data-f]'); if (f) { bF = f.dataset.f; bPicked = false; renderBoard(); return; }
    const k = ev.target.closest('#bSortSeg [data-k]'); if (k) { bSortK = k.dataset.k; renderBoard(); return; }
    const r = ev.target.closest('[data-bsel]'); if (r) { bSel = r.dataset.bsel; bPicked = true; $('bWrap').classList.add('show-detail'); renderBoard(); if (!matchMedia('(min-width: 901px)').matches) window.scrollTo({ top: $('bWrap').offsetTop - 70, behavior: calm ? 'auto' : 'smooth' }); else if (!calm && $('bDetail').animate) $('bDetail').animate([{ opacity: 0, transform: 'translateX(10px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' }); return; }
    if (ev.target.closest('#bBack')) { $('bWrap').classList.remove('show-detail'); window.scrollTo({ top: $('bWrap').offsetTop - 70, behavior: calm ? 'auto' : 'smooth' }); return; }
    if (ev.target.closest('#bRefresh')) loadBoard(true);
  });
  $('bSearch').oninput = () => renderBoard();
  setInterval(() => { if (!$('tab-board').hidden && !document.hidden) loadBoard(); }, 60e3);

  // ---------- Orders page (Boost Desk counts orders itself) ----------
  let oData2 = null, oCfg = null;
  const cpoText = (spend, n) => (n > 0 && spend > 0 ? money(spend / n) : '–');
  const oPulled = new Set();
  const oSrc = 'all'; // orders from every source (the Messenger / Comment / Ads filter was removed)
  let oSortK = (() => { try { return localStorage.getItem('oSort2') || 'spend'; } catch (_) { return 'spend'; } })();
  const oOpen = new Set(); // clients opened to show each Page
  async function loadOrders() {
    if (!dDate) dDate = me.today;
    paintPeriod();
    document.querySelectorAll('#oSortSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === oSortK)));
    const [from, to] = dRange(), pk = from + '|' + to;
    if (!oData2) $('oCards').innerHTML = '<div class="ocard skel"></div><div class="ocard skel"></div><div class="ocard skel"></div>';
    try {
      const [cfg, d] = await Promise.all([api('/orders/api'), api(`/orders/report?from=${from}&to=${to}&src=${oSrc}`)]);
      oData2 = d; oCfg = cfg;
      const own = !!(cfg.own && cfg.own.on);
      $('oPgBtn').hidden = false;
      $('oUpd').textContent = cfg.last && cfg.last.at ? 'Updated ' + ago(cfg.last.at) : 'Update';
      const note = $('oNote'), ql = d.quality || {}, est = (ql.estimate || 0) + (ql.missing || 0);
      let msg = '';
      if (own) { if (oPgN === null) api('/orders/pages').then((r) => { oPgN = r.pages.length; if (!oPgN) loadOrders(); }).catch(() => { oPgN = -1; });
        if (oPgN === 0) msg = '<b>Connect your Pages first:</b> tap <b>Pages</b> → Connect Pages, so Boost Desk can count orders from Messenger and comments.';
        else if (!d.hasData) msg = 'No orders in this period yet. New orders show here within seconds.'; }
      note.hidden = !msg; note.innerHTML = msg;
      renderOrders();
    } catch (e) { $('oCards').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }
  function renderOrders() {
    const d = oData2; if (!d) return;
    const q = ($('oSearch').value || '').trim().toLowerCase();
    const all = d.clients.filter((c) => c.spend > 0 || c.orders > 0);
    const t = all.reduce((a, c) => ({ spend: a.spend + c.spend, orders: a.orders + c.orders, spendW: a.spendW + (c.orders ? ordSpendOf(c) : 0) }), { spend: 0, orders: 0, spendW: 0 });
    const avg = t.orders ? t.spendW / t.orders : null;
    rollTo($('oCpo'), avg != null ? money(avg) : '–');
    rollTo($('oOrders'), t.orders.toLocaleString('en-US'));
    rollTo($('oSpend'), money(t.spend));
    const p = d.prev, pAvg = p && p.orders ? p.spend / p.orders : null;
    $('oTrend').innerHTML = avg != null && pAvg ? (() => { const ch = Math.round((avg - pAvg) / pAvg * 100); return ch === 0 ? '<span class="muted">Same cost per order as the period before</span>' : `<span class="${ch < 0 ? 'is-ok' : 'is-danger'}">${ch < 0 ? '▼' : '▲'} ${Math.abs(ch)}% ${ch < 0 ? 'cheaper' : 'more expensive'}</span> <span class="muted">than the ${d.from === d.to ? 'day' : 'period'} before (${money(pAvg)})</span>`; })() : '';
    // Orders page, new look (owner, 9 Dec 2026): problems first, then one list to compare, then orders without ad spend.
    const vsAvg = (cpo) => (cpo == null || !avg ? null : cpo / avg);
    const tone = (cpo) => { const x = vsAvg(cpo); return x == null ? '' : x <= 0.8 ? 'good' : x >= 1.5 ? 'bad' : 'mid'; };
    const vsTxt = (x) => (x == null ? '' : x < 0.95 ? Math.round((1 - x) * 100) + '% less' : x <= 1.05 ? 'average' : (x < 10 ? x.toFixed(1) : Math.round(x)) + '× avg');
    const paid = all.filter((c) => c.spend > 0).map((c) => ({ ...c, cpo: c.orders ? ordSpendOf(c) / c.orders : null }));
    const free = all.filter((c) => !(c.spend > 0) && c.orders > 0).sort((a, b) => b.orders - a.orders);
    const freeN = free.reduce((n, c) => n + c.orders, 0);
    $('oOrdSub').textContent = t.orders ? `${(t.orders - freeN).toLocaleString('en-US')} from boosted Pages${freeN ? ` · ${freeN.toLocaleString('en-US')} without ads` : ''}` : '';
    $('oSpendSub').textContent = paid.length ? `${paid.length} client${paid.length === 1 ? '' : 's'} boosting` : '';
    // Needs a look: money spent with no orders, or an order costing 3× the average or more ($5+ spent, so tiny tests don't show).
    const alerts = paid.filter((c) => c.spend >= 5 && (!c.orders || (vsAvg(c.cpo) || 0) >= 3)).sort((a, b) => b.spend - a.spend);
    $('oWarnKpi').hidden = !alerts.length; $('oAlerts').hidden = !alerts.length;
    $('oWarnN').textContent = alerts.length;
    $('oWarnSub').textContent = alerts.length ? money(alerts.reduce((n, c) => n + c.spend, 0)) + ' spent with few or no orders' : '';
    $('oAlertList').innerHTML = alerts.map((c) => `<div class="oal"><div class="oal-t"><b>${esc(c.name)}</b>${typeTags(c.type)}<div class="hint">${c.orders
      ? `${c.orders.toLocaleString('en-US')} order${c.orders === 1 ? '' : 's'} for ${money(c.spend)} — ${vsTxt(vsAvg(c.cpo)).replace(' avg', '')} your average.`
      : `${money(c.spend)} spent, no orders counted. Is the client's Page connected under <b>Pages</b>?`}</div></div><b class="oal-v num">${c.orders ? money(c.cpo) + ' / order' : '0 orders'}</b>${c.orders ? '' : '<button type="button" class="ghost sm" data-opg>Check Pages</button>'}</div>`).join('');
    // The list
    const list = paid.filter((c) => !q || [c.name, ...c.pages.map((x) => x.page)].some((x) => String(x).toLowerCase().includes(q)));
    const cmp = { cpo: (a, b) => (a.cpo ?? 1e9) - (b.cpo ?? 1e9), orders: (a, b) => b.orders - a.orders, spend: (a, b) => b.spend - a.spend }[oSortK] || ((a, b) => 0);
    list.sort((a, b) => cmp(a, b) || b.spend - a.spend);
    const bar = (cpo) => { const x = vsAvg(cpo), tn = x == null ? 'bad' : tone(cpo); return `<div class="obar ${tn}"><span class="obar-t"><i style="width:${x == null ? 100 : Math.max(3, Math.min(100, Math.round(x * 33)))}%"></i><em title="Your average ${avg != null ? money(avg) : ''}"></em></span><span class="obar-l">${x == null ? 'no orders' : vsTxt(x)}</span></div>`; };
    $('oCards').innerHTML = list.length ? `<table class="otbl"><thead><tr><th>Client</th><th class="num">Orders</th><th class="num">Spent</th><th class="num">Per order</th><th class="obar-h">Compared with average</th></tr></thead><tbody>${list.map((c) => {
      const pages = c.pages.filter((x) => x.spend > 0 || x.orders > 0).sort((a, b) => b.orders - a.orders || b.spend - a.spend);
      const more = pages.length > 1 || (pages.length === 1 && pages[0].page !== c.name), open = more && oOpen.has(c.name);
      const extra = c.orders && c.spend - ordSpendOf(c) > 0.5 ? `<div class="hint">${money(c.spend - ordSpendOf(c))} on Pages with no orders — not in per order</div>` : '';
      return `<tr class="orow${more ? ' can' : ''}${open ? ' open' : ''}"${more ? ` data-ocl="${esc(c.name)}" tabindex="0" aria-expanded="${open}"` : ''}><td><div class="oname"><span class="ochev" aria-hidden="true">${more ? (open ? '⌄' : '›') : ''}</span><b>${esc(c.name)}</b>${typeTags(c.type)}</div>${extra}</td>
        <td class="num">${c.orders.toLocaleString('en-US')}</td><td class="num">${money(c.spend)}</td><td class="num ocpo ${c.cpo == null ? 'bad' : tone(c.cpo)}">${c.cpo != null ? money(c.cpo) : 'No orders'}</td><td>${bar(c.cpo)}</td></tr>`
        + (open ? `<tr class="osubrow"><td colspan="5"><ul class="opages">${pages.map((x) => `<li><span class="op-n" title="${esc(x.page)}">${pageLabel(x)}</span><span class="num">${x.orders ? x.orders.toLocaleString('en-US') + ' orders' : 'no orders'}</span><span class="num">${money(x.spend)}</span><b class="num ocpo ${tone(x.orders ? x.spend / x.orders : null)}">${x.orders && x.spend ? money(x.spend / x.orders) : '–'}</b></li>`).join('')}</ul></td></tr>` : '');
    }).join('')}</tbody></table>` : `<div class="empty">${q ? 'No client matches your search.' : 'No boost spend in this period.'}</div>`;
    $('oFoot').innerHTML = list.length && avg != null ? `The dark line is your average, <b>${money(avg)}</b> per order. Tap a client to see each Page.` : '';
    $('oFree').hidden = !free.length;
    $('oFreeH').textContent = `Orders without ad spend · ${freeN.toLocaleString('en-US')}`;
    $('oFreeList').innerHTML = free.map((c) => `<span class="ofree-i">${esc(c.name)} · <b class="num">${c.orders.toLocaleString('en-US')}</b></span>`).join('');
    $('oUnPanel').hidden = !d.unmatched.length;
    $('oUnBody').innerHTML = d.unmatched.map((u) => `<div class="ounrow"><span><b>${esc(u.page || 'Unknown Page')}</b>${u.pageId ? `<span class="hint num"> · ${esc(u.pageId)}</span>` : ''}</span><span class="num">${u.orders.toLocaleString('en-US')} orders</span></div>`).join('');
  }
  document.querySelectorAll('#oSortSeg button').forEach((b) => b.onclick = () => { oSortK = b.dataset.k; try { localStorage.setItem('oSort2', oSortK); } catch (_) {} document.querySelectorAll('#oSortSeg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); renderOrders(); });
  $('oSearch').oninput = () => renderOrders();
  const oToggle = (ev) => { if (ev.target.closest('[data-opg]')) { $('oPgBtn').click(); return; } const r = ev.target.closest('[data-ocl]'); if (!r || (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ')) return; ev.preventDefault(); const n = r.dataset.ocl; if (oOpen.has(n)) oOpen.delete(n); else oOpen.add(n); renderOrders(); };
  $('oCards').addEventListener('click', oToggle); $('oCards').addEventListener('keydown', oToggle); $('oAlerts').addEventListener('click', oToggle);
  $('oSync').onclick = async () => {
    const b = $('oSync'); b.disabled = true; b.classList.add('spin');
    const [from, to] = dRange();
    try { await api('/orders/pull', { method: 'POST', body: { from, to, force: true } }); oPulled.add(from + '|' + to); successBadge('Orders updated'); }
    catch (e) { toast(e.message); }
    finally { b.disabled = false; b.classList.remove('spin'); loadOrders(); }
  };
  // ---- Pages Boost Desk counts orders on ----
  var oPgN = null; // var: loadOrders (defined above) may run before this line
  async function loadOrderPages() {
    const box = $('oPgList');
    try {
      const r = await api('/orders/pages'); oPgN = r.pages.length;
      box.innerHTML = r.pages.length ? r.pages.map((p) => {
        const st = !p.subscribed ? `<span class="is-danger">✕ Not receiving messages${p.last_error ? ' — ' + esc(p.last_error) : ''}</span>` : p.last_error ? `<span class="is-warn">⚠ ${esc(p.last_error)}</span>` : p.last_event_at ? `<span class="is-ok">✓ Working</span> · last message ${esc(ago(p.last_event_at))}` : '<span class="muted">Connected · waiting for the first message</span>';
        return `<div class="pgrow"><div><b>${esc(p.page_name || p.page_id)}</b>${p.live ? ' <span class="tag live">LIVE</span>' : ''}<div class="hint">${st}${p.connected_name ? ' · by ' + esc(p.connected_name) : ''}</div></div><span class="num pg-today" title="Orders today">${p.today}</span><button type="button" class="ghost sm" data-pgdel="${esc(p.page_id)}" aria-label="Remove ${esc(p.page_name)}">Remove</button></div>`;
      }).join('') : '<div class="empty">No Page connected yet. Tap <b>Connect Pages</b> and log in with the Facebook account that manages the client Pages.</div>';
      box.querySelectorAll('[data-pgdel]').forEach((b) => b.onclick = async () => {
        if (!confirm('Stop counting orders on this Page? Orders already counted stay.')) return;
        try { await api('/orders/pages/' + b.dataset.pgdel, { method: 'DELETE' }); toast('Page removed'); loadOrderPages(); } catch (e) { toast(e.message); }
      });
      if (r.notConnected && r.notConnected.length) box.insertAdjacentHTML('beforeend', `<div class="pg-miss"><b>Not counted yet — ${r.notConnected.length} client Page${r.notConnected.length === 1 ? '' : 's'} boosted this week</b><div class="hint">No saved Facebook login of the team manages ${r.notConnected.length === 1 ? 'it' : 'them'} with the Page permissions. The Project Manager who manages the Page logs in to Boost Desk with Facebook again (or adds that Facebook account in Settings) and allows the Page permissions — Boost Desk then connects it by itself.</div><div class="pg-miss-list">${r.notConnected.map((p) => `<span title="${esc(p.id)}">${esc(p.name || p.id)}</span>`).join('')}</div></div>`);
      if (r.auto && r.auto.at) box.insertAdjacentHTML('beforeend', `<div class="hint">Automatic connect: last run ${esc(ago(r.auto.at))} · ${r.auto.withPages} of ${r.auto.logins} Facebook logins allowed Pages${r.auto.connected ? ` · ${r.auto.connected} connected` : ''}</div>`);
      const setup = $('oPgSetup'); setup.hidden = !r.verifyToken;
      if (r.verifyToken) { $('oPgHook').value = r.hookUrl; $('oPgTok').value = r.verifyToken; }
    } catch (e) { box.innerHTML = `<div class="note">${esc(e.message)}</div>`; }
  }
  $('oPgBtn').onclick = () => { dlgOpen($('oPgDlg')); loadOrderPages(); };
  (() => { // back from "Connect Pages" on Facebook
    const q = new URLSearchParams(location.search), m = q.get('pgmsg'); if (!m) return;
    const ok = q.get('pg') === 'ok'; history.replaceState(null, '', location.pathname + location.hash);
    setTimeout(() => { if (ok) successBadge(m); else toast(m); oPgN = null; $('oPgBtn').click(); }, 900);
  })();
  // ---------- auto sync (owner only) ----------
  const ago = (t) => {
    if (!t) return '—';
    const m = Math.round((Date.now() - new Date(t)) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    if (m < 1440) return Math.round(m / 60) + ' h ago';
    return new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  };
  const whyLabel = { 'new ad account': 'new ad account found', 'new campaign': 'new campaign found', hourly: 'hourly refresh', 'daily 30-day': '30-day refresh', 'run now': 'run now' };
  // ---------- Admin panel: sections ----------
  let admSec = (() => { try { const v = localStorage.getItem('admSec'); return v && v !== 'overview' ? v : 'users'; } catch (_) { return 'users'; } })();
  function showAdm(sec) {
    if (sec === 'overview') sec = 'users'; // Overview was removed — spend per team is on the Main Dashboard
    admSec = sec; try { localStorage.setItem('admSec', sec); } catch (_) {}
    document.querySelectorAll('#admNav button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.a === sec)));
    if (sec === 'accounts') sec = 'users'; // moved to its own page
    for (const k of ['overview', 'users', 'health', 'settings', 'activity', 'offers']) $('adm-' + k).hidden = k !== sec;
    if (sec === 'offers') loadOffers();
    if (sec === 'activity') loadActivity();
    if (sec === 'users') { loadUsers(); loadTeams(); }
    if (sec === 'health') loadHealth();
    if (sec === 'settings') loadSettings();
  }
  document.querySelectorAll('#admNav button').forEach((b) => b.onclick = () => showAdm(b.dataset.a));
  // Admin › 📣 ផ្ដល់ជូនថ្មី (owner, 4 Dec 2026): one picture + caption to the Telegram groups of the clients picked here.
  let ofData = null, ofPick = new Set(), ofImg = '', ofTimer = null;
  async function loadOffers() {
    try { ofData = await api('/admin/offers'); } catch (e) { $('ofList').innerHTML = `<div class="note">${esc(e.message)}</div>`; return; }
    if (!ofPick.size && !ofData.__picked) { ofData.targets.forEach((c) => ofPick.add(c.id)); ofData.__picked = true; }
    const pms = [...new Map(ofData.targets.map((c) => [c.owner, c.pm])).entries()];
    $('ofPm').innerHTML = '<option value="">PM ទាំងអស់</option>' + pms.map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('');
    $('ofTestTo').innerHTML = ofData.people.map((p) => `<option value="${esc(p.id)}"${p.id === ofData.me ? ' selected' : ''}>${esc(p.name)}</option>`).join('') || '<option value="">គ្មាននរណាភ្ជាប់ Telegram</option>';
    paintOffers();
  }
  function paintOffers() {
    const d = ofData; if (!d) return;
    const shown = ofShown();
    $('ofList').innerHTML = shown.length ? shown.map((c) => `<label class="of-item"><input type="checkbox" data-ofc="${c.id}"${ofPick.has(c.id) ? ' checked' : ''}><span><b>${esc(c.name)}</b><span class="hint"> · ${esc(c.pm)}${c.boosting ? ' · កំពុង Boost' : c.lastBoost ? ' · Boost ចុងក្រោយ ' + esc(c.lastBoost) : ''}</span></span></label>`).join('') : '<div class="hint">គ្មានភ្ញៀវក្នុងតម្រងនេះ</div>';
    $('ofList').querySelectorAll('[data-ofc]').forEach((b) => b.onchange = () => { const id = Number(b.dataset.ofc); if (b.checked) ofPick.add(id); else ofPick.delete(id); ofCount(); });
    ofCount();
    const r = d.running;
    $('ofRun').textContent = r && !r.done ? `កំពុងផ្ញើ… ${r.sent + r.failed} / ${r.total}` : '';
    $('ofSend').disabled = !!(r && !r.done);
    $('ofLog').innerHTML = d.log.length ? `<div class="tablewrap"><table class="dtable"><thead><tr><th>ពេល</th><th>ដោយ</th><th>Caption</th><th class="r">ផ្ញើបាន</th><th class="r">បរាជ័យ</th></tr></thead><tbody>${d.log.map((x) => `<tr><td>${esc(new Date(x.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</td><td>${esc(x.by || '')}</td><td>${x.picture ? '🖼 ' : ''}${esc((x.text || '').split('\n')[0].slice(0, 80))}</td><td class="r">${x.sent} / ${x.total}</td><td class="r">${x.failed ? `<span title="${esc((x.fails || []).map((f) => f.name + ': ' + f.error).join('\n'))}">${x.failed}</span>` : 0}</td></tr>`).join('')}</tbody></table></div>` : '<div class="hint">មិនទាន់មានការផ្ញើទេ</div>';
    if (r && !r.done && !ofTimer) ofTimer = setInterval(async () => { try { const s = await api('/admin/offers/status'); ofData.running = s.running; if (!s.running || s.running.done) { clearInterval(ofTimer); ofTimer = null; loadOffers(); if (s.running) successBadge(`ផ្ញើបាន ${s.running.sent} / ${s.running.total}`); } else paintOffers(); } catch (_) {} }, 3000);
  }
  // Only the clients the filters show are sent to (PM · only boosting now), and of those the ticked ones.
  function ofShown() { const pm = $('ofPm').value, b = $('ofWho').value === 'boost'; return ofData ? ofData.targets.filter((c) => (!pm || c.owner === pm) && (!b || c.boosting)) : []; }
  function ofCount() { const n = ofShown().filter((c) => ofPick.has(c.id)).length; $('ofCount').textContent = `${n} ភ្ញៀវ`; $('ofSend').textContent = `ផ្ញើទៅភ្ញៀវ ${n} នាក់`; }
  $('ofPm').onchange = paintOffers; $('ofWho').onchange = paintOffers;
  $('ofAll').onclick = () => { ofShown().forEach((c) => ofPick.add(c.id)); paintOffers(); };
  $('ofNone').onclick = () => { ofShown().forEach((c) => ofPick.delete(c.id)); paintOffers(); };
  $('ofImg').onchange = () => { const f = $('ofImg').files[0]; if (!f) { ofImg = ''; $('ofPrev').hidden = true; return; } if (f.size > 6 * 1024 * 1024) { toast('រូបធំជាង 6 MB'); $('ofImg').value = ''; return; } const rd = new FileReader(); rd.onload = () => { ofImg = rd.result; $('ofPrev').src = ofImg; $('ofPrev').hidden = false; }; rd.readAsDataURL(f); };
  $('ofTest').onclick = async () => { const to = $('ofTestTo').value; if (!to) { toast('គ្មាននរណាភ្ជាប់ Telegram'); return; } $('ofTest').disabled = true; try { await api('/admin/offers/test', { method: 'POST', body: { text: $('ofText').value, image: ofImg, to } }); successBadge('បានសាកផ្ញើ — មើល Telegram'); } catch (e) { toast(e.message); } $('ofTest').disabled = false; };
  $('ofSend').onclick = async () => {
    const ids = ofShown().filter((c) => ofPick.has(c.id)).map((c) => c.id);
    if (!ids.length) { toast('ជ្រើសភ្ញៀវយ៉ាងហោចណាស់ ១'); return; }
    if (!$('ofText').value.trim()) { toast('សរសេរ Caption សិន'); return; }
    if (!confirm(`ផ្ញើការផ្ដល់ជូននេះទៅក្រុម Telegram របស់ភ្ញៀវ ${ids.length} នាក់? ផ្ញើហើយ មិនអាចដកវិញបានទេ។`)) return;
    $('ofSend').disabled = true;
    try { const r = await api('/admin/offers/send', { method: 'POST', body: { text: $('ofText').value, image: ofImg, clientIds: ids, confirm: 'SEND' } }); toast(`ចាប់ផ្តើមផ្ញើទៅ ${r.total} ភ្ញៀវ`); loadOffers(); } catch (e) { toast(e.message); $('ofSend').disabled = false; }
  };
  // Admin › Activity: who changed what (name, action, time). Read only.
  let actLog = null;
  async function loadActivity() {
    const host = $('actList'); if (!host) return;
    host.innerHTML = '<div class="sk"></div><div class="sk"></div><div class="sk"></div>';
    try { actLog = (await api('/admin/audit')).log; } catch (e) { host.innerHTML = `<div class="muted">${esc(e.message)}</div>`; return; }
    const paint = () => { const q = ($('actQ').value || '').trim().toLowerCase(), rows = actLog.filter((x) => !q || `${x.by} ${x.what} ${x.where} ${x.for || ''}`.toLowerCase().includes(q));
      const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Phnom_Penh' });
      host.innerHTML = rows.length ? `<div class="lb-scroll"><table class="lb-table"><thead><tr><th>When</th><th>Who</th><th>What</th><th class="lb-hide">Where</th></tr></thead><tbody>${rows.map((x) => `<tr><td class="num" style="white-space:nowrap">${esc(when(x.at))}</td><td><b>${esc(x.by)}</b>${x.role ? ` <span class="hint">· ${esc(x.role)}</span>` : ''}${x.for ? ` <span class="hint">· for ${esc(x.for)}</span>` : ''}</td><td>${esc(x.what)}</td><td class="lb-hide hint">${esc(x.where || '')}</td></tr>`).join('')}</tbody></table></div>`
        : `<div class="hl-empty">${actLog.length ? 'Nothing matches.' : 'No changes recorded yet. Changes made from now on appear here.'}</div>`; };
    $('actQ').oninput = paint; paint();
  }
  const initials = (n) => esc((n || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase());
  const dateShort = (t) => (t ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

  // Users
  let uData = null, uLogins = {}, uLoginList = [];
  async function loadUsers() {
    try { uData = await api('/admin/users'); } catch (e) { $('uList').innerHTML = `<div class="muted">${esc(e.message)}</div>`; return; }
    uLogins = {}; uLoginList = []; try { uLoginList = (await api('/logins')).logins; for (const l of uLoginList) if (l.fbId) uLogins[l.fbId] = l; } catch (_) { /* viewer */ }
    renderUsers();
  }
  // Usernames: for a person already in Boost Desk, or a brand-new PM who will connect Facebook at first login.
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-ulogin]'), nb = ev.target.closest('#uNewLogin'), wb = ev.target.closest('[data-uwait]');
    try {
      if (b) {
        if (b.dataset.uuser) { if (!confirm(`Give ${b.dataset.uname} a new password? The old one stops working.`)) return; const r = await api(`/logins/${encodeURIComponent(b.dataset.uuser)}/reset`, { method: 'POST' }); showLoginSecret(r.login.username, r.password, b.dataset.uname); }
        else { const u = askUsername(userSlug(b.dataset.uname)); if (!u) return; const r = await api('/logins', { method: 'POST', body: { role: 'pm', fbId: b.dataset.ulogin, username: u } }); showLoginSecret(r.login.username, r.password, b.dataset.uname); loadUsers(); }
      } else if (nb) {
        const name = prompt('Name of the new Project Manager:'); if (!name || !name.trim()) return; const u = askUsername(userSlug(name)); if (!u) return;
        const r = await api('/logins', { method: 'POST', body: { role: 'pm', name: name.trim(), username: u } }); showLoginSecret(r.login.username, r.password, name.trim()); loadUsers();
      } else if (wb) {
        if (wb.dataset.uwait === 'del') { if (!confirm(`Delete the username "${wb.dataset.u}"?`)) return; await api(`/logins/${encodeURIComponent(wb.dataset.u)}`, { method: 'DELETE' }); loadUsers(); }
        else { const r = await api(`/logins/${encodeURIComponent(wb.dataset.u)}/reset`, { method: 'POST' }); showLoginSecret(r.login.username, r.password, wb.dataset.n || wb.dataset.u); }
      }
    } catch (e) { toast(e.message); }
  });
  function renderUsers() {
    const d = uData; if (!d) return;
    const q = ($('uSearch').value || '').trim().toLowerCase();
    $('admUsersN').textContent = d.users.length || '';
    $('uHint').innerHTML = `<details class="uhelp"><summary>Which site does each role use?</summary>` + (d.canEdit ? 'The role picks the website and the task menu: the app owner uses <b>/owner</b> (every page) · <b>CEO</b>, <b>COO</b> and <b>CMO</b> use <b>/admin</b> and control everything, like the owner (company view, teams, Admin, settings) · <b>Project Manager</b> uses <b>/projectmanager</b> (own clients, team, media buyers) · <b>Media buyer</b> (a buyer who logs in with Facebook) uses <b>/mediabuyer</b> and gets the media buyer task menu; buyers from the Telegram bot are media buyers too. The front page sends each person to their site.' : 'Only the app owner can change roles or remove people.')
      + '</details>';
    { let bn = $('uSyncOff'); if (!bn) { bn = document.createElement('div'); bn.id = 'uSyncOff'; bn.className = 'note onote stale'; $('uHint').insertAdjacentElement('beforebegin', bn); } bn.hidden = !!d.autoSyncServer; bn.innerHTML = '⚠ <b>Auto sync is switched off on the server</b> — nobody\'s spend updates by itself until <code>AUTO_SYNC</code> is removed in Railway → Variables. People can still tap <b>Run now</b>.'; }
    { let box = $('uLoginBar'); if (!box) { box = document.createElement('div'); box.id = 'uLoginBar'; box.className = 'u-loginbar'; $('uList').insertAdjacentElement('beforebegin', box); }
      const waiting = uLoginList.filter((l) => l.role === 'pm' && !l.fbId);
      box.hidden = !d.canEdit; box.innerHTML = `<div class="u-lb-h"><span><b>Usernames</b> <span class="hint">People log in with a username and password; Facebook is connected inside their workspace.</span></span><button type="button" class="sm primary" id="uNewLogin">+ New Project Manager</button></div>
        ${waiting.length ? `<div class="u-wait">${waiting.map((l) => `<div><span>🔑 <b>${esc(l.username)}</b> · ${esc(l.name || '')} <span class="hint">— has not connected Facebook yet${l.lastLogin ? '' : ' · never logged in'}</span></span><span><button type="button" class="sm" data-uwait="reset" data-u="${esc(l.username)}" data-n="${esc(l.name || '')}">New password</button><button type="button" class="sm danger-txt" data-uwait="del" data-u="${esc(l.username)}">Delete</button></span></div>`).join('')}</div>` : ''}`; }
    const list = d.users.filter((u) => !q || String(u.name).toLowerCase().includes(q) || String(u.team).toLowerCase().includes(q));
    const day = 864e5;
    const rows = list.map((u, i) => {
      const exp = u.tokenExpires ? Date.parse(u.tokenExpires) : 0, left = exp ? Math.round((exp - Date.now()) / day) : null;
      let st;
      if (u.expired) st = '<span class="ustat bad">Login expired</span>';
      else if (!u.enabled) st = '<span class="ustat">Auto sync off</span>';
      else if (!u.synced) st = '<span class="ustat">Waiting for first sync</span>';
      else if (u.busy) st = '<span class="ustat run">Syncing…</span>';
      else if (u.lastRun && u.lastRun.error) st = '<span class="ustat bad">Last sync failed</span>';
      else st = '<span class="ustat ok">Running</span>';
      const lr = u.lastRun, last = !lr ? 'Never synced' : lr.error ? `Failed ${ago(lr.at)}: ${esc(lr.error)}` : `Synced ${ago(lr.at)} · ${lr.campaigns} campaigns${lr.errors ? ` · ${lr.errors} account errors` : ''}`;
      const you = u.id === d.me, edit = d.canEdit && u.role !== 'owner';
      const RN = { full: 'Full admin', ceo: 'CEO', coo: 'COO', cmo: 'CMO', pm: 'Project Manager', mb: 'Media buyer' }, cr = u.company || (u.role === 'admin' ? 'coo' : 'pm');
      const role = u.role === 'owner' ? '<span class="rolechip owner">CEO · Owner</span>' : edit ? `<select class="rolesel" data-role="${esc(u.id)}" aria-label="Role for ${esc(u.name)}">${[['pm', ''], ['mb', ' (Facebook login — rarely needed)'], ['ceo', ' — controls everything'], ['coo', ' — controls everything'], ['cmo', ' — controls everything'], ['full', ' — same rights as the owner']].filter(([k]) => !['mb', 'full'].includes(k) || cr === k).map(([k, t]) => `<option value="${k}" ${cr === k ? 'selected' : ''}>${RN[k]}${t}</option>`).join('')}</select>` : `<span class="rolechip ${u.role}">${RN[cr]}</span>`;
      const login = u.expired ? '<span class="ustat bad">Login expired</span>' : left !== null ? (left < 7 ? `<span class="ustat bad">Login expires in ${left} day${left === 1 ? '' : 's'}</span>` : `<span>Login ok for ${left} days</span>`) : '<span>Login —</span>';
      const sub = [u.team ? esc(u.team) : 'No team', `${u.clients} client${u.clients === 1 ? '' : 's'}`, `${u.accounts} ad account${u.accounts === 1 ? '' : 's'}`].join(' · ');
      return `<article class="ucard${u.expired ? ' expired' : ''}" style="--i:${Math.min(i, 12)}">
        <div class="uc-top"><span class="avatar">${initials(u.name)}</span><span class="uc-n"><b>${esc(u.name)}${you ? ' <small class="hint">· you</small>' : ''}</b><span class="hint">${sub}</span></span>${role}</div>
        <div class="uc-meta">${login}<span title="${last}">${st}${u.lastSeen ? ` <span class="hint">· active ${ago(u.lastSeen)}</span>` : ''}</span><span>${u.autoReport && u.autoReport.on ? '⏰ Report ' + esc(u.autoReport.time) : '<span class="hint">Report off</span>'}</span></div>
        ${lr && lr.error ? `<div class="uc-last"><span class="over">${last}</span></div>` : ''}
        ${d.canEdit ? `<div class="uc-acts"><label class="switch" title="Auto sync"><input type="checkbox" data-auto="${esc(u.id)}" ${u.enabled ? 'checked' : ''} aria-label="Auto sync for ${esc(u.name)}"><span></span></label><span class="hint">Auto sync</span><span class="spacer"></span>
          <button class="sm" data-ulogin="${esc(u.id)}" data-uname="${esc(u.name)}" data-uuser="${esc((uLogins[u.id] || {}).username || '')}" title="${uLogins[u.id] ? 'Username: ' + esc(uLogins[u.id].username) + ' — tap for a new password' : 'Make a username and password for ' + esc(u.name)}">${uLogins[u.id] ? '🔑 ' + esc(uLogins[u.id].username) : '🔑 Username'}</button>
          <button class="sm" data-run="${esc(u.id)}" title="Sync now" ${u.expired || u.busy || !u.synced ? 'disabled' : ''}>↻ Run now</button>
          ${edit && !you ? `<button class="sm" data-merge="${esc(u.id)}" data-name="${esc(u.name)}" title="Move this account's clients, ad accounts and Facebook login into another account of the same team">Merge into…</button>` : ''}
          ${edit && !you ? `<button class="sm danger-t" data-remove="${esc(u.id)}" data-name="${esc(u.name)}">Remove</button>` : ''}</div>` : ''}
      </article>`;
    }).join('');
    $('uList').innerHTML = rows || '<div class="empty">No one matches.</div>';
    const b = Object.entries(d.blocked || {});
    $('blockedBox').hidden = !b.length;
    $('blockedBody').innerHTML = b.map(([id, x]) => `<tr><td>${esc(x.name || id)}<div class="hint">Facebook ID ${esc(id)} · removed ${esc(ago(x.at))}</div></td><td class="acts"><button data-restore="${esc(id)}">Restore access</button></td></tr>`).join('');
  }
  $('uSearch').oninput = () => renderUsers();
  $('blockedBody').addEventListener('click', async (ev) => {
    const id = ev.target.dataset.restore; if (!id) return;
    try { await api('/blocked/' + encodeURIComponent(id), { method: 'DELETE' }); toast('Access restored — they can log in again'); } catch (e) { toast(e.message); }
    loadUsers();
  });
  $('uList').addEventListener('change', async (ev) => {
    const r = ev.target.dataset.role;
    if (r) { try { await api('/admin/role/' + encodeURIComponent(r), { method: 'PUT', body: { role: ev.target.value } }); successBadge({ full: 'Now a full admin — can do everything the owner can', ceo: 'Now CEO — controls everything, like the owner', coo: 'Now COO — controls everything, like the owner', cmo: 'Now CMO — controls everything, like the owner', pm: 'Now a Project Manager — own team only', mb: 'Now a media buyer — /mediabuyer site and the media buyer task menu' }[ev.target.value] || 'Role saved'); } catch (e) { toast(e.message); } return loadUsers(); }
    const id = ev.target.dataset.auto; if (!id) return;
    try { await api('/auto-sync/' + encodeURIComponent(id), { method: 'PUT', body: { enabled: ev.target.checked } }); toast('Auto sync ' + (ev.target.checked ? 'on' : 'off')); } catch (e) { toast(e.message); }
    loadUsers();
  });
  async function runSync(id, btn) {
    if (btn) btn.disabled = true;
    try { await api('/auto-sync/' + encodeURIComponent(id) + '/run', { method: 'POST' }); toast('Sync started — refreshing today and yesterday'); } catch (e) { toast(e.message); }
    setTimeout(() => { if (!$('tab-admin').hidden) { if (admSec === 'users') loadUsers(); if (admSec === 'health') loadHealth(); } }, 15000);
  }
  // Merge one account into another (two workspaces of one team become one). Shows exactly what will move before anything happens.
  async function openMerge(fromId, fromName, intoId) {
    let dlg = $('mergeDlg'); if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'mergeDlg'; dlg.className = 'ho-dlg mg-dlg'; document.body.appendChild(dlg); dlg.addEventListener('click', (ev) => { if (ev.target === dlg || ev.target.closest('[data-mgclose]')) dlg.close(); }); }
    const users = (uData && uData.users) || [];
    const others = users.filter((u) => u.id !== fromId && !/^g:/.test(u.id));
    dlg.innerHTML = `<div class="ho-dw"><div class="ho-dh"><h2>Merge ${esc(fromName)} into another account</h2><button type="button" class="ghost sm" data-mgclose aria-label="Close">✕</button></div>
      <p class="hint">For a team that has two Boost Desk accounts. Everything of <b>${esc(fromName)}</b> moves into the account you choose, and ${esc(fromName)}'s Facebook login becomes one of that team's Facebook accounts. The account you choose keeps its name, role, team and username.</p>
      <label class="fld">Merge into<select id="mgInto"><option value="">Choose the account that stays…</option>${others.map((u) => `<option value="${esc(u.id)}">${esc(u.name)}${u.team ? ' · ' + esc(u.team) : ''}</option>`).join('')}</select></label>
      <div id="mgPlan" class="mg-plan"></div></div>`;
    dlg.showModal();
    const sel = dlg.querySelector('#mgInto'), box = dlg.querySelector('#mgPlan');
    if (intoId && others.some((u) => u.id === intoId)) setTimeout(() => { sel.value = intoId; sel.onchange(); }, 0);
    sel.onchange = async () => {
      if (!sel.value) { box.innerHTML = ''; return; }
      box.innerHTML = '<p class="hint">Counting…</p>';
      let p; try { p = await api(`/admin/merge/plan?from=${encodeURIComponent(fromId)}&into=${encodeURIComponent(sel.value)}`); } catch (e) { box.innerHTML = `<p class="mg-warn">${esc(e.message)}</p>`; return; }
      const li = (n, t) => `<li><b>${n}</b> ${t}</li>`, warn = [];
      if (p.sameName.length) warn.push(`${p.sameName.length} client${p.sameName.length === 1 ? ' has' : 's have'} the same name in both accounts (${p.sameName.slice(0, 6).map(esc).join(', ')}${p.sameName.length > 6 ? '…' : ''}). Both copies are kept — archive the one you do not need afterwards.`);
      if (p.sharedAccounts.length) warn.push(`${p.sharedAccounts.length} ad account${p.sharedAccounts.length === 1 ? ' is' : 's are'} in both; ${esc(p.into.name)}'s copy is kept so spend is not counted twice.`);
      if (p.settingsKept.length) warn.push(`${esc(p.into.name)} keeps its own settings where both have them (${p.settingsKept.slice(0, 6).map(esc).join(', ')}).`);
      if (p.tooManyFacebook) warn.push(`Together they would have ${p.facebookAfter} Facebook accounts — more than a workspace can hold. Remove one first.`);
      if (p.busy) warn.push('One of the two is syncing right now. Wait a minute before merging.');
      box.innerHTML = `<div class="mg-flow"><span><b>${esc(p.from.name)}</b><small>Facebook: ${esc(p.from.facebook)}</small></span><i aria-hidden="true">→</i><span><b>${esc(p.into.name)}</b><small>Facebook: ${esc(p.into.facebook)}</small></span></div>
        <ul class="mg-list">${li(p.clients, `client${p.clients === 1 ? '' : 's'} (${p.clientsActive} active) with ${p.days} saved day${p.days === 1 ? '' : 's'}`)}${li(p.adAccounts, `ad account${p.adAccounts === 1 ? '' : 's'}`)}${li(p.invoices, `invoice${p.invoices === 1 ? '' : 's'}`)}${li(p.buyers.length, `media buyer${p.buyers.length === 1 ? '' : 's'}${p.buyers.length ? ' (' + p.buyers.map(esc).join(', ') + ')' : ''}`)}${li(p.usernames.length, `username${p.usernames.length === 1 ? '' : 's'}${p.usernames.length ? ' (' + p.usernames.map(esc).join(', ') + ') — will open ' + esc(p.into.name) : ''}`)}${li(p.facebookAfter, `Facebook accounts in ${esc(p.into.name)} afterwards`)}</ul>
        ${warn.map((w) => `<p class="mg-warn">${w}</p>`).join('')}
        <p class="hint">A backup is sent to the owner's Telegram first. After the merge, ${esc(p.from.name)} no longer exists as its own account; this cannot be undone from Boost Desk.</p>
        <label class="fld"><span>Type <b>${esc(p.from.name)}</b> to confirm</span><input type="text" id="mgConfirm" autocomplete="off"></label>
        <label class="st-chk" id="mgNoBk" hidden><input type="checkbox" id="mgNoBkC"> I downloaded a backup myself (Admin → Settings)</label>
        <div class="st-end"><button type="button" class="ghost" data-mgclose>Cancel</button><button type="button" class="primary" id="mgGo" ${p.tooManyFacebook || p.busy ? 'disabled' : ''}>Merge ${esc(p.from.name)} into ${esc(p.into.name)}</button></div>`;
      const go = box.querySelector('#mgGo');
      go.onclick = async () => {
        go.disabled = true; go.textContent = 'Merging…';
        try { const r = await api('/admin/merge', { method: 'POST', body: { from: fromId, into: sel.value, confirm: box.querySelector('#mgConfirm').value, noBackup: box.querySelector('#mgNoBkC').checked } });
          dlg.close(); successBadge(`Merged — ${r.clients} client${r.clients === 1 ? '' : 's'} and ${r.adAccounts} ad account${r.adAccounts === 1 ? '' : 's'} moved into ${p.into.name}`); loadUsers(); if (typeof loadTeams === 'function') loadTeams(); }
        catch (e) { toast(e.message); if (/backup/i.test(e.message)) box.querySelector('#mgNoBk').hidden = false; go.disabled = false; go.textContent = `Merge ${p.from.name} into ${p.into.name}`; }
      };
    };
  }
  $('uList').addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.remove) {
      const name = b.dataset.name;
      if (!confirm(`Remove ${name}?\n\nThis deletes ${name}'s clients, synced days and settings from Boost Desk, logs them out, and blocks them from logging in again. It does not touch anything in Facebook or Ads Manager.\n\nThis can't be undone (you can restore their login later, but their data will be gone).`)) return;
      try { await api('/users/' + encodeURIComponent(b.dataset.remove), { method: 'DELETE' }); toast(name + ' removed'); } catch (e) { toast(e.message); }
      return loadUsers();
    }
    if (b.dataset.merge) return openMerge(b.dataset.merge, b.dataset.name);
    if (b.dataset.run) { await runSync(b.dataset.run, b); loadUsers(); }
  });

  // Health
  async function loadHealth() {
    let d; try { d = await api('/admin/health'); } catch (e) { $('hList').innerHTML = `<div class="muted">${esc(e.message)}</div>`; return; }
    const sys = $('adm-health').hidden ? null : await loadSystem();
    const n = d.items.filter((x) => x.level !== 'info').length + (sys ? sys.problems.length : 0);
    $('admHealthN').textContent = n || ''; $('admHealthN').classList.toggle('bad', d.items.some((x) => x.level === 'bad'));
    if ($('adm-health').hidden) return;
    const icon = { bad: '⛔', warn: '⚠️', info: 'ℹ️' };
    if (sys) for (const p of sys.problems) d.items.unshift({ level: 'bad', area: 'System', title: p.text.replace(/^\S+\s/, ''), detail: '' });
    $('hList').innerHTML = d.items.length ? d.items.map((x, i) => `<div class="hitem ${x.level}" style="--i:${Math.min(i, 12)}"><span class="hi-ic">${icon[x.level]}</span><div class="hi-t"><span class="hi-area">${esc(x.area)}</span><b>${esc(x.title)}</b><span class="hint">${esc(x.detail || '')}</span></div>${x.action && x.action.kind === 'run' && me.isOwner ? `<button class="sm" data-hrun="${esc(x.action.id)}">↻ Sync now</button>` : x.action && x.action.kind === 'orders' ? '<button class="sm" data-hgo="orders">Open Orders</button>' : ''}</div>`).join('')
      : '<div class="hallgood"><span>✓</span><b>Everything looks good</b><span class="hint">Nothing needs your attention right now.</span></div>';
    $('hOk').innerHTML = d.ok.map((t) => `<div>✓ ${esc(t)}</div>`).join('') + `<div class="hint">Checked ${esc(ago(d.checkedAt))}</div>`;
  }
  // System part of Health
  const upDur = (sec) => { const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`; };
  const bar = (pct, warnAt = 70, badAt = 85) => `<div class="sbar"><i class="${pct >= badAt ? 'bad' : pct >= warnAt ? 'warn' : ''}" style="width:${Math.min(100, Math.max(2, pct))}%"></i></div>`;
  async function loadSystem() {
    let d; try { d = await api('/admin/system'); } catch (e) { $('sysGrid').innerHTML = `<div class="muted">${esc(e.message)}</div>`; return null; }
    $('sysWhen').textContent = 'Checked ' + ago(d.now);
    const sv = d.services || {}, svc = (n) => sv[n] ? `<div class="srow"><span>${esc(n)}</span><b class="${sv[n].ok ? 'okt' : 'over'}">${sv[n].ok ? '● OK' : '● Error'}</b><span class="hint">${sv[n].ms ? sv[n].ms + ' ms · ' : ''}${ago(sv[n].at)}${sv[n].error ? ' · ' + esc(sv[n].error) : ''}</span></div>` : `<div class="srow"><span>${esc(n)}</span><span class="hint">not used yet since the restart</span></div>`;
    const db = d.db, grow = db.weekAgoMb != null ? db.sizeMb - db.weekAgoMb : null, al = d.alerts;
    const card = (ic, t, st, body) => `<div class="syscard"><div class="sc-h"><span class="sc-ic">${ic}</span><b>${t}</b>${st}</div><div class="sc-b">${body}</div></div>`;
    const ok = (t) => `<span class="sc-st ok">${t}</span>`, bad = (t) => `<span class="sc-st bad">${t}</span>`, warn = (t) => `<span class="sc-st warn">${t}</span>`;
    $('sysGrid').innerHTML = [
      card('🖥', 'Server', d.memory.pct >= 85 ? bad('Memory high') : ok('Running'),
        `<div class="srow"><span>Up for</span><b>${upDur(d.uptimeSec)}</b><span class="hint">since ${esc(new Date(d.startedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}${d.deploy ? ' · version ' + esc(d.deploy) : ''}</span></div>
         <div class="srow"><span>Memory</span><b>${d.memory.rssMb} MB</b><span class="hint">${d.memory.pct}% of the ${d.memory.limitMb} MB alert level</span></div>${bar(d.memory.pct)}
         <div class="srow"><span>Speed</span><b>${d.speed.n ? d.speed.avg + ' ms' : '—'}</b><span class="hint">${d.speed.n ? `average · slowest 5%: ${d.speed.p95} ms` : ''}</span></div>`),
      card('🗄', 'Database', !db.ok ? bad('Down') : db.ms > 500 ? warn('Slow') : ok('Connected'),
        db.ok ? `<div class="srow"><span>Answer time</span><b>${db.ms} ms</b></div><div class="srow"><span>Size</span><b>${db.sizeMb} MB</b><span class="hint">${grow != null ? (grow >= 0 ? '+' : '') + grow.toFixed(1) + ' MB in a week' : 'growth shows after a week'}</span></div>
          <div class="hint">Biggest: ${db.tables.map((t) => `${esc(t.name)} ${t.mb} MB`).join(' · ')}</div>` : `<div class="over">${esc(db.error)}</div>`),
      card('🌐', 'Outside services', d.meta.max >= 90 ? bad('Meta limit') : d.meta.max >= 70 ? warn('Meta busy') : ok('OK'),
        `<div class="srow"><span>Meta API usage</span><b>${d.meta.max}%</b><span class="hint">${d.meta.top.length ? 'of its rate limit, last 2 hours' : 'no data yet'}</span></div>${bar(d.meta.max)}${svc('Meta API')}${svc('Telegram')}`),
      card('🔔', 'Alerts to my Telegram', al.on ? ok('On') : warn('Off'),
        al.on ? `Alerts go to <b>${esc(al.name || 'your Telegram')}</b>${al.at ? ` · since ${esc(new Date(al.at).toLocaleDateString('en-GB'))}` : ''}.<div class="hint">You get a message when the database stops, a background job stops or keeps failing, memory gets high, Meta usage is near its limit, or many errors happen — and another when it’s fixed.</div>${al.canEdit ? '<div class="sc-a"><button class="sm" data-al="test">Send test</button><button class="sm ghost" data-al="off">Turn off</button></div>' : ''}`
        : al.canEdit ? `Open <b>@${esc(al.bot || 'the bot')}</b> in Telegram (a private chat, not a group) and send:<div class="alcode"><code class="lcode" title="Tap to copy">/alerts ${esc(al.code)}</code></div><div class="hint">Within a minute this turns on. You'll then get a message whenever something serious happens.</div>` : 'Only the app owner can turn alerts on.'),
    ].join('');
    const lc = $('sysGrid').querySelector('.lcode'); if (lc) lc.onclick = async () => { try { await navigator.clipboard.writeText(lc.textContent); toast('Copied — send it to the bot in Telegram'); } catch (_) {} };
    const stl = { ok: '<span class="okt">● OK</span>', running: '<span class="runt">● Running</span>', failed: '<span class="over">● Failed</span>', late: '<span class="over">● Not running</span>', waiting: '<span class="muted">● Waiting</span>' };
    $('sysJobs').innerHTML = d.jobs.map((j) => `<tr><td><b>${esc(j.name)}</b><div class="hint">${esc(j.schedule || '')}</div></td><td class="num">${j.runs}${j.fails ? ` <span class="over">· ${j.fails} failed</span>` : ''}</td><td>${stl[j.status] || ''}${j.error && j.status === 'failed' ? `<div class="hint over">${esc(j.error)}</div>` : ''}</td><td class="hint">${j.lastEnd ? ago(j.lastEnd) : '—'}</td><td class="r num hint">${j.ms != null ? (j.ms >= 1000 ? (j.ms / 1000).toFixed(1) + ' s' : j.ms + ' ms') : ''}</td><td class="hint">${j.next ? new Date(j.next).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No background jobs yet.</td></tr>';
    $('sysErrors').innerHTML = d.errors.length ? d.errors.map((e) => `<div class="serr"><span class="hint num">${esc(new Date(e.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span><span class="serr-w">${esc(e.where)}</span><span class="serr-m">${esc(e.message)}</span></div>`).join('') : '<div class="hallgood small"><span>✓</span><b>No errors</b></div>';
    return d;
  }
  $('sysGrid').addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-al]'); if (!b) return;
    try {
      if (b.dataset.al === 'test') { await api('/admin/alerts/test', { method: 'POST' }); successBadge('Test alert sent'); }
      if (b.dataset.al === 'off') { if (!confirm('Turn off system alerts?')) return; await api('/admin/alerts', { method: 'DELETE' }); toast('Alerts off'); loadSystem(); }
    } catch (e) { toast(e.message); }
  });
  $('hRefresh').onclick = () => loadHealth();
  $('hList').addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.hrun) { await runSync(b.dataset.hrun, b); }
    if (b.dataset.hgo) showTab(b.dataset.hgo);
  });

  // ---------- Ad accounts (admins): every ad account of every team, like the Clients Board ----------
  let aaData = null, aaF = 'all', aaSortK = 'today', aaTeam = '', aaSel = null, aaPicked = false;
  // Table view (all accounts of every PM in one sortable table, like the PM's Ad accounts page). Remembered per browser.
  let aaView = 'cards', aaTSort = { k: 'today', dir: -1 };
  try { aaView = localStorage.getItem('aaView') === 'table' ? 'table' : 'cards'; } catch (_) {}
  const AAT_COLS = [
    ['status', 'Status', (a) => (aaOk(a) ? 0 : aaOld(a) ? 2 : 1)], ['name', 'Account', (a) => String(a.name || '').toLowerCase()], ['team', 'Team · PM', (a) => String((a.people[0] || {}).team || (a.people[0] || {}).name || '').toLowerCase()],
    ['orig', 'Original ID', (a) => a.originalId || ''], ['balance', 'Balance', (a) => Number(a.balance) || 0], ['threshold', 'Threshold', (a) => (a.threshold > 0 ? a.threshold : -1)],
    ['remain', 'Remain threshold', (a) => (a.threshold > 0 ? a.threshold - (Number(a.balance) || 0) : 1e12)], ['limit', 'Limit', (a) => a.dailyLimit || 0], ['today', 'Today', (a) => Number(a.todaySpend) || 0],
    ['week', '7 days', (a) => Number(a.week) || 0], ['total', 'Total spent', (a) => Number(a.amountSpent) || 0], ['card', 'Card', (a) => a.card || ''],
  ];
  const n2 = (v) => (v == null || v === '' ? '–' : (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  function renderAaTable(list) {
    const col = AAT_COLS.find((c) => c[0] === aaTSort.k) || AAT_COLS[8], val = col[2];
    const rows = [...list].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * aaTSort.dir || a.name.localeCompare(b.name); });
    $('aaTHead').innerHTML = '<tr>' + AAT_COLS.map(([k, t]) => `<th class="${['balance', 'threshold', 'remain', 'limit', 'today', 'week', 'total'].includes(k) ? 'r' : ''}"><button type="button" class="linkish aat-sort" data-aat="${k}">${t}${aaTSort.k === k ? (aaTSort.dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`).join('') + '</tr>';
    $('aaTBody').innerHTML = rows.map((a) => {
      const st = aaOk(a) ? '<span class="aat-st ok">● Active</span>' : aaOld(a) ? `<span class="aat-st old">● ${esc(a.status || 'Old')}</span>` : `<span class="aat-st bad">● ${esc(a.status || 'Problem')}</span>`;
      const rem = a.threshold > 0 ? a.threshold - (Number(a.balance) || 0) : null, pct = a.threshold > 0 ? (Number(a.balance) || 0) / a.threshold : 0;
      const ppl = a.people.map((p) => esc(p.name) + (p.enabled ? '' : ' <span class="hint">(off)</span>')).join(', ');
      return `<tr data-aatrow="${esc(a.id)}"><td>${st}</td><td><b>${esc(a.name)}</b><div class="hint">${esc(String(a.id).replace(/^act_/, ''))}</div></td><td>${esc((a.people[0] || {}).team || '')}<div class="hint">${ppl}</div></td>
        <td class="num">${esc(a.originalId || '–')}</td><td class="r num ${pct >= 0.9 ? 'is-danger' : pct >= 0.75 ? 'is-warn' : ''}">${n2(a.balance)}</td><td class="r num">${a.threshold > 0 ? n2(a.threshold) : '–'}${a.thresholdExt ? ' <span title="From the AdsCheck extension">🧩</span>' : ''}</td>
        <td class="r num ${rem != null && rem <= 0 ? 'is-danger' : ''}">${rem != null ? n2(rem) : '–'}</td><td class="r num">${a.dailyLimit ? n2(a.dailyLimit) : '–'}</td><td class="r num">${a.todaySpend != null ? n2(a.todaySpend) : '–'}</td>
        <td class="r num">${n2(a.week || 0)}</td><td class="r num">${n2(a.amountSpent)}</td><td>${esc(a.card || '–')}</td></tr>`;
    }).join('') || `<tr><td colspan="${AAT_COLS.length}" class="hint">No account matches.</td></tr>`;
    const sum = (f) => rows.reduce((t, a) => t + (Number(f(a)) || 0), 0);
    $('aaTFoot').innerHTML = rows.length ? `<tr><td colspan="4"><b>${rows.length} accounts</b></td><td class="r num"><b>${n2(sum((a) => a.balance))}</b></td><td colspan="3"></td><td class="r num"><b>${n2(sum((a) => a.todaySpend))}</b></td><td class="r num"><b>${n2(sum((a) => a.week))}</b></td><td class="r num"><b>${n2(sum((a) => a.amountSpent))}</b></td><td></td></tr>` : '';
    $('aaTCount').textContent = `${rows.length} of ${aaData.accounts.length}`;
    document.querySelectorAll('#aaTFilter button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === aaF)));
    if ($('aaTSearch').value !== $('aaSearch').value && document.activeElement !== $('aaTSearch')) $('aaTSearch').value = $('aaSearch').value;
    aaTRows = rows;
  }
  let aaTRows = [];
  function aaCsv() {
    const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const head = ['Status', 'Account', 'Account ID', 'Team', 'People', 'Original ID', 'Balance', 'Threshold', 'Remain threshold', 'Limit', 'Today', '7 days', 'Total spent', 'Card', 'Business'];
    const lines = aaTRows.map((a) => [aaOk(a) ? 'Active' : a.status || '', a.name, String(a.id).replace(/^act_/, ''), (a.people[0] || {}).team || '', a.people.map((p) => p.name).join(' / '), a.originalId || '', a.balance, a.threshold > 0 ? a.threshold : '', a.threshold > 0 ? Math.round((a.threshold - (Number(a.balance) || 0)) * 100) / 100 : '', a.dailyLimit || '', a.todaySpend ?? '', a.week || 0, a.amountSpent ?? '', a.card || '', a.business || ''].map(q).join(','));
    const blob = new Blob(['\ufeff' + [head.map(q).join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const u = URL.createObjectURL(blob), el = document.createElement('a'); el.href = u; el.download = `ad-accounts-${(aaData && aaData.today) || 'today'}.csv`; document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  }
  // ---------- Monthly KPIs (like the GenZ-KPI sheet): target, auto result from daily tasks, score ----------
  const kpiNames = {}; // kpi id → name, for the chips on task rows
  const kpiState = {}; // host id → { person, month, data, timer }
  const ym = (d) => d.slice(0, 7), ymLabel = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }); };
  const ymAdd = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const scoreCls = (s) => s >= 100 ? 'ok' : s >= 60 ? 'mid' : 'bad';
  const fmtN = (v) => Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10);
  // 💡 Suggested actions for one KPI: AI ideas the person can add to their daily menu (linked to the KPI) or copy.
  let kSugLang = 'km';
  async function openKpiSuggest(person, month, k, after) {
    const dlg = $('kSugDlg'), list = $('kSugList'); if (!dlg) return;
    $('kSugSub').textContent = `${k.name} · target ${fmtN(k.target)} ${k.unit || ''}`.trim();
    const asQ = person && person !== me.id ? person : undefined;
    const load = async (fresh) => {
      list.innerHTML = '<div class="sk"></div><div class="sk"></div><div class="sk"></div>';
      let d; try { d = await api('/kpis/suggest', { method: 'POST', body: { person, month, kpi: { id: k.id, name: k.name, target: k.target, unit: k.unit }, lang: kSugLang, fresh } }); }
      catch (e) { list.innerHTML = `<div class="ksug-empty">${esc(e.message)}</div>`; return; }
      list.innerHTML = d.actions.map((a, i) => `<div class="ksug" data-i="${i}"><span class="mt-ix">${i + 1}</span><div><b>${esc(a.title)}</b><span class="hint">${esc(a.how)}</span></div>
        <div class="ksug-act"><button type="button" class="sm primary" data-sadd="${i}">+ Add to menu</button><button type="button" class="sm" data-scopy="${i}">Copy</button></div></div>`).join('');
      list.querySelectorAll('[data-sadd]').forEach((b) => b.onclick = async () => { const a = d.actions[Number(b.dataset.sadd)]; b.disabled = true; b.textContent = 'Adding…';
        try { await api('/menu/item', { method: 'POST', body: { as: asQ, text: a.title, kpi: k.id } }); b.textContent = '✓ In your menu'; b.closest('.ksug').classList.add('added'); successBadge('Added to the menu'); if (typeof loadMtMenu === 'function' && $('mtMenu')) loadMtMenu(); if (after) after(); }
        catch (e) { toast(e.message); b.disabled = false; b.textContent = '+ Add to menu'; } });
      list.querySelectorAll('[data-scopy]').forEach((b) => b.onclick = async () => { const a = d.actions[Number(b.dataset.scopy)]; try { await navigator.clipboard.writeText(a.title + '\n' + a.how); toast('Copied'); } catch (_) { prompt('Copy', a.title); } });
    };
    $('kSugLang').querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b.dataset.l === kSugLang); b.onclick = () => { kSugLang = b.dataset.l; $('kSugLang').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); load(false); }; });
    $('kSugNew').onclick = () => load(true);
    if (!dlg.open) dlg.showModal();
    load(false);
  }
  const myKpiId = () => (me && me.buyer ? 'mb:' + me.buyer.id : me.id); // a media buyer's KPIs are their own, never their PM's
  async function kpiPanel(hostId, person, month) {
    const host = $(hostId); if (!host) return;
    const st = kpiState[hostId] = kpiState[hostId] || {}; st.person = person; st.month = month || st.month || ym((me && me.today) || iso(new Date()));
    let d; try { d = await api(`/kpis?person=${encodeURIComponent(person)}&month=${st.month}`); } catch (e) { host.innerHTML = `<div class="hint">${esc(e.message)}</div>`; return; }
    st.data = d; for (const k of d.kpis) kpiNames[k.id] = k.name;
    const total = d.kpis.length, avg = total ? Math.round(d.kpis.reduce((s, k) => s + Math.min(k.score, 100), 0) / total) : 0;
    const today = (me && me.today) || iso(new Date());
    host.innerHTML = `<div class="kpi-top"><div class="kpi-nav"><button type="button" class="navbtn" data-km="-1" aria-label="Previous month">‹</button><b>${esc(ymLabel(st.month))}</b><button type="button" class="navbtn" data-km="1" aria-label="Next month" ${st.month >= ym(today) ? 'disabled' : ''}>›</button></div>
        <span class="kpi-sum ${scoreCls(avg)}" title="Average score, each KPI capped at 100%">${total ? avg + '%' : '–'}</span><span class="hint">${total} KPI${total === 1 ? '' : 's'}${hostId === 'tgKpiPanel' ? ' · ' + esc(d.person.name) : ''}</span><span class="spacer"></span>
        ${d.prev && !total ? `<button type="button" class="sm" data-kcopy="${esc(d.prev)}">Add ${esc(ymLabel(d.prev))} KPIs</button>` : ''}<button type="button" class="sm primary" data-kadd>+ Add KPI</button><span class="hint kpi-st" aria-live="polite"></span></div>
      ${total ? `<div class="kpi-head"><span>#</span><span>KPI</span><span class="r">Target</span><span class="r">Result</span><span class="r">Score</span><span></span></div>
      <div class="kpi-rows">${d.kpis.map((k, i) => `<div class="kpi-row" data-ki="${i}">
        <span class="kpi-n">${i + 1}</span>
        <input type="text" class="kpi-name" value="${esc(k.name)}" data-kf="name" aria-label="KPI ${i + 1} name" maxlength="120">
        <span class="kpi-tg"><input type="number" min="0" step="any" inputmode="decimal" value="${k.target || ''}" data-kf="target" aria-label="Target"><input type="text" class="kpi-unit" value="${esc(k.unit)}" data-kf="unit" placeholder="unit" maxlength="12" aria-label="Unit"></span><small class="kpi-from ${k.estimated ? 'auto' : ''}" title="${k.tasks ? `${k.tasks} task${k.tasks === 1 ? '' : 's'} count toward this KPI` : 'No task counts toward this KPI yet — tap + KPI on a task in the menu'}">${k.estimated ? (k.tasks ? `${k.tasks} task${k.tasks === 1 ? '' : 's'}` : k.source === 'all' ? 'all tasks' : 'no task linked yet') : `typed · auto would be ${fmtN(k.auto)}`}</small>
        <span class="kpi-res ${k.estimated ? 'est' : ''}" title="${k.estimated ? (k.source === 'all' ? `Auto from every daily task this month (${k.done} of ${k.due} done). Name a task like this KPI to count only those.` : k.source === 'name' ? `Auto from ${k.tasks} daily task${k.tasks === 1 ? '' : 's'} named like this KPI (${k.done} of ${k.due} done).` : `Auto from ${k.tasks} linked task${k.tasks === 1 ? '' : 's'} (${k.done} of ${k.due} done).`) + ' Type a value to confirm it.' : 'Typed · auto would be ' + fmtN(k.auto)}"><input type="number" min="0" step="any" inputmode="decimal" value="${fmtN(k.result)}" data-kf="manual" aria-label="Result"><small>${esc(k.unit || '')}</small></span>
        <span class="kpi-score ${scoreCls(k.score)}">${k.estimated ? '≈' : ''}${fmtN(k.score)}%</span>
        <span class="kpi-x"><button type="button" class="ghost sm" data-ksug title="Suggested actions for this KPI" aria-label="Suggested actions">💡</button>${!k.estimated ? `<button type="button" class="ghost sm" data-kauto title="Back to the auto result">↺</button>` : ''}<button type="button" class="ghost sm" data-kdel title="Remove this KPI" aria-label="Remove KPI ${i + 1}">🗑</button></span></div>`).join('')}</div>
      <details class="kpi-foot"><summary class="hint">✨ ≈ = auto from your tasks · <span class="linkbtn">how it works</span></summary><div class="hint">Tap <b>+ KPI</b> on a task in the menu to count it toward a KPI: a % KPI counts days done ÷ days due; a number KPI adds what you type when you tick it. A task named like the KPI counts by itself. Type a result to confirm it; ↺ goes back to auto.</div></details>` : `<div class="kpi-empty">No KPIs for ${esc(ymLabel(st.month))} yet.${d.prev ? ' Copy last month\'s, or add one.' : ' Add the first one.'}</div>`}`;
    const kpis = d.kpis.map((k) => ({ id: k.id, name: k.name, target: k.target, unit: k.unit, manual: k.estimated ? null : k.result }));
    const save = async (msg) => { const s = host.querySelector('.kpi-st'); if (s) s.textContent = 'Saving…'; try { await api('/kpis', { method: 'PUT', body: { person, month: st.month, kpis } }); if (s) s.textContent = msg || 'Saved'; } catch (e) { if (s) s.textContent = e.message; } };
    const reload = () => kpiPanel(hostId, person, st.month);
    host.querySelectorAll('[data-km]').forEach((b) => b.onclick = () => kpiPanel(hostId, person, ymAdd(st.month, Number(b.dataset.km))));
    host.querySelector('[data-kadd]').onclick = async () => { kpis.push({ id: '', name: 'New KPI', target: 100, unit: '%', manual: null }); await save(); await reload(); const last = host.querySelector('.kpi-row:last-child .kpi-name'); if (last) { last.focus(); last.select(); } };
    const cp = host.querySelector('[data-kcopy]'); if (cp) cp.onclick = async () => { try { const p = await api(`/kpis?person=${encodeURIComponent(person)}&month=${cp.dataset.kcopy}`); kpis.push(...p.kpis.map((k) => ({ id: '', name: k.name, target: k.target, unit: k.unit, manual: null }))); await save('Copied'); reload(); } catch (e) { toast(e.message); } };
    host.querySelectorAll('.kpi-row').forEach((row) => {
      const i = Number(row.dataset.ki);
      row.querySelectorAll('[data-kf]').forEach((inp) => inp.onchange = async () => { const f = inp.dataset.kf; kpis[i][f] = f === 'name' || f === 'unit' ? inp.value : inp.value === '' ? (f === 'manual' ? null : 0) : Number(inp.value); await save(); reload(); });
      const au = row.querySelector('[data-kauto]'); if (au) au.onclick = async () => { kpis[i].manual = null; await save('Back to auto'); reload(); };
      row.querySelector('[data-ksug]').onclick = () => openKpiSuggest(person, st.month, d.kpis[i], reload);
      row.querySelector('[data-kdel]').onclick = async () => { if (!confirm('Remove this KPI?')) return; kpis.splice(i, 1); await save('Removed'); reload(); };
    });
  }
  // Media buyer site: my own tasks today (tick, type reached), target and KPI — on the Dashboard.
  async function loadMyBuyerTasks(hostId = 'mbMine') {
    const host = $(hostId); if (!host || !me || !me.buyer) return;
    let d; try { d = await api('/mb/me'); } catch (e) { host.hidden = true; return; }
    const c = d.counts, tg = d.target, box = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
    const hhmm = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const sc = (v) => (v >= 100 ? 'ok' : v >= 60 ? 'mid' : 'bad');
    const first = host.hidden; host.hidden = false;
    const kpiHtml = d.kpis.length ? `<div class="mbm-sub"><b>📊 My KPI · ${esc(monLbl(d.month))}</b>${d.kpiAvg != null ? `<span class="kpi-score ${sc(d.kpiAvg)}">${d.kpiAvg}%</span>` : ''}</div><div class="mbm-list">${d.kpis.map((k) => `<div class="mbm-task"><div class="mbm-t"><b>${esc(k.name)}</b><span class="hint">${k.tasks} task${k.tasks === 1 ? '' : 's'} linked${k.estimated ? ' · auto' : ''}</span></div><span class="num mbm-kv">${k.result}<small> / ${k.target} ${esc(k.unit)}</small></span>${k.target ? `<span class="kpi-score ${sc(k.score)}">${Math.round(k.score)}%</span>` : ''}</div>`).join('')}</div>` : '';
    const histHtml = `<div class="mbm-sub"><b>History</b><span class="hint">${d.rate == null ? '' : `${d.rate}% completed · ${d.assigned} tasks in 30 days`}</span></div>${d.history.length ? `<div class="mbm-list">${d.history.slice(0, 8).map((h) => `<div class="mbm-task sm"><span class="mbm-dot"></span><div class="mbm-t"><b>${esc(h.text)}</b><span class="hint">${esc(h.client)} · ${esc(nice(h.day).replace(/ \d{4}$/, ''))} ${hhmm(h.at)}</span></div></div>`).join('')}</div>` : '<div class="hl-empty">Nothing ticked in the last 30 days yet.</div>'}`;
    host.innerHTML = `<div class="top"><h2>${hostId === 'mtTasks' ? '📌 Clients Task' : '✅ My tasks today'} <span class="countpill">${c.open}</span></h2><span class="hint">${c.done} done · ${c.open} pending${c.late ? ` · <span class="is-danger">${c.late} overdue</span>` : ''}${hostId === 'mtTasks' ? ' · tap a client name to open it' : ''}</span></div>
      ${tg.tasks ? `<div class="mbm-tg"><b>🎯 Daily target</b><span class="tgt-bar"><i style="width:${Math.min(100, tg.pct)}%"></i></span><span class="num ${tg.pct >= 100 ? 'is-ok' : ''}">${tg.pct}%</span><span class="hint">${tg.reached} of ${tg.total}</span></div>` : ''}
      <div class="mbm-list">${d.tasks.length ? d.tasks.map((t) => `<div class="mbm-task ${t.done ? 'done' : ''} ${t.late ? 'late' : ''}">
        <button type="button" class="tcheck mbm-check" role="checkbox" aria-checked="${t.done}" data-mbtick="${t.clientId}|${t.id}" aria-label="Done">${box}</button>
        <div class="mbm-t"><b>${esc(t.text)}</b><span class="hint">${hostId === 'mtTasks' ? `<button type="button" class="linkbtn" data-mbgo="${t.clientId}">${esc(t.client)} →</button>` : esc(t.client)}${t.repeat ? ' · 🔁 every day' : ''}${t.late ? ` · <span class="is-danger">late — since ${esc(nice(t.day).replace(/ \d{4}$/, ''))}</span>` : ''}${t.kpiName ? ` · <span class="kpi-chip">KPI · ${esc(t.kpiName)}</span>` : ''}${t.done && t.doneAt ? ` · ✅ ${hhmm(t.doneAt)}` : ''}</span></div>
        ${t.target ? `<span class="mbm-reach"><input type="number" inputmode="numeric" min="0" value="${t.reached || 0}" data-mbreach="${t.clientId}|${t.id}" aria-label="Reached"> / ${t.target} ${esc(t.unit)}</span>` : ''}</div>`).join('') : '<div class="hl-empty">🎉 No tasks for you today. New tasks from your PM arrive here and on Telegram.</div>'}</div>${MB_SITE ? `<div class="mbm-foot"><a class="sm btnlink" href="/mediabuyer/tasks">My KPI &amp; history →</a>${d.kpiAvg != null ? `<span class="hint">KPI this month <span class="kpi-score ${sc(d.kpiAvg)}">${d.kpiAvg}%</span></span>` : ''}</div>` : kpiHtml + histHtml}`;
    host.querySelectorAll('[data-mbgo]').forEach((b) => b.onclick = () => { location.hash = 'clients'; showTab('clients'); selectClient(Number(b.dataset.mbgo)); });
    host.querySelectorAll('[data-mbtick]').forEach((b) => b.onclick = async () => { const [cid, tid] = b.dataset.mbtick.split('|'), done = b.getAttribute('aria-checked') !== 'true'; b.disabled = true; try { await api(`/mb/tasks/${cid}/${tid}`, { method: 'POST', body: { done } }); if (done) successBadge('Marked done'); } catch (e) { toast(e.message); } loadMyBuyerTasks(hostId); });
    host.querySelectorAll('[data-mbreach]').forEach((i) => i.onchange = async () => { const [cid, tid] = i.dataset.mbreach.split('|'); try { await api(`/mb/tasks/${cid}/${tid}`, { method: 'POST', body: { reached: Number(i.value) || 0 } }); } catch (e) { toast(e.message); } loadMyBuyerTasks(hostId); });
    if (hostId === 'mtTasks') loadMyKpiPage(d);
  }
  const mbAvatar = (b) => (b.photo ? `<span class="avatar"><img src="/mb-pic/${esc(b.id)}" alt="" loading="lazy"></span>` : `<span class="avatar">${initials(b.name)}</span>`);
  // PM view: my team — media buyers, today's task counts, Telegram status.
  async function loadMyTeam() {
    const host = $('teamMine'); if (!host || !me) return;
    if (document.body.dataset.site === 'pm' || document.body.dataset.site === 'mb') { host.hidden = true; return; } // team panel only on the owner / admin sites
    let d; try { d = await api('/team/mine'); } catch (e) { host.hidden = true; return; }
    const c = d.counts, total = c.done + c.open;
    host.hidden = false;
    host.innerHTML = `<div class="top"><h2>👥 ${d.team ? esc(d.team.name) : 'My team'}</h2><span class="hint">${d.clients} clients · ${d.buyers.length} media buyer${d.buyers.length === 1 ? '' : 's'}${d.teammates.length ? ' · ' + d.teammates.length + ' teammate' + (d.teammates.length === 1 ? '' : 's') : ''}</span></div>
      <div class="tm-kpis tm-kpis-2">
        <div class="tm-k"><span class="lbl">To media buyers today</span><b class="num">${c.buyerDone}<small> / ${c.buyerDone + c.buyerOpen}</small></b><span class="sub">${c.notSent ? `<span class="is-warn">${c.notSent} not sent</span>` : c.sent ? 'all sent ✈' : '—'}</span></div>
        <div class="tm-k ${c.overdue ? 'bad' : ''}"><span class="lbl">Overdue (mine)</span><b class="num">${c.overdue}</b><span class="sub">${c.done} of ${total} done today</span></div>
      </div>
      ${d.buyers.length ? `<div class="tm-list">${d.buyers.map((b) => `<div class="tm-row">${mbAvatar(b)}<div class="tm-rt"><b>${esc(b.name)}${b.alias && b.alias !== b.name ? ` <span class="hint">(${esc(b.alias)})</span>` : ''}</b><span class="hint">${b.linked ? '<span class="is-ok">Telegram ✓</span>' : '<span class="is-warn">Not connected</span>'} · ${b.today ? `${b.done} / ${b.today} today${b.late ? ` · <span class="is-danger">${b.late} late</span>` : ''}${b.notSent ? ` · <span class="is-warn">${b.notSent} not sent</span>` : ''}` : 'no task today'}</span></div>${b.kpi != null ? `<span class="kpi-score ${b.kpi >= 100 ? 'ok' : b.kpi >= 60 ? 'mid' : 'bad'}" title="KPI this month">${b.kpi}%</span>` : ''}${me.buyer ? '' : `<button type="button" class="sm" data-mbkpi="${esc(b.id)}" data-mbname="${esc(b.name)}" title="Set this media buyer's monthly KPIs">📊 KPIs</button>`}</div>`).join('')}</div>`
        : '<div class="hl-empty">No media buyers yet. Add one from a task\'s <b>Options ▾ → For → ＋ Media buyers…</b> and send them the invite link.</div>'}
      ${d.teammates.length ? `<div class="tm-mates">${d.teammates.map((p) => `<span class="pill">${esc(p.name)} · ${p.done}/${p.done + p.open}</span>`).join('')}</div>` : ''}`;
    host.querySelectorAll('[data-mbkpi]').forEach((b) => b.onclick = () => openBuyerKpis(b.dataset.mbkpi, b.dataset.mbname));
  }
  // KPIs of one media buyer, in a dialog (the same panel the Target page uses). Any PM can set them.
  function openBuyerKpis(id, name) {
    let d = $('mbKpiDlg');
    if (!d) { d = document.createElement('dialog'); d.id = 'mbKpiDlg'; d.className = 'dlg'; d.innerHTML = '<div class="dlg-in mbkpi-in"><div class="dlg-head"><h2 id="mbKpiTitle"></h2><button type="button" class="ghost" id="mbKpiClose" aria-label="Close">✕</button></div><p class="hint">Monthly targets for this media buyer. Results fill in by themselves from their daily task menu and tasks whose text matches the KPI name; type a result to override.</p><div id="mbKpiBody"></div></div>'; document.body.appendChild(d); $('mbKpiClose').onclick = () => d.close(); d.addEventListener('close', () => loadMyTeam()); }
    $('mbKpiTitle').textContent = '📊 ' + name + ' · KPIs';
    $('mbKpiBody').innerHTML = '<div class="sk"></div>';
    d.showModal(); kpiPanel('mbKpiBody', 'mb:' + id);
  }
  // Dashboard: my tasks today across every client — tick, type reached, see what went to media buyers.
  let tmFilter = 'open';
  async function loadMyTasks(hostId = 'tasksMine') {
    const host = $(hostId); if (!host || !me || me.buyer) return;
    const as = hostId === 'mtTasks' ? mtAs : null, asQ = as ? `?as=${encodeURIComponent(as.buyer ? as.pm : as.id)}` : '';
    if (as && as.buyer && !as.pm) { host.hidden = false; host.innerHTML = `<div class="top"><h2>✅ ${esc(as.name)}'s tasks today</h2></div><div class="hl-empty">This media buyer has no PM yet, so there is nowhere to add tasks.</div>`; return; }
    const dayQ = hostId === 'mtTasks' && mtDay ? (asQ ? '&' : '?') + 'day=' + mtDay : '';
    let d; try { d = await api('/tasks/mine' + asQ + dayQ); } catch (e) { host.hidden = true; return; }
    const dayLbl = hostId === 'mtTasks' && mtDay && mtDay !== d.today ? ' · ' + nice(mtDay).replace(/ \d{4}$/, '') : ' today';
    if (as && as.buyer) d.tasks = d.tasks.filter((t) => t.to && t.to.id === as.id.slice(3));
    const all = d.tasks.filter((t) => t.from !== 'work' && t.from !== 'ai'), open = all.filter((t) => !t.done), done = all.filter((t) => t.done), late = open.filter((t) => t.late); // only tasks people created — not the automatic suggestions
    const list = tmFilter === 'open' ? open : tmFilter === 'done' ? done : all;
    const box = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
    const hhmm = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const byClient = {}; for (const t of list) (byClient[t.client] = byClient[t.client] || []).push(t);
    host.hidden = false;
    host.innerHTML = `<div class="top"><h2>${hostId === 'mtTasks' ? '📌 Clients Task' : '✅ ' + (as ? esc(as.name) + "'s tasks" : 'My tasks')}${dayLbl} <span class="countpill">${open.length}</span></h2>${hostId === 'mtTasks' && mtDay && mtDay !== d.today ? '<button type="button" class="ghost sm" id="mtBackToday">Back to today</button>' : ''}<span class="hint">${done.length} done · ${open.length} open${late.length ? ` · <span class="is-danger">${late.length} overdue</span>` : ''} · every client</span>
      <div class="seg tm-seg" role="group" aria-label="Show"><button type="button" data-tmf="open" aria-pressed="${tmFilter === 'open'}">Open</button><button type="button" data-tmf="done" aria-pressed="${tmFilter === 'done'}">Done</button><button type="button" data-tmf="all" aria-pressed="${tmFilter === 'all'}">All</button></div></div>
      ${list.length ? Object.entries(byClient).map(([cn, ts]) => `<div class="tmg"><div class="tmg-h"><b>${esc(cn)}</b><span class="hint">${ts.filter((t) => t.done).length} / ${ts.length}</span><button type="button" class="ghost sm" data-tmgo="${ts[0].clientId}">Open client →</button></div>
        ${ts.map((t) => `<div class="mbm-task ${t.done ? 'done' : ''} ${t.late ? 'late' : ''}">
          <button type="button" class="tcheck mbm-check" role="checkbox" aria-checked="${t.done}" data-tmtick="${t.clientId}|${t.id}|${t.from === 'work' ? 'w:' + t.kind : 't'}" data-title="${esc(t.text)}" aria-label="Done">${box}</button>
          <div class="mbm-t"><b>${esc(t.text)}</b><span class="hint">${t.from === 'work' ? esc(t.detail || 'Today\'s work') : t.from === 'ai' ? 'AI plan' : t.to ? `<span class="to-chip">→ ${esc(t.to.name)}${t.sentAt ? ' · sent ✈' : ' · not sent'}</span>` : 'My task'}${t.repeat ? ' · 🔁 every day' : ''}${t.late ? ` · <span class="is-danger">late — since ${esc(nice(t.day).replace(/ \d{4}$/, ''))}</span>` : ''}${t.done && t.doneAt ? ` · ✅ ${hhmm(t.doneAt)}${t.doneBy && t.doneBy !== me.name ? ' by ' + esc(t.doneBy) : ''}` : ''}</span></div>
          ${t.target ? `<span class="mbm-reach"><input type="number" inputmode="numeric" min="0" value="${t.reached || 0}" data-tmreach="${t.clientId}|${t.id}" aria-label="Reached"> / ${t.target} ${esc(t.unit || '')}</span>` : ''}</div>`).join('')}</div>`).join('')
      : `<div class="hl-empty">${tmFilter === 'open' ? (hostId === 'mtTasks' ? '🎉 Nothing open today. Add a task above.' : '🎉 Nothing open today. Add tasks on a client page.') : 'Nothing here yet.'}</div>`}`;
    host.querySelectorAll('[data-tmf]').forEach((b) => b.onclick = () => { tmFilter = b.dataset.tmf; loadMyTasks(hostId); });
    const bt = $('mtBackToday'); if (bt) bt.onclick = () => { mtDay = null; loadMyTasks('mtTasks'); loadMtCal(); };
    host.querySelectorAll('[data-tmgo]').forEach((b) => b.onclick = () => { location.hash = 'clients'; showTab('clients'); if (typeof selectClient === 'function') selectClient(Number(b.dataset.tmgo)); else { cSel = Number(b.dataset.tmgo); renderClients(); } });
    host.querySelectorAll('[data-tmtick]').forEach((b) => b.onclick = async () => {
      const [cid, tid, kind] = b.dataset.tmtick.split('|'), done = b.getAttribute('aria-checked') !== 'true'; b.disabled = true;
      try { if (kind.startsWith('w:')) await api(`/clients/${cid}/tick${asQ}`, { method: 'PUT', body: { key: kind.slice(2), done, title: b.dataset.title } }); else await api(`/clients/${cid}/tasks/${tid}${asQ}`, { method: 'PATCH', body: { done } }); delete cWb[Number(cid)]; }
      catch (e) { toast(e.message); }
      loadMyTasks(hostId); loadMyTargets(); if (hostId === 'mtTasks') { refreshMtPeople(); loadMtCal(); }
    });
    host.querySelectorAll('[data-tmreach]').forEach((i) => i.onchange = async () => { const [cid, tid] = i.dataset.tmreach.split('|'); try { await api(`/clients/${cid}/tasks/${tid}${asQ}`, { method: 'PATCH', body: { reached: Number(i.value) || 0 } }); delete cWb[Number(cid)]; } catch (e) { toast(e.message); } loadMyTasks(hostId); loadMyTargets(); });
    if (as) host.querySelectorAll('[data-tmgo]').forEach((b) => b.remove()); // another person's clients aren't on this site
  }
  // ---------- My Task page: today's tasks + this month's KPIs, on every site ----------
  const sc3 = (v) => (v >= 100 ? 'ok' : v >= 60 ? 'mid' : 'bad');
  let mtAs = null, mtPeople = null, mtQ = ''; // admin: whose tasks and KPIs the My Task page shows (null = mine)
  const mtAdminPick = () => !!(me && me.canAdmin && !me.buyer); // leaders, on any site: every team with its PM and media buyers
  const mtPmPick = () => !!(me && !me.buyer && !me.canAdmin && PM_SITE && !MB_SITE); // a PM: me + the media buyers I added
  async function loadPmPeople() { // the PM's own media buyers with today's menu progress
    await loadMb();
    const row = async (id, name, kind, extra) => { let d = null; try { d = await api('/menu' + (id.startsWith('mb:') ? '?as=' + encodeURIComponent(id) : '')); } catch (_) {} return { id, name, kind, role: kind === 'PM' ? 'Me' : 'Media buyer', pmName: '', team: '', done: d ? d.done : 0, open: d ? d.total - d.done : 0, late: 0, pct: d ? d.pct : null, planAt: d && d.plan ? d.plan.at : null, resultAt: d && d.result ? d.result.at : null, kpi: null, ...extra }; };
    return [await row(me.id, me.name, 'PM', {}), ...(await Promise.all(mbList.map((b) => row('mb:' + b.id, b.name, 'Media buyer', { photo: !!b.photo, linked: !!b.linked }))))];
  }
  async function loadMyTaskPage() {
    if (!me) return;
    const pp = $('mtPeople');
    if (mtAdminPick() || mtPmPick()) {
      if (!mtPeople) { pp.innerHTML = '<div class="sk"></div><div class="sk"></div><div class="sk"></div>'; try { if (mtAdminPick()) { const r = await api('/admin/people-today'); mtPeople = r.people; mtTeams = r.teams || []; mtClock = { hour: r.hour, shift: r.shift || {}, yesterday: r.yesterday || null }; } else mtPeople = await loadPmPeople(); } catch (_) { mtPeople = []; } }
      if (mtPmPick() && !mtPeople.length) { pp.hidden = true; document.body.classList.remove('mt-admin'); } // a PM with no media buyers: plain page
      else { pp.hidden = false; document.body.classList.add('mt-admin'); renderMtPeople(); }
    } else { pp.hidden = true; document.body.classList.remove('mt-admin'); }
    document.body.classList.toggle('mt-pm', mtPmPick() && !pp.hidden);
    $('mtWho').textContent = (mtAs ? `${mtAs.name}${mtAs.buyer ? ' · media buyer' : ''}` : me.buyer ? `${me.buyer.name} · media buyer` : me.name) + ' · ' + nice(me.today || iso(new Date())).replace(/ \d{4}$/, '');
    if (renderMtBoard()) return; // leaders on an overview: the board replaces the one-person page
    // Menu only: the fixed daily duties (ticked here), the month calendar of them, and the KPIs. Client tasks stay on the Clients page.
    $('mtAdd').hidden = true;
    if (ADMIN_SITE || mtAs || me.buyer) $('mtTasks').hidden = true; else { $('mtTasks').hidden = false; loadMyTasks('mtTasks'); } // a PM's own Clients Task for the day (a media buyer's PM tasks sit inside the menu)
    loadMtMenu(); loadMyKpiPage(); loadMtCal();
  }
  // ---- Settings page: my profile, my Facebook login, my Telegram ----
  async function loadSettingsPage() {
    const host = $('stGrid'); if (!host || !me) return;
    let d; try { d = await api('/me/profile'); } catch (e) { host.innerHTML = `<div class="muted">${esc(e.message)}</div>`; return; }
    const card = (title, right, body) => `<div class="panel st-card"><div class="st-h"><h2>${title}</h2>${right || ''}</div>${body}</div>`;
    const sw = (id, on, label) => `<label class="switch st-sw" title="${esc(label)}"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} aria-label="${esc(label)}"><i></i></label>`;
    const pill = (cls, t) => `<span class="pill ${cls}">${t}</span>`;
    const fld = (label, inner) => `<label class="fld">${label}${inner}</label>`;
    const avatar = d.buyer ? (d.photo ? `<img class="st-pic" src="/mb-pic/${esc(d.id)}" alt="">` : `<span class="avatar st-av">${initials(d.name)}</span>`) : (d.picture ? `<img class="st-pic" src="${esc(d.picture)}" alt="" referrerpolicy="no-referrer" onerror="this.outerHTML='<span class=&quot;avatar st-av&quot;>${initials(d.name)}</span>'">` : `<span class="avatar st-av">${initials(d.name)}</span>`);
    const dmy = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
    const teamOpts = (d.teams || []).map((t) => `<option value="${esc(t)}" ${t === d.team ? 'selected' : ''}>${esc(t)}</option>`).join('');
    // ---- My account: the person (PM / media buyer). The Facebook accounts are the team's, in their own card. ----
    const ownFace = !d.buyer && !d.google && d.facebook && d.facebook.name === d.name; // only show the Facebook photo when it really is this person
    const acctAv = d.buyer ? avatar : (ownFace && d.picture ? `<img class="st-pic" src="${esc(d.picture)}" alt="" referrerpolicy="no-referrer" onerror="this.outerHTML='<span class=&quot;avatar st-av&quot;>${initials(d.name)}</span>'">` : `<span class="avatar st-av">${initials(d.name)}</span>`);
    const signs = d.buyer ? (me.login ? `signs in as <b>${esc(me.login.username)}</b>` : 'signs in from Telegram') : d.google ? esc(d.google.email) : d.username ? `signs in as <b>${esc(d.username)}</b>` : 'signs in with Facebook';
    const profile = card('My account', pill('brand', esc(d.roleName)), `
      <div class="st-prof">${acctAv}<div class="st-pn"><b class="st-name">${esc(d.name)}</b><span class="hint">${[d.team ? esc(d.team) : '', d.buyer && d.pm ? 'PM ' + esc(d.pm) : '', signs].filter(Boolean).join(' · ')}</span></div></div>
      ${fld('Name', `<input type="text" id="stName" value="${esc(d.name)}" maxlength="80" ${d.buyer ? 'readonly' : ''}>`)}
      <div class="st-2">${fld('Username', `<input type="text" value="${esc(d.buyer ? (me.login ? me.login.username : 'Telegram · ' + (d.tgName || d.name)) : d.google ? d.google.email : d.username || 'Not set yet — make one below')}" readonly>`)}
      ${fld('Team', d.isAdmin ? `<select id="stTeam"><option value="">No team</option>${teamOpts}</select>` : `<input type="text" value="${esc(d.team || 'No team yet')}" readonly>`)}</div>
      <div class="hint">${d.buyer ? 'Your name and picture follow your Telegram profile.' : 'This is you in Boost Desk. Your name is your own — it does not change when the team\'s Facebook accounts change.'}</div>
      ${d.buyer ? '' : '<div class="st-end"><button type="button" class="primary" id="stSave">Save</button></div>'}`);
    // ---- Team Facebook accounts ----
    const fb = d.buyer || d.google ? '' : `<div class="panel st-card st-fbteam"><div class="st-h"><h2>Team Facebook accounts</h2><span id="stFbCount"></span></div>
      <span class="hint st-txt">Facebook accounts ${d.team ? esc(d.team) : 'your team'} uses to run ads. Their ad accounts and Pages all sync into this one workspace.</span>
      <div class="st-fbx" id="stFbExtras"><div class="sk"></div></div></div>`;
    // ---- Telegram ----
    const tgHint = d.buyer
      ? (d.telegram.linked ? 'Tasks from your PM, the 📋 My tasks button and reminders come to your Telegram.' : 'Not linked yet — open the invite link from your PM in Telegram and tap <b>Start</b>.')
      : (d.telegram.linked ? `Plans and results from your media buyers, and the alerts below, come to your Telegram. Linked to <b>${esc(d.telegram.name || 'you')}</b>${d.telegram.at ? ' · ' + esc(ago(d.telegram.at)) : ''}.` : `Tap <b>Link my Telegram</b> — the bot${d.telegram.bot ? ' <b>@' + esc(d.telegram.bot) + '</b>' : ''} opens; tap <b>Start</b> there (or send it <code>/connect ${esc(d.telegram.code || '')}</code>), then come back and tap <b>Check</b>.`);
    const tg = card('Telegram account', d.telegram.linked ? pill('ok', 'Linked') : pill('warn', 'Not linked'), `<span class="hint st-txt">${tgHint}</span>
      <div class="st-btns">${d.telegram.linked ? `<button type="button" class="sm" id="stTgTest">Send test message</button>${d.buyer ? '' : '<button type="button" class="sm" id="stTgOff">Unlink</button>'}` : d.buyer ? '' : (d.telegram.link ? `<a class="btn primary sm" href="${esc(d.telegram.link)}" target="_blank" rel="noopener">Link my Telegram</a><button type="button" class="sm" id="stTgCopy" data-code="/connect ${esc(d.telegram.code || '')}">Copy /connect code</button><button type="button" class="sm" id="stTgCheck">Check</button>` : '<span class="hint">The Telegram bot is not set up on the server yet.</span>')}</div>`);
    // ---- Media buyers ----
    const mbs = d.buyer ? '' : card('My media buyers on Telegram', pill('', `${(d.buyers || []).filter((b) => b.linked).length} / ${(d.buyers || []).length} linked`), `
      <span class="hint">They get their tasks, the 📋 My tasks button and the morning reminder in their own Telegram. <b>📊 KPIs</b> sets their monthly targets.</span>
      <div class="st-mbs" id="stMbs"><div class="sk"></div></div>
      <form class="st-mbadd" id="stMbForm"><input type="text" id="stMbName" placeholder="New media buyer's name" maxlength="60" aria-label="Media buyer name"><button type="submit" class="sm">Add</button></form>`);
    // ---- Auto report / alerts / AI ----
    const ar = d.autoReport || {}, al = d.alerts || {}, ai = d.ai || {};
    const auto = d.buyer ? '' : card('My auto report', sw('stArOn', ar.on, 'Auto report'), `<span class="hint">Send every client's report by itself each day.</span>
      <div class="st-2"><label class="fld">Time<input type="time" id="stArTime" value="${esc(ar.time || '20:00')}"></label><label class="fld">Picture<select id="stArImg"><option value="1" ${ar.withImage !== false ? 'selected' : ''}>With picture</option><option value="0" ${ar.withImage === false ? 'selected' : ''}>Text only</option></select></label></div>
      <span class="hint">${(ar.skip || []).length ? `${ar.skip.length} client${ar.skip.length === 1 ? '' : 's'} skipped · ` : 'All clients with a Telegram group · '}<button type="button" class="linkbtn" id="stArPick">Choose clients</button></span>`);
    const chk = (k, label) => `<label class="st-chk"><input type="checkbox" data-alert="${k}" ${al[k] ? 'checked' : ''}>${label}</label>`;
    const alerts = d.buyer ? '' : card('Alerts to my Telegram', sw('stAlOn', al.on, 'Alerts'), `${d.telegram.linked ? '' : '<span class="hint">Link your Telegram above to get these.</span>'}
      ${chk('payment', 'Ad account payment failed or disabled')}${chk('overplan', 'Client spends over plan')}${chk('liveNoBoost', 'A client who boosts every day has no boost yet today')}`);
    const aiCard = d.buyer ? '' : card('AI advice', sw('stAiOn', ai.on !== false, 'AI advice'), `<span class="hint">Show suggestions on each client from this month's numbers, and plan each morning.</span>`);
    const lgCard = me.google ? '' : card('Username & password', me.login ? pill(me.login.must ? 'warn' : 'ok', me.login.must ? 'Temporary password' : 'Set') : pill('', 'Not set'), loginCardHtml());
    host.innerHTML = `<div class="st-col">${profile}${lgCard}${mbs}</div><div class="st-col">${fb}${tg}${auto}${alerts}${aiCard}</div>`;
    wireLoginCard();
    if (!d.buyer) drawSettingsBuyers();
    // ---- wiring ----
    const put = async (url, body) => { try { return await api(url, { method: 'PUT', body }); } catch (e) { toast(e.message); return null; } };
    const sv = $('stSave'); if (sv) sv.onclick = async () => { sv.disabled = true; const body = { name: $('stName').value.trim() }; if ($('stTeam')) body.team = $('stTeam').value; const r = await put('/me/profile', body); sv.disabled = false; if (r) { toast('Saved'); me.name = r.name; $('whoName').textContent = r.name; loadSettingsPage(); } };
    drawFbExtras();
    const off2 = $('stTgOff'); if (off2) off2.onclick = async () => { if (!confirm('Unlink your Telegram? Alerts stop until you link it again.')) return; try { await api('/me/telegram', { method: 'DELETE' }); } catch (e) { toast(e.message); } loadSettingsPage(); };
    const tt = $('stTgTest'); if (tt) tt.onclick = async () => { tt.disabled = true; try { await api('/me/telegram/test', { method: 'POST' }); toast('Sent — check your Telegram'); } catch (e) { toast(e.message); } tt.disabled = false; };
    const ck = $('stTgCheck'); if (ck) ck.onclick = () => loadSettingsPage();
    const cp = $('stTgCopy'); if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(cp.dataset.code); toast('Copied — paste it to the bot in Telegram'); } catch (_) { prompt('Send this to the bot', cp.dataset.code); } };
    const arOn = $('stArOn'); if (arOn) arOn.onchange = () => put('/auto-report', { on: arOn.checked }).then((r) => r && toast(r.on ? `Auto report on · ${r.time}` : 'Auto report off'));
    const arT = $('stArTime'); if (arT) arT.onchange = () => put('/auto-report', { time: arT.value }).then((r) => r && toast('Report time ' + r.time));
    const arI = $('stArImg'); if (arI) arI.onchange = () => put('/auto-report', { withImage: arI.value === '1' });
    const arP = $('stArPick'); if (arP) arP.onclick = () => { arSet = null; $('cAutoBtn').click(); $('arDlg').addEventListener('close', () => loadSettingsPage(), { once: true }); };
    const alOn = $('stAlOn'); if (alOn) alOn.onchange = () => put('/me/alerts', { on: alOn.checked });
    host.querySelectorAll('[data-alert]').forEach((x) => x.onchange = () => put('/me/alerts', { [x.dataset.alert]: x.checked }));
    const aiOn = $('stAiOn'); if (aiOn) aiOn.onchange = () => put('/me/ai', { on: aiOn.checked }).then((r) => { if (r) { me.aiOn = r.on; toast(r.on ? 'AI advice on' : 'AI advice off'); } });
  }
  async function drawSettingsBuyers() {
    const host = $('stMbs'); if (!host) return;
    await loadMb();
    const hhmm2 = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');
    let mbLogins = {}; try { for (const l of (await api('/logins')).logins) if (l.mbId) mbLogins[l.mbId] = l; } catch (_) { /* no usernames yet */ }
    let pms = []; if (me && me.canAdmin) { try { pms = ((await api('/admin/users')).users || []).map((u) => ({ id: u.id || u.fb_id, name: u.name })).filter((u) => u.id); } catch (_) {} }
    const pmSel = (b) => pms.length ? `<label class="st-mbpm"><span class="hint">PM</span><select data-mbpm="${esc(b.id)}" aria-label="Which PM ${esc(b.name)} works with"><option value="">— none —</option>${pms.map((u) => `<option value="${esc(u.id)}" ${u.id === b.addedById ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>` : b.addedBy && me && me.canAdmin ? `<span class="hint">PM · ${esc(b.addedBy)}</span>` : '';
    host.innerHTML = mbList.length ? mbList.map((b) => `<div class="st-mb">${mbAvatar(b)}<div class="st-mbn"><b>${esc(b.name)}${b.alias && b.alias !== b.name ? ` <span class="hint">(${esc(b.alias)})</span>` : ''}</b><span class="hint">Media buyer · ${b.linked ? `<span class="is-ok">linked</span>${b.tgName ? ' · ' + esc(b.tgName) : ''}` : '<span class="is-warn">not linked — send the invite link</span>'}</span>${pmSel(b)}</div>
        <div class="st-mba"><button type="button" class="sm" data-mbkpi2="${esc(b.id)}" data-mbname="${esc(b.name)}" title="Set ${esc(b.name)}'s monthly KPIs">📊 KPIs</button>${b.linked ? `<button type="button" class="sm" data-mbsync="${esc(b.id)}" title="Re-read name and picture from Telegram">↻</button>` : ''}${b.link ? `<button type="button" class="sm" data-mbcopy="${esc(b.link)}">${b.linked ? 'Copy link' : 'Invite link'}</button>` : ''}<button type="button" class="sm" data-mblogin="${esc(b.id)}" data-mbname="${esc(b.name)}" data-mbuser="${esc((mbLogins[b.id] || {}).username || '')}" title="${mbLogins[b.id] ? 'Username: ' + esc(mbLogins[b.id].username) + ' — tap for a new password' : 'Make a username and password for ' + esc(b.name)}">${mbLogins[b.id] ? '🔑 ' + esc(mbLogins[b.id].username) : '🔑 Username'}</button>${b.linked ? `<button type="button" class="sm" data-mbpmtg="${esc(b.id)}" data-mbname="${esc(b.name)}" title="${esc(b.name)} is this team's Project Manager, not a media buyer: use this Telegram as the PM's">This is the PM</button>` : ''}<button type="button" class="sm" data-mbdel="${esc(b.id)}" aria-label="Remove ${esc(b.name)}">Remove</button></div></div>`).join('')
      : '<div class="hl-empty">No media buyers yet — add one below.</div>';
    host.querySelectorAll('[data-mbcopy]').forEach((x) => x.onclick = async () => { try { await navigator.clipboard.writeText(x.dataset.mbcopy); toast('Invite link copied — send it to them on Telegram'); } catch (_) { prompt('Copy this link', x.dataset.mbcopy); } });
    host.querySelectorAll('[data-mbkpi2]').forEach((x) => x.onclick = () => openBuyerKpis(x.dataset.mbkpi2, x.dataset.mbname));
    host.querySelectorAll('[data-mbpmtg]').forEach((x) => x.onclick = async () => {
      const n = x.dataset.mbname;
      if (!confirm(`${n} is the Project Manager of this team, not a media buyer?\n\n• ${n}'s Telegram becomes the PM's Telegram for this team (digests, notes and alerts go there).\n• ${n} leaves the media buyer list; tasks that were given to ${n} become the PM's own.\n• A username made for ${n} will open the team account as PM.\n\nIf the team already had a PM Telegram, it is replaced.`)) return;
      x.disabled = true;
      try { const r = await api(`/media-buyers/${encodeURIComponent(x.dataset.mbpmtg)}/make-pm`, { method: 'POST' }); successBadge(`${r.name} is now the PM's Telegram${r.replaced ? ' (replaced ' + r.replaced + ')' : ''}${r.tasks ? ` · ${r.tasks} task${r.tasks === 1 ? '' : 's'} moved to the PM` : ''}`); mtBuyers = null; loadSettingsPage(); }
      catch (e) { toast(e.message); x.disabled = false; }
    });
    host.querySelectorAll('[data-mblogin]').forEach((x) => x.onclick = async () => {
      try {
        if (x.dataset.mbuser) { if (!confirm(`Give ${x.dataset.mbname} a new password? The old one stops working.`)) return; const r = await api(`/logins/${encodeURIComponent(x.dataset.mbuser)}/reset`, { method: 'POST' }); showLoginSecret(r.login.username, r.password, x.dataset.mbname); }
        else { const u = askUsername(userSlug(x.dataset.mbname)); if (!u) return; const r = await api('/logins', { method: 'POST', body: { role: 'mb', mbId: x.dataset.mblogin, username: u } }); showLoginSecret(r.login.username, r.password, x.dataset.mbname); drawSettingsBuyers(); }
      } catch (e) { toast(e.message); }
    });
    host.querySelectorAll('[data-mbpm]').forEach((x) => x.onchange = async () => { if (!x.value) return; try { const r = await api(`/media-buyers/${encodeURIComponent(x.dataset.mbpm)}`, { method: 'PATCH', body: { pm: x.value } }); successBadge(`Moved under ${r.pm.name}`); } catch (e) { toast(e.message); } drawSettingsBuyers(); });
    host.querySelectorAll('[data-mbsync]').forEach((x) => x.onclick = async () => { x.disabled = true; try { await api(`/media-buyers/${encodeURIComponent(x.dataset.mbsync)}/sync`, { method: 'POST' }); toast('Profile refreshed from Telegram'); } catch (e) { toast(e.message); } drawSettingsBuyers(); });
    host.querySelectorAll('[data-mbdel]').forEach((x) => x.onclick = async () => { const b = mbList.find((y) => y.id === x.dataset.mbdel); if (!confirm(`Remove ${b ? b.name : 'this media buyer'}? Their tasks stay on the clients; they just stop getting new ones.`)) return; try { await api(`/media-buyers/${encodeURIComponent(x.dataset.mbdel)}`, { method: 'DELETE' }); } catch (e) { toast(e.message); } loadSettingsPage(); });
    const f = $('stMbForm'); if (f) f.onsubmit = async (ev) => { ev.preventDefault(); const n = $('stMbName').value.trim(); if (!n) return $('stMbName').focus(); try { const b = await api('/media-buyers', { method: 'POST', body: { name: n } }); $('stMbName').value = ''; toast('Added — now copy the invite link and send it to ' + b.name); } catch (e) { toast(e.message); } loadSettingsPage(); };
  }
  // ---- the task menu for one day: the role's fixed duties, tick as you go ----
  const mtAsQ = () => (mtAs ? `as=${encodeURIComponent(mtAs.id)}` : '');
  // ---------- Usernames & passwords ----------
  // A new or reset password is shown once, in a small dialog with Copy.
  function showLoginSecret(username, password, who) {
    let d = $('lgDlg'); if (!d) { d = document.createElement('dialog'); d.id = 'lgDlg'; d.className = 'lg-dlg'; document.body.appendChild(d); }
    const text = `Boost Desk\n${location.origin}/login\nUsername: ${username}\nPassword: ${password}`;
    d.innerHTML = `<h2>Login for ${esc(who || username)}</h2><p class="hint">Send this to them. The password is shown only now; they choose their own after the first login.</p>
      <div class="lg-box"><div><span>Website</span><b>${esc(location.origin)}/login</b></div><div><span>Username</span><b>${esc(username)}</b></div><div><span>Password</span><b class="lg-pw">${esc(password)}</b></div></div>
      <div class="lg-f"><button type="button" class="primary" data-lgcopy>Copy all</button><button type="button" data-lgclose>Done</button></div>`;
    d.querySelector('[data-lgcopy]').onclick = async (ev) => { try { await navigator.clipboard.writeText(text); ev.target.textContent = 'Copied ✓'; } catch (_) { toast('Select the text and copy it by hand.'); } };
    d.querySelector('[data-lgclose]').onclick = () => d.close();
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }
  const askUsername = (suggest) => { const u = prompt('Username for this person (letters, numbers, dot, dash — at least 3):', suggest || ''); return u == null ? null : u.trim().toLowerCase(); };
  const userSlug = (name) => String(name || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 24);
  // Settings card: my username and password.
  function loginCardHtml() {
    const lg = me && me.login;
    if (lg) return `<div class="st-lg">${lg.must ? '<div class="note onote stale">Choose your own password now — the one you were given is temporary.</div>' : ''}
      <div class="st-lg-u"><span class="hint">Username</span><b>${esc(lg.username)}</b></div>
      <form id="stPwForm" class="st-lg-f" autocomplete="off"><label><span>Current password</span><input type="password" id="stPwCur" autocomplete="current-password" required></label><label><span>New password (8+ characters)</span><input type="password" id="stPwNew" autocomplete="new-password" minlength="8" required></label><button type="submit" class="sm primary">Change password</button></form></div>`;
    if (me && me.buyer) return '<div class="hint">You open Boost Desk from the Telegram link. Ask your PM for a username if you want to log in with a password too.</div>';
    return `<div class="st-lg"><div class="hint">Make a username so you can log in without Facebook. It opens this same workspace — nothing about your clients changes.</div>
      <form id="stLgNew" class="st-lg-f" autocomplete="off"><label><span>Username</span><input type="text" id="stLgUser" autocapitalize="none" spellcheck="false" minlength="3" maxlength="32" value="${esc(userSlug(me && me.name))}" required></label><label><span>Password (8+ characters)</span><input type="password" id="stLgPass" autocomplete="new-password" minlength="8" required></label><button type="submit" class="sm primary">Create username</button></form></div>`;
  }
  function wireLoginCard() {
    const pf = $('stPwForm'); if (pf) pf.onsubmit = async (ev) => { ev.preventDefault();
      try { await api('/me/password', { method: 'PUT', body: { current: $('stPwCur').value, next: $('stPwNew').value } }); me.login.must = false; successBadge('Password changed'); loadSettingsPage(); } catch (e) { toast(e.message); } };
    const nf = $('stLgNew'); if (nf) nf.onsubmit = async (ev) => { ev.preventDefault();
      try { const r = await api('/me/login', { method: 'POST', body: { username: $('stLgUser').value, password: $('stLgPass').value } }); me.login = { username: r.login.username, must: false }; successBadge(`Username "${r.login.username}" created`); loadSettingsPage(); } catch (e) { toast(e.message); } };
  }
  // Settings → Facebook account: my 2nd / 3rd Facebook accounts, whose ad accounts sync into this same workspace.
  async function drawFbExtras() {
    const host = $('stFbExtras'); if (!host) return;
    let d; try { d = await api('/fb-accounts'); } catch (_) { host.innerHTML = ''; return; }
    const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), pill = (c, t) => `<span class="pill ${c}">${t}</span>`, pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const m = d.main, mBad = m.expired, mSoon = !mBad && m.daysLeft !== null && m.daysLeft < 7, total = 1 + d.extras.length, bad = (mBad ? 1 : 0) + d.extras.filter((e) => e.expired || e.error).length;
    const cnt = $('stFbCount'); if (cnt) cnt.innerHTML = bad ? pill('warn', `${total - bad} of ${total} connected`) : pill('ok', `${total} connected`);
    const row = (o) => `<div class="st-fbx-r${o.bad ? ' bad' : ''}">${o.picture ? `<img class="st-fbpic" src="${esc(o.picture)}" alt="" referrerpolicy="no-referrer" onerror="this.outerHTML='<span class=&quot;avatar&quot;>${esc(initials(o.name))}</span>'">` : `<span class="avatar">${initials(o.name)}</span>`}<span class="st-pn"><span class="st-fbn"><b>${esc(o.name)}</b>${o.first ? pill('', 'First account') : ''}${o.bad ? pill('bad', 'Login expired') : o.soon ? pill('warn', `Expires in ${pl(o.days, 'day')}`) : pill('ok', 'Connected')}</span>
        <span class="hint">${o.bad ? esc(o.error || 'Its ad accounts stay in the list but stop syncing until someone logs in again.') : `${pl(o.accounts, 'ad account')} (${o.syncing} syncing)${o.pages != null ? ' · ' + pl(o.pages, 'Page') : ''}${o.expires ? ' · valid until ' + esc(day(o.expires)) : ''}`}</span></span>
        <a class="btn sm${o.bad || o.soon ? ' primary' : ''}" href="${o.first ? '/auth/facebook' : '/auth/facebook?link=1'}" ${o.first ? '' : `data-fbxre="${esc(o.name)}"`}>${o.bad ? 'Log in again' : 'Reconnect'}</a>
        ${o.first ? '' : `<button type="button" class="sm danger-txt" data-fbxoff="${esc(o.id)}" data-fbxname="${esc(o.name)}">Remove</button>`}</div>`;
    const full = total >= d.max;
    host.innerHTML = row({ ...m, first: true, bad: mBad, soon: mSoon, days: m.daysLeft })
      + d.extras.map((e) => { const left = e.expires ? Math.floor((Date.parse(e.expires) - Date.now()) / 864e5) : null; return row({ ...e, bad: e.expired || !!e.error, soon: !e.expired && !e.error && left !== null && left < 7, days: left }); }).join('')
      + (full ? `<span class="hint">${d.max} Facebook accounts is the most one workspace can hold.</span>` : `<details class="st-fbx-add"><summary><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add a Facebook account to the team</summary>
        <ol><li>In another tab open <b>facebook.com</b> and switch to (or log in as) the account you want to add.</li><li>Come back here and tap <b>Connect</b>. You stay signed in to Boost Desk as yourself.</li><li>Open <b>Ad accounts</b>, tick the new accounts, then <b>Sync from Meta</b>.</li></ol>
        <a class="btn fb" href="/auth/facebook?link=1">Connect</a></details>`)
      + `<span class="hint">The first account is the one this workspace was started with, so it cannot be removed here. Removing another account takes its ad accounts out of this workspace; clients, plans and reports stay.</span>`;
    host.querySelectorAll('[data-fbxre]').forEach((a) => a.onclick = (ev) => { if (!confirm(`Reconnect ${a.dataset.fbxre}?\n\nFirst make sure facebook.com in this browser is logged in as ${a.dataset.fbxre}, then press OK.`)) ev.preventDefault(); });
    host.querySelectorAll('[data-fbxoff]').forEach((b) => b.onclick = async () => {
      if (!confirm(`Remove ${b.dataset.fbxname}? Its ad accounts stop syncing here. Spend already saved on your clients stays.`)) return;
      try { const r = await api('/fb-accounts/' + encodeURIComponent(b.dataset.fbxoff), { method: 'DELETE' }); successBadge(`Removed — ${r.removedAccounts} ad account${r.removedAccounts === 1 ? '' : 's'} left the workspace`); } catch (e) { toast(e.message); }
      drawFbExtras();
    });
  }
  (() => { // the answer from Facebook after "Connect": shown once, then cleaned from the address bar
    const q = new URLSearchParams(location.search), m = q.get('fbmsg'); if (!m) return;
    const ok = q.get('fb') === 'ok'; history.replaceState(null, '', location.pathname + location.hash);
    setTimeout(() => { if (ok && typeof successBadge === 'function') successBadge(m); else toast(m); }, 600);
  })();
  async function mtSuggest({ host, d, kpis, body, reload, fresh = false, auto = false }) {
    if (!host) return; host.hidden = false; host.dataset.loaded = '1';
    host.innerHTML = `<div class="mt-sug"><div class="mt-sug-h"><b>✨ Top 5 for today, from your KPIs</b><span class="hint">Thinking…</span></div><div class="ai-load"><span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span> Reading ${kpis.length} KPI${kpis.length === 1 ? '' : 's'} and the menu</div></div>`;
    let r; try { r = await api('/menu/suggest', { method: 'POST', body: { as: body.as, lang: aiLang || 'km', fresh } }); }
    catch (e) { if (auto) { host.hidden = true; return; } /* by itself: stay quiet when AI or KPIs are not set up */ host.innerHTML = `<div class="mt-sug"><div class="mt-sug-h"><b>✨ Suggest from KPI</b><button type="button" class="ghost sm" data-sugx>✕</button></div><div class="hint">${esc(e.message)}</div></div>`; host.querySelector('[data-sugx]').onclick = () => { host.hidden = true; }; return; }
    const kName = (id) => { const k = kpis.find((x) => x.id === id); return k ? k.name : ''; };
    host.innerHTML = `<div class="mt-sug"><div class="mt-sug-h"><b>✨ Top 5 for today, from your KPIs</b><span class="hint">Tick the ones you want — they join the menu for every day, linked to their KPI.</span><button type="button" class="ghost sm" data-sugx aria-label="Close">✕</button></div>
      <div class="mt-sug-list">${r.tasks.map((t, i) => `<label class="mt-sug-it"><input type="checkbox" checked data-sugi="${i}"><span class="mt-ix">${i + 1}</span><span class="mt-sug-t"><b>${esc(t.title)}</b>${t.kpi ? `<span class="chip kpi">📊 ${esc(kName(t.kpi) || t.kpiName)}</span>` : ''}<span class="hint">${esc(t.how)}</span></span></label>`).join('')}</div>
      <div class="mt-sug-f"><button type="button" class="primary sm" data-sugadd>Add selected to the menu</button><button type="button" class="ghost sm" data-sugre title="Ask again">↻ Regenerate</button><span class="hint">${r.cached ? 'Same answer as earlier today' : `${aiLang === 'en' ? 'English' : 'ខ្មែរ'} · ${new Date(r.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`}</span></div></div>`;
    host.querySelector('[data-sugx]').onclick = () => { host.hidden = true; };
    host.querySelector('[data-sugre]').onclick = () => mtSuggest({ host, d, kpis, body, reload, fresh: true });
    host.querySelector('[data-sugadd]').onclick = async (ev) => {
      const picks = [...host.querySelectorAll('[data-sugi]:checked')].map((c) => r.tasks[Number(c.dataset.sugi)]); if (!picks.length) return toast('Tick at least one task.');
      ev.target.disabled = true; let n = 0;
      for (const t of picks) { try { await api('/menu/item', { method: 'POST', body: { ...body, text: t.title, kpi: t.kpi || undefined } }); n++; } catch (e) { toast(e.message); break; } }
      if (n) successBadge(`${n} task${n === 1 ? '' : 's'} added to the menu`); reload();
    };
  }
  async function loadMtMenu() {
    const host = $('mtMenu'); if (!host || !me) return;
    const q = [mtAsQ(), mtDay ? 'day=' + mtDay : ''].filter(Boolean).join('&');
    let d; try { d = await api('/menu' + (q ? '?' + q : '')); } catch (e) { host.innerHTML = `<div class="hint">${esc(e.message)}</div>`; return; }
    // this month's KPIs of the person, so an item can be linked to one and a tick can carry an amount
    const kpiPerson = mtAs ? mtAs.id : myKpiId(); let kpis = [];
    try { kpis = (await api(`/kpis?person=${encodeURIComponent(kpiPerson)}&month=${ym(me.today || iso(new Date()))}`)).kpis || []; } catch (_) {}
    const kpiOf = (id) => kpis.find((k) => k.id === id);
    const kpiChip = (it) => { if (it.pm) return ''; const k = it.kpi ? kpiOf(it.kpi) : null;
      return k ? `<button type="button" class="chip kpi mt-kchip" data-mtkpi="${esc(it.id)}" title="Counts toward this KPI — tap to change">📊 ${esc(k.name)}</button>`
        : kpis.length && !closed ? `<button type="button" class="chip meta mt-kchip add" data-mtkpi="${esc(it.id)}" title="Count this task toward a monthly KPI">+ KPI</button>` : ''; };
    const box = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
    const hhmm = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const isToday = d.day === d.today, myName = me.buyer ? me.buyer.name : me.name, closed = !!d.result;
    const cls = d.pct == null ? '' : d.pct >= 85 ? 'ok' : d.pct >= 50 ? 'mid' : 'bad';
    const body = { as: mtAs ? mtAs.id : undefined };
    // the day's steps: 1 plan → 2 work → 3 result
    const steps = `<div class="mt-steps">
      <div class="mt-step ${d.plan ? 'done' : 'now'}"><span class="mt-sn">${d.plan ? '✓' : '1'}</span><div><b>Plan</b><span class="hint">${d.plan ? `Submitted ${hhmm(d.plan.at)}${d.plan.by && d.plan.by !== myName ? ' · ' + esc(d.plan.by) : ''}` : 'Check the list, then submit'}</span></div></div><i class="mt-sarr" aria-hidden="true"></i>
      <div class="mt-step ${closed ? 'done' : d.plan ? 'now' : ''}"><span class="mt-sn">${closed ? '✓' : '2'}</span><div><b>Work</b><span class="hint">${closed ? `${d.done} of ${d.total} done` : 'Tick each item as you finish it'}</span></div></div><i class="mt-sarr" aria-hidden="true"></i>
      <div class="mt-step ${closed ? 'done' : d.plan ? 'now' : ''}"><span class="mt-sn">${closed ? '✓' : '3'}</span><div><b>Result</b><span class="hint">${closed ? `Submitted ${hhmm(d.result.at)}${d.result.note ? ' · ' + esc(d.result.note) : ''}` : 'Submit before you leave'}</span></div></div>
      <div class="mt-sact">${closed ? '<button type="button" class="ghost sm" id="mtReopenBtn">Reopen</button>' : `${d.plan ? '' : `<button type="button" class="primary sm" id="mtPlanBtn" ${d.items.length ? '' : 'disabled'}>Submit plan</button>`}<button type="button" class="sm ${d.plan ? 'primary' : ''}" id="mtResultBtn" ${d.items.length && (d.plan || d.done) ? '' : 'disabled'} title="${d.plan || d.done ? 'Close the day and send the result to Telegram' : 'Submit the plan first (or tick at least one task)'}">Submit result</button>`}</div></div>`;
    host.innerHTML = `<div class="top"><h2>📋 ${mtAs ? esc(mtAs.name) + "'s task menu" : 'Task menu'} · ${isToday ? 'today' : esc(nice(d.day).replace(/ \d{4}$/, ''))}</h2><span class="hint">${d.role === 'mb' ? 'Media buyer' : 'Project Manager'}${!isToday ? ` · <button type="button" class="ghost sm" id="mtMenuToday">Back to today</button>` : ''}</span>${mtAs && isToday && !d.result ? '<button type="button" class="sm mt-nudge" id="mtNudge" title="Send a short Telegram reminder with what is still open">🔔 Nudge</button>' : ''}${!closed && !d.plan && kpis.length ? '<button type="button" class="sm mt-sugbtn" id="mtSugBtn" title="Top 5 daily tasks from this month\'s KPIs">✨ Suggest from KPI</button>' : ''}</div>
      ${steps}
      <div class="mt-prog"><div class="tgt-bar"><i class="${cls}" style="width:${d.pct || 0}%"></i></div><b class="num mt-pct ${cls}">${d.pct == null ? '–' : d.pct + '%'}</b><span class="hint">${d.done} of ${d.total} done${closed ? ' · closed' : ''}</span></div>
      <div class="mt-items ${closed ? 'closed' : ''}">${d.items.length ? d.items.map((it, i) => `<div class="mt-item ${it.done ? 'done' : ''}">
        <button type="button" class="tcheck mbm-check" role="checkbox" aria-checked="${it.done}" data-mtmenu="${esc(it.id)}" aria-label="Done" ${closed ? 'disabled' : ''}>${box}</button>
        <div class="mt-it"><span class="mt-ix${it.pm ? ' pm' : ''}">${i + 1}</span>${it.pm || d.plan || closed ? `<b>${esc(it.text)}</b>` : `<input class="mt-edit" type="text" maxlength="160" value="${esc(it.text)}" data-mtedit="${esc(it.id)}" aria-label="Task ${i + 1}">`}${it.pm ? `<span class="chip post">📌 ${esc(it.client)}${it.by && !it.done ? '' : ''} · from PM</span>${it.late ? '<span class="is-danger">late</span>' : ''}` : ''}${it.once ? '<span class="chip meta">this day only</span>' : ''}${kpiChip(it)}${it.done ? `<span class="hint">✅ ${hhmm(it.at)}${it.amount != null && it.kpi && kpiOf(it.kpi) ? ` · +${fmtN(it.amount)} ${esc(kpiOf(it.kpi).unit)}` : ''}${it.by && it.by !== myName ? ' · ' + esc(it.by) : ''}</span>` : ''}</div>
        ${it.pm || d.plan || closed ? '' : `<button type="button" class="ghost sm mt-own-x" data-mtdel="${esc(it.id)}" aria-label="Remove this item" title="Remove">✕</button>`}</div>`).join('') : '<div class="hl-empty">The menu is empty — add your first task below.</div>'}</div>
      <div id="mtSug" hidden></div>
      ${d.pct === 100 && !closed ? '<div class="mt-done-all">🎉 Everything is done — submit the result when you leave.</div>' : ''}
      ${d.plan && !closed ? '<div class="hint">The plan is submitted, so the list is fixed for this day. You can still add a task for this day only.</div>' : ''}
      ${closed ? '' : `<form class="mt-own" id="mtOwnForm"><input type="text" id="mtOwnText" maxlength="160" placeholder="+ Add a task to the menu" aria-label="New task"><select id="mtOwnWhen" aria-label="How often">${d.plan ? '' : '<option value="">Every day</option>'}<option value="once">${isToday ? 'Today only' : 'This day only'}</option></select><button type="submit" class="sm primary">Add</button></form>`}
      ${closed ? '' : '<div class="mt-foot"><button type="button" class="ghost sm" id="mtResetBtn">Reset to the standard list</button></div>'}`;
    const reload = () => { loadMtMenu(); loadMtCal(); refreshMtPeople(); if ($('mtKpiBody')) kpiPanel('mtKpiBody', mtAs ? mtAs.id : myKpiId()); else if (me.buyer) loadMyKpiPage(); };
    // ✨ top 5 menu tasks from the KPIs: on demand, and by itself the first time a day's menu is empty
    if ($('mtNudge')) $('mtNudge').onclick = async () => { const b = $('mtNudge'); b.disabled = true; try { const r = await api('/nudge', { method: 'POST', body: { person: mtAs.id } }); successBadge(`Reminder sent to ${r.name}`); } catch (e) { toast(e.message); } b.disabled = false; };
    const sugKey = `mtSug:${kpiPerson}:${d.day}`, sugBtn = $('mtSugBtn');
    if (sugBtn) sugBtn.onclick = () => mtSuggest({ host: $('mtSug'), d, kpis, body, reload, fresh: !!$('mtSug').dataset.loaded });
    if (sugBtn && !d.items.length && isToday) { let seen = false; try { seen = !!localStorage.getItem(sugKey); } catch (_) {} if (!seen) { try { localStorage.setItem(sugKey, '1'); } catch (_) {} mtSuggest({ host: $('mtSug'), d, kpis, body, reload, auto: true }); } }
    const post = async (path, extra, okMsg) => { try { await api(path, { method: 'POST', body: { ...body, day: d.day, ...extra } }); if (okMsg) successBadge(okMsg); } catch (e) { toast(e.message); } reload(); };
    host.querySelectorAll('[data-mtmenu]').forEach((b) => b.onclick = () => {
      const done = b.getAttribute('aria-checked') !== 'true', it = d.items.find((x) => x.id === b.dataset.mtmenu), k = it && it.kpi ? kpiOf(it.kpi) : null;
      const go = (amount) => { b.disabled = true; post('/menu/tick', { id: b.dataset.mtmenu, done, amount }, done ? (k ? `Done ✓ · ${k.name}` : 'Done ✓') : ''); };
      if (!(done && k && k.unit !== '%')) return go();
      // a number KPI: ask how much this added, right in the row
      const row = b.closest('.mt-item'); if (row.querySelector('.mt-amt')) return;
      const f = document.createElement('form'); f.className = 'mt-amt'; f.innerHTML = `<span class="hint">${esc(k.name)} · add</span><input type="number" inputmode="decimal" min="0" step="any" value="1" aria-label="How much"><b>${esc(k.unit || '')}</b><button type="submit" class="sm primary">Done ✓</button><button type="button" class="ghost sm" data-amtx>Cancel</button>`;
      row.querySelector('.mt-it').after(f); const inp = f.querySelector('input'); inp.focus(); inp.select();
      f.onsubmit = (ev) => { ev.preventDefault(); const v = inp.value.trim(); if (v === '') { inp.focus(); return; } go(Math.max(0, Number(v) || 0)); };
      f.querySelector('[data-amtx]').onclick = () => f.remove();
    });
    // link an item to a KPI: the chip turns into a picker
    host.querySelectorAll('[data-mtkpi]').forEach((c) => c.onclick = () => {
      const it = d.items.find((x) => x.id === c.dataset.mtkpi) || {}; const sel = document.createElement('select'); sel.className = 'mt-kpisel'; sel.setAttribute('aria-label', 'Count toward KPI');
      sel.innerHTML = '<option value="">— no KPI —</option>' + kpis.map((k) => `<option value="${esc(k.id)}" ${k.id === it.kpi ? 'selected' : ''}>${esc(k.name)}${k.unit ? ' (' + esc(k.unit) + ')' : ''}</option>`).join('');
      c.replaceWith(sel); sel.focus();
      sel.onchange = async () => { try { await api(`/menu/item/${encodeURIComponent(c.dataset.mtkpi)}`, { method: 'PUT', body: { ...body, kpi: sel.value } }); successBadge(sel.value ? 'Linked to KPI' : 'KPI removed'); } catch (e) { toast(e.message); } reload(); };
      sel.onblur = () => { if (sel.isConnected) sel.replaceWith(c); };
    });
    host.querySelectorAll('[data-mtedit]').forEach((i) => { const orig = i.value; i.onchange = async () => { const t = i.value.trim(); if (!t || t === orig) { i.value = orig; return; } try { await api(`/menu/item/${encodeURIComponent(i.dataset.mtedit)}`, { method: 'PUT', body: { ...body, text: t } }); successBadge('Saved'); } catch (e) { toast(e.message); i.value = orig; } }; i.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); i.blur(); } }; });
    host.querySelectorAll('[data-mtdel]').forEach((b) => b.onclick = async () => { if (!confirm('Remove this task from your menu?')) return; try { await api(`/menu/item/${encodeURIComponent(b.dataset.mtdel)}${mtAs ? '?as=' + encodeURIComponent(mtAs.id) : ''}`, { method: 'DELETE' }); } catch (e) { toast(e.message); } reload(); });
    const f = $('mtOwnForm'); if (f) f.onsubmit = (ev) => { ev.preventDefault(); const text = $('mtOwnText').value.trim(); if (!text) return $('mtOwnText').focus(); post('/menu/item', { text, once: $('mtOwnWhen').value === 'once' || !!d.plan }, 'Added'); };
    const pb = $('mtPlanBtn'); if (pb) pb.onclick = () => { if (!confirm(`Submit the plan for ${isToday ? 'today' : nice(d.day)} — ${d.items.length} task${d.items.length === 1 ? '' : 's'}?`)) return; post('/menu/plan', {}, 'Plan submitted ✓'); };
    const rb = $('mtResultBtn'); if (rb) rb.onclick = () => { const dlg = $('mtResDlg'); $('mtResSub').textContent = `${isToday ? 'Today' : nice(d.day)} · ${d.done} of ${d.total} done — this closes the day and sends the result to Telegram.`; $('mtResNote').value = '';
      $('mtResForm').onsubmit = (ev) => { ev.preventDefault(); dlg.close(); post('/menu/result', { note: $('mtResNote').value.trim() }, 'Result submitted ✓'); }; $('mtResCancel').onclick = $('mtResClose').onclick = () => dlg.close(); dlg.showModal(); $('mtResNote').focus(); };
    const ro = $('mtReopenBtn'); if (ro) ro.onclick = () => post('/menu/reopen', {}, 'Day reopened');
    const rs = $('mtResetBtn'); if (rs) rs.onclick = () => { if (!confirm('Replace your list with the standard list for your role? Your own items are removed (past days keep their history).')) return; post('/menu/reset', {}, 'Menu reset'); };
    const bt = $('mtMenuToday'); if (bt) bt.onclick = () => { mtDay = null; loadMtMenu(); loadMtCal(); };
  }
  // ---- month calendar of the person's tasks: each day lists its tasks and how much got done (like a staff KPI calendar) ----
  let mtMonth = null, mtDay = null;
  async function loadMtCal() {
    const host = $('mtCal'); if (!host || !me) return;
    const t = (me && me.today) || iso(new Date()); if (!mtMonth) mtMonth = t.slice(0, 7);
    const q = [`month=${mtMonth}`, mtAsQ()].filter(Boolean);
    let d; try { d = await api('/menu/month?' + q.join('&')); } catch (e) { host.hidden = true; return; }
    host.hidden = false;
    const days = Object.keys(d.days).sort(), first = new Date(days[0] + 'T00:00:00'), lead = (first.getDay() + 6) % 7; // Monday first
    const withTasks = days.filter((k) => d.days[k].total), avg = withTasks.length ? Math.round(withTasks.reduce((s, k) => s + d.days[k].pct, 0) / withTasks.length) : null;
    const cls = (p) => (p == null ? '' : p >= 85 ? 'ok' : p >= 50 ? 'mid' : 'bad');
    const cell = (k) => { const x = d.days[k], n = Number(k.slice(8)), future = k > d.today, isT = k === d.today, on = (mtDay || d.today) === k;
      const show = x.tasks.slice(0, 4), more = x.tasks.length - show.length;
      const tip = `${nice(k)}: ${x.total ? `${x.done} of ${x.total} done (${x.pct}%)` : 'no menu'}${x.resultAt ? ' · result submitted' : x.planAt ? ' · plan submitted' : ''}${show.length ? '\n' + show.map((t) => `${t.done ? '✔' : '✘'} ${t.text}`).join('\n') + (more > 0 ? `\n+${more} more` : '') : ''}`;
      return `<button type="button" class="mc-day ${x.total ? cls(x.pct) : 'none'}${future ? ' future' : ''}${isT ? ' today' : ''}${on ? ' on' : ''}" data-mcd="${k}" aria-pressed="${on}" title="${esc(tip)}" aria-label="${esc(nice(k))}: ${x.done} of ${x.total} done">
        <span class="mc-n">${n}</span>${x.total && !isT ? `<small class="mc-p">${x.pct}%</small>` : ''}${x.resultAt ? '<i class="mc-flag" title="Result submitted">✔</i>' : ''}</button>`; };
    const nextOff = mtMonth >= t.slice(0, 7);
    host.innerHTML = `<div class="top mc-top"><h2>📅 ${esc(monthLabel(mtMonth))}</h2><div class="mc-nav"><button type="button" class="navbtn" data-mcm="-1" aria-label="Previous month">‹</button><button type="button" class="navbtn" data-mcm="1" aria-label="Next month" ${nextOff ? 'disabled' : ''}>›</button></div><span class="hint">${withTasks.length} day${withTasks.length === 1 ? '' : 's'}${avg != null ? ` · avg <b class="${cls(avg)}">${avg}%</b>` : ''}</span><span class="spacer"></span><span class="mc-legend"><i class="ok"></i>85%+ <i class="mid"></i>50%+ <i class="bad"></i>&lt;50% · hover a day for its tasks</span></div>
      <div class="mc-head">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => `<span>${x}</span>`).join('')}</div>
      <div class="mc-grid">${'<span class="mc-pad"></span>'.repeat(lead)}${days.map(cell).join('')}</div>`;
    host.querySelectorAll('[data-mcm]').forEach((b) => b.onclick = () => { const [y, m] = mtMonth.split('-').map(Number), dt = new Date(Date.UTC(y, m - 1 + Number(b.dataset.mcm), 1)); mtMonth = dt.toISOString().slice(0, 7); loadMtCal(); });
    host.querySelectorAll('[data-mcd]').forEach((b) => b.onclick = () => { if (b.dataset.mcd > d.today) return; mtDay = b.dataset.mcd === d.today ? null : b.dataset.mcd; host.querySelectorAll('[data-mcd]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }); loadMtMenu(); $('mtMenu').scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); });
  }
  function renderMtPeople() {
    const pp = $('mtPeople'), q = mtQ.trim().toLowerCase();
    const list = (mtPeople || []).filter((p) => p.id !== me.id && (!q || p.name.toLowerCase().includes(q) || (p.team || '').toLowerCase().includes(q)));
    const meRow = (mtPeople || []).find((p) => p.id === me.id) || { id: me.id, name: me.name, kind: 'PM', role: 'Me', done: 0, open: 0, late: 0, kpi: null };
    const row = (p, isMe) => { const on = isMe ? !mtAs : !!(mtAs && mtAs.id === p.id), total = p.done + p.open;
      return `<button type="button" class="mt-person${on ? ' on' : ''}" data-mtp="${isMe ? '' : esc(p.id)}" aria-pressed="${on}">
        ${p.kind === 'Media buyer' && p.photo ? `<span class="avatar"><img src="/mb-pic/${esc(p.id.slice(3))}" alt="" loading="lazy"></span>` : `<span class="avatar">${initials(p.name)}</span>`}
        <span class="mt-pn"><b>${esc(p.name)}${isMe ? ' <small class="hint">· me</small>' : ''}</b><span class="hint">${esc(p.kind === 'Media buyer' ? 'Media buyer' + (p.pmName ? ' · ' + p.pmName : '') : p.role)}${p.team ? ' · ' + esc(p.team) : ''}</span></span>
        <span class="mt-pv"><b class="num ${total && p.open === 0 ? 'is-ok' : p.pct != null && p.pct < 50 ? 'is-danger' : ''}">${total ? `${p.done}/${total}` : '–'}</b><span class="hint">${p.resultAt ? '<span class="is-ok">result sent</span>' : p.planAt ? 'plan sent' : total ? 'no plan yet' : 'no menu'}</span></span>
        <span class="kpi-score ${p.pct == null ? 'none' : scoreCls(p.pct)}" title="Menu done today">${p.pct == null ? '–' : p.pct + '%'}</span></button>`; };
    const pms = list.filter((p) => p.kind !== 'Media buyer'), mbs = list.filter((p) => p.kind === 'Media buyer');
    if (mtAdminPick()) return renderMtTeams(pp, list, meRow, row, q);
    pp.innerHTML = `<div class="top"><h2>${mtPmPick() ? 'My media buyers' : 'People'}</h2><span class="hint">${mtPmPick() ? 'tap one to see and edit their menu' : (mtPeople || []).length + ' · tap one to see their day'}</span></div>
      <input type="search" id="mtSearch" placeholder="Search people" aria-label="Search people" value="${esc(mtQ)}">
      <div class="mt-plist">${!q ? row(meRow, true) : ''}${pms.length ? `<div class="mt-pgrp">People</div>${pms.map((p) => row(p, false)).join('')}` : ''}${mbs.length ? `<div class="mt-pgrp">Media buyers</div>${mbs.map((p) => row(p, false)).join('')}` : ''}${!pms.length && !mbs.length && q ? '<div class="hl-empty">No one matches.</div>' : ''}</div>`;
    $('mtSearch').oninput = () => { mtQ = $('mtSearch').value; const pos = $('mtSearch').selectionStart; renderMtPeople(); const i = $('mtSearch'); i.focus(); try { i.setSelectionRange(pos, pos); } catch (_) {} };
    pp.querySelectorAll('[data-mtp]').forEach((b) => b.onclick = () => {
      const p = mtPeople.find((x) => x.id === b.dataset.mtp);
      mtAs = p ? { id: p.id, name: p.name, buyer: p.kind === 'Media buyer', pm: p.pm || null } : null; mtClients = null; mtDay = null;
      renderMtPeople(); loadMyTaskPage();
      if (!matchMedia('(min-width: 1100px)').matches) $('mtAdd').scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
    });
  }
  // Leaders see teams, not a flat list of people: one group per team with its PM first, then the media buyers.
  // A team's KPI is its Project Manager's KPI, so tapping a team opens that PM's day and KPIs.
  const mtShut = {};
  // The recommended monthly KPIs for a media buyer. "%" ones fill in from ticked tasks; the rest from what is typed or ticked.
  const MB_KPIS = [
    { name: 'បំពេញ Task ប្រចាំថ្ងៃទាន់ពេល', target: 95, unit: '%' },
    { name: 'Boost Post / Live ចាប់ផ្តើមទាន់ម៉ោងតាម Plan', target: 98, unit: '%' },
    { name: 'ដោះស្រាយបញ្ហា Ad account ក្នុងថ្ងៃតែមួយ', target: 100, unit: '%' },
    { name: 'ភ្ញៀវដែល Cost per order ស្ថិតក្នុងគោលដៅ', target: 80, unit: '%' },
    { name: 'សរសេរ Handoff note ជូន PM មុនចេញ', target: 24, unit: 'days' },
    { name: 'សាកល្បងថ្មី (Audience / Creative)', target: 4, unit: 'tests' },
  ];
  const mtLead = (members) => members.find((p) => p.kind !== 'Media buyer' && p.role === 'Project Manager') || members.find((p) => p.kind !== 'Media buyer') || null;
  function renderMtTeams(pp, list, meRow, row, q) {
    const all = (mtPeople || []), names = [...(mtTeams || [])]; for (const p of all) if (p.team && !names.includes(p.team)) names.push(p.team);
    const groups = names.map((n) => ({ name: n, members: list.filter((p) => p.team === n), every: all.filter((p) => p.team === n) })).filter((g) => (q ? g.members.length : g.every.length));
    const loose = list.filter((p) => !p.team);
    const sum = (ms) => { const done = ms.reduce((t, p) => t + p.done, 0), total = ms.reduce((t, p) => t + p.done + p.open, 0); return { done, total, pct: total ? Math.round(done / total * 100) : null, plans: ms.filter((p) => p.planAt || p.resultAt).length }; };
    const grp = (g) => { const lead = mtLead(g.every), s = sum(g.every), sel = !!(mtAs && g.every.some((p) => p.id === mtAs.id)), open = q ? true : mtShut[g.name] != null ? !mtShut[g.name] : sel;
      const order = [...g.members.filter((p) => p.kind !== 'Media buyer'), ...g.members.filter((p) => p.kind === 'Media buyer')];
      return `<section class="mt-team${open ? ' open' : ''}${sel ? ' sel' : ''}">
        <button type="button" class="mt-th" data-mtteam="${esc(g.name)}" aria-expanded="${open}">
          <span class="avatar mt-tav">${initials(g.name)}</span>
          <span class="mt-pn"><b>${esc(g.name)}</b><span class="hint">${lead ? 'PM ' + esc(lead.name) : 'no Project Manager yet'} · ${g.every.length} ${g.every.length === 1 ? 'person' : 'people'}</span>
            <span class="hint"><b class="num ${s.total && s.done === s.total ? 'is-ok' : s.pct != null && s.pct < 50 ? 'is-danger' : ''}">${s.total ? `${s.done}/${s.total} done` : 'no menu'}</b> · ${s.plans}/${g.every.length} plan${g.every.length === 1 ? '' : 's'} sent</span></span>
          <span class="kpi-score ${s.pct == null ? 'none' : scoreCls(s.pct)}" title="Team menu done today">${s.pct == null ? '–' : s.pct + '%'}</span>
          <span class="mt-chev" aria-hidden="true">▾</span></button>
        <div class="mt-tm">${order.map((p) => row(p, false)).join('')}</div></section>`; };
    pp.innerHTML = `<div class="top"><h2>Teams</h2><span class="hint">${groups.length} team${groups.length === 1 ? '' : 's'} · ${all.length} people · tap a team to see its PM's day and KPI</span></div>
      <input type="search" id="mtSearch" placeholder="Search a team or a person" aria-label="Search a team or a person" value="${esc(mtQ)}">
      <div class="mt-plist">${!q ? row(meRow, true) : ''}${groups.map(grp).join('')}${loose.length ? `<div class="mt-pgrp">No team yet</div>${loose.map((p) => row(p, false)).join('')}` : ''}${!groups.length && !loose.length && q ? '<div class="hl-empty">No team or person matches.</div>' : ''}</div>`;
    $('mtSearch').oninput = () => { mtQ = $('mtSearch').value; const pos = $('mtSearch').selectionStart; renderMtPeople(); const i = $('mtSearch'); i.focus(); try { i.setSelectionRange(pos, pos); } catch (_) {} };
    const pick = (p) => { mtView = 'person'; mtAs = p ? { id: p.id, name: p.name, buyer: p.kind === 'Media buyer', pm: p.pm || null, team: p.team || '' } : null; mtClients = null; mtDay = null; renderMtPeople(); loadMyTaskPage();
      if (!matchMedia('(min-width: 1100px)').matches) $('mtAdd').scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' }); };
    pp.querySelectorAll('[data-mtp]').forEach((b) => b.onclick = () => pick(mtPeople.find((x) => x.id === b.dataset.mtp)));
    pp.querySelectorAll('[data-mtteam]').forEach((b) => b.onclick = () => {
      const name = b.dataset.mtteam, every = all.filter((p) => p.team === name), lead = mtLead(every), isOpen = b.getAttribute('aria-expanded') === 'true', sel = !!(mtAs && every.some((p) => p.id === mtAs.id));
      if (isOpen && (sel || !lead)) { mtShut[name] = true; renderMtPeople(); return; } // second tap folds it
      mtShut[name] = false;
      if (lead && lead.id !== me.id && !(mtAs && mtAs.id === lead.id)) return pick(lead);
      renderMtPeople();
    });
  }
  // ---- Client status (19 Nov 2026): fine / watch / problem per client; "checked today"; "I'm on it" ----
  const ctTime = (at) => { try { return new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Phnom_Penh' }).replace(' ', '').toLowerCase(); } catch (_) { return ''; } };
  const ctSeen = (c) => c.level === 'warn' && !!c.seen && !!c.checked; // to watch, and someone looked today (no new reason since)
  const ctCount = (cs) => ({ bad: cs.filter((c) => c.level === 'bad').length, warn: cs.filter((c) => c.level === 'warn' && !ctSeen(c)).length, seen: cs.filter(ctSeen).length, ok: cs.filter((c) => c.level === 'ok').length });
  const ctWho = (c) => (c.onIt ? `<span class="is-ok">${esc(c.onIt.by)} is on it</span>` : c.level === 'bad' ? '<span class="is-danger">nobody on it</span>' : c.checked ? `${ctSeen(c) ? esc(c.checked.by) + ' ' : ''}checked ${ctTime(c.checked.at)}` : 'not checked');
  const ctMix = (n) => `<div class="ct-mix" role="img" aria-label="${n.ok} fine, ${n.warn} to watch, ${n.bad} with a problem">${n.bad ? `<i class="bad" style="flex:${n.bad}"></i>` : ''}${n.warn ? `<i class="mid" style="flex:${n.warn}"></i>` : ''}${n.seen ? `<i class="seen" style="flex:${n.seen}"></i>` : ''}${n.ok ? `<i class="ok" style="flex:${n.ok}"></i>` : ''}</div>`;
  const ctPill = (n) => (n.bad ? `<span class="pill bad"><i></i>${n.bad} urgent</span>` : n.warn ? `<span class="pill warn"><i></i>${n.warn} to watch</span>` : n.seen ? `<span class="pill mute">${n.seen} checked ✓</span>` : '<span class="pill ok"><i></i>All fine</span>');
  const ctRing = (n) => { const tot = n.ok + n.warn + n.bad + (n.seen || 0) || 1, C = 163.36, a = n.ok / tot * C, b = n.warn / tot * C, d = n.bad / tot * C;
    return `<svg class="lb-ring" role="img" aria-label="${n.ok} fine, ${n.warn} to watch, ${n.bad} with a problem" viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="none" stroke="var(--bg-2)" stroke-width="8"/>${a ? `<circle cx="32" cy="32" r="26" fill="none" stroke="var(--ok)" stroke-width="8" stroke-dasharray="${a.toFixed(1)} ${C}" transform="rotate(-90 32 32)"/>` : ''}${b ? `<circle cx="32" cy="32" r="26" fill="none" stroke="var(--warn)" stroke-width="8" stroke-dasharray="${b.toFixed(1)} ${C}" stroke-dashoffset="${(-a).toFixed(1)}" transform="rotate(-90 32 32)"/>` : ''}${d ? `<circle cx="32" cy="32" r="26" fill="none" stroke="var(--danger)" stroke-width="8" stroke-dasharray="${d.toFixed(1)} ${C}" stroke-dashoffset="${(-a - b).toFixed(1)}" transform="rotate(-90 32 32)"/>` : ''}<text x="32" y="37" text-anchor="middle" font-size="15" font-weight="700" fill="currentColor">${n.ok + n.warn + n.bad + (n.seen || 0)}</text></svg>`; };
  // how the boost is doing today: cost per result, and how much of the plan is used
  const ctBoost = (c) => { const a = []; if (c.cpr) a.push(`$${Number(c.cpr.cost) < 1 ? Number(c.cpr.cost).toFixed(3) : Number(c.cpr.cost).toFixed(2)} / ${esc(String(c.cpr.type).replace(/s$/, ''))} · ${Number(c.cpr.results).toLocaleString('en-US')} today`); if (c.plan && c.plan.pct != null) a.push(`Plan ${c.plan.pct}%${c.plan.left != null ? (c.plan.left < 0 ? ' · ended' : c.plan.left === 0 ? ' · ends today' : ` · ${c.plan.left} day${c.plan.left === 1 ? '' : 's'} left`) : ''}`);
    return a.length ? `<span class="hint ct-b">${c.plan && c.plan.pct != null ? `<i class="ct-bar${c.plan.pct > 100 ? ' over' : ''}" aria-hidden="true"><i style="width:${Math.min(100, Math.max(0, c.plan.pct))}%"></i></i>` : ''}${a.join(' · ')}</span>` : ''; };
  // not boosting now: its own list, never red — last boost, plan, and the one thing to follow up
  const ctAgo = (day, today) => { if (!day) return 'no boost in 30 days'; const n = Math.round((Date.parse(today) - Date.parse(day)) / 864e5); return `last boost ${shortDay(day)} · ${n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'}`; };
  const ctIdleRow = (c, mine, today) => `<div class="ct-irow"><div class="ct-n">${mine ? `<button type="button" class="linkbtn ct-open" data-ctopen="${c.id}">${esc(c.name)}</button>` : `<b>${esc(c.name)}</b>`}<span class="hint">${ctAgo(c.lastBoost, today)}${c.plan ? ` · plan ${c.plan.spent != null ? money(c.plan.spent) + ' / ' : ''}${money(c.plan.budget)}${c.plan.left != null && c.plan.left < 0 ? ' · ended ' + esc(shortDay(c.plan.to)) : ''}` : ' · no plan'}</span></div>${c.follow ? `<span class="ct-chip" title="${esc(c.follow.detail || '')}">${esc(c.follow.text)}</span>` : '<span class="hint">nothing to follow up</span>'}</div>`;
  const ctIdle = (list, mine, today, key) => { if (!list.length) return ''; const fol = list.filter((c) => c.follow).length, sorted = list.slice().sort((a, b) => (!!b.follow - !!a.follow) || String(b.lastBoost).localeCompare(String(a.lastBoost)));
    return `<details class="ct-idle"${ctIdleOpen[key] ? ' open' : ''} data-ctidle="${esc(key)}"><summary><b>Not boosting now · ${list.length}</b><span class="hint">${fol ? `${fol} to follow up` : 'nothing to follow up'} · no alerts for these</span></summary>${sorted.map((c) => ctIdleRow(c, mine, today)).join('')}</details>`; };
  const ctIdleOpen = {};
  const ctRow = (c, mine) => `<div class="ct-row ${ctSeen(c) ? 'seen' : c.level}"><span class="ct-dot" aria-hidden="true"></span><div class="ct-n">${mine ? `<button type="button" class="linkbtn ct-open" data-ctopen="${c.id}">${esc(c.name)}</button>` : `<b>${esc(c.name)}</b>`}<span class="hint">${c.reasons.length ? esc(c.reasons[0].text) + (c.reasons.length > 1 ? ` · +${c.reasons.length - 1} more` : '') : 'Nothing needs attention'}</span>${ctBoost(c)}</div>
      <div class="ct-v"><b class="num">${money(c.spend)}</b><span class="hint">${ctWho(c)}</span></div>
      ${mine ? `<div class="ct-a">${c.level === 'bad' ? `<button type="button" class="sm${c.onIt ? '' : ' primary'}" data-cton="${c.id}" aria-pressed="${!!c.onIt}">${c.onIt ? 'On it ✓' : 'I’m on it'}</button>` : ''}<button type="button" class="sm" data-ctchk="${c.id}" aria-pressed="${!!c.checked}">${c.checked ? 'Checked ✓' : 'Checked'}</button></div>` : ''}</div>`;
  // My team's clients (PM and media buyer): the ones that need attention on top of the Dashboard.
  let ctMineAll = false, ctMineData = null, ctMineAt = 0;
  async function loadCtMine() {
    const host = $('ctMine'); if (!host || !me) return;
    try { ctMineData = await api('/clients-status'); ctMineAt = Date.now(); } catch (_) { host.hidden = true; return; }
    paintCtMine();
  }
  let ctMineTab = 'on';
  // Dashboard on a desktop (owner's layout, 19 Nov): under the numbers, Clients today on the left; on the right My tasks today
  // and, under it, the Handoff. On a narrow screen Clients today is first under the page head and the Handoff is back on top.
  // Phone (owner, 20 Nov): the Dashboard opens short — Clients today and My tasks. The numbers, the chart, the clients
  // table and the Handoff open with one button, and the choice is kept for the visit.
  function dashMore() {
    const b = $('dMoreBtn'), tab = $('tab-dashboard'); if (!b || !tab || b.dataset.wired) return; b.dataset.wired = '1';
    const grid = tab.querySelector('.dgrid'); if (grid) grid.after(b); // under the whole page, so it is there for a media buyer too (their side column is hidden)
    const paint = () => { const all = tab.classList.contains('dash-all'); b.setAttribute('aria-expanded', String(all)); b.textContent = all ? 'Show only Clients today and My tasks' : 'See more: Handoff · numbers · clients table'; };
    b.onclick = () => { tab.classList.toggle('dash-all'); paint(); if (tab.classList.contains('dash-all')) { const h = $('hoCard'); (h && !h.hidden ? h : tab.querySelector('.perbar')).scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' }); } else window.scrollTo({ top: 0 }); };
    paint();
  }
  function dashPlace() {
    dashMore();
    try {
      const wide = matchMedia('(min-width: 1100px)').matches, side = document.querySelector('#tab-dashboard .dside'), head = document.querySelector('#tab-dashboard .phead'), ct = $('ctMine'), ho = $('hoCard'); if (!side || !ct) return;
      let right = side.querySelector('.dside-r'); if (!right) { right = document.createElement('div'); right.className = 'dside-r'; [...side.children].filter((k) => k !== ct).forEach((k) => right.appendChild(k)); side.appendChild(right); }
      if (wide) { if (ct.parentElement !== side) side.prepend(ct); if (ho && ho.parentElement !== right) right.appendChild(ho); }
      else { if (head && ct.previousElementSibling !== head) head.after(ct); if (ho && ho.previousElementSibling !== ct) ct.after(ho); }
      if (!dashPlace.wired) { dashPlace.wired = true; matchMedia('(min-width: 1100px)').addEventListener('change', dashPlace); }
    } catch (_) {}
  }
  // ---- Day board (owner's pick, 30 Nov 2026 — "Style B"): opening Boost Desk says what to do, in the order of the day:
  // morning = check the clients boosting now · now = what needs action (urgent first), one button each · evening = close
  // the day (reports, the media buyer's note, the digest). Built from /clients-status (the same data as Clients today).
  // ឥឡូវ · ធ្វើ: show the first 3 (urgent first); the rest open in place with See more (owner, 30 Nov).
  const DB_NOW_N = 3; let dbNowAll = false;
  function paintDayBoard() {
    const host = $('dayBoard'), every = (ctMineData && ctMineData.clients) || []; if (!host) return;
    if (!every.length) { host.hidden = true; return; }
    // The day's steps (owner's workflow, 30 Nov): the media buyer opens the day (① check Post clients ② yesterday's report +
    // update to Post ③ the same to Live), the PM closes it from 12:00 (⓪ review what the MB did ① ② ③ again for today).
    const tzH = (iso) => Number(new Date(iso).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: (me && me.tz) || undefined })) % 24;
    const pmMode = !(me && me.buyer) && tzH(new Date().toISOString()) >= 12;
    const cs = every.filter((c) => c.level !== 'idle'), isChecked = (c) => !!c.checked && (!pmMode || tzH(c.checked.at) >= 12);
    const toCheck = cs.filter((c) => !isChecked(c)).sort((a, b) => (b.spend || 0) - (a.spend || 0)), checked = cs.filter(isChecked);
    const LBL = { plan: 'មើលផែនការ', 'report-y': 'ផ្ញើ report', report: 'ផ្ញើ report', nogroup: 'ភ្ជាប់ group', ending: 'បន្ថែមផែនការ', missing: 'ពិនិត្យ', 'cpr-up': 'ពិនិត្យ Ad', high: 'ពិនិត្យ Ad', 'cpo-max': 'ពិនិត្យ Ad' };
    const todo = [];
    for (const c of every) for (const r of c.reasons || []) if (r.level === 'bad' || (r.level === 'warn' && !(c.level === 'warn' && c.seen))) todo.push({ c, r });
    todo.sort((a, b) => (a.r.level === 'bad' ? 0 : 1) - (b.r.level === 'bad' ? 0 : 1) || (b.c.spend || 0) - (a.c.spend || 0));
    const rep = cs.filter((c) => c.report), sent = rep.filter((c) => c.report === 'sent').length;
    const tz = (me && me.tz) || undefined, now = new Date(), hm = Number(now.toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: tz })) % 24 + Number(now.toLocaleString('en-US', { minute: 'numeric', timeZone: tz })) / 60;
    const phase = hm < 11 ? 'morning' : hm < 19 ? 'now' : 'evening';
    const ho = hoData && hoData.me && hoData.me.kind !== 'mb' && hoData.hasTeam ? hoData : null, note = ho && ho.theirs && ho.theirs.length;
    const btn = (cls, attr, t) => `<button type="button" class="sm ${cls}" ${attr}>${t}</button>`;
    host.hidden = false;
    // owner, 30 Nov: no blue band (the numbers are on the page already); "My tasks today" is not on the Dashboard (3rd look),
    // and Clients today + Handoff are not shown under the board (the Handoff opens from the evening column).
    const tm = $('tasksMine'), side = document.querySelector('#tab-dashboard .dside'); if (tm && host.contains(tm) && side) side.appendChild(tm);
    const tab = $('tab-dashboard'); if (tab) tab.classList.add('has-dboard');
    const postC = cs.filter((c) => c.type !== 'live'), liveC = cs.filter((c) => c.type === 'live');
    const yr = (xs) => { const w = xs.filter((c) => c.yReport); return [w.filter((c) => c.yReport === 'sent').length, w.length]; };
    const tr = (xs) => { const w = xs.filter((c) => c.report); return [w.filter((c) => c.report === 'sent').length, w.length]; };
    const chkN = (xs, f) => [xs.filter(f).length, xs.length];
    const steps = pmMode
      ? [['①', 'Check ភ្ញៀវប៊ូសផុស', chkN(postC, isChecked), 'ចាប់ពី 12:00'], ['②', 'Report + Update ភ្ញៀវផុស', tr(postC), 'report ថ្ងៃនេះ'], ['③', 'Report + Update ភ្ញៀវ Live', tr(liveC), 'report ថ្ងៃនេះ']]
      : [['①', 'Check ភ្ញៀវប៊ូសផុស', chkN(postC, (c) => !!c.checked), 'មុន 09:30'], ['②', 'Report + Update ភ្ញៀវផុស', yr(postC), 'ម្សិលមិញ · មុន 10:30'], ['③', 'Report + Update ភ្ញៀវ Live', yr(liveC), 'ម្សិលមិញ · មុន 11:30']];
    const done = (n) => n[1] === 0 || n[0] >= n[1], cur = steps.findIndex((x) => !done(x[2]));
    const mbChk = cs.filter((c) => c.checked && tzH(c.checked.at) < 12).length, mbRep = yr(cs), resd = every.filter((c) => c.resolved);
    const review = pmMode ? `<div class="db-review"><b>⓪ ពិនិត្យអ្វីដែល MB ធ្វើពេលព្រឹក</b><span>Checked មុន 12:00 <b>${mbChk} / ${cs.length}</b></span><span>Report ម្សិលមិញ <b>${mbRep[0]} / ${mbRep[1]}</b></span><span>ដោះស្រាយ <b>${resd.length}</b></span>${resd.length ? `<div class="db-rlist">${resd.slice(0, 4).map((c) => `<span>✓ <b>${esc(c.name)}</b> — ${esc(c.resolved.note || '')} <span class="hint">(${esc(c.resolved.by)} ${ctTime(c.resolved.at)})</span></span>`).join('')}</div>` : ''}</div>` : '';
    const strip = `<div class="db-steps-wrap"><div class="db-steps-h"><b>${pmMode ? 'រសៀល · Project Manager' : 'ព្រឹក · Media Buyer'}</b><span class="hint">${pmMode ? '13:00 – 21:00' : '08:00 – 17:00'}</span></div>${review}<div class="db-steps">${steps.map(([n, t, c, h], i) => `<div class="db-step${done(c) ? ' done' : ''}${i === cur ? ' cur' : ''}"><span class="db-sn">${done(c) ? '✓' : n}</span><div><b>${t}</b><span class="hint">${h}</span></div><span class="db-sc num">${c[1] ? `${c[0]} / ${c[1]}` : '—'}</span></div>`).join('')}</div></div>`;
    host.innerHTML = `${strip}<div class="db-cols">
<div class="db-stack"><section class="db-col${phase === 'morning' ? ' on' : ''}" aria-label="Morning: check"><div class="db-h"><h3>ព្រឹក · ពិនិត្យ</h3><span class="db-c ${toCheck.length ? '' : 'ok'}">${checked.length} / ${cs.length} រួច</span></div><p class="hint">មើល client ដែលកំពុង Boost ម្ដងមួយៗ</p>
          ${toCheck.slice(0, 5).map((c) => `<div class="db-card"><div class="db-ct"><button type="button" class="linkbtn" data-dbopen="${c.id}">${esc(c.name)}</button><span class="hint">${money(c.spend || 0)} ថ្ងៃនេះ${c.reasons && c.reasons[0] ? ' · ' + esc(c.reasons[0].text) : ''}</span></div>${btn('', `data-dbchk="${c.id}"`, '✓ Checked')}</div>`).join('')}
          ${toCheck.length > 5 ? `<button type="button" class="linkbtn db-more" data-dbgo="clients">+ ${toCheck.length - 5} ទៀត →</button>` : ''}
          ${!toCheck.length ? '<div class="db-done">✓ ពិនិត្យរួចទាំងអស់ថ្ងៃនេះ</div>' : ''}
          ${checked.length ? `<div class="hint db-list">✓ ${checked.slice(0, 6).map((c) => esc(c.name)).join(' · ')}${checked.length > 6 ? ' …' : ''}</div>` : ''}</section></div>
        <section class="db-col now${phase === 'now' ? ' on' : ''}" aria-label="Now: do"><div class="db-h"><h3>ឥឡូវ · ធ្វើ</h3><span class="db-c ${todo.length ? 'bad' : 'ok'}">${todo.length}</span></div><p class="hint">តម្រៀប urgent មុន</p>
          ${todo.slice(0, dbNowAll ? todo.length : DB_NOW_N).map(({ c, r }) => `<div class="db-card col ${r.level}"><div class="db-ct"><b>${esc(c.name)}</b>${r.level === 'bad' ? '<span class="db-tag">URGENT</span>' : ''}</div><div class="db-why">${esc(r.text)}</div>${r.level === 'bad' && c.onIt ? `<div class="db-on">${esc(c.onIt.by || '')} កំពុងមើល</div>` : ''}${btn(r.level === 'bad' ? 'danger' : 'primary', `data-dbopen="${c.id}"`, (LBL[r.kind] || 'បើក client') + ' →')}${r.level === 'bad' ? btn('ok', `data-dbres="${c.id}"`, '✓ ដោះស្រាយរួច') : ''}</div>`).join('')}
          ${todo.length > DB_NOW_N ? `<button type="button" class="db-seemore" data-dbnowall aria-expanded="${dbNowAll}">${dbNowAll ? 'បង្ហាញតិចវិញ ↑' : `See more · ${todo.length - DB_NOW_N} ទៀត ↓`}</button>` : ''}
          ${!todo.length ? '<div class="db-done">🎉 គ្មានការងារបន្ទាន់ទេ</div>' : ''}</section>
        <section class="db-col${phase === 'evening' ? ' on' : ''}" aria-label="Evening: close the day"><div class="db-h"><h3>ល្ងាច · បិទថ្ងៃ</h3><span class="hint">20:00</span></div><p class="hint">មុនចប់ថ្ងៃ ត្រូវធ្វើទាំងនេះ</p>
          <div class="db-card col"><div class="db-ct"><b>ផ្ញើ report ភ្ញៀវ</b><b class="num">${sent} / ${rep.length}</b></div><div class="db-bar sm" role="img" aria-label="${sent} of ${rep.length} reports sent"><i style="width:${rep.length ? Math.round(sent / rep.length * 100) : 0}%"></i></div>${rep.length - sent ? btn('', 'data-dbgo="reports"', 'បើក Reports →') : ''}</div>
          ${ho ? `<div class="db-card col"><div class="db-ct"><b>Note ពី Media buyer</b><span class="hint">${esc((ho.times && ho.times.remind) || '16:45')}</span></div><div class="hint">${note ? 'មានហើយ' : 'មិនទាន់មាន'}</div>${btn('', 'data-dbho', ($('hoCard') && $('hoCard').classList.contains('db-open') ? 'លាក់ Handoff' : '✍ Handoff · សរសេរ note') + '')}</div>
          <div class="db-card col"><div class="db-ct"><b>Digest ទៅក្រុម</b><span class="hint">${esc((ho.times && ho.times.digest) || '20:45')}</span></div><div class="hint">${ho.telegram && ho.telegram.on ? 'ផ្ញើដោយខ្លួនឯង' : 'Telegram បិទ'}</div></div>` : ''}</section>
      </div>`;
    host.querySelectorAll('[data-dbho]').forEach((b) => b.onclick = () => { const hc = $('hoCard'); if (!hc) return; const on = !hc.classList.contains('db-open'); hc.classList.toggle('db-open', on); b.textContent = on ? 'លាក់ Handoff' : '✍ Handoff · សរសេរ note'; if (on) hc.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    const open = (id) => { location.hash = 'clients'; showTab('clients'); setTimeout(() => { try { selectClient(Number(id)); } catch (_) {} }, 400); };
    host.querySelectorAll('[data-dbopen]').forEach((b) => b.onclick = () => open(b.dataset.dbopen));
    host.querySelectorAll('[data-dbres]').forEach((b) => b.onclick = () => { const c = every.find((x) => x.id === Number(b.dataset.dbres)); if (c) resolveClient(c.id, c.name); });
    const sm = host.querySelector('[data-dbnowall]'); if (sm) sm.onclick = () => { dbNowAll = !dbNowAll; paintDayBoard(); if (!dbNowAll) host.querySelector('.db-col.now').scrollIntoView({ block: 'nearest' }); };
    host.querySelectorAll('[data-dbgo]').forEach((b) => b.onclick = () => { location.hash = b.dataset.dbgo; showTab(b.dataset.dbgo); });
    host.querySelectorAll('[data-dbchk]').forEach((b) => b.onclick = async () => { b.disabled = true; try { const r = await api(`/clients/${b.dataset.dbchk}/checked`, { method: 'POST', body: { on: true } }); const c = every.find((x) => x.id === Number(b.dataset.dbchk)); if (c) { c.checked = r.checked; c.seen = c.level === 'warn' && !!r.checked; } paintCtMine(); } catch (e) { toast(e.message); b.disabled = false; } });
  }
  function paintCtMine() {
    try { paintDayBoard(); } catch (e) { console.error('day board', e); }
    const host = $('ctMine'), every = (ctMineData && ctMineData.clients) || []; if (!every.length) { host.hidden = true; host.innerHTML = ''; return; }
    const cs = every.filter((c) => c.level !== 'idle'), idle = every.filter((c) => c.level === 'idle');
    const n = ctCount(cs), need = cs.filter((c) => c.level !== 'ok' && !ctSeen(c)), unchecked = cs.filter((c) => !c.checked).length, show = (ctMineAll ? cs : need).slice().sort((a, b) => (a.level === 'warn' && b.level === 'warn' ? ctSeen(a) - ctSeen(b) : 0));
    if (ctMineTab === 'idle' && !idle.length) ctMineTab = 'on';
    dashPlace();
    const fol = idle.filter((c) => c.follow).length, sortedIdle = idle.slice().sort((a, b) => (!!b.follow - !!a.follow) || String(b.lastBoost).localeCompare(String(a.lastBoost)));
    host.hidden = false;
    host.innerHTML = `<section class="panel ct-card ct-mine" aria-label="Clients today"><div class="ct-h"><h2>Clients today</h2><span class="spacer"></span>${cs.length ? ctPill(n) : ''}</div>
      <div class="seg ct-tabs" role="tablist" aria-label="Which clients"><button type="button" role="tab" data-cttab="on" aria-selected="${ctMineTab === 'on'}">Boosting now · ${cs.length}</button><button type="button" role="tab" data-cttab="idle" aria-selected="${ctMineTab === 'idle'}"${idle.length ? '' : ' disabled'}>Not boosting · ${idle.length}</button></div>
      ${ctMineTab === 'on'
        ? `<div class="ct-sub"><span class="hint">${n.bad} urgent · ${n.warn} to watch${n.seen ? ` · ${n.seen} checked ✓` : ''} · ${n.ok} fine · ${unchecked ? `${unchecked} not checked yet` : 'all checked today'}</span>${cs.length ? `<button type="button" class="linkbtn" id="ctMineTog">${ctMineAll ? 'Only what needs attention' : `Show all ${cs.length}`}</button>` : ''}</div>
           ${cs.length ? ctMix(n) : ''}<div class="ct-list">${show.length ? show.map((c) => ctRow(c, true)).join('') : `<div class="ct-none hint">${cs.length ? 'Nothing needs attention right now.' : 'No client is boosting right now.'}</div>`}</div>`
        : `<div class="ct-sub"><span class="hint">${fol ? `${fol} to follow up` : 'nothing to follow up'} · never urgent, no alerts</span></div><div class="ct-list ct-idle-list">${sortedIdle.map((c) => ctIdleRow(c, true, ctMineData.today)).join('')}</div>`}</section>`;
    if ($('ctMineTog')) $('ctMineTog').onclick = () => { ctMineAll = !ctMineAll; paintCtMine(); };
    host.querySelectorAll('[data-cttab]').forEach((b) => b.onclick = () => { ctMineTab = b.dataset.cttab; paintCtMine(); });
    const post = async (id, what, on) => { try { const r = await api(`/clients/${id}/${what}`, { method: 'POST', body: { on } }); const c = every.find((x) => x.id === Number(id)); if (c) { c.checked = r.checked; c.onIt = r.onIt; c.seen = c.level === 'warn' && !!r.checked; } paintCtMine(); } catch (e) { toast(e.message); } };
    host.querySelectorAll('[data-ctchk]').forEach((b) => b.onclick = () => post(b.dataset.ctchk, 'checked', b.getAttribute('aria-pressed') !== 'true'));
    host.querySelectorAll('[data-cton]').forEach((b) => b.onclick = () => post(b.dataset.cton, 'on-it', b.getAttribute('aria-pressed') !== 'true'));
    host.querySelectorAll('[data-ctopen]').forEach((b) => b.onclick = () => { location.hash = 'clients'; showTab('clients'); setTimeout(() => { try { selectClient(Number(b.dataset.ctopen)); } catch (_) {} }, 400); });
  }
  // Leaders: every team's clients by status, at the top of the Main Dashboard.
  let ctAll = {}, ctBoardData = null, ctTeamOpen = '', ctTeamF = 'all', ctTeamSort = 'need';
  // the Admin redesign's two extra numbers: open help requests (ស្ថានភាពភ្ញៀវ PM) and broken connections (Health)
  const v2Extra = { loaded: false, help: null, plug: null };
  async function loadV2Extra() {
    v2Extra.loaded = true;
    const [pc, h] = await Promise.all([api('/admin/pm-clients').catch(() => null), api('/admin/health').catch(() => null)]);
    if (pc && pc.rows) v2Extra.help = pc.rows.filter((r) => r.note && /ជួយ/.test(r.note.help || '') && !r.note.ack).length;
    if (h && h.items) { const n = (re) => h.items.reduce((t, i) => { const m = re.exec(i.title || ''); return t + (m ? Number(m[1]) : 0); }, 0); v2Extra.plug = { pages: n(/^(\d+) connected Pages? ha/), accounts: n(/: (\d+) ad account\(s\) Boost Desk can't read/) }; }
    if (ctBoardData) paintCtBoard();
  }
  async function loadCtBoard() {
    const host = $('ctBoard'); if (!host || !me || !me.canAdmin || me.buyer) { if (host) host.hidden = true; return; }
    if (!ctBoardData) { host.hidden = false; host.innerHTML = '<div class="panel"><div class="sk"></div><div class="sk"></div></div>'; }
    try { ctBoardData = await api('/admin/clients-today'); } catch (e) { host.innerHTML = `<div class="panel"><div class="muted">${esc(e.message)}</div></div>`; return; }
    paintCtBoard();
  }
  function paintCtBoard() {
    const host = $('ctBoard'), d = ctBoardData; if (!d || !d.teams.length) { host.hidden = true; return; }
    host.hidden = false;
    const byTeam = {}; for (const t of d.teams) { const g = byTeam[t.team] || (byTeam[t.team] = { name: t.team, accounts: [], mbs: [], clients: [], idle: [] }); g.accounts.push(t.account); g.mbs.push(...t.mbs); g.clients.push(...t.clients.filter((c) => c.level !== 'idle')); g.idle.push(...t.clients.filter((c) => c.level === 'idle')); }
    const rank = { bad: 0, warn: 1, ok: 2 }, teams = Object.values(byTeam).map((g) => ({ ...g, n: ctCount(g.clients), clients: g.clients.sort((a, b) => rank[a.level] - rank[b.level] || a.name.localeCompare(b.name)) })).sort((a, b) => b.n.bad - a.n.bad || b.n.warn - a.n.warn || a.name.localeCompare(b.name));
    const all = teams.flatMap((g) => g.clients), N = ctCount(all), checked = all.filter((c) => c.checked).length, spend = all.reduce((t, c) => t + c.spend, 0), withSpend = all.filter((c) => c.spend > 0).length, free = all.filter((c) => c.level === 'bad' && !c.onIt).length, repAll = all.filter((c) => c.report).length, repSent = all.filter((c) => c.report === 'sent').length, idleAll = teams.reduce((t, g) => t + g.idle.length, 0);
    const stat = (lab, big, sub, cls) => `<div class="lb-stat"><span class="lb-lab">${lab}</span><b class="${cls || ''}">${big}</b><span class="hint">${sub}</span></div>`;
    // Team cards (20 Nov 2026, owner's design): one short card per team — who, how many are boosting, spend, checked, the
    // status mix — and a tap opens that team's clients under the cards, with a filter by status.
    const order = ctTeamSort === 'spend' ? teams.slice().sort((x, y) => y.clients.reduce((t, c) => t + c.spend, 0) - x.clients.reduce((t, c) => t + c.spend, 0)) : teams;
    const card = (g) => { const on = ctTeamOpen === g.name, sp = g.clients.reduce((t, c) => t + c.spend, 0), chk = g.clients.filter((c) => c.checked).length, fol = g.idle.filter((c) => c.follow).length, rA = g.clients.filter((c) => c.report).length, rS = g.clients.filter((c) => c.report === 'sent').length;
      return `<button type="button" class="panel tc-card${on ? ' on' : ''}" data-tcopen="${esc(g.name)}" aria-pressed="${on}"><span class="tc-h"><span class="avatar lb-tav">${initials(g.name)}</span><span class="tc-n"><b>${esc(g.name)}</b><span class="hint">${esc(g.accounts.join(' + '))}${g.mbs.length ? ' · MB ' + esc(g.mbs.join(', ')) : ''}</span></span>${ctPill(g.n)}</span>
        <span class="tc-stats"><span><b>${g.clients.length}</b><span class="hint">boosting now</span></span><span><b>${money(sp)}</b><span class="hint">spend today</span></span><span><b>${chk} of ${g.clients.length}</b><span class="hint">checked today</span></span><span><b>${rS} of ${rA}</b><span class="hint">reports sent</span></span></span>
        ${ctMix(g.n)}<span class="tc-leg"><span><i class="bad"></i>${g.n.bad} urgent</span><span><i class="mid"></i>${g.n.warn} watch</span><span><i class="seen"></i>${g.n.seen} checked</span><span><i class="ok"></i>${g.n.ok} fine</span></span>
        <span class="tc-foot"><span>Not boosting · ${g.idle.length}${fol ? ` · ${fol} to follow up` : ''}</span><b>${on ? 'Opened' : 'Open team'}</b></span></button>`; };
    const detail = () => { const g = teams.find((x) => x.name === ctTeamOpen); if (!g) return '';
      const sp = g.clients.reduce((t, c) => t + c.spend, 0), chk = g.clients.filter((c) => c.checked).length, rep = g.clients.filter((c) => c.report === 'due').length;
      const kinds = [['all', `All · ${g.clients.length}`], ['bad', `Urgent · ${g.n.bad}`], ['warn', `Watch · ${g.n.warn}`], ['seen', `Checked · ${g.n.seen}`], ['ok', `Fine · ${g.n.ok}`], ['idle', `Not boosting · ${g.idle.length}`]];
      const kindOf = (c) => (ctSeen(c) ? 'seen' : c.level), list = ctTeamF === 'idle' ? [] : g.clients.filter((c) => ctTeamF === 'all' || kindOf(c) === ctTeamF).sort((x, y) => ({ bad: 0, warn: 1, seen: 2, ok: 3 }[kindOf(x)] - { bad: 0, warn: 1, seen: 2, ok: 3 }[kindOf(y)]) || y.spend - x.spend);
      const idle = g.idle.slice().sort((x, y) => (!!y.follow - !!x.follow) || String(y.lastBoost).localeCompare(String(x.lastBoost)));
      const tile = (lab, big) => `<div><span class="lb-lab">${lab}</span><b>${big}</b></div>`;
      return `<section class="panel tc-detail" id="tcDetail" aria-label="Team clients"><div class="tc-dh"><span class="avatar lb-tav">${initials(g.name)}</span><span class="tc-n"><h3>${esc(g.name)}</h3><span class="hint">${esc(g.accounts.join(' + '))}${g.mbs.length ? ' · MB ' + esc(g.mbs.join(', ')) : ''}</span></span><button type="button" class="sm" id="tcClose">Close</button></div>
        <div class="tc-tiles">${tile('Spend today', money(sp))}${tile('Boosting now', g.clients.length)}${tile('Checked today', `${chk} of ${g.clients.length}`)}${tile('Reports to send', rep)}${tile('Not boosting', g.idle.length)}</div>
        <div class="tc-chips" role="group" aria-label="Which clients">${kinds.map(([k, t]) => `<button type="button" data-tcf="${k}" aria-pressed="${ctTeamF === k}">${t}</button>`).join('')}</div>
        <div class="tc-rows">${ctTeamF === 'idle' ? (idle.length ? idle.map((c) => ctIdleRow(c, false, d.today)).join('') : '<div class="ct-none hint">Every client of this team is boosting.</div>') : list.length ? list.map((c) => ctRow(c, false)).join('') : '<div class="ct-none hint">No client with this status in this team.</div>'}</div></section>`; };
    // Owner, 4 Dec 2026: the "Clients today" summary strip and the empty "tap a team card" box are gone; the numbers
    // row on top of the page and the team cards say the same.
    if (document.documentElement.classList.contains('admin-v2')) { // the Admin redesign (owner, 14 Dec 2026): what to do now, today's numbers, then one table of teams
      if (!v2Extra.loaded) loadV2Extra();
      { const hi = $('mHint'); if (hi) hi.textContent = 'អ្វីដែលត្រូវធ្វើឥឡូវ · លេខថ្ងៃនេះ · លុយខែនេះ'; }
      const ic = (d) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
      const I = { alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>', help: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><path d="m4.9 4.9 4.3 4.3M14.8 14.8l4.3 4.3M14.8 9.2l4.3-4.3M4.9 19.1l4.3-4.3"/>', send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>', plug: '<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4"/>', trend: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>', eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', dollar: '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>', rep: '<path d="M21 4 3 11l6 2 2 6 3-4 5 3Z"/><path d="m9 13 6-5"/>' };
      const yDue = all.filter((c) => c.yReport === 'due').length, yAll = all.filter((c) => c.yReport).length;
      const rS = all.filter((c) => c.report === 'sent').length, rA = all.filter((c) => c.report).length;
      const badBy = teams.filter((g) => g.n.bad).map((g) => `${esc(g.accounts[0] || g.name)} ${g.n.bad}`).join(' · ');
      const act = (k, tone, icon, lab, num, sub, cta) => `<button type="button" class="v2-act v2-${tone}" data-v2go="${k}"><span class="v2-ah"><span class="v2-tile">${ic(I[icon])}</span><span>${lab}</span></span><span class="v2-num"><b class="num">${num}</b><span class="hint">${sub}</span></span><span class="v2-cta">${cta} →</span></button>`;
      const kpi = (tone, icon, lab, big, sub) => `<div class="v2-kpi"><span class="v2-tile v2-${tone}">${ic(I[icon])}</span><span><span class="hint">${lab}</span><b class="num">${big}</b><span class="hint">${sub}</span></span></div>`;
      const help = v2Extra.help, plug = v2Extra.plug;
      host.innerHTML = `<section class="v2-sec" aria-label="ត្រូវធ្វើឥឡូវ"><h2 class="v2-h">ត្រូវធ្វើឥឡូវ</h2><div class="v2-acts">
          ${act('bad', 'red', 'alert', 'ត្រូវជួយភ្លាម', N.bad, badBy || 'គ្មាន', 'មើលភ្ញៀវ')}
          ${act('help', 'violet', 'help', 'សំណើជំនួយ', help == null ? '…' : help, 'ពី PM / MB · មិនទាន់មានអ្នកទទួល', 'ខ្ញុំនឹងជួយ')}
          ${act('rep', 'blue', 'send', 'Report ម្សិលមិញ មិនទាន់ផ្ញើ', yDue, `ផ្ញើ ${yAll - yDue} / ${yAll}`, 'មើលតាមក្រុម')}
          ${act('plug', 'amber', 'plug', 'ការតភ្ជាប់ដាច់', plug == null ? '…' : plug.pages + plug.accounts, plug == null ? '' : `ផេក ${plug.pages} · គណនី Ad ${plug.accounts}`, 'មើល Health')}
        </div></section>
        <div class="v2-kpis">${kpi('blue', 'trend', 'ភ្ញៀវកំពុង Boost', all.length, `${teams.filter((g) => g.clients.length).length} ក្រុមសកម្ម`)}${kpi('slate', 'eye', 'បានពិនិត្យថ្ងៃនេះ', `${checked} <small>/ ${all.length}</small>`, `${all.length ? Math.round(checked / all.length * 100) : 0}% · គោលដៅ មុន 09:30`)}${kpi('green', 'dollar', 'ចំណាយថ្ងៃនេះ', money(spend), `${withSpend} ភ្ញៀវមានចំណាយ`)}${kpi('violet', 'rep', 'Report ថ្ងៃនេះ', `${rS} <small>/ ${rA}</small>`, 'MB ផ្ញើមុន 10:30')}</div>${detail()}`; // owner, 16 Dec 2026: «ក្រុម · ក្រុមមានបញ្ហានៅខាងលើ — removed this table»
      host.querySelectorAll('[data-v2go]').forEach((b) => b.onclick = () => {
        const k = b.dataset.v2go;
        if (k === 'bad') { const g = teams.find((x) => x.n.bad); if (g) { ctTeamOpen = g.name; ctTeamF = 'bad'; paintCtBoard(); const el = $('tcDetail'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }
        else if (k === 'help') { location.hash = 'pmclients'; showTab('pmclients'); }
        else if (k === 'rep') { location.hash = 'allrep'; showTab('allrep'); }
        else if (k === 'plug') { location.hash = 'admin'; showTab('admin'); }
      });
    } else
    host.innerHTML = `<div class="tc-top"><h3>Teams · ${teams.length}</h3><span class="hint">tap a team to open its clients</span><span class="spacer"></span><div class="tc-chips" role="group" aria-label="Order of teams"><button type="button" data-tcsort="need" aria-pressed="${ctTeamSort !== 'spend'}">Needs attention first</button><button type="button" data-tcsort="spend" aria-pressed="${ctTeamSort === 'spend'}">Most spend</button></div></div>
      <section class="tc-grid">${order.map(card).join('')}</section>${detail()}`;
    host.querySelectorAll('[data-tcopen]').forEach((b) => b.onclick = () => { const was = ctTeamOpen === b.dataset.tcopen; ctTeamOpen = was ? '' : b.dataset.tcopen; ctTeamF = 'all'; paintCtBoard(); if (!was) { const el = $('tcDetail'); if (el) el.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); } });
    host.querySelectorAll('[data-tcf]').forEach((b) => b.onclick = () => { ctTeamF = b.dataset.tcf; paintCtBoard(); });
    host.querySelectorAll('[data-tcsort]').forEach((b) => b.onclick = () => { ctTeamSort = b.dataset.tcsort; paintCtBoard(); });
    if ($('tcClose')) $('tcClose').onclick = () => { ctTeamOpen = ''; paintCtBoard(); };
    host.querySelectorAll('[data-ctall]').forEach((b) => b.onclick = () => { ctAll[b.dataset.ctall] = !ctAll[b.dataset.ctall]; paintCtBoard(); });
    host.querySelectorAll('[data-ctidle]').forEach((x) => x.addEventListener('toggle', () => { ctIdleOpen[x.dataset.ctidle] = x.open; }));
  }
  // ---- Leader board: every team side by side (today), and every person KPI by KPI (this month) ----
  let mtView = null, mtMonthData = null;
  let mtClock = { hour: null, shift: {} };
  // Before a person's working day starts (media buyers 8:00, PMs 13:00) and for the two hours after it, an untouched
  // menu is "Not started", not "Behind".
  const lbFresh = (p) => { const st = mtClock.shift[p.kind === 'Media buyer' ? 'mb' : 'pm']; return mtClock.hour != null && st != null && p.done === 0 && !p.planAt && !p.resultAt && mtClock.hour < st + 2; };
  const lbTime = (at) => { try { return new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Phnom_Penh' }).replace(' ', '').toLowerCase(); } catch (_) { return ''; } };
  const lbCls = (p) => (p == null ? 'none' : p >= 85 ? 'ok' : p >= 50 ? 'mid' : 'bad');
  const lbStatus = (p) => (p == null ? '<span class="pill">No menu</span>' : p >= 85 ? '<span class="pill ok">On track</span>' : p >= 50 ? '<span class="pill warn">On the way</span>' : '<span class="pill bad">Behind</span>');
  const lbBar = (done, total, pct) => (total ? `<span class="lb-prog"><span class="lb-bar"><i class="${lbCls(pct)}" style="width:${Math.max(pct, 2)}%"></i></span><span class="num">${done} / ${total}</span></span>` : '<span class="hint">no menu</span>');
  const lbAv = (p) => (p.kind === 'Media buyer' && p.photo && p.id.startsWith('mb:') ? `<span class="avatar"><img src="/mb-pic/${esc(p.id.slice(3))}" alt="" loading="lazy"></span>` : `<span class="avatar">${initials(p.name)}</span>`);
  function renderMtBoard() {
    const host = $('mtBoard'); if (!host) return false;
    if (!mtAdminPick()) { host.hidden = true; document.body.classList.remove('mt-over'); return false; }
    if (!mtView) { try { mtView = localStorage.getItem('bd-mtview') || 'today'; } catch (_) { mtView = 'today'; } if (!['today', 'month', 'person'].includes(mtView)) mtView = 'today'; }
    const over = mtView !== 'person'; host.hidden = false; document.body.classList.toggle('mt-over', over);
    const seg = `<div class="lb-seg" role="group" aria-label="View">${[['today', 'Teams today'], ['month', 'This month'], ['person', mtAs ? esc(mtAs.name) : 'My own tasks']].map(([k, t]) => `<button type="button" data-lbv="${k}" aria-pressed="${mtView === k}">${t}</button>`).join('')}</div>`;
    const wire = () => {
      host.querySelectorAll('[data-lbv]').forEach((b) => b.onclick = () => { mtView = b.dataset.lbv; try { localStorage.setItem('bd-mtview', mtView); } catch (_) {} if (mtView === 'today') mtPeople = null; if (mtView === 'month') mtMonthData = null; loadMyTaskPage(); });
      host.querySelectorAll('[data-lbp]').forEach((b) => b.onclick = () => { const p = (mtPeople || []).find((x) => x.id === b.dataset.lbp); if (!p) return; mtView = 'person'; mtAs = p.id === me.id ? null : { id: p.id, name: p.name, buyer: p.kind === 'Media buyer', pm: p.pm || null, team: p.team || '' }; mtClients = null; mtDay = null; if (mtAs && mtAs.team) mtShut[mtAs.team] = false; renderMtPeople(); loadMyTaskPage(); window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); });
      const na = $('lbNudgeAll'); if (na) na.onclick = async () => {
        na.disabled = true;
        try {
          const d = await api('/nudge/no-plan?dry=1', { method: 'POST', body: {} });
          if (!d.due.length) { toast(d.early ? `Nobody to remind yet — ${d.early} ${d.early === 1 ? 'person has' : 'people have'} not started their working day.` : 'Everyone has sent a plan.'); na.disabled = false; return; }
          if (!confirm(`Send a Telegram reminder to ${d.due.length} ${d.due.length === 1 ? 'person' : 'people'}?\n\n${d.due.join(', ')}`)) { na.disabled = false; return; }
          const r = await api('/nudge/no-plan', { method: 'POST', body: {} });
          const bits = [`Sent to ${r.sent.length}`]; if (r.noTelegram.length) bits.push(`no Telegram: ${r.noTelegram.join(', ')}`); if (r.waiting.length) bits.push(`reminded a moment ago: ${r.waiting.join(', ')}`); if (r.failed.length) bits.push(`failed: ${r.failed.join(', ')}`);
          if (r.sent.length) successBadge(bits.join(' · ')); else toast(bits.join(' · '));
        } catch (e) { toast(e.message); }
        na.disabled = false;
      };
      host.querySelectorAll('[data-lbremind]').forEach((b) => b.onclick = async () => {
        const ids = b.dataset.lbremind.split(',').filter(Boolean); b.disabled = true; const ok = [], bad = [];
        for (const id of ids) { try { const r = await api('/nudge', { method: 'POST', body: { person: id } }); ok.push(r.name); } catch (e) { bad.push(e.message); } }
        if (ok.length) successBadge(`Reminder sent to ${ok.join(', ')}`); if (bad.length) toast(bad.join(' '));
        b.disabled = false;
      });
      host.querySelectorAll('[data-lbteam]').forEach((b) => b.onclick = () => { lbShut[b.dataset.lbteam] = b.getAttribute('aria-expanded') === 'true'; renderMtBoard(); });
    };
    if (mtView === 'person') { host.innerHTML = `<div class="lb-head">${seg}</div>`; wire(); return false; }
    if (mtView === 'today') { host.innerHTML = `<div class="lb-head">${seg}<span class="spacer"></span>${lbRemindBtn()}</div>` + lbToday(); wire(); return true; }
    if (!mtMonthData) {
      host.innerHTML = `<div class="lb-head">${seg}</div><div class="panel"><div class="sk"></div><div class="sk"></div><div class="sk"></div></div>`; wire();
      api('/admin/people-month').then((r) => { mtMonthData = r; if (mtView === 'month' && !$('tab-mytasks').hidden) renderMtBoard(); }).catch((e) => { host.querySelector('.panel').innerHTML = `<div class="muted">${esc(e.message)}</div>`; });
      return true;
    }
    host.innerHTML = `<div class="lb-head">${seg}</div>` + lbMonth(mtMonthData); wire(); return true;
  }
  const lbShut = {};
  const lbRole = (p) => (p.kind === 'Media buyer' ? 'mb' : 'pm');
  const lbClock = (h) => `${h % 12 || 12}:00 ${h < 12 ? 'am' : 'pm'}`;
  const lbOnShift = (p) => mtClock.hour == null || mtClock.shift[lbRole(p)] == null || mtClock.hour >= mtClock.shift[lbRole(p)]; // their working day has started
  const lbBell = '<svg class="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
  function lbModel() {
    const all = (mtPeople || []).filter((p) => p.role === 'Project Manager' || p.kind === 'Media buyer'), names = [...(mtTeams || [])]; for (const p of all) if (p.team && !names.includes(p.team)) names.push(p.team);
    const sum = (ms) => { const done = ms.reduce((t, p) => t + p.done, 0), total = ms.reduce((t, p) => t + p.done + p.open, 0); return { done, total, pct: total ? Math.round(done / total * 100) : null }; };
    const fresh = (ms) => { const w = ms.filter((p) => p.done + p.open > 0); return w.length > 0 && w.every(lbFresh); };
    const groups = names.map((n) => { const ms = all.filter((p) => p.team === n); return { name: n, ms: [...ms.filter((p) => p.kind !== 'Media buyer'), ...ms.filter((p) => p.kind === 'Media buyer')], ...sum(ms) }; }).filter((g) => g.ms.length);
    const loose = all.filter((p) => !p.team); if (loose.length) groups.push({ name: 'No team yet', loose: true, ms: loose, ...sum(loose) });
    for (const g of groups) g.fresh = fresh(g.ms);
    groups.sort((a, b) => (a.pct == null) - (b.pct == null) || a.fresh - b.fresh || a.pct - b.pct || a.name.localeCompare(b.name));
    const withMenu = all.filter((p) => p.done + p.open > 0), noPlan = withMenu.filter((p) => !p.planAt && !p.resultAt);
    return { all, groups, T: sum(all), withMenu, noPlan, due: noPlan.filter(lbOnShift), before: withMenu.length > 0 && withMenu.every(lbFresh) };
  }
  function lbRemindBtn() {
    const m = lbModel(); if (!m.noPlan.length) return '';
    if (m.due.length) return `<button type="button" class="primary lb-remind" id="lbNudgeAll">${lbBell}Remind ${m.due.length} without a plan</button>`;
    const first = Math.min(...m.noPlan.map((p) => mtClock.shift[lbRole(p)]).filter((x) => x != null));
    return `<button type="button" class="lb-remind" id="lbNudgeAll" disabled title="Nobody's working day has started yet">${lbBell}Remind · from ${Number.isFinite(first) ? lbClock(first) : 'the start of the day'}</button>`;
  }
  function lbToday() {
    const m = lbModel(), { all, groups, T, withMenu } = m;
    if (!all.length) return '<div class="panel"><div class="hl-empty">No teams yet. Make them in Admin › Teams.</div></div>';
    const plans = withMenu.length - m.noPlan.length, results = withMenu.filter((p) => p.resultAt).length, nTeams = groups.filter((g) => !g.loose).length;
    const started = groups.filter((g) => g.pct != null && !g.loose && !g.fresh), behind = started.filter((g) => g.pct < 50);
    const top = [...started].sort((a, b) => b.pct - a.pct)[0], lead = top && top.pct >= 50 && (started.length === 1 || started.some((g) => g.pct < top.pct)) ? top : null;
    const kv = all.map((p) => p.kpi).filter((x) => x != null), kpiAll = kv.length ? Math.round(kv.reduce((a, b) => a + b, 0) / kv.length) : null;
    const stat = (lab, big, sub, cls) => `<div class="lb-stat"><span class="lb-lab">${lab}</span><b class="${cls || ''}">${big}</b><span class="hint">${sub}</span></div>`;
    const ring = (pct) => `<svg class="lb-ring" role="img" aria-label="${pct}% of tasks done" viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="none" stroke="var(--bg-2)" stroke-width="8"/><circle cx="32" cy="32" r="26" fill="none" stroke="var(--brand)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(pct / 100 * 163.36).toFixed(1)} 163.36" transform="rotate(-90 32 32)"/><text x="32" y="37" text-anchor="middle" font-size="15" font-weight="700" fill="currentColor">${pct}%</text></svg>`;
    const y = mtClock.yesterday, shifts = mtClock.shift || {};
    const summary = m.before
      ? `<div class="lb-stat lb-stat-wide"><span class="lb-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span><div><b class="lb-msg">The working day has not started</b><span class="hint">Media buyers start at ${lbClock(shifts.mb != null ? shifts.mb : 8)}, Project Managers at ${lbClock(shifts.pm != null ? shifts.pm : 13)}. Numbers fill in as people send their plan and tick tasks.</span></div></div>
        ${stat('Planned today', `${T.total} task${T.total === 1 ? '' : 's'}`, `${withMenu.length} ${withMenu.length === 1 ? 'person' : 'people'} · ${nTeams} team${nTeams === 1 ? '' : 's'}`)}
        ${y && y.total ? stat('Yesterday', Math.round(y.done / y.total * 100) + '%', `${y.done} of ${y.total} done`) : ''}
        ${kpiAll != null ? stat('KPI this month', kpiAll + '%', 'average of everyone') : ''}`
      : `<div class="lb-stat lb-stat-ring">${ring(T.pct || 0)}<div><span class="lb-lab">Tasks done</span><b>${T.done} of ${T.total}</b><span class="hint">across ${nTeams} team${nTeams === 1 ? '' : 's'}</span></div></div>
        ${stat('Plans sent', `${plans} of ${withMenu.length}`, m.noPlan.length ? `${m.noPlan.length} ${m.noPlan.length === 1 ? 'person has' : 'people have'} no plan` : 'everyone sent a plan')}
        ${stat('Results sent', `${results} of ${withMenu.length}`, results === withMenu.length && withMenu.length ? 'everyone is finished' : 'sent when the day is done')}
        ${stat('Needs you', behind.length ? `${behind.length} team${behind.length === 1 ? '' : 's'}` : 'Nobody', behind.length ? esc(behind.slice(0, 3).map((g) => g.name).join(' · ')) + (behind.length > 3 ? ' …' : '') : 'no team is behind', behind.length ? 'is-danger' : '')}
        ${lead ? stat('Leading', esc(lead.name), `${lead.done} of ${lead.total} done`, lead.pct >= 85 ? 'is-ok' : '') : ''}`;
    const chip = (p) => { const total = p.done + p.open;
      if (p.resultAt) return `<span class="pill ok">Result ${lbTime(p.resultAt)}</span>`;
      if (p.planAt) return `<span class="pill">Plan ${lbTime(p.planAt)}</span>`;
      if (!total) return '<span class="pill">No menu</span>';
      if (!lbOnShift(p)) return `<span class="pill brand">Starts ${lbClock(mtClock.shift[lbRole(p)])}</span>`;
      return lbFresh(p) ? '<span class="pill warn">No plan yet</span>' : '<span class="pill bad">No plan</span>'; };
    const person = (p) => { const total = p.done + p.open, calm = lbFresh(p);
      return `<button type="button" class="lbp" data-lbp="${esc(p.id)}">${lbAv(p)}<span class="lbp-n"><b>${esc(p.name)}</b><span class="hint">${p.kind === 'Media buyer' ? 'Media buyer' : 'Project Manager'}${p.kpi != null ? ` · KPI ${p.kpi}%` : ''}</span></span>${chip(p)}<span class="lbp-v"><span class="num">${total ? `${p.done} / ${total}` : '–'}</span><span class="lb-mini"><i class="${calm ? '' : lbCls(p.pct)}" style="width:${total && !calm ? Math.max(p.pct, 3) : 0}%"></i></span></span></button>`; };
    const card = (g) => { const pms = g.ms.filter((p) => p.kind !== 'Media buyer'), lead2 = mtLead(g.ms), kp = pms.map((p) => p.kpi).filter((x) => x != null), k = kp.length ? Math.round(kp.reduce((a, b) => a + b, 0) / kp.length) : null;
      const hasMb = g.ms.some((p) => p.kind === 'Media buyer'), dueHere = g.ms.filter((p) => m.due.includes(p));
      const status = g.pct == null ? '<span class="pill">No menu</span>' : g.fresh ? '<span class="pill">Not started</span>' : g.pct >= 85 ? '<span class="pill ok"><i></i>On track</span>' : g.pct >= 50 ? '<span class="pill warn"><i></i>On the way</span>' : '<span class="pill bad"><i></i>Behind</span>';
      return `<article class="panel lb-team"><div class="lb-th"><span class="avatar lb-tav">${initials(g.name)}</span><span class="lb-tn"><b>${esc(g.name)}</b><span class="hint">${g.loose ? '' : lead2 ? 'PM ' + esc(lead2.name) + ' · ' : 'no Project Manager yet · '}${g.ms.length} ${g.ms.length === 1 ? 'person' : 'people'}</span></span>${status}</div>
        <div class="lb-tbar"><span class="lb-bar"><i class="${g.fresh ? '' : lbCls(g.pct)}" style="width:${g.total && !g.fresh ? Math.max(g.pct, 2) : 0}%"></i></span><span class="num">${g.total ? `${g.done} / ${g.total}` : '–'}</span></div>
        ${g.ms.map(person).join('')}${g.loose ? '' : !pms.length ? '<div class="lb-none hint">No Project Manager in this team yet.</div>' : !hasMb ? '<div class="lb-none hint">No media buyer in this team yet.</div>' : ''}
        <div class="lb-tf"><span>KPI this month</span><b class="${k == null ? '' : k >= 60 ? 'is-ok' : k >= 45 ? 'is-warn' : 'is-danger'}">${k == null ? '–' : k + '%'}</b><span class="spacer"></span>${dueHere.length ? `<button type="button" class="linkbtn" data-lbremind="${esc(dueHere.map((p) => p.id).join(','))}">Remind</button>` : ''}</div></article>`; };
    return `<section class="panel lb-sum" aria-label="Today in numbers">${summary}</section>
      <div class="lb-ch2"><h2>Teams</h2><span class="hint">${m.before ? 'nothing is behind yet' : 'the ones that need you come first'} · tap a person to open their day</span><span class="spacer"></span>${m.before ? '' : '<span class="pill bad"><i></i>Behind · under 50%</span><span class="pill warn"><i></i>On the way · 50–84%</span><span class="pill ok"><i></i>On track · 85%+</span>'}</div>
      <section class="lb-grid">${groups.map(card).join('')}</section>`;
  }
  function lbMonth(d) {
    const pms = d.people.filter((p) => p.kind !== 'Media buyer'), mbs = d.people.filter((p) => p.kind === 'Media buyer');
    // counted targets grow through the month, so they are judged against the month's pace; "%" targets are rates, judged as they are
    const cls = (k) => (k.unit === '%' ? (k.score >= 85 ? 'ok' : k.score >= 60 ? 'mid' : 'bad') : (k.score >= d.pace ? 'ok' : k.score >= d.pace - 15 ? 'mid' : 'bad'));
    const avgCls = (v) => (v == null ? '' : v >= d.pace ? 'is-ok' : v >= d.pace - 15 ? 'is-warn' : 'is-danger');
    const nm = (x) => String(x || '').trim().toLowerCase(), cols = [];
    for (const p of pms) for (const k of p.kpis) { const c = cols.find((x) => x.key === nm(k.name)); if (c) c.n++; else cols.push({ key: nm(k.name), name: k.name, n: 1 }); }
    cols.sort((a, b) => b.n - a.n); const show = cols.slice(0, 8);
    const who = (p) => `<button type="button" class="lb-who" data-lbp="${esc(p.id)}">${lbAv(p)}<span class="lb-n2"><span>${esc(p.name)}</span><small class="hint">${esc(p.team || 'no team yet')}</small></span></button>`;
    const sorted = (list) => [...list].sort((a, b) => (b.avg == null ? -1 : b.avg) - (a.avg == null ? -1 : a.avg) || a.name.localeCompare(b.name));
    const pmRow = (p) => `<tr><td>${who(p)}</td>${show.map((c) => { const k = p.kpis.find((x) => nm(x.name) === c.key); return `<td class="c">${k ? `<span class="lb-cell ${cls(k)}" title="${esc(`${k.result} of ${k.target} ${k.unit}`)}">${k.score}%</span>` : '<span class="hint">–</span>'}</td>`; }).join('')}<td class="num r"><b class="${avgCls(p.avg)}">${p.avg == null ? '–' : p.avg + '%'}</b></td></tr>`;
    const colAvg = (c) => { const v = pms.map((p) => p.kpis.find((x) => nm(x.name) === c.key)).filter(Boolean).map((k) => Math.min(k.score, 100)); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
    const allAvg = (() => { const v = pms.map((p) => p.avg).filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; })();
    const weak = show.map((c) => ({ c, v: colAvg(c) })).filter((x) => x.v != null).sort((a, b) => a.v - b.v)[0];
    const pmTable = !pms.length ? '<div class="hl-empty">No Project Managers yet.</div>' : !show.length ? '<div class="hl-empty">No KPIs set for this month yet. Open a Project Manager, set the KPIs, then “Copy to every Project Manager”.</div>'
      : `<div class="lb-scroll"><table class="lb-table lb-matrix"><thead><tr><th>Project Manager</th>${show.map((c) => `<th class="c">${esc(c.name)}</th>`).join('')}<th class="r">Average</th></tr></thead><tbody>${sorted(pms).map(pmRow).join('')}
          <tr class="lb-t"><td>All Project Managers</td>${show.map((c) => { const v = colAvg(c); return `<td class="c num"><b class="${weak && weak.c === c && show.length > 1 ? 'is-danger' : ''}">${v == null ? '–' : v + '%'}</b></td>`; }).join('')}<td class="num r"><b>${allAvg == null ? '–' : allAvg + '%'}</b></td></tr></tbody></table></div>
        ${weak && show.length > 1 ? `<p class="lb-say"><b>Weakest for the whole company:</b> <span class="hint">${esc(weak.c.name)} — ${weak.v}% on average. Read down a column to find a company problem, across a row to find a person who needs help.</span></p>` : ''}`;
    const weakest = (p) => { const k = [...p.kpis].sort((a, b) => a.score - b.score)[0]; return k ? `${esc(k.name)} · ${k.score}%` : '–'; };
    const mbRow = (p, i) => `<tr><td><span class="lb-rk">${i + 1}</span></td><td>${who(p)}</td><td>${p.avg == null ? '<span class="hint">no KPIs set</span>' : `<span class="lb-prog"><span class="lb-bar"><i class="${avgCls(p.avg).replace('is-', '').replace('warn', 'mid').replace('danger', 'bad')}" style="width:${Math.max(Math.min(p.avg, 100), 2)}%"></i></span><b class="num">${p.avg}%</b></span>`}</td>
      <td class="num r">${p.days ? `${p.plans} / ${p.days}` : '–'}</td><td class="num r">${p.days ? `${p.results} / ${p.days}` : '–'}</td><td class="num r lb-hide">${p.menuPct == null ? '–' : p.menuPct + '%'}</td><td class="lb-hide hint">${weakest(p)}</td></tr>`;
    return `<div class="panel lb-card"><div class="lb-ch"><h2>Project Managers · KPIs</h2><span class="hint">${esc(monthLabel(d.month))} · day ${d.dayNo} of ${d.daysInMonth} · pace today about ${d.pace}%</span><span class="spacer"></span><span class="pill bad">Behind pace</span><span class="pill warn">Close</span><span class="pill ok">On pace</span></div>${pmTable}</div>
      <div class="panel lb-card"><div class="lb-ch"><h2>Media buyers · ranking</h2><span class="hint">average of each media buyer's own KPIs · days counted are days with a task menu</span></div>
        ${mbs.length ? `<div class="lb-scroll"><table class="lb-table"><thead><tr><th style="width:44px">#</th><th>Media buyer</th><th class="lb-w">KPI this month</th><th class="r">Plans sent</th><th class="r">Results sent</th><th class="r lb-hide">Tasks done</th><th class="lb-hide">Weakest KPI</th></tr></thead><tbody>${sorted(mbs).map(mbRow).join('')}</tbody></table></div>` : '<div class="hl-empty">No media buyers yet.</div>'}</div>
      <p class="hint lb-foot">Counted targets (clients, cases, days) are coloured against the month's pace. “%” targets are coloured as they stand: 85%+ green, 60%+ amber.</p>`;
  }
  // Add a task from the My Task page: pick the client, type the task, (PM) who does it, today or tomorrow.
  let mtBuyers = null, mtClients = null, mtTeams = null;
  async function renderMyTaskAdd() {
    const host = $('mtAdd'); if (!host) return;
    const owner = mtAs ? (mtAs.buyer ? mtAs.pm : mtAs.id) : null, asQ = owner ? `?as=${encodeURIComponent(owner)}` : '';
    if (mtAs && mtAs.buyer && !owner) { host.innerHTML = '<div class="hint">This media buyer has no PM yet — tasks are added through a PM.</div>'; return; }
    if (owner && !mtClients) { try { mtClients = await api('/clients' + asQ); } catch (_) { mtClients = []; } }
    const list = (owner ? mtClients : clients || []).filter((c) => !c.archived).sort((a, b) => a.name.localeCompare(b.name));
    if (!me.buyer && mtBuyers === null) { try { mtBuyers = (await api('/media-buyers')).buyers || []; } catch (_) { mtBuyers = []; } }
    const forId = owner || me.id, forName = mtAs && !mtAs.buyer ? mtAs.name : me.name;
    const mine = mtAs && mtAs.buyer ? (mtBuyers || []).filter((b) => 'mb:' + b.id === mtAs.id) : (mtBuyers || []).filter((b) => !b.addedById || b.addedById === forId || b.addedBy === forName);
    const t = (me && me.today) || iso(new Date()), tm = addDaysIso(t, 1);
    host.innerHTML = `<form class="mt-add" id="mtAddForm">
      <select id="mtClient" aria-label="Client" required><option value="">Client…</option>${list.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
      <input type="text" id="mtText" maxlength="200" placeholder="+ Add a task for today" aria-label="Task" required>
      ${me.buyer ? '' : `<select id="mtTo" aria-label="Who does it">${mtAs && mtAs.buyer ? '' : `<option value="">${mtAs ? esc(mtAs.name) : 'Me'}</option>`}${mine.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select>`}
      <select id="mtDay" aria-label="Day"><option value="">Today</option><option value="${tm}">Tomorrow</option></select>
      <button type="submit" class="primary">Add</button></form>`;
    if (!list.length) host.innerHTML = '<div class="hint">Add a client first — tasks belong to a client.</div>';
    const f = $('mtAddForm'); if (!f) return;
    f.onsubmit = async (ev) => {
      ev.preventDefault(); const cid = $('mtClient').value, text = $('mtText').value.trim();
      if (!cid) return toast('Pick the client.'); if (!text) return $('mtText').focus();
      const body = { text }; if ($('mtTo') && $('mtTo').value) body.to = $('mtTo').value; if ($('mtDay').value) body.day = $('mtDay').value;
      f.querySelector('button').disabled = true;
      try { await api(`/clients/${cid}/tasks${asQ}`, { method: 'POST', body }); delete cWb[Number(cid)]; $('mtText').value = ''; successBadge(body.day ? 'Added for tomorrow' : 'Task added'); }
      catch (e) { toast(e.message); }
      f.querySelector('button').disabled = false;
      if (me.buyer) loadMyBuyerTasks('mtTasks'); else { loadMyTasks('mtTasks'); loadMyTargets(); }
      refreshMtPeople(); loadMtCal();
    };
  }
  async function refreshMtPeople() { if (!mtAdminPick() && !mtPmPick()) return; try { if (mtAdminPick()) { const r = await api('/admin/people-today'); mtPeople = r.people; mtTeams = r.teams || []; mtClock = { hour: r.hour, shift: r.shift || {}, yesterday: r.yesterday || null }; } else mtPeople = await loadPmPeople(); if (mtPeople.length) renderMtPeople(); } catch (_) {} }
  async function loadMyKpiPage(d) {
    const host = $('mtKpi'); if (!host) return;
    if (me.buyer && !d) { try { d = await api('/mb/me'); } catch (_) { return; } }
    if (!me.buyer) {
      // A team's KPI is its Project Manager's KPI: for a PM in a team the panel is titled with the team.
      const adm = mtAdminPick(), ppl = mtPeople || [], cur = mtAs ? ppl.find((p) => p.id === mtAs.id) : ppl.find((p) => p.id === me.id);
      const isMb = !!(mtAs && mtAs.buyer), team = adm && mtAs && !isMb && mtAs.team ? mtAs.team : '', isPm = !!(team && cur && cur.role === 'Project Manager');
      const mates = isPm ? ppl.filter((p) => p.team === team && p.kind !== 'Media buyer' && p.role === 'Project Manager' && p.id !== mtAs.id) : [];
      const allPms = adm && !isMb ? ppl.filter((p) => p.kind !== 'Media buyer' && p.role === 'Project Manager' && p.id !== (mtAs ? mtAs.id : me.id)) : [];
      const allMbs = adm && isMb ? ppl.filter((p) => p.kind === 'Media buyer' && p.id !== mtAs.id) : [];
      const src = mtAs ? mtAs.name : 'your';
      host.innerHTML = `<div class="top"><h2>📊 ${isPm ? 'Team KPI · ' + esc(team) : 'Monthly KPI' + (mtAs ? ' · ' + esc(mtAs.name) : '')}</h2><span class="hint">${isPm ? `The team's KPI is set on its Project Manager, ${esc(mtAs.name)}. ` : ''}Targets for this month and how far each one is — results fill in from the tasks linked to a KPI</span></div>
        ${mates.length || allPms.length || allMbs.length || (adm && isMb) ? `<div class="mt-kcopy"><span class="hint">${isMb ? 'Use the same KPIs for every media buyer:' : 'Use the same KPIs for other Project Managers:'}</span>
          ${adm && isMb ? '<button type="button" class="sm" data-krec>✨ Use the recommended KPIs</button>' : ''}
          ${mates.length ? `<button type="button" class="sm" data-kcp="team">Copy to ${esc(team)} (${mates.length})</button>` : ''}
          ${allPms.length ? `<button type="button" class="sm" data-kcp="pms">Copy to all Project Managers (${allPms.length})</button>` : ''}
          ${allMbs.length ? `<button type="button" class="sm" data-kcp="mbs">Copy to all media buyers (${allMbs.length})</button>` : ''}</div>` : ''}<div id="mtKpiBody"></div>`;
      const pid = mtAs ? mtAs.id : myKpiId(); kpiPanel('mtKpiBody', pid);
      const kmonth = () => (kpiState.mtKpiBody || {}).month;
      host.querySelectorAll('[data-kcp]').forEach((cp) => cp.onclick = async () => {
        const scope = cp.dataset.kcp, who = scope === 'team' ? mates : scope === 'pms' ? allPms : allMbs;
        if (!confirm(`Copy ${src === 'your' ? 'your' : src + "'s"} KPIs for ${ymLabel(kmonth())} to ${who.length} ${scope === 'mbs' ? 'media buyer' : 'Project Manager'}${who.length === 1 ? '' : 's'}?\n\n${who.map((p) => p.name).join(', ')}\n\nThis replaces the KPIs they have now for that month. Names, targets and units are copied; results are not.`)) return;
        cp.disabled = true; try { const r = await api('/kpis/copy', { method: 'POST', body: { person: pid, scope, month: kmonth() } }); successBadge(`${r.count} KPI${r.count === 1 ? '' : 's'} copied to ${r.to.length} ${r.to.length === 1 ? 'person' : 'people'}`); refreshMtPeople(); } catch (e) { toast(e.message); } cp.disabled = false; });
      const rec = host.querySelector('[data-krec]'); if (rec) rec.onclick = async () => {
        const have = ((kpiState.mtKpiBody || {}).data || {}).kpis || [];
        if (have.length && !confirm(`Replace ${mtAs.name}'s ${have.length} KPI${have.length === 1 ? '' : 's'} for ${ymLabel(kmonth())} with the 6 recommended media buyer KPIs?`)) return;
        rec.disabled = true; try { await api('/kpis', { method: 'PUT', body: { person: pid, month: kmonth(), kpis: MB_KPIS.map((k) => ({ ...k, id: '', manual: null })) } }); successBadge('Recommended KPIs added — change any target, then copy to all media buyers'); kpiPanel('mtKpiBody', pid, kmonth()); } catch (e) { toast(e.message); } rec.disabled = false; };
      return; }
    host.innerHTML = `<div class="top"><h2>📊 Monthly KPI · ${esc(monLbl(d.month))}</h2>${d.kpiAvg != null ? `<span class="kpi-score ${sc3(d.kpiAvg)}">${d.kpiAvg}%</span>` : ''}</div>
      ${d.kpis.length ? `<div class="mbm-list">${d.kpis.map((k) => `<div class="mbm-task"><div class="mbm-t"><b>${esc(k.name)}</b><span class="hint">${k.source === 'all' ? 'all daily tasks' : `${k.tasks} task${k.tasks === 1 ? '' : 's'}`}${k.estimated ? ' · auto' : ''}</span></div><span class="num mbm-kv">${k.result}<small> / ${k.target} ${esc(k.unit)}</small></span>${k.target ? `<span class="kpi-score ${sc3(k.score)}">${Math.round(k.score)}%</span>` : ''}</div>`).join('')}</div>` : '<div class="hl-empty">No KPI set for this month yet — your PM sets it.</div>'}`;
  }
  function loadMyKpis() { if (me && me.tasksOff) return; if ($('kpiMine') && me) { $('kpiMine').innerHTML = '<div class="top"><h2>📊 My KPIs</h2></div><div id="kpiMineBody"></div>'; kpiPanel('kpiMineBody', myKpiId()); } }
  // The KPI dropdown on the task form follows "For" (me or a media buyer) and this month.
  async function fillTaskKpis() {
    const sel = $('cdTaskKpi'); if (!sel) return;
    const to = $('cdTaskTo') ? $('cdTaskTo').value : '', person = to && to !== '__manage' ? 'mb:' + to : myKpiId();
    try { const d = await api(`/kpis?person=${encodeURIComponent(person)}&month=${ym(me.today)}`); for (const k of d.kpis) kpiNames[k.id] = k.name; const cur = sel.value; sel.innerHTML = '<option value="">— no KPI —</option>' + d.kpis.map((k) => `<option value="${esc(k.id)}">${esc(k.name)}</option>`).join(''); sel.value = d.kpis.some((k) => k.id === cur) ? cur : ''; sel.closest('label').hidden = !d.kpis.length; } catch (_) { sel.closest('label').hidden = true; }
  }
  // ---------- Target: my target tasks today (Dashboard panel) ----------
  async function loadMyTargets() {
    const p = $('tgMine'); if (!p) return;
    let d; try { d = await api('/targets/mine'); } catch (_) { return; }
    const tasks = d.tasks || []; p.hidden = !tasks.length; if (!tasks.length) return;
    const T = tasks.reduce((s, t) => s + t.target, 0), R = tasks.reduce((s, t) => s + Math.min(t.reached, t.target), 0), pct = T ? Math.round(R / T * 100) : 0;
    $('tgMineSum').textContent = `${pct}%`; $('tgMineSum').classList.toggle('done', pct >= 100);
    $('tgMineBar').style.width = Math.min(100, pct) + '%'; $('tgMineBar').classList.toggle('hit', pct >= 100);
    $('tgMineHint').textContent = `${R} of ${T} reached across ${tasks.length} task${tasks.length === 1 ? '' : 's'} · type what you reached`;
    $('tgMineList').innerHTML = tasks.map((t) => { const pc = Math.min(100, Math.round(t.reached / t.target * 100)); return `<div class="tgt-it ${pc >= 100 ? 'hit' : ''}"><div class="tgt-t"><b>${esc(t.text)}</b><span class="hint">${esc(t.client)}${t.repeat ? ' · every day' : ''}</span><span class="ttgt-bar"><i style="width:${pc}%"></i></span></div><label class="ttgt-in"><span class="vh">Reached</span><input type="number" min="0" step="1" inputmode="numeric" value="${t.reached || ''}" placeholder="0" data-tgreach="${t.clientId}|${esc(t.id)}"></label><span class="ttgt-of">/ ${t.target}${t.unit ? ' ' + esc(t.unit) : ''}</span></div>`; }).join('');
    $('tgMineList').querySelectorAll('[data-tgreach]').forEach((inp) => inp.onchange = async () => { const [cid, tid] = inp.dataset.tgreach.split('|'); try { const w = await api(`/clients/${cid}/tasks/${tid}`, { method: 'PATCH', body: { reached: Number(inp.value) || 0 } }); cWb[Number(cid)] = w; loadMyTargets(); } catch (e) { toast(e.message); } });
  }
  // ---------- Target (admin): every team's target tasks for a day ----------
  let tgDay = '';
  async function loadTargets() {
    const box = $('tgTeams'); if (!tgDay) tgDay = (me && me.today) || iso(new Date());
    $('tgDay').textContent = nice(tgDay); $('tgNext').disabled = tgDay >= ((me && me.today) || iso(new Date()));
    box.innerHTML = '<div class="empty">Loading…</div>';
    let d; try { d = await api(`/admin/targets?day=${tgDay}`); } catch (e) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
    const ppl = d.people.filter((p) => p.tasks.length || p.tasksTotal), T = ppl.reduce((s, p) => s + p.target, 0), R = ppl.reduce((s, p) => s + p.reached, 0), pct = T ? Math.round(R / T * 100) : 0;
    const hitN = ppl.filter((p) => p.target && p.reached >= p.target).length, withT = ppl.filter((p) => p.target).length;
    $('tgKpis').innerHTML = `
      <div class="bk bk-hero"><span class="lbl">Reached · ${esc(nice(tgDay).replace(/ \d{4}$/, ''))}</span><b class="num">${pct}%</b><span class="sub">${R} of ${T} across every team</span></div>
      <div class="bk"><span class="lbl">Teams on target</span><b class="num">${hitN} / ${withT}</b><span class="sub">${withT ? (withT - hitN) + ' still below' : 'no targets set for this day'}</span></div>
      <div class="bk"><span class="lbl">Target tasks</span><b class="num">${ppl.reduce((s, p) => s + p.tasks.length, 0)}</b><span class="sub">${ppl.reduce((s, p) => s + p.tasks.filter((t) => t.reached >= t.target).length, 0)} reached in full</span></div>
      <div class="bk"><span class="lbl">All tasks done</span><b class="num">${ppl.reduce((s, p) => s + p.tasksDone, 0)} / ${ppl.reduce((s, p) => s + p.tasksTotal, 0)}</b><span class="sub">ticked tasks, with or without a target</span></div>`;
    const groups = {}; for (const p of ppl) (groups[p.team || 'No team'] = groups[p.team || 'No team'] || []).push(p);
    const names = [...d.teams.filter((t) => groups[t]), ...Object.keys(groups).filter((t) => !d.teams.includes(t))];
    box.innerHTML = names.map((tn) => { const list = groups[tn], tT = list.reduce((s, p) => s + p.target, 0), tR = list.reduce((s, p) => s + p.reached, 0), tp = tT ? Math.round(tR / tT * 100) : 0;
      return `<section class="panel tg-team ${tT && tp >= 100 ? 'hit' : ''}"><div class="tg-th"><div><h2>${esc(tn)}</h2><span class="hint">${list.map((p) => esc(p.name)).join(', ')}</span></div><div class="tg-tsum"><b>${tT ? tp + '%' : '–'}</b> <span class="hint">${tT ? tR + ' of ' + tT + ' reached' : 'no target tasks'}</span></div></div>${tT ? `<div class="tgt-bar"><i class="${tp >= 100 ? 'hit' : ''}" style="width:${Math.min(100, tp)}%"></i></div>` : ''}
        ${list.map((p) => `<div class="tg-person"><div class="tg-ph"><span class="avatar">${initials(p.name)}</span><b>${esc(p.name)}</b><span class="hint">${p.tasksDone} / ${p.tasksTotal} tasks done${p.target ? ` · ${p.reached} of ${p.target} reached` : ''}</span></div>${p.tasks.length ? `<div class="tg-tasks">${p.tasks.map((t) => { const pc = Math.min(100, Math.round(t.reached / t.target * 100)); return `<div class="tgt-it ${pc >= 100 ? 'hit' : ''}"><div class="tgt-t"><b>${esc(t.text)}</b><span class="hint">${esc(t.client)}${t.repeat ? ' · every day' : ''}${t.done ? ' · ✓ done' : ''}</span><span class="ttgt-bar"><i style="width:${pc}%"></i></span></div><span class="ttgt-of"><b>${t.reached}</b> / ${t.target}${t.unit ? ' ' + esc(t.unit) : ''} · ${pc}%</span></div>`; }).join('')}</div>` : '<div class="hint tg-none">No target tasks this day.</div>'}</div>`).join('')}</section>`; }).join('') || '<div class="empty"><b>No tasks for this day.</b><br>Targets appear here once a team adds a task with a 🎯 target on a client.</div>';
  }
  let tgPeople = null;
  document.querySelectorAll('#tgView button').forEach((b) => b.onclick = async () => {
    document.querySelectorAll('#tgView button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const kpi = b.dataset.v === 'kpi'; $('tgDayView').hidden = kpi; $('tgKpiView').hidden = !kpi;
    if (kpi) { if (!tgPeople) { try { tgPeople = (await api('/kpis/people')).people; } catch (e) { toast(e.message); return; } $('tgPerson').innerHTML = tgPeople.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} · ${esc(p.kind)}</option>`).join(''); $('tgPerson').value = me.id; $('tgPerson').onchange = () => kpiPanel('tgKpiPanel', $('tgPerson').value); } kpiPanel('tgKpiPanel', $('tgPerson').value); }
  });
  if ($('tgPrev')) { $('tgPrev').onclick = () => { tgDay = addD(tgDay || me.today, -1); loadTargets(); }; $('tgNext').onclick = () => { tgDay = addD(tgDay || me.today, 1); loadTargets(); }; $('tgToday').onclick = () => { tgDay = me.today; loadTargets(); }; }
  async function loadAdAccounts() {
    if (!aaData) { $('aaList').innerHTML = '<div class="crow skel-card"></div>'.repeat(6); $('aaDetail').innerHTML = '<div class="cd-empty"><div class="muted">Loading…</div></div>'; }
    try { aaData = await api('/admin/ad-accounts'); } catch (e) { if (!aaData) $('aaDetail').innerHTML = `<div class="cd-empty">${esc(e.message)}</div>`; return; }
    $('aaOwner').innerHTML = '<option value="">Who uses it?</option>' + aaData.users.map((u) => `<option value="${esc(u.id)}">${esc(u.name)}${u.team ? ' · ' + esc(u.team) : ''}</option>`).join('');
    $('aaAddBtn').hidden = !aaData.canEdit || !$('aaAdd').hidden;
    renderAdAccounts();
  }
  const aaOk = (a) => [1, 201].includes(a.statusCode);
  const aaWarn = (a) => [9, 3, 7, 8, 100].includes(a.statusCode);
  // "Old": not running, no spend in the last 7 days and nothing owed — a dead account, not a problem to act on today.
  // Kept apart so Problems shows only what needs someone now (before: 117 of 239 "problems", mostly long-dead accounts).
  const aaOld = (a) => !aaOk(a) && !(Number(a.week) > 0) && !(Number(a.todaySpend) > 0) && !(Number(a.balance) > 0);
  const aaBad = (a) => !aaOk(a) && !aaOld(a);
  // An account belongs to the teams of the people who sync it (or, if no one syncs it, of anyone who can open it).
  const aaTeams = (a) => { const on = a.people.filter((p) => p.enabled); return [...new Set((on.length ? on : a.people).map((p) => p.teamId || '__none'))]; };
  function renderAdAccounts() {
    const d = aaData; if (!d) return;
    const teamName = Object.fromEntries(d.teams.map((t) => [t.id, t.name]));
    const q = ($('aaSearch').value || '').trim().toLowerCase(), has = (x) => String(x || '').toLowerCase().includes(q);
    const all = d.accounts.map((a) => ({ ...a, tms: aaTeams(a) }));
    const scope = all.filter((a) => !aaTeam || a.tms.includes(aaTeam));
    const k = { n: scope.length, ok: scope.filter(aaOk).length, bad: scope.filter(aaBad).length, old: scope.filter(aaOld).length, today: scope.reduce((t, a) => t + (Number(a.todaySpend) || 0), 0), week: scope.reduce((t, a) => t + (Number(a.week) || 0), 0), bal: scope.reduce((t, a) => t + (Number(a.balance) || 0), 0), off: scope.filter((a) => !a.people.some((p) => p.enabled)).length };
    $('aaKpis').innerHTML = `
      <div class="bk"><span class="lbl">Ad accounts</span><b class="num">${k.n}</b><span class="sub">${k.ok} active · ${k.off} not synced</span></div>
      <div class="bk ${k.bad ? 'bad' : ''}"><span class="lbl">Problems</span><b class="num">${k.bad}</b><span class="sub">${k.bad ? 'need action: spent recently or money owed' : 'nothing to act on'}${k.old ? ` · ${k.old} old, under Old` : ''}</span></div>
      <div class="bk bk-hero"><span class="lbl">Spent today</span><b class="num">${money(k.today)}</b><span class="sub">${money(k.week)} in the last 7 days</span></div>
      <div class="bk"><span class="lbl">Balance to pay</span><b class="num">${money(k.bal)}</b><span class="sub">across these accounts</span></div>`;
    $('admAccN').textContent = all.filter(aaBad).length || '';
    const cnt = (id) => all.filter((a) => a.tms.includes(id)).length;
    const chips = [['', 'All teams', all.length], ...d.teams.map((t) => [t.id, t.name, cnt(t.id)]), ...(cnt('__none') ? [['__none', 'No team', cnt('__none')]] : [])];
    $('aaTeams').innerHTML = chips.map(([id, n, c]) => `<button type="button" class="bchip" data-aateam="${esc(id)}" aria-pressed="${aaTeam === id}">${esc(n)} <span class="num">${c}</span></button>`).join('');
    document.querySelectorAll('#aaFilter button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === aaF)));
    document.querySelectorAll('#aaSort button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === aaSortK)));
    const list = scope.filter((a) => (aaF === 'all' ? !aaOld(a) : aaF === 'ok' ? aaOk(a) : aaF === 'bad' ? aaBad(a) : aaF === 'old' ? aaOld(a) : !a.people.some((p) => p.enabled)))
      .filter((a) => !q || has(a.name) || has(a.id) || has(a.business) || a.people.some((p) => has(p.name)) || (a.pages || []).some((p) => has(p.page)));
    const srt = { today: (a, b) => (Number(b.todaySpend) || 0) - (Number(a.todaySpend) || 0), week: (a, b) => (b.week || 0) - (a.week || 0), balance: (a, b) => (b.balance || 0) - (a.balance || 0) }[aaSortK];
    const grp = (a) => (aaTeam ? aaTeam : a.tms[0]), tOrder = [...d.teams.map((t) => t.id), '__none'];
    list.sort((a, b) => (aaTeam ? 0 : tOrder.indexOf(grp(a)) - tOrder.indexOf(grp(b))) || (aaOk(a) - aaOk(b)) || srt(a, b) || a.name.localeCompare(b.name));
    $('aaWrap').hidden = aaView === 'table'; $('aaTableWrap').hidden = aaView !== 'table';
    document.querySelectorAll('#aaView button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === aaView)));
    if (aaView === 'table') renderAaTable(list);
    if (aaSel && !list.some((a) => a.id === aaSel)) aaSel = null;
    if ((!aaSel || !aaPicked) && list.length && matchMedia('(min-width: 901px)').matches) aaSel = list[0].id;
    let last;
    $('aaList').innerHTML = list.map((a, i) => {
      const g = grp(a), head = !aaTeam && g !== last ? `<div class="bl-team">${esc(g === '__none' ? 'No team' : teamName[g] || 'Team')}</div>` : ''; last = g;
      const on = a.people.filter((p) => p.enabled);
      return `${head}<button type="button" class="crow${a.id === aaSel ? ' on' : ''}" role="option" aria-selected="${a.id === aaSel}" data-aasel="${esc(a.id)}" style="--i:${Math.min(i, 14)}">
        <span class="cr-av aa-av ${aaOk(a) ? 'ok' : aaWarn(a) ? 'warn' : 'bad'}" aria-hidden="true">${esc(String(a.name || '?').trim().slice(0, 1).toUpperCase())}</span>
        <span class="cr-n"><b>${esc(a.name)}</b><span class="cr-tags"><span class="chip ${aaOk(a) ? 'ok' : aaWarn(a) ? 'warn' : 'bad'}">${esc(a.status || '—')}</span>${on.length ? on.slice(0, 2).map((p) => `<span class="chip who">${esc(p.name.split(/\s+/)[0])}</span>`).join('') + (on.length > 2 ? `<span class="chip meta">+${on.length - 2}</span>` : '') : '<span class="chip nogroup">Not synced</span>'}</span></span>
        <span class="cr-v"><b class="num">${a.todaySpend != null ? money(a.todaySpend) : '–'}</b><span class="hint">today · bal ${money(a.balance)}</span></span>
      </button>`;
    }).join('') || `<div class="empty">${q ? 'Nothing matches your search.' : aaF !== 'all' ? 'No ad account in this view.' : 'No ad accounts yet — tap Refresh from Facebook.'}</div>`;
    const newest = d.accounts.map((a) => a.seenAt).filter(Boolean).sort().pop();
    $('aaUpdated').textContent = newest ? 'From Facebook ' + ago(newest) : '';
    { // stale data is a warning, not a footnote
      const hrs = newest ? (Date.now() - Date.parse(newest)) / 36e5 : null, old = hrs == null || hrs > 2;
      let bn = $('aaStale'); if (!bn) { bn = document.createElement('div'); bn.id = 'aaStale'; bn.className = 'note onote stale'; $('aaKpis').insertAdjacentElement('beforebegin', bn); }
      bn.hidden = !old; if (old) bn.innerHTML = `⚠ ${newest ? `These numbers are from Facebook <b>${esc(ago(newest))}</b>` : 'Not refreshed from Facebook yet'} — balances and problems may have changed. <button type="button" class="linkish" data-aarefresh>Refresh now</button>${d.autoSyncServer === false ? ' · auto sync is off on the server' : ''}`;
      const rb = bn.querySelector('[data-aarefresh]'); if (rb) rb.onclick = () => $('aaRefresh').click();
    }
    { // AdsCheck Connect extension: which PMs send billing thresholds / cards (Meta's API does not give them)
      const cov = d.extCover || [], on = cov.filter((x) => x.accounts > 0), off = cov.filter((x) => !x.accounts);
      const withThr = d.accounts.filter((a) => a.thresholdExt).length;
      let ex = $('aaExt'); if (!ex) { ex = document.createElement('div'); ex.id = 'aaExt'; ex.className = 'hint aa-ext'; $('aaKpis').insertAdjacentElement('afterend', ex); }
      ex.innerHTML = cov.length ? `🧩 Extension (threshold · card): ${on.length ? on.map((x) => `<b>${esc(x.name)}</b> ${x.accounts}${x.at ? ' · ' + esc(ago(x.at)) : ''}`).join(' &nbsp;·&nbsp; ') : 'nobody yet'}${off.length ? ` &nbsp;—&nbsp; <span class="is-warn">not sending: ${off.map((x) => esc(x.name)).join(', ')}</span>` : ''} &nbsp;·&nbsp; ${withThr} accounts with a threshold from it` : '';
    }
    // ---- detail
    const a = list.find((x) => x.id === aaSel);
    if (!a) { $('aaDetail').innerHTML = '<div class="cd-empty"><b>Pick an ad account</b><span class="hint">See its spend, balance, Pages and who syncs it.</span></div>'; return; }
    const cur = a.currency && a.currency !== 'USD' ? ' ' + a.currency : '';
    const thr = a.threshold ? Math.min(100, Math.round(a.balance / a.threshold * 100)) : null;
    const days = []; for (let i = 13; i >= 0; i--) days.push(addD(d.today, -i));
    const dv = days.map((x) => (a.daily || {})[x] || 0), dmax = Math.max(0.01, ...dv);
    const capLeft = a.spendCap ? Math.max(0, a.spendCap - a.amountSpent) : null;
    const pmax = Math.max(0.01, ...(a.pages || []).map((p) => p.spend));
    $('aaDetail').innerHTML = `<div class="cd-in">
      <div class="cd-head"><button type="button" class="ghost sm cd-back" id="aaBack">← All ad accounts</button>
        <div class="cd-head-row"><div class="cd-title"><span class="cr-av lg aa-av ${aaOk(a) ? 'ok' : aaWarn(a) ? 'warn' : 'bad'}" aria-hidden="true">${esc(String(a.name || '?').trim().slice(0, 1).toUpperCase())}</span><div><h3>${esc(a.name)}</h3><div class="cr-tags"><span class="chip ${aaOk(a) ? 'ok' : aaWarn(a) ? 'warn' : 'bad'}">${esc(a.status || '—')}</span><span class="hint num">${esc(a.id)}</span>${a.business ? `<span class="hint">· ${esc(a.business)}</span>` : ''}</div></div></div>
          <a class="btn sm ghost" href="https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${esc(String(a.id).replace(/^act_/, ''))}" target="_blank" rel="noopener">Open in Ads Manager ↗</a></div>
        ${a.disableReason ? `<div class="note aa-why">⚠ ${esc(a.disableReason)}</div>` : ''}</div>
      <div class="cd-stats">
        <div class="cd-stat hero"><span class="lbl">Spent today</span><b class="num">${a.todaySpend != null ? money(a.todaySpend) : '–'}</b><span class="sub">${a.todayAt ? 'as of ' + new Date(a.todayAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : a.people.some((p) => p.enabled) ? 'not synced yet today' : 'nobody syncs this account'}</span></div>
        <div class="cd-stat"><span class="lbl">Last 7 days</span><b class="num">${money(a.week || 0)}</b><span class="sub">${a.camps || 0} campaign-day${a.camps === 1 ? '' : 's'} with spend</span></div>
        <div class="cd-stat ${thr != null && thr >= 80 ? 'mid' : ''}"><span class="lbl">Balance</span><b class="num">${money(a.balance)}${esc(cur)}</b>${thr != null ? `<span class="sub">of ${money(a.threshold)} threshold</span><i class="aa-thr"><i style="width:${thr}%"></i></i>` : '<span class="sub">no threshold info — the PM\'s AdsCheck extension adds it</span>'}${a.thresholdExt && a.ext ? `<span class="sub">🧩 from ${esc(a.ext.by)}'s extension${a.ext.at ? ' · ' + esc(ago(a.ext.at)) : ''}</span>` : ''}${a.card || a.nextBillDate || a.dailyLimit ? `<span class="sub">${[a.card ? '💳 ' + esc(a.card) : '', a.nextBillDate ? 'next bill ' + esc(a.nextBillDate) : '', a.dailyLimit ? 'daily limit ' + money(a.dailyLimit) : ''].filter(Boolean).join(' · ')}</span>` : ''}</div>
        <div class="cd-stat"><span class="lbl">Spent all time</span><b class="num">${money(a.amountSpent)}</b><span class="sub">${capLeft != null ? money(capLeft) + ' left of spend limit' : 'no spend limit'}</span></div>
      </div>
      <div class="cd-cols">
        <div class="cd-col">
          <section class="cd-sec"><div class="cd-sec-h"><h4>📊 Last 14 days</h4><span class="spacer"></span><span class="hint">${money(dv.reduce((x, y) => x + y, 0))}</span></div>
            <div class="aa-chart" role="img" aria-label="Spend per day for the last 14 days">${days.map((x, i) => `<div class="aa-col${x === d.today ? ' today' : ''}" title="${esc(nice(x))}: ${money(dv[i])}"><i style="height:${Math.max(dv[i] > 0 ? 4 : 1, dv[i] / dmax * 100).toFixed(1)}%"></i><span>${Number(x.slice(8))}</span></div>`).join('')}</div>
            <div class="hint">From synced campaigns${a.people.some((p) => p.enabled) ? '' : ' — nobody syncs this account, so there is no daily spend'}.</div></section>
        </div>
        <div class="cd-col">
          <section class="cd-sec"><div class="cd-sec-h"><h4>📄 Pages · last 7 days</h4><span class="countpill">${(a.pages || []).length}</span></div>
            ${(a.pages || []).length ? `<div class="aa-pages">${a.pages.map((p) => `<div class="aa-pg"><span class="pgav" aria-hidden="true">${esc(String(p.page || '?').trim().slice(0, 1).toUpperCase())}${pagePic(p.pageId, 'av')}</span><span class="aa-pg-n"><b>${esc(p.page || (p.pageId ? 'Page …' + p.pageId.slice(-6) : 'Unknown Page'))}</b><i class="mbar"><i style="width:${Math.max(2, p.spend / pmax * 100).toFixed(1)}%"></i></i></span><b class="num">${money(p.spend)}</b></div>`).join('')}</div>` : '<div class="hint">No Page spend in the last 7 days.</div>'}</section>
          ${!aaOk(a) ? `<section class="cd-sec"><div class="cd-sec-h"><h4>🛠 What to do</h4></div><div class="hint">${a.statusCode === 3 ? 'Unsettled: a payment failed. Open Ads Manager → Billing and pay the balance, or update the card.' : a.statusCode === 2 ? 'Disabled by Meta. Open Account Quality in Business Manager to see why and request a review.' : a.statusCode === 7 || a.statusCode === 9 ? 'In review or grace period — ads may stop soon. Check Account Quality and Billing.' : 'Open Ads Manager to see what Meta needs.'}</div></section>` : ''}
        </div>
      </div>
    </div>`;
  }
  $('aaTSearch').addEventListener('input', () => { $('aaSearch').value = $('aaTSearch').value; renderAdAccounts(); });
  $('tab-adaccts').addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-aateam]'); if (t) { aaTeam = t.dataset.aateam; aaPicked = false; renderAdAccounts(); return; }
    const f = ev.target.closest('#aaFilter [data-f]'); if (f) { aaF = f.dataset.f; aaPicked = false; renderAdAccounts(); return; }
    const k = ev.target.closest('#aaSort [data-k]'); if (k) { aaSortK = k.dataset.k; renderAdAccounts(); return; }
    const vw = ev.target.closest('#aaView [data-v]'); if (vw) { aaView = vw.dataset.v; try { localStorage.setItem('aaView', aaView); } catch (_) {} renderAdAccounts(); return; }
    const ts = ev.target.closest('[data-aat]'); if (ts) { const k2 = ts.dataset.aat; aaTSort = aaTSort.k === k2 ? { k: k2, dir: -aaTSort.dir } : { k: k2, dir: ['name', 'team', 'orig', 'card', 'status', 'remain'].includes(k2) ? 1 : -1 }; renderAdAccounts(); return; }
    const tf = ev.target.closest('#aaTFilter [data-f]'); if (tf) { aaF = tf.dataset.f; document.querySelectorAll('#aaFilter button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === aaF))); renderAdAccounts(); return; }
    const tr = ev.target.closest('[data-aatrow]'); if (tr) { aaSel = tr.dataset.aatrow; aaPicked = true; aaView = 'cards'; try { localStorage.setItem('aaView', aaView); } catch (_) {} renderAdAccounts(); return; }
    if (ev.target.closest('#aaTCsv')) { aaCsv(); return; }
    const r = ev.target.closest('[data-aasel]'); if (r) { aaSel = r.dataset.aasel; aaPicked = true; $('aaWrap').classList.add('show-detail'); renderAdAccounts(); if (!matchMedia('(min-width: 901px)').matches) window.scrollTo({ top: $('aaWrap').offsetTop - 70, behavior: calm ? 'auto' : 'smooth' }); else if (!calm && $('aaDetail').animate) $('aaDetail').animate([{ opacity: 0, transform: 'translateX(10px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' }); return; }
    if (ev.target.closest('#aaBack')) { $('aaWrap').classList.remove('show-detail'); window.scrollTo({ top: $('aaWrap').offsetTop - 70, behavior: calm ? 'auto' : 'smooth' }); }
  });
  $('aaSearch').oninput = renderAdAccounts;
  $('tab-adaccts').addEventListener('change', async (ev) => {
    const cb = ev.target.closest('[data-aasync]'); if (!cb) return;
    const [owner, id] = cb.dataset.aasync.split('|');
    try { await api(`/admin/ad-accounts/${encodeURIComponent(owner)}/${encodeURIComponent(id)}`, { method: 'PATCH', body: { enabled: cb.checked } }); const a = aaData.accounts.find((x) => x.id === id), p = a && a.people.find((x) => x.id === owner); if (p) p.enabled = cb.checked; renderAdAccounts(); toast(cb.checked ? 'Included in sync' : 'Left out of sync'); }
    catch (e) { cb.checked = !cb.checked; toast(e.message); }
  });
  $('aaRefresh').onclick = async () => {
    const b = $('aaRefresh'); b.disabled = true; b.textContent = 'Asking Facebook…';
    try { const r = await api('/admin/ad-accounts/refresh', { method: 'POST' }); await loadAdAccounts(); toast(`Updated ${r.ok} ${r.ok === 1 ? 'person' : 'people'}${r.failed.length ? ` · ${r.failed.length} failed` : ''}`); if (r.failed.length) $('aaUpdated').textContent = 'Could not refresh: ' + r.failed.join(' · '); }
    catch (e) { toast(e.message); } finally { b.disabled = false; b.textContent = '↻ Refresh from Facebook'; }
  };
  $('aaAddBtn').onclick = () => { $('aaAdd').hidden = false; $('aaAddBtn').hidden = true; $('aaId').focus(); };
  $('aaAddX').onclick = () => { $('aaAdd').hidden = true; $('aaAddBtn').hidden = !(aaData && aaData.canEdit); };
  $('aaAdd').onsubmit = async (ev) => {
    ev.preventDefault(); const b = $('aaAddGo'); b.disabled = true; b.textContent = 'Checking…';
    try { const r = await api('/admin/ad-accounts', { method: 'POST', body: { account: $('aaId').value, owner: $('aaOwner').value } }); successBadge(`${r.account.name} added for ${r.owner}`); $('aaId').value = ''; $('aaAdd').hidden = true; await loadAdAccounts(); aaSel = r.account.id; aaPicked = true; renderAdAccounts(); }
    catch (e) { toast(e.message); } finally { b.disabled = false; b.textContent = 'Add'; }
  };

  // Settings
  async function loadSettings() {
    let d; try { d = await api('/admin/settings'); } catch (e) { $('sGrid').innerHTML = `<div class="muted">${esc(e.message)}</div>`; return; }
    const oc = d.orders || {};
    const card = (ic, title, state, body, acts) => `<div class="setcard"><div class="sc-h"><span class="sc-ic">${ic}</span><b>${title}</b>${state}</div><div class="sc-b">${body}</div>${acts ? `<div class="sc-a">${acts}</div>` : ''}</div>`;
    const on = (t) => `<span class="sc-st ok">${t}</span>`, off = (t) => `<span class="sc-st bad">${t}</span>`;
    $('sGrid').innerHTML = [
      card('📦', 'Orders (Boost Desk)', on('Counting'), 'Boost Desk counts orders itself from Messenger messages and comments (Live included) on the connected client Pages: a phone number = one order, one per customer per Page per day.<div class="hint">adsbox.biz is no longer used (since 26 Nov 2026). Days before 20 Nov keep the numbers it sent then.</div>', ''),
      card('✈️', 'Telegram bot', d.telegram.bot ? on('Set up') : off('Missing'),
        d.telegram.bot ? `Bot: <b>@${esc(d.telegram.username || '…')}</b><div class="hint">Clients' groups are linked with the /link code in each client's window. ${d.telegram.teamGroup ? 'Team report group is set.' : 'No team report group (TELEGRAM_CHAT_ID).'}</div>` : 'Add <code>TELEGRAM_BOT_TOKEN</code> in Railway to send reports.', ''),
      card('🧾', 'Invoice', '', `<div class="sc-inv"><div><b>${esc(d.invoice.company)}</b><br>${esc(d.invoice.bankName)}<br>${esc(d.invoice.accountName)}<br><span class="num">${esc(d.invoice.accountNo)}</span></div>${d.invoice.qr ? `<img class="sc-qr" src="${d.invoice.qr}" alt="Payment QR">` : ''}</div><div class="hint">The payment QR is the same on every user's invoices.</div>`,
        `${d.canEdit ? '<button class="sm" data-sgo="qr">Change QR for everyone</button><input type="file" id="sQrFile" accept="image/png,image/jpeg" hidden>' : ''}<button class="sm ghost" data-sgo="invoice">My invoice details</button>`),
      card('⏰', d.canEdit ? 'Auto report' : 'My auto report', d.canEdit ? '<span id="arAllState"></span>' : '', `Sends each client’s report to their Telegram group at a set time every day. Each person sets their own time.${d.canEdit ? '<div id="arAllBox" class="hint">Loading…</div>' : ''}`, `<button class="sm" data-sgo="autoreport">Open my auto report</button>${d.canEdit ? '<button class="sm" data-sgo="aron">Turn on for everyone</button><button class="sm ghost" data-sgo="aroff">Turn off for everyone</button>' : ''}`),
      card('🔄', 'Auto sync', d.autoSyncServer ? on('On') : off('Off on server'), 'Every 5 minutes: new ad accounts and campaigns · every hour: today and yesterday · 05:30: the last 30 days.', d.canEdit ? '<button class="sm" data-sgo="syncon">Turn on for everyone</button><button class="sm ghost" data-sgo="syncoff">Turn off for everyone</button>' : ''),
      card('✨', 'AI advice', d.ai && d.ai.hasKey ? on(d.ai.provider === 'gemini' ? 'On · Gemini' : 'On · Claude') : off('Off'), d.ai && d.ai.hasKey ? `Key ${esc(d.ai.keyHint || '')}${d.ai.savedBy ? ' · saved by ' + esc(d.ai.savedBy) : ''}<br>Model <code>${esc(d.ai.model)}</code> · up to ${d.ai.dailyLimit} requests per person per day.${d.ai.usage ? `<br>This month: ${Number(d.ai.usage.calls).toLocaleString('en-US')} requests · ${Math.round((d.ai.usage.input + d.ai.usage.output) / 1000).toLocaleString('en-US')}K tokens${d.ai.usage.priced ? ` · about ${money(d.ai.usage.cost)}` : ''}` : ''}<div class="hint">Used by the ✨ AI advice button in each client's breakdown. Sends the client's spend, lives, posts and order counts to ${d.ai.provider === 'gemini' ? 'Google' : 'Anthropic'} — no customer data.</div>` : 'Add a Claude key (console.anthropic.com) or a Gemini key (aistudio.google.com) to turn on ✨ AI advice for each client.', d.canEdit ? `<button class="sm" data-sgo="aikey">${d.ai && d.ai.hasKey ? 'Change key' : 'Add key'}</button>${d.ai && d.ai.hasKey ? '<button class="sm ghost" data-sgo="aikeydel">Remove</button>' : ''}` : ''),
      me && me.tasksOff ? '' : card('📋', 'Task menu', '', 'The fixed daily duties every Project Manager and every media buyer ticks on their My Task page. One list per role.', '<button class="sm" data-sgo="menu">Edit task menu</button>'),
      card('🌏', 'General', '', `Time zone: <b>${esc(d.tz)}</b><br>Tax on spend: <b>${d.taxRate || 0}%</b><div class="hint">Changed in Railway variables.</div>`, ''),
      d.canEdit ? card('🔑', 'Admin website · Google sign-in', '<span id="asState"></span>', '<div id="asBox" class="hint">Loading…</div>', '') : '',
      d.canEdit ? card('🗄', 'Database backup', '', '<div id="bkBox" class="hint">Loading…</div>', '<button class="sm" data-sgo="bknow">Back up now</button><a class="btn sm ghost" href="/api/admin/backup/download" download>⬇ Download</a><button class="sm ghost" data-sgo="unmerge" title="Bring back deleted clients of an account, or undo a merge, from a backup file sent to your Telegram">↩ Restore from a backup…</button><input type="file" id="unmFile" accept=".gz,.enc,.json,application/gzip,application/octet-stream" hidden>') : '',
      d.canEdit ? card('🔐', 'Security · change secrets', '', '<div id="secBox" class="hint">Loading…</div>', '') : '',
    ].join('');
    if (d.canEdit) { loadSecurity(); loadSiteAccess(); api('/admin/auto-report-all').then(paintArAll).catch((e) => { const b = $('arAllBox'); if (b) b.textContent = e.message; }); }
  }
  // Admin → App settings → Auto report: how many Project Managers have it on, and who does not.
  function paintArAll(r) {
    const box = $('arAllBox'), stt = $('arAllState'); if (!box || !r) return;
    if (stt) stt.innerHTML = `<span class="sc-st ${r.on === r.total ? 'ok' : 'bad'}">${r.on} of ${r.total} on</span>`;
    const off = r.users.filter((u) => !u.on);
    box.innerHTML = off.length ? `Off for: ${off.map((u) => esc(u.name)).join(', ')}<br>Turning it on after today's time has passed starts tomorrow.` : 'On for everyone. Each person can still change their own time.';
  }
  // Task menu editor: one line per duty, for PMs and for media buyers.
  async function openMenuEditor() {
    let d = $('menuDlg');
    if (!d) { d = document.createElement('dialog'); d.id = 'menuDlg'; d.className = 'dlg'; d.innerHTML = `<div class="dlg-in menu-in"><div class="dlg-head"><div><h2>📋 Task menu</h2><div class="hint">One duty per line. Everyone with that role sees the same list every day and ticks it on My Task. Reordering or editing a line keeps its history; deleting a line drops it from today on.</div></div><button type="button" class="ghost" id="menuClose" aria-label="Close">✕</button></div>
      <div class="menu-cols"><label><b>Project Manager</b><span class="hint">ការងារប្រចាំថ្ងៃរបស់ PM — everyone on /projectmanager and /owner</span><textarea id="menuPm" rows="9" spellcheck="false"></textarea><button type="button" class="ghost sm" data-menudef="pm">Restore the default PM list</button></label><label><b>Media buyer</b><span class="hint">ការងារប្រចាំថ្ងៃរបស់ Media buyer — everyone on /mediabuyer and from the Telegram bot</span><textarea id="menuMb" rows="9" spellcheck="false"></textarea><button type="button" class="ghost sm" data-menudef="mb">Restore the default media buyer list</button></label></div>
      <div class="hint">The two lists must differ — a media buyer's day is not a PM's day. People who already have their own list keep it until they tap "Reset to the standard list" on My Task.</div>
      <div class="dlg-foot"><span class="hint" id="menuSt"></span><span class="spacer"></span><button type="button" class="ghost" id="menuCancel">Cancel</button><button type="button" class="primary" id="menuSave">Save menu</button></div></div>`; document.body.appendChild(d); $('menuClose').onclick = () => d.close(); $('menuCancel').onclick = () => d.close(); }
    let cur; try { cur = (await api('/admin/menu')).menu; } catch (e) { return toast(e.message); }
    const lines = (l) => l.map((x) => x.text).join('\n');
    $('menuPm').value = lines(cur.pm || []); $('menuMb').value = lines(cur.mb || []); $('menuSt').textContent = `${(cur.pm || []).length} PM duties · ${(cur.mb || []).length} media buyer duties`;
    d.querySelectorAll('[data-menudef]').forEach((b) => b.onclick = async () => { try { const df = (await api('/admin/menu/defaults')).menu; const r = b.dataset.menudef; (r === 'pm' ? $('menuPm') : $('menuMb')).value = (df[r] || []).join('\n'); } catch (e) { toast(e.message); } });
    const parse = (ta, old) => ta.value.split('\n').map((x) => x.trim()).filter(Boolean).map((text) => { const o = old.find((y) => y.text === text); return o ? { id: o.id, text } : { text }; }); // same text keeps its id (and its ticks)
    $('menuSave').onclick = async () => {
      $('menuSave').disabled = true;
      try { await api('/admin/menu', { method: 'PUT', body: { menu: { pm: parse($('menuPm'), cur.pm || []), mb: parse($('menuMb'), cur.mb || []) } } }); successBadge('Task menu saved'); d.close(); if (!$('tab-mytasks').hidden) loadMyTaskPage(); }
      catch (e) { toast(e.message); }
      $('menuSave').disabled = false;
    };
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }
  // Steps to change every secret after a leak (e.g. the Railway incident of 21 Oct 2026). New values are made in
  // this browser only — they are never sent to the server or to chat; you paste them straight into Railway.
  const SEC_STEPS = [
    ['telegram', 'Telegram bot token', 'In Telegram open <b>@BotFather</b> → <code>/revoke</code> → pick the bot → copy the new token. In Railway → boost-desk → Variables, replace <code>TELEGRAM_BOT_TOKEN</code>. Groups stay linked.'],
    ['facebook', 'Facebook App Secret', 'developers.facebook.com → your app → App settings → Basic → App secret → <b>Reset</b>. Replace <code>FB_APP_SECRET</code> in Railway. Logins keep working.'],
    ['session', 'Session secret', 'Make a new value below and replace <code>SESSION_SECRET</code>. Everyone is logged out once and logs in again with Facebook.', 'session'],
    ['encryption', 'Encryption key', 'First add a variable <code>ENCRYPTION_KEY_OLD</code> = the current <code>ENCRYPTION_KEY</code> value. Then replace <code>ENCRYPTION_KEY</code> with a new value from below. After deploy, Boost Desk re-saves every login and API key with the new key — when this card says “0 left on old key”, delete <code>ENCRYPTION_KEY_OLD</code>.', 'key'],
    ['database', 'Database password', 'Make a new value below. Railway → Postgres service → <b>Database → Query</b>, run <code>ALTER USER postgres WITH PASSWORD \'NEW_VALUE\';</code> then on the Postgres service Variables set <code>POSTGRES_PASSWORD</code> and <code>PGPASSWORD</code> to the same value. boost-desk’s <code>DATABASE_URL</code> is a reference, so it follows — after it redeploys, the Health page should show the database OK. Do this one last, after a fresh backup.', 'db'],
  ];
  // Admin website (/admin): who can sign in with Google, and the one-time Google setup.
  let asData = null;
  async function loadSiteAccess(fresh) {
    const box = $('asBox'); if (!box) return;
    try { asData = fresh ? { ...asData, ...fresh } : await api('/admin/site-access'); } catch (e) { box.textContent = e.message; return; }
    const d = asData, uName = (id) => (d.users.find((u) => u.id === id) || {}).name || '';
    $('asState').outerHTML = `<span id="asState" class="sc-st ${d.google ? 'ok' : 'bad'}">${d.google ? 'Google on' : 'Google not set up'}</span>`;
    box.innerHTML = `<div>A separate website for admins and the COO with just the <b>Main Dashboard</b> and <b>Admin</b>: <a href="/admin" target="_blank" rel="noopener"><b>${esc(d.url)}</b></a> <button type="button" class="sm ghost" data-ascopy="${esc(d.url)}">Copy link</button></div>
      <div class="hint">People below sign in there with their Google (Gmail) account. Admins who use Boost Desk can also open it with Facebook.</div>
      ${d.google ? '' : `<details class="as-setup" open><summary><b>One-time setup (about 5 minutes)</b></summary><ol>
        <li>Open <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">Google Cloud → APIs &amp; Services</a> (any Google account; create a project like “Ads Box Admin”).</li>
        <li><b>OAuth consent screen</b> → External → app name “Ads Box Admin”, your email → Save. Then <b>Publish app</b> (Audience) so any allowed Gmail can sign in — only name and email are asked, so no Google review is needed.</li>
        <li><b>Credentials → Create credentials → OAuth client ID</b> → Web application. Under <i>Authorized redirect URIs</i> add:<br><code class="lcode" data-ascopy="${esc(d.redirectUri)}" title="Tap to copy">${esc(d.redirectUri)}</code></li>
        <li>Copy the <b>Client ID</b> and <b>Client secret</b> into Railway → boost-desk → Variables as <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> (not in chat). After the redeploy this card says “Google on”.</li></ol></details>`}
      <div class="as-list">${d.people.length ? d.people.map((p) => `<div class="skrow"><span><b>${esc(p.name || p.email)}</b>${p.name ? ` <span class="hint">${esc(p.email)}</span>` : ''}<br><span class="hint">${p.linkTo ? 'Acts as ' + esc(uName(p.linkTo) || 'a Boost Desk account') : 'Admin viewer'} · ${p.lastLogin ? 'last sign-in ' + esc(ago(p.lastLogin)) : 'not signed in yet'}</span></span><label class="as-full" title="Can do everything the owner can in Admin: roles, teams, settings, keys, backups"><input type="checkbox" data-asfull="${esc(p.email)}" data-aslink="${esc(p.linkTo || '')}" data-asname="${esc(p.name || '')}" ${p.full ? 'checked' : ''}> Full admin</label><button class="sm ghost danger-t" data-asdel="${esc(p.email)}">Remove</button></div>`).join('') : '<div class="hint">No one yet.</div>'}</div>
      <form class="as-add" id="asForm"><input type="email" id="asEmail" placeholder="name@gmail.com" required aria-label="Gmail address"><input type="text" id="asName" placeholder="Name (optional)" aria-label="Name"><select id="asLink" aria-label="Boost Desk account"><option value="">Admin viewer (no Boost Desk account)</option>${d.users.map((u) => `<option value="${esc(u.id)}">Same as ${esc(u.name)}</option>`).join('')}</select><button type="submit" class="sm">+ Allow</button></form>
      <div class="hint">“Admin viewer” sees every team, task and the Admin pages. “Same as …” signs in as that Boost Desk person (use it for yourself). <b>Full admin</b> adds everything the owner can do (roles, teams, app settings, keys, backups) — give it to the COO.</div>`;
    box.querySelectorAll('[data-asfull]').forEach((x) => x.onchange = async () => { try { loadSiteAccess(await api('/admin/site-access', { method: 'POST', body: { email: x.dataset.asfull, name: x.dataset.asname, linkTo: x.dataset.aslink, full: x.checked } })); toast(x.checked ? 'Full admin on' : 'Full admin off'); } catch (e) { toast(e.message); } });
    $('asForm').onsubmit = async (ev) => { ev.preventDefault(); try { loadSiteAccess(await api('/admin/site-access', { method: 'POST', body: { email: $('asEmail').value, name: $('asName').value, linkTo: $('asLink').value } })); toast('Allowed on the admin website'); } catch (e) { toast(e.message); } };
  }
  $('sGrid').addEventListener('click', async (ev) => {
    const c = ev.target.closest('[data-ascopy]'); if (c) { try { await navigator.clipboard.writeText(c.dataset.ascopy); toast('Copied'); } catch (_) {} return; }
    const del = ev.target.closest('[data-asdel]'); if (del) { if (!confirm(`Remove ${del.dataset.asdel} from the admin website?`)) return; try { loadSiteAccess(await api('/admin/site-access/' + encodeURIComponent(del.dataset.asdel), { method: 'DELETE' })); } catch (e) { toast(e.message); } }
  });
  const randHex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
  async function loadSecurity() {
    let st; try { st = await api('/admin/security'); } catch (e) { const x = $('secBox'); if (x) x.textContent = e.message; return; }
    const bk = st.lastBackup, bx = $('bkBox');
    if (bx) bx.innerHTML = (bk ? `Last backup <b>${esc(ago(bk.at))}</b> · ${bk.sizeMb} MB${bk.sent ? ' · sent to your Telegram' : ''}${bk.error ? `<div class="over">${esc(bk.error)}</div>` : ''}` : '<b>No backup yet.</b>')
      + `<div class="hint">Every night at 03:20 the whole database is saved to one file and sent to your private Telegram chat${st.alertChat ? '' : ' — <b>turn on owner alerts (/alerts code on the Health page) first</b>'}. Facebook logins and API keys inside stay encrypted. Keep the file private: it has your clients and invoices.</div>`;
    const box = $('secBox'); if (!box) return;
    const r = st.rotated || {}, done = SEC_STEPS.filter((x) => r[x[0]]).length;
    // All steps done (and nothing left on the old key): one line, the checklist folded away instead of a long card every visit.
    if (done === SEC_STEPS.length && !(st.oldKey && st.leftOnOld)) { box.innerHTML = `<div class="ok-t">✓ All ${done} secrets changed after the Railway incident of 21 Oct 2026.${st.oldKey ? ' You can delete ENCRYPTION_KEY_OLD in Railway.' : ''}</div><details><summary class="hint">Show the steps</summary><ol class="secl">${SEC_STEPS.map(([k, t]) => `<li class="done"><label><input type="checkbox" data-secdone="${k}" checked> <b>${t}</b> <span class="hint">· done ${esc(new Date(r[k]).toLocaleDateString('en-GB'))}</span></label></li>`).join('')}</ol></details>`; return; }
    box.innerHTML = `<div>Railway had a security incident on 21 Oct 2026 — change these so old copies stop working. <b>${done} of ${SEC_STEPS.length} done.</b> Never paste the values into chat.</div>`
      + (st.oldKey ? `<div class="${st.leftOnOld ? 'over' : 'ok-t'}">ENCRYPTION_KEY_OLD is set · ${st.leftOnOld} value${st.leftOnOld === 1 ? '' : 's'} left on old key${st.leftOnOld ? '' : ' — you can delete ENCRYPTION_KEY_OLD now'}.</div>` : '')
      + `<ol class="secl">${SEC_STEPS.map(([k, t, how, gen]) => `<li class="${r[k] ? 'done' : ''}"><label><input type="checkbox" data-secdone="${k}" ${r[k] ? 'checked' : ''}> <b>${t}</b>${r[k] ? ` <span class="hint">· done ${esc(new Date(r[k]).toLocaleDateString('en-GB'))}</span>` : ''}</label><div class="hint">${how}</div>${gen ? `<div class="secgen"><button class="sm ghost" data-secgen="${gen}">Make new value</button><code class="lcode" data-copy="" hidden></code></div>` : ''}</li>`).join('')}</ol>`;
  }
  // Undo a merge (30 Nov 2026): the owner picks the backup the app sent to Telegram just before the merge; the server says
  // what comes back; the owner types the account's name. Only that merge is undone, nothing else changes.
  async function unmergeFrom(file) {
    toast('Reading the backup…');
    const res = await fetch('/api/admin/unmerge/preview', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file });
    const d = await res.json().catch(() => ({})); if (!res.ok) throw new Error(d.error || 'Could not read that file (' + res.status + ')');
    const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const list = (a, n = 12) => a.slice(0, n).join(', ') + (a.length > n ? ` and ${a.length - n} more` : '');
    if (!d.merges.length && !(d.accounts || []).length) { toast(`Nothing to bring back from this backup (${when(d.backupAt)}): every client in it still exists, and it cannot undo a merge.`); return; }
    // 1 · accounts whose clients were deleted since the backup (only what is missing is added; nothing else changes)
    for (const a of (d.accounts || []).slice().sort((x, y) => y.clients - x.clients)) {
      const msg = `Bring back ${a.clients} deleted client${a.clients === 1 ? '' : 's'} of ${a.name} from the backup of ${when(d.backupAt)}?\n\n• ${list(a.clientNames)}\n• ${a.days} saved days · ${a.invoices} invoices · their notes, tasks and synced spend${a.exists ? '' : `\n• ${a.name}'s account itself (it was removed) — it can sign in again`}`
        + `\n\nOnly what is missing now is added. Nothing that exists is changed. Work done after the backup is not in it. A backup of the current data is sent to your Telegram first.\n\nCancel to see the next account.`;
      if (!confirm(msg)) continue;
      const typed = prompt(`Type ${a.name} to confirm`); if (!typed) return;
      const r = await api('/admin/restore-account', { method: 'POST', body: { token: d.token, account: a.id, confirm: typed } });
      successBadge(`${r.clients} clients of ${a.name} are back`);
      if (r.invoicesSkipped && r.invoicesSkipped.length) toast(`Invoices not brought back because their number was used again: ${r.invoicesSkipped.join(', ')}`);
      return;
    }
    // 2 · a merge made right after this backup
    for (const m of d.merges) {
      const msg = `Undo the merge of ${m.from.name} into ${m.into.name} (${when(m.at)})?\n\n${m.from.name} comes back as its own account with:\n• ${m.clients} clients${m.clientNames.length ? ': ' + list(m.clientNames) : ''}\n• ${m.days} saved days · ${m.adAccounts} ad accounts · ${m.invoices} invoices`
        + (m.separated.length ? `\n• Clients the merge joined, separated again: ${list(m.separated)}` : '')
        + (m.facebookBack.length ? `\n• Facebook accounts of ${m.into.name} removed since, connected again: ${list(m.facebookBack)}` : '')
        + `\n\nEverything else in ${m.into.name} and in every other account stays as it is now. A backup of the current data is sent to your Telegram first.`;
      if (!confirm(msg)) continue;
      const typed = prompt(`Type ${m.from.name} to confirm`); if (!typed) return;
      const r = await api('/admin/unmerge', { method: 'POST', body: { token: d.token, from: m.from.id, confirm: typed } });
      successBadge(`${m.from.name} is its own account again · ${r.clients} clients back`);
      return;
    }
  }
  $('sGrid').addEventListener('change', async (ev) => {
    if (ev.target.id === 'unmFile') { const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (f) { try { await unmergeFrom(f); } catch (e) { toast(e.message); } } return; }
    const t = ev.target.closest('[data-secdone]'); if (!t) return;
    try { await api('/admin/security/done', { method: 'POST', body: { key: t.dataset.secdone, done: t.checked } }); loadSecurity(); } catch (e) { toast(e.message); t.checked = !t.checked; }
  });
  $('sGrid').addEventListener('click', async (ev) => {
    const cp = ev.target.closest('[data-copy]'); if (cp) { try { await navigator.clipboard.writeText(cp.dataset.copy); toast('Key copied'); } catch (_) {} return; }
    const b = ev.target.closest('button'); if (!b) return;
    const k = b.dataset.sgo;
    if (b.dataset.secgen) { const c = b.nextElementSibling, v = randHex(32); c.textContent = v; c.dataset.copy = v; c.hidden = false; c.title = 'Tap to copy'; try { await navigator.clipboard.writeText(v); toast('New value copied — paste it in Railway'); } catch (_) {} return; }
    if (k === 'bknow') { b.disabled = true; b.textContent = 'Backing up…'; try { const r = await api('/admin/backup', { method: 'POST' }); r.error ? toast(r.error) : successBadge(`Backup sent · ${r.sizeMb} MB`); } catch (e) { toast(e.message); } loadSecurity(); b.disabled = false; b.textContent = 'Back up now'; return; }
    if (k === 'unmerge') { $('unmFile').click(); return; }
    if (k === 'invoice') { showTab('payments'); setTimeout(() => $('paySettings').click(), 400); }
    if (k === 'autoreport') $('cAutoBtn').click();
    if (k === 'qr') $('sQrFile').click();
    if (k === 'menu') { openMenuEditor(); return; }
    if (k === 'aikey') { const v = prompt('Paste your Gemini key (from aistudio.google.com) or Claude key (starts with sk-ant-)'); if (!v) return; try { await api('/admin/ai', { method: 'PUT', body: { key: v.trim() } }); successBadge('AI advice is on'); aiReady = true; loadSettings(); } catch (e) { toast(e.message); } return; }
    if (k === 'aikeydel') { if (!confirm('Remove the AI key? AI advice stops working.')) return; try { await api('/admin/ai', { method: 'PUT', body: { key: null } }); toast('AI key removed'); aiReady = false; loadSettings(); } catch (e) { toast(e.message); } return; }
    if (k === 'aron' || k === 'aroff') {
      if (k === 'aroff' && !confirm('Turn auto report off for every Project Manager? Clients stop getting their daily report unless someone sends it by hand.')) return;
      try { paintArAll(await api('/admin/auto-report-all', { method: 'PUT', body: { on: k === 'aron' } })); successBadge('Auto report ' + (k === 'aron' ? 'on' : 'off') + ' for everyone'); } catch (e) { toast(e.message); } return;
    }
    if (k === 'syncon' || k === 'syncoff') { try { await api('/admin/auto-sync', { method: 'PUT', body: { enabled: k === 'syncon' } }); successBadge('Auto sync ' + (k === 'syncon' ? 'on' : 'off') + ' for everyone'); } catch (e) { toast(e.message); } }
  });
  $('sGrid').addEventListener('change', async (ev) => {
    if (ev.target.id !== 'sQrFile') return;
    const f = ev.target.files[0]; if (!f) return;
    if (f.size > 320000) return toast('Picture is too big — under 300 KB please.');
    const data = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
    try { await api('/admin/invoice-qr', { method: 'PUT', body: { qr: data } }); successBadge('QR changed for everyone'); loadSettings(); } catch (e) { toast(e.message); }
  });

  $('logoutBtn').onclick = async () => { if (document.body.dataset.site === 'mb') { await fetch('/mb/logout', { method: 'POST' }); location.href = '/mediabuyer'; return; } await fetch('/auth/logout', { method: 'POST' }); location.href = document.body.dataset.site === 'admin' ? '/admin/login' : '/login'; };

  // While the Dashboard shows a period that includes today, pull fresh numbers every 2 minutes (picks up auto sync).
  setInterval(() => {
    if (document.hidden || $('tab-dashboard').hidden || !me || !dDate) return;
    if (document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if ($('ckDlg').open || $('cDlg').open) return;
    const [, to] = dRange(); if (to < me.today) return;
    loadDay(); loadDash(true);
  }, 120000);

  // ---------- dashboard ----------
  // One control for the period: quick chips + ‹ label › to step. Mode follows the chip.
  let dMode = 'day', dDate = null, dFrom = null, dTo = null, dData = null, dSort = { key: 'spend', asc: false }, dTypeF = '';
  const addD = (d, n) => { const x = parse(d); x.setDate(x.getDate() + n); return iso(x); };
  const monthLabel = (ym) => parse(ym + '-01').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const lastDay = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
  const shortD = (d) => parse(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const taxRate = () => (me && Number.isFinite(me.taxRate) ? me.taxRate : 10);
  const withTax = (v) => Math.round(Math.round(v * 100) * (100 + taxRate()) / 100) / 100;
  function dRange() {
    if (dMode === 'day') return [dDate, dDate];
    if (dMode === 'range') return [dFrom, dTo];
    if (dMode === 'year') { const y = dDate.slice(0, 4); return [y + '-01-01', y + '-12-31']; }
    const ym = dDate.slice(0, 7); return [ym + '-01', ym + '-' + pad(lastDay(ym))];
  }
  const periodLabel = () => dMode === 'day' ? nice(dDate) : dMode === 'month' ? monthLabel(dDate.slice(0, 7)) : dMode === 'year' ? 'Year ' + dDate.slice(0, 4) : `${shortD(dFrom)} – ${shortD(dTo)} ${dTo.slice(0, 4)}`;
  let forceCustom = false;
  function currentPreset() {
    const t = me.today;
    if (dMode === 'range' && forceCustom) return 'custom';
    if (dMode === 'year') return dDate.slice(0, 4) === t.slice(0, 4) ? 'thisYear' : String(Number(t.slice(0, 4)) - 1) === dDate.slice(0, 4) ? 'lastYear' : '';
    if (dMode === 'day') return dDate === t ? 'today' : dDate === addD(t, -1) ? 'yesterday' : '';
    if (dMode === 'month') { const lm = parse(t.slice(0, 8) + '01'); lm.setMonth(lm.getMonth() - 1); return dDate.slice(0, 7) === t.slice(0, 7) ? 'thisMonth' : dDate.slice(0, 7) === iso(lm).slice(0, 7) ? 'lastMonth' : ''; }
    if (dTo === t && dFrom === addD(t, -6)) return '7';
    if (dTo === t && dFrom === addD(t, -29)) return '30';
    return 'custom';
  }
  function applyPreset(v) {
    const t = me.today; forceCustom = false;
    if (v === 'today') { dMode = 'day'; dDate = t; }
    else if (v === 'yesterday') { dMode = 'day'; dDate = addD(t, -1); }
    else if (v === '7' || v === '30') { dMode = 'range'; dTo = t; dFrom = addD(t, -(Number(v) - 1)); }
    else if (v === 'thisMonth') { dMode = 'month'; dDate = t; }
    else if (v === 'thisYear') { dMode = 'year'; dDate = t; }
    else if (v === 'lastYear') { dMode = 'year'; dDate = (Number(t.slice(0, 4)) - 1) + '-06-15'; }
    else if (v === 'lastMonth') { const d = parse(t.slice(0, 8) + '01'); d.setMonth(d.getMonth() - 1); dMode = 'month'; dDate = iso(d); }
    else if (v === 'custom') { openPeriod(true); return; }
    else if (v === 'more') { openPeriod(); return; }
    loadPeriod();
  }
  // The period bar (Dashboard and Orders share one period).
  const loadPeriod = () => (!$('tab-orders').hidden ? loadOrders() : !$('tab-main').hidden ? (mMode === 'pages' ? loadMainPages() : loadMain()) : loadDash());
  function paintPeriod() {
    const pre = currentPreset(), label = periodLabel();
    const atEnd = (dMode === 'day' && dDate >= me.today) || (dMode === 'month' && dDate.slice(0, 7) >= me.today.slice(0, 7)) || (dMode === 'year' && dDate.slice(0, 4) >= me.today.slice(0, 4)) || (dMode === 'range' && dTo >= me.today);
    document.querySelectorAll('.perbar').forEach((bar) => {
      bar.querySelector('.pb-label').textContent = label;
      bar.querySelector('.pb-next').disabled = atEnd;
      const known = [...bar.querySelectorAll('.pb-chips button')].some((b) => b.dataset.preset === pre);
      bar.querySelectorAll('.pb-chips button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.preset === pre || (b.dataset.preset === 'more' && !known))));
    });
  }
  // Period bar sticks to the top of the page while scrolling (Main Dashboard, Dashboard, Orders), with a little motion.
  (function stickyBars() {
    const head = document.querySelector('header.appbar');
    const topGap = () => (head && getComputedStyle(head).position === 'sticky' ? head.offsetHeight + 6 : 10);
    const setTop = () => document.documentElement.style.setProperty('--pb-top', topGap() + 'px');
    setTop(); addEventListener('resize', setTop);
    if (!('IntersectionObserver' in window)) return;
    // While stuck, the bar also shows the page's key totals (they scroll away with the summary).
    const MINI = { 'tab-main': [['mSpend', 'spend'], ['mOrders', 'orders'], ['mCpo', 'per order']], 'tab-orders': [['oCpo', 'per order'], ['oOrders', 'orders'], ['oSpend', 'spend']], 'tab-dashboard': [['dSpend', 'spent'], ['dLive', 'live'], ['dPost', 'post']] };
    document.querySelectorAll('.perbar').forEach((bar) => {
      const sec = bar.closest('section'), spec = sec && MINI[sec.id];
      if (spec) {
        const mini = document.createElement('div'); mini.className = 'pb-mini'; mini.setAttribute('aria-hidden', 'true');
        bar.querySelector('.pb-nav').after(mini);
        // rollTo() draws digit wheels, so read the value it was given (aria-label), not the wheel text.
        const val = (id) => { const el = $(id); return el ? (el.getAttribute('aria-label') || el._roll || el.textContent || '–').trim() : '–'; };
        const fill = () => { mini.innerHTML = spec.map(([id, l]) => `<span><b class="num">${esc(val(id))}</b> ${l}</span>`).join(''); };
        fill(); const mo = new MutationObserver(() => { if (bar.classList.contains('stuck')) fill(); });
        spec.forEach(([id]) => { if ($(id)) mo.observe($(id), { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['aria-label'] }); });
        bar._fill = fill;
      }
      const s2 = document.createElement('div'); s2.className = 'pb-sentinel'; s2.setAttribute('aria-hidden', 'true');
      bar.before(s2);
      const io = new IntersectionObserver(([en]) => {
        const stuck = !en.isIntersecting && en.boundingClientRect.height > 0 && en.boundingClientRect.top < topGap() && en.rootBounds && en.boundingClientRect.bottom < en.rootBounds.bottom;
        if (stuck === bar.classList.contains('stuck')) return;
        bar.classList.toggle('stuck', stuck); if (stuck && bar._fill) bar._fill();
        if (stuck && !calm && bar.animate) bar.animate([{ transform: 'translateY(-14px) scale(.98)', opacity: .4 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' });
      }, { rootMargin: `-${topGap()}px 0px 0px 0px`, threshold: 0 });
      io.observe(s2);
    });
  })();
  document.querySelectorAll('.pb-chips button').forEach((b) => b.onclick = () => applyPreset(b.dataset.preset));
  document.querySelectorAll('.pb-prev').forEach((b) => b.onclick = () => dShift(-1));
  document.querySelectorAll('.pb-next').forEach((b) => b.onclick = () => dShift(1));
  document.querySelectorAll('.pb-pick').forEach((b) => b.onclick = () => openPeriod());
  const dShift = (n) => {
    if (dMode === 'range') { const len = Math.round((parse(dTo) - parse(dFrom)) / 864e5) + 1; dFrom = addD(dFrom, n * len); dTo = addD(dTo, n * len); }
    else if (dMode === 'day') dDate = addD(dDate, n);
    else if (dMode === 'year') dDate = (Number(dDate.slice(0, 4)) + n) + dDate.slice(4);
    else { const d = parse(dDate); d.setDate(1); d.setMonth(d.getMonth() + n); dDate = iso(d); }
    loadPeriod();
  };

  // ---------- floating period filter (bottom of the screen while scrolled down) ----------
  const dock = $('fDock');
  function syncDock(pre = currentPreset()) {
    $('fLabelText').textContent = periodLabel();
    $('fNext').disabled = $('dNext').disabled;
  }
  $('fPrev').onclick = () => dShift(-1); $('fNext').onclick = () => dShift(1);
  $('fLabel').onclick = () => openPeriod();
  let dockShown = false;
  function setDock(show) {
    show = show && !$('tab-dashboard').hidden;
    if (show === dockShown) return;
    dockShown = show; document.body.classList.toggle('has-dock', show || !$('tab-dashboard').hidden);
    if (show) {
      dock.hidden = false; syncDock();
      if (!calm && dock.animate) dock.animate([{ opacity: 0, transform: 'translate(-50%, 24px) scale(.96)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' });
    } else if (!calm && dock.animate) {
      dock.animate([{ opacity: 1, transform: 'translate(-50%, 0)' }, { opacity: 0, transform: 'translate(-50%, 24px) scale(.96)' }], { duration: 260, easing: 'cubic-bezier(.4,0,1,1)' }).onfinish = () => { if (!dockShown) dock.hidden = true; };
    } else dock.hidden = true;
  }
  if ('IntersectionObserver' in window) {
    // The bottom dock is replaced by the period bar sticking to the top of the page (see stickyBars below).
    setDock(false);
  }

  // ---------- period sheet: every way to pick a period, big and in one place ----------
  const presetRange = (v) => {
    const t = me.today;
    if (v === 'today') return [t, t];
    if (v === 'yesterday') { const y = addD(t, -1); return [y, y]; }
    if (v === '7') return [addD(t, -6), t];
    if (v === '30') return [addD(t, -29), t];
    if (v === 'thisMonth') return [t.slice(0, 8) + '01', t];
    if (v === 'lastMonth') { const d = parse(t.slice(0, 8) + '01'); d.setMonth(d.getMonth() - 1); const ym = iso(d).slice(0, 7); return [ym + '-01', ym + '-' + pad(lastDay(ym))]; }
    if (v === 'thisYear') return [t.slice(0, 4) + '-01-01', t];
    if (v === 'lastYear') { const y = Number(t.slice(0, 4)) - 1; return [y + '-01-01', y + '-12-31']; }
  };
  const subText = (v) => {
    const [a, b] = presetRange(v);
    if (v === 'thisYear' || v === 'lastYear') return a.slice(0, 4);
    if (v === 'lastMonth') return monthLabel(a.slice(0, 7));
    if (a === b) return parse(a).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    return `${shortD(a)} – ${shortD(b)}`;
  };
  function openPeriod(custom) {
    const dlg = $('pDlg'), pre = currentPreset(), [from, to] = dRange();
    $('pNow').textContent = periodLabel();
    document.querySelectorAll('#pGrid button').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.preset === pre)); b.querySelector('span').textContent = subText(b.dataset.preset); });
    $('pDay').value = dMode === 'day' ? dDate : ''; $('pDay').max = me.today;
    $('pMonth').value = dMode === 'month' ? dDate.slice(0, 7) : ''; $('pMonth').max = me.today.slice(0, 7);
    $('pFrom').value = from; $('pTo').value = to; $('pFrom').max = $('pTo').max = me.today;
    $('pRange').classList.toggle('on', !!custom || pre === 'custom');
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    if (custom) setTimeout(() => $('pFrom')._btn.focus(), 60);
    if (!calm) document.querySelectorAll('#pGrid button').forEach((b, i) => b.animate([{ opacity: 0, transform: 'translateY(8px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: 40 + i * 30, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
  }
  const closePeriod = () => { const d = $('pDlg'); if (d.open) d.close(); };
  document.querySelectorAll('#pGrid button').forEach((b) => b.onclick = () => { closePeriod(); applyPreset(b.dataset.preset); });
  $('pDay').onchange = () => { if ($('pDay').value) { dMode = 'day'; dDate = $('pDay').value; forceCustom = false; closePeriod(); loadPeriod(); } };
  $('pMonth').onchange = () => { if ($('pMonth').value) { dMode = 'month'; dDate = $('pMonth').value + '-01'; forceCustom = false; closePeriod(); loadPeriod(); } };
  $('pApply').onclick = () => {
    let a = $('pFrom').value, b = $('pTo').value; if (!a || !b) return toast('Pick both dates.');
    if (a > b) [a, b] = [b, a];
    if ((parse(b) - parse(a)) / 864e5 > 366) return toast('Pick at most one year.');
    dMode = 'range'; dFrom = a; dTo = b; forceCustom = true; closePeriod(); loadPeriod();
  };
  $('pFrom')._btn.onfocus = $('pTo')._btn.onfocus = () => $('pRange').classList.add('on');
  $('pDlg').addEventListener('click', (ev) => { if (ev.target === $('pDlg')) closePeriod(); }); // tap outside closes
  $('dDay').onchange = () => { if ($('dDay').value) { dDate = $('dDay').value; loadDash(); } };
  $('dMonth').onchange = () => { if ($('dMonth').value) { dDate = $('dMonth').value + '-01'; loadDash(); } };
  $('dFrom').onchange = () => { if ($('dFrom').value) { dFrom = $('dFrom').value; if (dTo < dFrom) dTo = dFrom; loadDash(); } };
  $('dTo').onchange = () => { if ($('dTo').value) { dTo = $('dTo').value; if (dFrom > dTo) dFrom = dTo; loadDash(); } };
  $('dSearch').oninput = () => renderDash(); $('dShowIdle').onchange = () => renderDash();
  document.querySelectorAll('#dTypeSeg button').forEach((b) => b.onclick = () => {
    dTypeF = b.dataset.type; document.querySelectorAll('#dTypeSeg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); renderDash();
  });
  document.querySelectorAll('.dtable th[data-sort]').forEach((th) => th.onclick = () => {
    const k = th.dataset.sort; dSort = { key: k, asc: dSort.key === k ? !dSort.asc : k === 'name' || k === 'cpr' }; renderDash();
  });

  let dEntries = {}, dPages = {}, dKey = '', dSent = {}; const dOpen = new Set();
  const skelRows = (n) => Array.from({ length: n }, (_, i) => `<tr class="skel"><td colspan="9"><div class="sk" style="--w:${60 + ((i * 37) % 35)}%"></div></td></tr>`).join('');
  async function loadDash(quiet) {
    if (!dDate) dDate = me.today;
    // Sync status and "Spend not matched" follow the day you're looking at (today for longer periods).
    const infoDay = dMode === 'day' ? dDate : me.today;
    if (date !== infoDay) { date = infoDay; loadDay(); }
    const pre = currentPreset();
    paintPeriod();
    syncDock(pre);
    $('dDay').value = dDate; $('dMonth').value = dDate.slice(0, 7);
    const custom = dMode === 'range' && pre === 'custom';
    $('dRangeBox').hidden = !custom; $('dPick').hidden = custom;
    if (dMode === 'range') { $('dFrom').value = dFrom; $('dTo').value = dTo; }
    $('dTable').classList.toggle('oneday', dMode === 'day');
    const [from, to] = dRange();
    $('dTableTitle').textContent = 'Clients · ' + periodLabel() + (dTypeF ? (dTypeF === 'live' ? ' · Live only' : ' · Boost posts only') : '');
    const key = from + '|' + to, samePeriod = key === dKey;
    const dir = !dKey ? 0 : samePeriod ? 0 : (from > dKey.split('|')[0] ? 1 : -1);
    const prevSpend = samePeriod && dData ? Object.fromEntries(dData.clients.map((c) => [c.id, c.spend])) : null;
    // 9) skeleton while a new period loads
    const skel = !samePeriod ? setTimeout(() => { $('dBody').innerHTML = skelRows(5); $('dFoot').innerHTML = ''; document.querySelectorAll('#tab-dashboard .summary .val').forEach((v) => v.classList.add('skel-v')); }, 120) : null;
    try {
      const [d, rows, pg, sr] = await Promise.all([api(`/dashboard?from=${from}&to=${to}`), api(`/entries?from=${from}&to=${to}`).catch(() => []), api(`/dashboard/pages?from=${from}&to=${to}`).catch(() => ({})), api('/sent-reports').catch(() => ({}))]);
      dPages = pg || {}; dSent = sr || {};
      clearTimeout(skel); document.querySelectorAll('.skel-v').forEach((v) => v.classList.remove('skel-v'));
      dData = d; dEntries = {}; dKey = key;
      for (const r of rows) (dEntries[r.client_id] = dEntries[r.client_id] || {})[r.day] = r.data || {};
      renderDash();
      // 5) the new period slides in from the direction you moved
      if (dir && !calm) ['#tab-dashboard .summary', '#dChartPanel', '#dTable tbody'].forEach((sel, i) => { const el = document.querySelector(sel); if (el && !el.hidden) el.animate([{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 520, delay: i * 60, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }); });
      // 2) rows whose spend went up since the last refresh flash green with a "+$" label
      if (prevSpend) dData.clients.forEach((c) => {
        const inc = c.spend - (prevSpend[c.id] || 0);
        if (inc > 0.009) { const tr = document.querySelector(`#dBody tr.drow[data-cid="${c.id}"]`); if (tr) { tr.classList.remove('flash'); void tr.offsetWidth; tr.classList.add('flash'); floatUp(tr.querySelector('td.tot b') || tr, '+' + money(inc), 'up'); } }
      });
    }
    catch (e) { $('dBody').innerHTML = `<tr><td colspan="9" class="muted">${esc(e.message)}</td></tr>`; }
  }

  // Page names under the client (hide raw Page ID numbers and the client's own name).
  // Spend per Facebook Page, when a client's spend came from 2 or more Pages.
  const pageSplit = (c) => {
    const l = (dPages[c.id] || []).map((p) => (dTypeF === 'live' ? { ...p, spend: p.live, post: 0 } : dTypeF === 'post' ? { ...p, spend: p.post, live: 0 } : p)).filter((p) => p.spend > 0.0049).sort((a, b) => b.spend - a.spend);
    return l.length > 1 ? l : null;
  };
  const pageLine = (c) => { const l = pageSplit(c); if (!l) return ''; const top = l.slice(0, 3).map((p) => `${pageLabel(p)} <b>${money(p.spend)}</b>`); return top.join(' · ') + (l.length > 3 ? ` · +${l.length - 3} more` : ''); };
  function pageBlock(c) {
    const l = pageSplit(c); if (!l) return '';
    const tot = l.reduce((a, p) => a + p.spend, 0) || 1;
    return `<div class="pgsplit"><div class="pgsplit-h">Spend by Page</div>${l.map((p, i) => `<div class="pgrow" style="--i:${i}">
      <div class="pgrow-n"><div class="pgrow-t"><b>${pageLabel(p)}</b>${p.pageId ? `<button class="pgname" type="button" data-pgid="${esc(p.pageId)}" data-pgname="${p.named ? esc(p.page) : ''}">${p.named ? 'Rename' : 'Add name'}</button>` : ''}</div><span class="hint">${[p.live > 0 ? 'Live ' + money(p.live) : '', p.post > 0 ? 'Post ' + money(p.post) : ''].filter(Boolean).join(' · ')}</span></div>
      <div class="pgbar"><i style="width:${Math.max(2, p.spend / tot * 100).toFixed(1)}%"></i></div>
      <div class="pgrow-v num"><b>${money(p.spend)}</b><span class="hint">${Math.round(p.spend / tot * 100)}%</span></div></div>`).join('')}</div>`;
  }
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('.pgname'); if (!b) return;
    ev.stopPropagation();
    openPageNames(b.dataset.pgid);
  });
  // All Pages without a name in the period, in one list: open each on Facebook and type its name.
  function openPageNames(first) {
    const rows = [];
    for (const c of dData ? dData.clients : []) for (const p of dPages[c.id] || []) {
      if (!p.pageId || p.named || rows.some((r) => r.id === p.pageId)) continue;
      const ex = (p.list || []).map((x) => x.name).find((n) => n && !/^\d+$/.test(n)) || '';
      rows.push({ id: p.pageId, client: c.name, guess: p.guess || '', ex, spend: p.spend });
    }
    rows.sort((a, b) => (a.id === first ? -1 : b.id === first ? 1 : b.spend - a.spend));
    if (!rows.length) { toast('All Pages in this period have a name.'); return; }
    $('pnList').innerHTML = rows.map((r) => `<div class="pnrow"><div class="pn-h"><b>${esc(r.client)}</b><span class="hint num">Page ID ${esc(r.id)}</span><a class="btn sm" href="https://www.facebook.com/${encodeURIComponent(r.id)}" target="_blank" rel="noopener">Open ↗</a></div>${r.ex ? `<div class="hint pn-ex" title="${esc(r.ex)}">e.g. ${esc(r.ex)}</div>` : ''}<input type="text" data-pn="${esc(r.id)}" maxlength="120" placeholder="The Page’s real name (open it on Facebook to see)" value="">${r.guess ? `<button type="button" class="ghost sm pn-use" data-pnuse="${esc(r.guess)}">Use the guess: ${esc(r.guess)}</button>` : ''}</div>`).join('');
    $('pnList').querySelectorAll('[data-pnuse]').forEach((b) => b.onclick = () => { const i = b.parentElement.querySelector('[data-pn]'); i.value = b.dataset.pnuse; i.focus(); });
    dlgOpen($('pnDlg'));
    setTimeout(() => { const i = $('pnList').querySelector('input'); if (i) i.focus(); }, 80);
  }
  $('pnSave').onclick = async () => {
    const b = $('pnSave'); b.disabled = true; let n = 0;
    try {
      for (const i of $('pnList').querySelectorAll('[data-pn]')) { const v = i.value.trim(); if (!v) continue; await api('/page-names/' + i.dataset.pn, { method: 'PUT', body: { name: v } }); n++; }
      $('pnDlg').close(); dPages = await api(`/dashboard/pages?from=${dRange()[0]}&to=${dRange()[1]}`); renderDash(); successBadge(n ? `${n} Page name${n === 1 ? '' : 's'} saved` : 'Nothing to save');
    } catch (e) { toast(e.message); } finally { b.disabled = false; }
  };
  // Tick / untick a live or the boost post for the report.
  function togglePick(line) {
    const cid = Number(line.dataset.cid), off = offSet(cid, line.dataset.day || dDate), k = line.dataset.pick;
    if (off.has(k)) off.delete(k); else off.add(k);
    line.classList.toggle('off', off.has(k)); line.setAttribute('aria-checked', String(!off.has(k)));
    const lines = [...document.querySelectorAll(`#dBody .dl.pick[data-cid="${cid}"]`)], on = lines.filter((l) => !l.classList.contains('off'));
    const btn = document.querySelector(`#dBody [data-dreport="${cid}"]`), lab = btn && btn.querySelector('.rlabel');
    if (lab) lab.textContent = on.length === lines.length ? '' : on.length ? ` · ${on.length} of ${lines.length} ticked · ${money(on.reduce((a, l) => a + Number(l.dataset.spend), 0))}` : ' · nothing ticked';
    if (!calm && line.animate) line.animate([{ transform: 'scale(.985)' }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' });
  }
  document.addEventListener('click', (ev) => { const l = ev.target.closest('.dl.pick'); if (l && !ev.target.closest('button, input, a')) togglePick(l); });
  document.addEventListener('keydown', (ev) => { if ((ev.key === ' ' || ev.key === 'Enter') && ev.target.classList && ev.target.classList.contains('pick')) { ev.preventDefault(); togglePick(ev.target); } });
  const pageNames = (c) => { const n = c.pages.filter((p) => p !== c.name && !/^\d{6,}$/.test(p)); return n.length > 2 ? n.slice(0, 2).join(' · ') + ` +${n.length - 2}` : n.join(' · '); };
  const hasL = (c) => c.type === 'live' || c.type === 'both', hasP = (c) => c.type === 'post' || c.type === 'both';

  // The breakdown under a client: lives (start time, campaigns, spend) and boost posts — one day, or day by day.
  // Results (messages, engagements…) and cost per result.
  const resName = (n, type) => { type = type || 'result'; if (n === 1) return type; return type === 'person reached' ? 'people reached' : type + 's'; };
  const resText = (n, type) => `${Math.round(n).toLocaleString('en-US')} ${resName(n, type)}`;
  const cpr = (spend, n) => (n > 0 && spend > 0 ? spend / n : null);
  const cprMoney = (v) => (v == null ? '–' : '$' + (v < 0.1 ? v.toFixed(3) : v.toFixed(2)));
  const mergeType = (a, b) => (!a ? b : !b || a === b ? a : 'result');
  function dayParts(c, e) {
    const out = [];
    if (hasL(c) && dTypeF !== 'post') Object.entries(e.lives || {}).sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1)))
      .forEach(([k, l]) => { if (l && Number(l.spend) > 0) out.push({ key: k, kind: 'live', label: 'Live ' + k.slice(1), time: l.time || '', n: l.campaigns || 0, spend: Number(l.spend), results: l.results, resultType: l.resultType, ids: l.ids || [] }); });
    if (dTypeF === 'live') return out;
    if (hasP(c) && Number((e.post || {}).spend) > 0) out.push({ key: 'post', kind: 'post', label: 'Boost post', time: '', n: e.post.campaigns || 0, spend: Number(e.post.spend), results: e.post.results, resultType: e.post.resultType, ids: e.post.ids || [] });
    return out;
  }
  // Unticked lines per client + day: those are left out of the report. Everything starts ticked.
  const dOff = {};
  // Pages left out of a client's report (unticked under the breakdown), per client + period.
  const dSkip = {};
  const skipKey = (cid) => cid + '|' + dRange().join('|');
  const skipSetOf = (cid) => dSkip[skipKey(cid)] || (dSkip[skipKey(cid)] = new Set());
  const reportPages = (c) => (dPages[c.id] || []).map((p) => ({ ...p, amt: dTypeF === 'live' ? p.live : dTypeF === 'post' ? p.post : p.spend })).filter((p) => p.amt > 0.0049).sort((a, b) => b.amt - a.amt);
  function pagePick(c) {
    const l = reportPages(c); if (l.length < 2) return '';
    const off = skipSetOf(c.id); for (const k of [...off]) if (!l.some((p) => p.page === k)) off.delete(k);
    const on = l.filter((p) => !off.has(p.page));
    return `<div class="pgpick"><div class="pgpick-h"><b>Pages in this report</b><span class="hint">${on.length === l.length ? 'Tap a Page to leave it out' : `${on.length} of ${l.length} Pages · ${money(on.reduce((a, p) => a + p.amt, 0))}`}</span></div><div class="pgpick-l">${l.map((p) => `<button type="button" class="pgchip" data-pgcid="${c.id}" data-pgk="${esc(p.page)}" aria-pressed="${!off.has(p.page)}"><span class="tick" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span><span class="pgchip-n">${pageLabel(p)}</span><b class="num">${money(p.amt)}</b></button>`).join('')}</div></div>`;
  }
  function skipList(c) { // what the server needs: Page ID and name of every unticked Page
    const off = skipSetOf(c.id), out = [];
    for (const p of reportPages(c)) if (off.has(p.page)) { if (p.pageId) out.push(p.pageId); out.push(p.page); }
    return out;
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('.pgchip'); if (!b) return;
    const set = skipSetOf(Number(b.dataset.pgcid)), k = b.dataset.pgk;
    if (set.has(k)) set.delete(k); else set.add(k);
    renderDash();
  });
  const offSet = (cid, day) => dOff[cid + '|' + day] || (dOff[cid + '|' + day] = new Set());
  const TICK = '<span class="tick" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>';
  const partLine = (p, pick) => `<div class="dl ln ${p.kind}${pick ? ' pick' + (pick.off.has(p.key) ? ' off' : '') : ''}"${pick ? ` data-pick="${p.key}" data-cid="${pick.cid}"${pick.day ? ` data-day="${pick.day}"` : ''} data-spend="${p.spend}" role="checkbox" tabindex="0" aria-checked="${!pick.off.has(p.key)}" title="Tap to include or leave out of the report"` : ''}>`
    + `<div class="ln-h">${pick ? TICK : ''}<span class="ln-t"><b>${esc(p.label)}</b>${p.time ? `<span class="ln-time num"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>${esc(p.time)}</span>` : ''}${p.n ? `<span class="ln-meta">${p.n} campaign${p.n > 1 ? 's' : ''}</span>` : ''}${p.kind === 'post' && p.results > 0 ? `<span class="dl-r">${esc(resText(p.results, p.resultType))} · <b class="num">${cprMoney(cpr(p.spend, p.results))}</b> each</span>` : ''}</span><b class="ln-v num">${money(p.spend)}</b></div>`
    + `${p.sub ? `<div class="ln-sub">${p.sub}</div>` : ''}</div>`;
  function pickLabel(c) {
    if (dMode === 'year') return '';
    if (dMode !== 'day') { // every day of the period
      const all = []; for (const [d, e] of Object.entries(dEntries[c.id] || {})) for (const p of dayParts(c, e)) all.push({ ...p, off: offSet(c.id, d).has(p.key) });
      const on = all.filter((p) => !p.off);
      return all.length < 2 || on.length === all.length ? '' : on.length ? ` · ${on.length} of ${all.length} ticked · ${money(on.reduce((a, p) => a + p.spend, 0))}` : ' · nothing ticked';
    }
    const parts = dayParts(c, (dEntries[c.id] || {})[dDate] || {}), off = offSet(c.id, dDate), on = parts.filter((p) => !off.has(p.key));
    return parts.length < 2 || on.length === parts.length ? '' : on.length ? ` · ${on.length} of ${parts.length} ticked · ${money(on.reduce((a, p) => a + p.spend, 0))}` : ' · nothing ticked';
  }
  // What Meta says about each campaign (Page, scheduled run time), to show why it counts as live or post.
  const runText = (m) => (m === 'unknown' || m === undefined ? '' : m === null ? 'no end date' : m < 60 ? `${m} min boost` : m < 1440 ? `${Math.floor(m / 60)}h${m % 60 ? ' ' + (m % 60) + 'm' : ''} boost` : `${Math.round(m / 1440)}-day boost`);
  // A Facebook Page's profile picture (falls back to nothing if Meta has none).
  const pagePic = (id, cls = '') => (/^\d{5,20}$/.test(String(id || '')) ? `<img class="pgpic ${cls}" src="/api/page-pic/${esc(id)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : '');
  const pageLabel = (p) => pagePic(p.pageId) + pageName(p);
  const pageName = (p) => (p.named || !p.pageId ? esc(p.page) : p.guess ? `${esc(p.guess)} <span class="hint" title="Page ID ${esc(p.pageId)} — name guessed from the campaign names">…${esc(p.pageId.slice(-4))}</span>` : `Page …${esc(p.pageId.slice(-6))}`);
  const nameBtn = (p) => (p.pageId && !p.named ? `<button class="pgname" type="button" data-pgid="${esc(p.pageId)}" data-pgname="${esc(p.guess || '')}">${p.guess ? 'Save name' : 'Add name'}</button>` : '');
  // One campaign, with a switch to correct live/post by hand (remembered for future syncs and reports).
  const campRow = (x) => !x.id ? '' : `<div class="camp${x.set ? ' set' : ''}"><span class="cn" title="${esc(x.name)}">${esc(x.name || 'Campaign')}</span><span class="hint">${[runText(x.run), money(x.spend), x.set ? 'set by you' : ''].filter(Boolean).join(' · ')}</span><span class="camp-b"><button type="button" class="kbtn" data-camp="${esc(x.id)}" data-to="${x.live ? 'post' : 'live'}" title="Correct this campaign">${x.live ? '📌 It’s a post' : '🔴 It’s a live'}</button>${x.set ? `<button type="button" class="kbtn ghost" data-camp="${esc(x.id)}" data-to="" title="Let the app decide again">Auto</button>` : ''}</span></div>`;
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('.kbtn'); if (!b) return;
    ev.stopPropagation(); b.disabled = true;
    try {
      b.textContent = 'Saving…';
      await api('/kind-override', { method: 'PUT', body: { campaignId: b.dataset.camp, kind: b.dataset.to || null } });
      toast(b.dataset.to === 'post' ? 'Moved to Boost posts' : b.dataset.to === 'live' ? 'Moved to Lives' : 'Back to automatic');
      clients = await api('/clients').catch(() => clients); loadDash(); loadDay();
    } catch (e) { toast(e.message); b.disabled = false; }
  });
  function campMap(c) { const m = {}; for (const p of dPages[c.id] || []) for (const x of p.list || []) if (x.id) m[x.id] = { ...x, p }; return m; }
  function runSummary(list) {
    const runs = [...new Set(list.map((x) => runText(x.run)).filter(Boolean))];
    return runs.length === 1 ? runs[0] : runs.length ? runs.slice(0, 2).join(' / ') : '';
  }
  // One day, grouped: all lives first (with their Page and boost length), then posts split by Page.
  function dayGroups(c, parts, pick) {
    const cm = campMap(c), lives = parts.filter((p) => p.kind === 'live'), posts = parts.filter((p) => p.kind === 'post');
    for (const p of lives) {
      const xs = p.ids.map((id) => cm[id]).filter(Boolean), pages = [...new Map(xs.map((x) => [x.p.page, x.p])).values()];
      p.sub = xs.length ? `${pages.map((pg) => `📄 ${pageLabel(pg)} ${nameBtn(pg)}`).join(' · ')}${runSummary(xs) ? ` <span class="hint">· ${esc(runSummary(xs))}</span>` : ''}<div class="camps">${xs.map(campRow).join('')}</div>` : '';
      p.title = xs.map((x) => x.name).join('\n');
    }
    let html = '';
    if (lives.length) html += `<div class="kgrp live"><div class="kgrp-h"><span>🔴 Lives <span class="hint">${lives.length}</span></span><b class="num">${money(lives.reduce((a, p) => a + p.spend, 0))}</b></div>${lives.map((p) => partLine(p, pick)).join('')}</div>`;
    if (posts.length) {
      const pp = posts[0], pages = (dPages[c.id] || []).filter((p) => p.post > 0.0049).sort((a, b) => b.post - a.post);
      pp.label = 'All posts'; pp.sub = '';
      const rows = pages.map((pg) => { const xs = (pg.list || []).filter((x) => !x.live); return `<div class="psub"><span class="psub-n">📄 ${pageLabel(pg)} ${nameBtn(pg)}<span class="hint"> · ${xs.length} campaign${xs.length === 1 ? '' : 's'}${runSummary(xs) ? ' · ' + esc(runSummary(xs)) : ''}</span></span><b class="num">${money(pg.post)}</b></div><div class="camps psub-c">${xs.map(campRow).join('')}</div>`; }).join('');
      html += `<div class="kgrp post"><div class="kgrp-h"><span>📌 Boost posts</span><b class="num">${money(pp.spend)}</b></div>${partLine(pp, pick)}${pages.length ? `<div class="psubs">${rows}</div>` : ''}</div>`;
    }
    return html;
  }
  // A report sent in the last 48 hours for this client + period: it can be deleted from the Telegram group.
  const sentRec = (c) => dSent[`${c.id}|${dRange().join('|')}`] || null;
  function sentLine(c) {
    const r = sentRec(c); if (!r) return '';
    const t = new Date(r.at), when = t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + (t.toDateString() === new Date().toDateString() ? '' : ' ' + t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
    return `<div class="dsent2"><span><b>✓ Report sent ${esc(when)}</b>${r.by ? ' by ' + esc(r.by) : ''}${r.to ? ` · <span class="hint">${esc(r.to)}</span>` : ''}</span><button type="button" class="danger sm" data-delrep="${c.id}" title="The bot removes its report from the Telegram group (possible for 48 hours after sending)">Delete from group</button></div>`;
  }
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-delrep]'); if (!b) return;
    const cid = Number(b.dataset.delrep), c = dData && dData.clients.find((x) => x.id === cid), r = c && sentRec(c);
    if (!r || !confirm(`Delete the report for ${c.name} · ${periodLabel()} from the Telegram group?${r.count > 1 ? ` (${r.count} messages)` : ''}`)) return;
    b.disabled = true; b.textContent = 'Deleting…';
    try {
      const [from, to] = dRange();
      const x = await api(`/client-report/${cid}/delete`, { method: 'POST', body: { from, to } });
      try { if (from === to && from === date && day && day.entries[cid]) { day.entries[cid].reportSent = null; refreshValues(); } } catch (_) { /* Home tab not loaded */ }
      if (x.failed && !x.deleted) toast('Telegram did not allow deleting it (older than 48 hours, or already deleted). Delete it in the group as an admin.');
      else successBadge(x.failed ? `Deleted ${x.deleted}, ${x.failed} could not be deleted` : 'Report deleted from the group');
      loadTodo(); loadDash();
    } catch (e) { toast(e.message); b.disabled = false; b.textContent = 'Delete from group'; }
  });
  // ---------- ✨ AI advice for one client (Claude) ----------
  let aiReady = null; const aiState = {};
  let aiLang = (() => { try { return localStorage.getItem('aiLang') || 'en'; } catch (_) { return 'en'; } })();
  api('/ai/status').then((x) => { aiReady = !!x.hasKey; }).catch(() => { aiReady = false; });
  const aiKey = (cid) => cid + '|' + dRange().join('|') + '|' + aiLang;
  // Light Markdown: headings, bullets, numbered lines, **bold**.
  function mdLite(t) {
    const out = []; let list = null;
    const inline = (x) => esc(x).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
    for (const raw of String(t || '').split('\n')) {
      const l = raw.trim();
      if (!l) { close(); continue; }
      let m;
      if ((m = l.match(/^#{1,4}\s+(.*)$/))) { close(); out.push(`<h4>${inline(m[1])}</h4>`); }
      else if (/^[-*•]\s*\d+[.)]?\s*$/.test(l) || /^\d+[.)]?$/.test(l)) continue; // a bullet with only a number is an AI formatting slip, not a task
      else if ((m = l.match(/^[-*•]\s+(.*)$/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); }
      else if ((m = l.match(/^\d+[.)]\s+(.*)$/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); }
      else { close(); out.push(`<p>${inline(l)}</p>`); }
    }
    close(); return out.join('');
  }
  function aiBox(c) {
    const st = aiState[aiKey(c.id)]; if (!st) return '';
    const langBtns = `<div class="seg ai-lang" role="group" aria-label="Language"><button type="button" data-ailang="en" aria-pressed="${aiLang === 'en'}">EN</button><button type="button" data-ailang="km" aria-pressed="${aiLang === 'km'}">ខ្មែរ</button></div>`;
    const body = st.loading ? '<div class="ai-load"><span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span> Reading this client\'s numbers…</div>'
      : st.err ? `<div class="note">${esc(st.err)}</div>` : `<div class="ai-text">${mdLite(st.text)}</div>`;
    return `<div class="aibox" data-aicid="${c.id}"><div class="ai-h"><b>✨ AI advice</b><span class="hint">${esc(periodLabel())}${st.cached ? ' · saved answer' : ''}</span><span class="spacer"></span>${langBtns}<button type="button" class="ghost sm" data-airefresh="${c.id}" ${st.loading ? 'disabled' : ''}>↻ New answer</button><button type="button" class="ghost sm" data-aiclose="${c.id}" aria-label="Close AI advice">✕</button></div>${body}
      ${st.loading || st.err ? '' : `<form class="ai-ask" data-aiask="${c.id}"><input type="text" maxlength="300" placeholder="Ask about this client… e.g. Which live time works best?" aria-label="Ask about this client"><button type="submit" class="sm">Ask</button></form>`}</div>`;
  }
  async function runAi(cid, { fresh = false, question = '' } = {}) {
    const k = aiKey(cid), [from, to] = dRange();
    aiState[k] = { loading: true }; renderDash();
    try { const r = await api(`/ai/client/${cid}`, { method: 'POST', body: { from, to, lang: aiLang, fresh, question } }); aiState[k] = { text: r.text, cached: r.cached }; }
    catch (e) { aiState[k] = { err: e.message }; }
    renderDash();
    const box = document.querySelector(`.aibox[data-aicid="${cid}"]`); if (box && !calm && box.animate) box.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
  }
  document.addEventListener('click', (ev) => {
    const go = ev.target.closest('[data-aigo]'); if (go) { ev.stopPropagation(); if (aiReady === false) return toast(me && me.isOwner ? 'Add a Claude or Gemini key in Admin → Settings → AI advice first.' : 'AI advice is not set up yet — ask the app owner.'); const cid = Number(go.dataset.aigo); const st = aiState[aiKey(cid)]; if (st && !st.err) { delete aiState[aiKey(cid)]; renderDash(); return; } runAi(cid); return; }
    const rf = ev.target.closest('[data-airefresh]'); if (rf) { runAi(Number(rf.dataset.airefresh), { fresh: true }); return; }
    const cl = ev.target.closest('[data-aiclose]'); if (cl) { delete aiState[aiKey(Number(cl.dataset.aiclose))]; renderDash(); return; }
    const lg = ev.target.closest('[data-ailang]'); if (lg) { const box = lg.closest('[data-aicid]'); aiLang = lg.dataset.ailang; try { localStorage.setItem('aiLang', aiLang); } catch (_) {} if (box) runAi(Number(box.dataset.aicid)); return; }
  });
  document.addEventListener('submit', (ev) => {
    const f = ev.target.closest('[data-aiask]'); if (!f) return; ev.preventDefault();
    const q = f.querySelector('input').value.trim(); if (q) runAi(Number(f.dataset.aiask), { question: q });
  });
  function detailRow(c) {
    const days = dEntries[c.id] || {};
    let body = '';
    if (dMode === 'day') {
      const e = days[dDate] || {}, parts = dayParts(c, e);
      const pick = parts.length > 1 ? { cid: c.id, off: offSet(c.id, dDate) } : null; // ticks only make sense with 2+ lines
      if (pick) for (const k of [...pick.off]) if (!parts.some((p) => p.key === k)) pick.off.delete(k);
      body = (parts.length ? dayGroups(c, parts, pick) : '<div class="muted">No boost spend on this day.</div>')
        + (e.note ? `<div class="dnote">📝 ${esc(e.note)}</div>` : '')
        + (sentRec(c) ? '' : e.reportSent && e.reportSent.at ? `<div class="dsent">✓ Report sent ${new Date(e.reportSent.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}${e.reportSent.by ? ' by ' + esc(e.reportSent.by) : ''}</div>` : '');
    } else if (dMode === 'year') {
      const months = {};
      for (const d of Object.keys(days)) {
        const parts = dayParts(c, days[d]); if (!parts.length) continue;
        const m = months[d.slice(0, 7)] || (months[d.slice(0, 7)] = { live: 0, post: 0, lives: 0, days: 0, res: 0, resSpend: 0, type: '' });
        m.days++; for (const p of parts) { if (p.kind === 'live') { m.live += p.spend; m.lives++; } else m.post += p.spend; if (p.kind === 'post' && p.results !== undefined) m.resSpend += p.spend; if (p.kind === 'post' && p.results > 0) { m.res += p.results; m.type = mergeType(m.type, p.resultType); } }
      }
      const keys = Object.keys(months).sort().reverse();
      body = keys.length ? keys.map((ym) => { const m = months[ym];
        return `<div class="dl mrow"><span class="dl-n"><b>${esc(monthLabel(ym))}</b><span class="hint"> · ${m.days} day${m.days === 1 ? '' : 's'}${m.lives ? ` · ${m.lives} live${m.lives === 1 ? '' : 's'}` : ''}${m.post ? ` · posts ${money(m.post)}` : ''}</span>${m.res ? `<span class="dl-r">${esc(resText(m.res, m.type))} · <b class="num">${cprMoney(cpr(m.resSpend, m.res))}</b> each</span>` : ''}</span><span></span><span class="dl-v"><span class="muted">$</span><span class="box num">${(m.live + m.post).toFixed(2)}</span></span></div>`;
      }).join('') : '<div class="muted">No boost spend this year.</div>';
    } else {
      const list = Object.keys(days).sort().reverse().map((d) => ({ d, parts: dayParts(c, days[d]) })).filter((x) => x.parts.length);
      const many = list.reduce((a, x) => a + x.parts.length, 0) > 1; // ticks: leave a live or post of any day out of the report
      body = list.length ? list.map((x) => {
        const tot = x.parts.reduce((s2, p) => s2 + p.spend, 0), pick = many ? { cid: c.id, off: offSet(c.id, x.d), day: x.d } : null;
        return `<div class="dday"><div class="dday-h"><b>${esc(nice(x.d).replace(/ \d{4}$/, ''))}</b><span class="num">${money(tot)}</span></div>${x.parts.map((p) => partLine(p, pick)).join('')}</div>`;
      }).join('') : '<div class="muted">No boost spend in this period.</div>';
    }
    return `<tr class="dexp"><td colspan="9"><div class="dexp-in">${dMode === 'day' ? '' : pageBlock(c)}${body}${sentLine(c)}${aiBox(c)}${pagePick(c)}<div class="dexp-foot"><button type="button" class="aibtn" data-aigo="${c.id}">✨ AI advice</button><span class="spacer"></span><button class="primary${sentFlash && sentFlash.cid === c.id && Date.now() < sentFlash.until ? ' sent-ok' : ''}" data-dreport="${c.id}"><span class="plane"><svg class="pl" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.5 11.2 3.4 3.1a.9.9 0 0 0-1.2 1.1L4.6 11 2.2 17.8a.9.9 0 0 0 1.2 1.1l18.1-8.1a.9.9 0 0 0 0-1.6Z" fill="currentColor"/><path d="M4.6 11h7" stroke="rgba(0,0,0,.25)" stroke-width="1.4" stroke-linecap="round"/></svg></span> Send ${dTypeF === 'post' ? 'post ' : dTypeF === 'live' ? 'live ' : ''}report · ${esc(periodLabel())}<span class="rlabel">${pickLabel(c)}${(() => { const l = reportPages(c), n = l.filter((p) => !skipSetOf(c.id).has(p.page)).length; return l.length > 1 && n < l.length ? ` · ${n} of ${l.length} Pages` : ''; })()}</span></button></div></div></td></tr>`;
  }

  // ---------- open / close motion ----------
  const ease = 'cubic-bezier(.22,1,.36,1)';
  const PLANE_SVG = `<svg class="pl" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.5 11.2 3.4 3.1a.9.9 0 0 0-1.2 1.1L4.6 11 2.2 17.8a.9.9 0 0 0 1.2 1.1l18.1-8.1a.9.9 0 0 0 0-1.6Z" fill="currentColor"/><path d="M4.6 11h7" stroke="rgba(0,0,0,.25)" stroke-width="1.4" stroke-linecap="round"/></svg>`;
  // The breakdown unfolds, and each live / post line slides in one after another.
  function unfoldClient(id) {
    const tr = document.querySelector(`#dBody tr.drow[data-cid="${id}"]`), box = tr && tr.nextElementSibling && tr.nextElementSibling.querySelector('.dexp-in');
    if (!box || calm || !box.animate) return;
    const h = box.offsetHeight;
    box.style.overflow = 'hidden';
    const a = box.animate([{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }], { duration: Math.min(620, 380 + h / 4), easing: ease });
    a.onfinish = a.oncancel = () => { box.style.overflow = ''; };
    const chev = tr.querySelector('.chev');
    if (chev) chev.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(90deg)' }], { duration: 380, easing: ease });
    tr.querySelectorAll('td').forEach((td) => td.animate([{ backgroundColor: 'transparent' }, {}], { duration: 380, easing: 'ease' }));
    [...box.querySelectorAll('.dl, .dday-h, .dnote, .dsent, .dexp-foot')].slice(0, 24).forEach((el, i) => el.animate(
      [{ opacity: 0, transform: 'translateY(8px) scale(.985)' }, { opacity: 1, transform: 'none' }],
      { duration: 460, delay: 40 + i * 40, easing: ease, fill: 'backwards' }));
  }
  // A paper plane swings out past the right edge, loops back in and lands with a little spin, leaving a dotted trail.
  function flyPlane(from, to, { duration = 1150 } = {}) {
    return new Promise((resolve) => {
      if (calm || !document.body.animate) return resolve();
      const sx = scrollX, sy = scrollY;
      const x0 = from.left + from.width / 2 + sx, y0 = from.top + from.height / 2 + sy;
      const x1 = to.left + to.width / 2 + sx, y1 = to.top + to.height / 2 + sy;
      const R = Math.min(Math.max(x0, x1) + 330, sx + innerWidth + 30);                 // out to the right
      const down = y1 > y0;
      const c1 = { x: R, y: y0 + (down ? -70 : 50) }, c2 = { x: R + 10, y: y1 + (down ? 60 : -70) };
      const pt = (t) => { const u = 1 - t; return { x: u * u * u * x0 + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * x1, y: u * u * u * y0 + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * y1 }; };
      const tan = (t) => { const u = 1 - t; return Math.atan2(3 * u * u * (c1.y - y0) + 6 * u * t * (c2.y - c1.y) + 3 * t * t * (y1 - c2.y), 3 * u * u * (c1.x - x0) + 6 * u * t * (c2.x - c1.x) + 3 * t * t * (x1 - c2.x)) * 180 / Math.PI; };
      const size0 = Math.max(12, from.height), size1 = Math.max(12, to.height);
      const p = document.createElement('div'); p.className = 'flyplane'; p.innerHTML = PLANE_SVG; document.body.appendChild(p);
      const N = 64, frames = []; let prev = null, turn = 0;
      for (let i = 0; i <= N; i++) {
        const t = i / N, q = pt(t);
        let a = tan(Math.min(Math.max(t, .02), .9));
        if (prev != null) { while (a - prev > 180) a -= 360; while (a - prev < -180) a += 360; }  // keep rotation continuous
        prev = a; if (t > .9) a = prev + (Math.round(prev / 360 + .5) * 360 - prev) * ((t - .9) / .1);  // spin upright to land
        turn = a;
        const sc = (size0 + (size1 - size0) * t) / 20 * (1 + Math.sin(t * Math.PI) * .7);
        frames.push({ transform: `translate(${q.x - 10}px, ${q.y - 10}px) rotate(${a}deg) scale(${sc})`, offset: t });
      }
      const anim = p.animate(frames, { duration, easing: 'cubic-bezier(.4,.05,.25,1)' });
      for (let i = 1; i < 16; i++) {
        const t = i / 16, q = pt(t), d = document.createElement('i'); d.className = 'trail'; document.body.appendChild(d);
        d.style.left = q.x + 'px'; d.style.top = q.y + 'px';
        d.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: .9, transform: 'scale(1)', offset: .2 }, { opacity: 0, transform: 'scale(.3)' }],
          { duration: 750, delay: duration * t * .8, easing: 'ease-out', fill: 'both' }).onfinish = () => d.remove();
      }
      const done = () => { p.remove(); resolve(); };
      anim.onfinish = done; anim.oncancel = done;
    });
  }
  const pop = (el) => { if (el && !calm && el.animate) el.animate([{ transform: 'scale(.4) rotate(-20deg)', opacity: 0 }, { transform: 'scale(1.15) rotate(4deg)', opacity: 1, offset: .6 }, { transform: 'none' }], { duration: 520, easing: ease }); };

  // Open: the plane leaves the Report button and lands in Send report, which then shines.
  function planeToSend(id, from) {
    const btn = document.querySelector(`#dBody [data-dreport="${id}"]`); if (!btn) return;
    const slot = btn.querySelector('.plane');
    const land = () => {
      slot.style.visibility = ''; pop(slot);
      btn.classList.remove('glow', 'shine'); void btn.offsetWidth; btn.classList.add('glow', 'shine');
      const r = btn.getBoundingClientRect();
      if (r.bottom > innerHeight - 70 || r.top < 70) btn.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
    };
    if (calm || !from) return land();
    slot.style.visibility = 'hidden';
    setTimeout(() => flyPlane(from, slot.getBoundingClientRect()).then(land), 160); // let the breakdown unfold first
  }
  // Close: the plane takes off from Send report, the breakdown folds up, and it lands back in Report.
  function collapseClient(id, tr) {
    const box = tr.nextElementSibling && tr.nextElementSibling.querySelector('.dexp-in');
    const slot = box && box.querySelector('[data-dreport] .plane'), from = slot && slot.getBoundingClientRect();
    if (slot) slot.style.visibility = 'hidden';
    const reopen = () => {
      dOpen.delete(id); renderDash();
      const rb = document.querySelector(`#dBody [data-report="${id}"]`), rp = rb && rb.querySelector('.plane');
      if (!rp || calm || !from) return;
      rp.style.visibility = 'hidden';
      flyPlane(from, rp.getBoundingClientRect(), { duration: 1050 }).then(() => { rp.style.visibility = ''; pop(rp); rb.animate && rb.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'none' }], { duration: 320, easing: ease }); });
    };
    if (!box || calm || !box.animate) return reopen();
    box.style.overflow = 'hidden';
    const chev = tr.querySelector('.chev');
    if (chev) chev.animate([{ transform: 'rotate(90deg)' }, { transform: 'rotate(0deg)' }], { duration: 340, easing: ease, fill: 'forwards' });
    const hh = box.offsetHeight;
    const a = box.animate([{ height: hh + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: Math.min(460, 280 + hh / 6), easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' });
    a.onfinish = reopen; a.oncancel = reopen;
  }

  // 3) "Live now": today, a live started less than 2 hours ago.
  function liveNow(c) {
    if (dMode !== 'day' || dDate !== me.today) return false;
    const e = (dEntries[c.id] || {})[dDate] || {}, now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
    return Object.values(e.lives || {}).some((l) => { if (!l || !(Number(l.spend) > 0) || !/^\d{1,2}:\d{2}$/.test(l.time || '')) return false; const [h, m] = l.time.split(':').map(Number), d = mins - (h * 60 + m); return d >= 0 && d <= 120; });
  }

  // Live / Post filter: show only that kind of spend (a client doing both keeps just that part).
  function kindDaySpend(c, e) {
    let live = 0, post = 0;
    if (hasL(c)) for (const l of Object.values(e.lives || {})) live += Number(l && l.spend) || 0;
    if (hasP(c)) post += Number((e.post || {}).spend) || 0;
    return { live, post };
  }
  function viewOf(c) {
    if (!dTypeF) return c;
    const days = Object.values(dEntries[c.id] || {}).filter((e) => kindDaySpend(c, e)[dTypeF] > 0.0049).length;
    if (dTypeF === 'live') return { ...c, spend: c.liveSpend, postSpend: 0, results: 0, resSpend: 0, days };
    return { ...c, spend: c.postSpend, liveSpend: 0, lives: 0, days };
  }
  let rowsKey = '';
  function renderDash() {
    if (!dData) return;
    const rk = `${dData.from}|${dData.to}|${dTypeF}`, rowsEnter = rk !== rowsKey; rowsKey = rk; // rows slide in only when the period changes
    $('dTableTitle').textContent = 'Clients · ' + periodLabel() + (dTypeF ? (dTypeF === 'live' ? ' · Live only' : ' · Boost posts only') : '');
    const q = $('dSearch').value.trim().toLowerCase(), idle = !$('dShowIdle').checked; // all clients by default
    let list = dData.clients.filter((c) => !dTypeF || (dTypeF === 'live' ? hasL(c) : hasP(c))).map(viewOf)
      .map((c) => ({ ...c, perDay: c.days ? c.spend / c.days : 0, cprV: cpr(c.resSpend, c.results) }))
      .filter((c) => !c.archived || c.spend > 0)
      .filter((c) => idle || c.spend > 0)
      .filter((c) => !q || [c.name, ...c.pages].some((x) => x.toLowerCase().includes(q)));
    const k = dSort.key, dir = dSort.asc ? 1 : -1;
    list.sort((a, b) => ((b.spend > 0) - (a.spend > 0)) || (k === 'name' ? a.name.localeCompare(b.name) * dir : k === 'cpr' ? ((a.cprV == null) - (b.cprV == null)) || (a.cprV - b.cprV) * dir : (a[k] - b[k]) * dir) || a.name.localeCompare(b.name));
    document.querySelectorAll('.dtable th[data-sort]').forEach((th) => { th.classList.toggle('sorted', th.dataset.sort === k); th.classList.toggle('asc', th.dataset.sort === k && dSort.asc); });

    const t = list.reduce((a, c) => ({ spend: a.spend + c.spend, live: a.live + c.liveSpend, post: a.post + c.postSpend, lives: a.lives + c.lives, active: a.active + (c.spend > 0 ? 1 : 0), posters: a.posters + (c.postSpend > 0 ? 1 : 0), res: a.res + (c.results || 0), resSpend: a.resSpend + (c.results > 0 ? c.resSpend : 0), type: c.results > 0 ? mergeType(a.type, c.resultType) : a.type }), { spend: 0, live: 0, post: 0, lives: 0, active: 0, posters: 0, res: 0, resSpend: 0, type: '' });
    const tCpr = cpr(t.resSpend, t.res);
    rollTo($('dSpend'), money(t.spend));
    $('dTax').textContent = t.spend && taxRate() ? `With tax ${taxRate()}%: ${money(withTax(t.spend))}` : '';
    rollTo($('dLive'), money(t.live)); $('dLives').textContent = `${t.lives} live${t.lives === 1 ? '' : 's'}`;
    rollTo($('dPost'), money(t.post)); $('dPosts').textContent = `${t.posters} client${t.posters === 1 ? '' : 's'} boosted posts`;
    rollTo($('dActive'), String(t.active)); $('dActiveSub').textContent = `of ${dData.clients.filter((c) => !c.archived).length} clients`;
    rollTo($('dCpr'), tCpr == null ? '–' : cprMoney(tCpr));
    $('dRes').textContent = t.res ? (t.type === 'result' ? `${Math.round(t.res).toLocaleString('en-US')} results (mixed types)` : resText(t.res, t.type)) : 'Sync from Meta to load results';
    // empty period: say what to do instead of a row of zeros
    { const sum = $('dSpend').closest('.summary'); if (sum) { sum.classList.toggle('is-empty', !(t.spend > 0)); let n = $('dEmptyNote'); if (!n) { n = document.createElement('div'); n.id = 'dEmptyNote'; n.className = 'sum-empty'; sum.insertAdjacentElement('afterend', n); }
      n.hidden = t.spend > 0; n.innerHTML = t.spend > 0 ? '' : 'Nothing synced for this period yet — tap <b>Sync from Meta</b> to pull the spend.'; } }

    const top = Math.max(0.01, ...list.map((c) => c.spend));
    const dash = '<span class="muted">–</span>';
    $('dBody').innerHTML = list.map((c, i) => {
      const share = t.spend ? c.spend / t.spend * 100 : 0, pg = pageNames(c);
      const tags = (hasL(c) ? (liveNow(c) ? '<span class="chip livenow" title="A live started in the last 2 hours">Live now</span>' : '<span class="chip live">Live</span>') : '') + (hasP(c) ? '<span class="chip post">Post</span>' : '');
      const open = dOpen.has(c.id);
      return `<tr data-cid="${c.id}" style="--i:${Math.min(i, 14)}" class="drow${rowsEnter ? ' enter' : ''}${open ? ' open' : ''}${c.spend > 0 ? '' : ' nospend'}" tabindex="0" aria-expanded="${open}">
        <td class="cname"><div class="nm"><span class="chev" aria-hidden="true">›</span><span class="avatar sm cav" aria-hidden="true">${esc(String(c.name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase())}${(() => { try { const cc = clients.find((x) => x.id === c.id); const top = (dPages[c.id] || []).filter((p) => p && p.pageId).sort((a, b) => (b.spend || 0) - (a.spend || 0))[0]; return pagePic((top && top.pageId) || clientPageId(cc || c), 'av'); } catch (_) { return ''; } })()}</span><div class="nm-t"><b>${esc(c.name)}</b><span class="nm-s">${tags}${PM_ST[pmStatus[c.id]] ? `<span class="pmh-st ${PM_ST[pmStatus[c.id]][0]}">${esc(PM_ST[pmStatus[c.id]][1])}</span>` : ''}</span></div></div>${pageSplit(c) ? `<div class="pg pgmoney">${pageLine(c)}</div>` : pg ? `<div class="pg">${esc(pg)}</div>` : ''}</td>
        <td class="r num" data-l="Lives">${hasL(c) && c.lives ? c.lives : dash}</td>
        <td class="r num" data-l="Live">${c.liveSpend > 0 ? money(c.liveSpend) : dash}</td>
        <td class="r num" data-l="Post">${c.postSpend > 0 ? money(c.postSpend) : dash}</td>
        <td class="r num multi" data-l="Days">${c.days || dash}</td>
        <td class="r num multi" data-l="Per day">${c.days ? money(c.perDay) : dash}</td>
        <td class="r num cprc" data-l="Post cost / result">${c.cprV != null ? `<b>${cprMoney(c.cprV)}</b><div class="hint">${esc(resText(c.results, c.resultType))}</div>` : dash}</td>
        <td class="r num tot" data-l="Total"><b>${money(c.spend)}</b>${c.spend && taxRate() ? `<div class="hint">+tax ${money(withTax(c.spend))}</div>` : ''}</td>
        <td class="actc">${open ? '' : `<button class="rbtn${c.telegram ? ' tg' : ''}" data-report="${c.id}" title="${c.telegram ? 'Preview and send to the client\u2019s Telegram group' : 'No Telegram group yet \u2014 you can copy the report'}"><span class="plane"><svg class="pl" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.5 11.2 3.4 3.1a.9.9 0 0 0-1.2 1.1L4.6 11 2.2 17.8a.9.9 0 0 0 1.2 1.1l18.1-8.1a.9.9 0 0 0 0-1.6Z" fill="currentColor"/><path d="M4.6 11h7" stroke="rgba(0,0,0,.25)" stroke-width="1.4" stroke-linecap="round"/></svg></span> Report</button>`}</td></tr>${open ? detailRow(c) : ''}`;
    }).join('') || `<tr><td colspan="9" class="empty-row">${dData.clients.length ? 'No client spend for this period.' : 'No clients yet. Add them in the Clients tab.'}</td></tr>`;
    $('dFoot').innerHTML = list.length > 1 ? `<tr><td>Total · ${list.length} clients</td><td class="r num" data-l="Lives">${t.lives}</td><td class="r num" data-l="Live">${money(t.live)}</td><td class="r num" data-l="Post">${money(t.post)}</td><td class="multi"></td><td class="multi"></td><td class="r num cprc" data-l="Post cost / result">${tCpr != null ? `<b>${cprMoney(tCpr)}</b><div class="hint">${t.type === 'result' ? Math.round(t.res).toLocaleString('en-US') + ' results' : esc(resText(t.res, t.type))}</div>` : ''}</td><td class="r num tot" data-l="Total"><b>${money(t.spend)}</b>${taxRate() ? `<div class="hint">+tax ${money(withTax(t.spend))}</div>` : ''}</td><td></td></tr>` : '';
    document.querySelectorAll('#dBody tr.drow').forEach((tr) => {
      const toggle = () => {
        const id = Number(tr.dataset.cid), opening = !dOpen.has(id);
        if (!opening) return collapseClient(id, tr);
        const rp = tr.querySelector('[data-report] .plane'), from = rp && rp.getBoundingClientRect();
        dOpen.add(id); renderDash(); unfoldClient(id); planeToSend(id, from);
      };
      tr.onclick = (ev) => { if (!ev.target.closest('button')) toggle(); };
      tr.onkeydown = (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === tr) { ev.preventDefault(); toggle(); } };
    });
    document.querySelectorAll('#dBody [data-dreport]').forEach((b) => b.onclick = () => {
      const [from, to] = dRange(), cid = Number(b.dataset.dreport);
      const lines = [...document.querySelectorAll(`#dBody .dl.pick[data-cid="${cid}"]`)], on = lines.filter((l) => !l.classList.contains('off')).map((l) => l.dataset.pick);
      if (lines.length && !on.length) return toast('Tick at least one line to send.');
      const c = dData.clients.find((x) => x.id === cid), pl = c ? reportPages(c) : [], skip = c ? skipList(c) : [];
      if (pl.length > 1 && pl.every((p) => skipSetOf(cid).has(p.page))) return toast('Tick at least one Page to send.');
      // One day: the ticked lines. Longer periods: the unticked lines of each day ('!day:key').
      const multi = lines.some((l) => l.dataset.day);
      const parts = !lines.length || on.length === lines.length ? null : multi ? lines.filter((l) => l.classList.contains('off')).map((l) => `!${l.dataset.day}:${l.dataset.pick}`) : on;
      openReportDlg({ kind: 'client', cid, from, to, label: periodLabel(), only: dTypeF, parts, skip: skip.length ? skip : null });
    });
    document.querySelectorAll('#dBody [data-report]').forEach((b) => b.onclick = () => {
      const [from, to] = dRange(); openReportDlg({ kind: 'client', cid: Number(b.dataset.report), from, to, label: periodLabel(), only: dTypeF });
    });

    // Daily chart for months and ranges, filtered to the visible clients.
    $('dChartPanel').hidden = dMode === 'day';
    if (dMode !== 'day') {
      const ids = new Set(list.map((c) => c.id));
      let days = dData.days.map((d) => ({ day: d.day, spend: dData.clients.filter((c) => ids.has(c.id)).reduce((s, c) => s + (dTypeF ? kindDaySpend(c, (dEntries[c.id] || {})[d.day] || {})[dTypeF] : (c.daily[d.day] || 0)), 0) }));
      if (dMode === 'year') { // one bar per month
        const by = {}; for (const d of days) by[d.day.slice(0, 7)] = (by[d.day.slice(0, 7)] || 0) + d.spend;
        const y = dDate.slice(0, 4);
        days = Array.from({ length: 12 }, (_, i) => { const ym = y + '-' + pad(i + 1); return { day: ym + '-01', ym, spend: by[ym] || 0 }; });
      }
      const max = Math.max(1, ...days.map((d) => d.spend));
      $('dChartTitle').textContent = dMode === 'year' ? 'Spend per month' : 'Spend per day';
      $('dChartHint').textContent = dMode === 'year' ? 'Tap a bar to see that month' : 'Tap a bar to see that day';
      const chartHtml = days.map((d, i) => `<button style="--i:${i}" class="col${(d.ym ? d.ym === me.today.slice(0, 7) : d.day === me.today) ? ' today' : ''}" data-day="${d.day}"  aria-label="${nice(d.day)}: ${money(d.spend)}"><span class="b" style="height:${Math.max(1, d.spend / max * 100)}%" data-tip="${esc(d.ym ? monthLabel(d.ym) : nice(d.day).replace(/ \d{4}$/, ''))} · ${money(d.spend)}"></span><span class="d">${d.ym ? parse(d.day).toLocaleDateString('en-GB', { month: 'short' }) : Number(d.day.slice(8))}</span></button>`).join('');
      if ($('dChart')._html !== chartHtml) { $('dChart').innerHTML = chartHtml; $('dChart')._html = chartHtml; }
      document.querySelectorAll('#dChart .col').forEach((b) => b.onclick = () => { dMode = dMode === 'year' ? 'month' : 'day'; dDate = b.dataset.day; loadDash(); });
    }
  }

  // ---------- report dialog (Home + Dashboard + team summary) ----------
  let ckTarget = null;
  // Edit a line's amount in the report text and the Total (+Tax) line recalculates — one-day reports only
  // (the lines that start with 🔴 Live / 📌 Boost post, each ending in an amount).
  const fmtUsd = (n) => '$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function recalcReportText() {
    const ta = $('ckText'); if (!ta) return;
    const lines = ta.value.split('\n'), ti = lines.findIndex((l) => /^💰 Total:/.test(l));
    if (ti < 0 || lines.some((l) => /^📅 /.test(l))) return; // multi-day reports keep their own totals
    let total = 0, n = 0;
    for (const l of lines) { if (!/^(🔴|📌)/.test(l)) continue; const m = l.match(/\$\s?(-?[\d,]*\.?\d+)\s*$/); if (m) { total += Number(m[1].replace(/,/g, '')) || 0; n++; } }
    if (!n) return;
    const cents = Math.round(total * 100), rate = taxRate();
    const line = cents > 0 && rate ? `💰 Total: ${fmtUsd(cents / 100)} +Tax ${rate}% = ${fmtUsd(Math.round(cents * (100 + rate) / 100) / 100)}` : `💰 Total: ${fmtUsd(cents / 100)}`;
    if (lines[ti] === line) return;
    const pos = ta.selectionStart; lines[ti] = line; ta.value = lines.join('\n'); try { ta.setSelectionRange(pos, pos); } catch (_) {}
    const h = $('ckRecalc'); if (h) { h.hidden = false; clearTimeout(h._t); h._t = setTimeout(() => { h.hidden = true; }, 1800); }
  }
  if ($('ckText')) $('ckText').addEventListener('input', recalcReportText);
  const ckOrders = () => { const el = $('ckOrders'); return el ? el.checked : true; };
  try { const v = localStorage.getItem('bd:ckOrders'); if (v === '0' && $('ckOrders')) $('ckOrders').checked = false; } catch (_) {}
  if ($('ckOrders')) $('ckOrders').onchange = () => { try { localStorage.setItem('bd:ckOrders', ckOrders() ? '1' : '0'); } catch (_) {} if (ckTarget && ckTarget.kind === 'client') openReportDlg({ ...ckTarget }); };
  // ---------- Reports page: every client's report for one day ----------
  let rpDay = '', rpFilter = 'all', rpData = null;
  async function loadReports() {
    const body = $('rpBody'); if (!body) return;
    try { rpData = await api('/reports/status' + (rpDay ? '?day=' + rpDay : '')); } catch (e) { body.innerHTML = `<tr><td colspan="6" class="hint">${esc(e.message)}</td></tr>`; return; }
    rpDay = rpData.day; paintReports();
  }
  function paintReports() {
    const d = rpData, t = d.totals, isToday = d.day === d.today, hm = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    $('rpDay').value = d.day; $('rpDay').max = d.today; $('rpNext').disabled = isToday;
    $('rpSub').textContent = `${nice(d.day)} · sent ${t.sent} of ${t.sent + t.unsent} with spend${t.unsent ? ` · ${t.unsent} still to send` : t.sent ? ' · all sent ✓' : ''}`;
    const F = [['all', 'All', t.clients, ''], ['unsent', 'Not sent', t.unsent, 'bad'], ['sent', 'Sent', t.sent, 'ok'], ['nogroup', 'No Telegram group', t.nogroup, 'warn'], ['nospend', 'No spend', t.nospend, '']];
    $('rpFilters').innerHTML = F.filter((f) => f[0] === 'all' || f[2]).map(([k, l, n, c]) => `<button type="button" class="rp-f ${c}" data-rpf="${k}" aria-pressed="${rpFilter === k}">${l} <b>${n}</b></button>`).join('') + `<span class="hint rp-auto">${d.auto.on ? `Auto report on · ${esc(d.auto.time)}` : 'Auto report off — turn it on in Settings'}</span>`;
    $('rpFilters').querySelectorAll('[data-rpf]').forEach((b) => b.onclick = () => { rpFilter = b.dataset.rpf; paintReports(); });
    const note = $('rpNote'); note.hidden = d.bot; if (!d.bot) note.innerHTML = '⚠ Telegram is not set up on the server, so reports cannot be sent from here yet.';
    const sa = $('rpSendAll'); sa.disabled = !t.unsent || !d.bot; sa.textContent = t.unsent ? `✈ Send all ${t.unsent} unsent` : '✓ Nothing to send';
    const rows = d.rows.filter((r) => rpFilter === 'all' || r.status === rpFilter);
    const ST = { sent: (r) => `<span class="rp-st ok">✓ Sent ${hm(r.sent.at)}${r.sent.by ? ' · ' + esc(r.sent.by) : ''}</span>`, unsent: () => `<span class="rp-st bad">● Not sent</span>`, nogroup: (r) => `<span class="rp-st warn">⚠ No Telegram group</span>${r.spend > 0 ? '<small class="hint">has spend — link a group first</small>' : ''}`, nospend: () => '<span class="rp-st mute">No spend — nothing to report</span>' };
    $('rpBody').innerHTML = rows.length ? rows.map((r) => `<tr class="rp-r ${r.status}" data-rpc="${r.id}">
      <th scope="row"><span class="rp-cl"><span class="cr-av" aria-hidden="true">${esc(String(r.name || '?').trim().slice(0, 1).toUpperCase())}${pagePic(r.page, 'av')}</span><span class="rp-n"><b title="${esc(r.name)}">${esc(r.name)}</b><span class="hint">${typeTags(r.type)}${r.group ? ` ✈ ${esc(r.group)}` : ''}${r.lives ? ` · ${r.lives} live${r.lives === 1 ? '' : 's'}` : ''}</span></span></span></th>
      <td class="num"><b>${r.spend > 0 ? money(r.spend) : '–'}</b></td>
      <td class="num">${r.orders != null ? r.orders : '–'}</td>
      <td class="num">${r.cpo != null ? money(r.cpo) : '–'}</td>
      <td>${ST[r.status](r)}</td>
      <td class="rp-act">${r.status === 'nogroup' ? '<button type="button" class="sm" data-rpopen>Open client</button>' : `<button type="button" class="sm" data-rpview>${r.status === 'sent' ? 'Send again' : 'Preview'}</button>${r.status === 'unsent' ? '<button type="button" class="sm primary" data-rpsend>✈ Send</button>' : ''}`}</td></tr>`).join('')
      : `<tr><td colspan="6" class="hint rp-empty">${d.rows.length ? 'Nothing in this filter.' : 'No clients yet — add one in Clients.'}</td></tr>`;
    $('rpFoot').innerHTML = d.rows.length ? `<tr><th scope="row">Total · ${t.clients} client${t.clients === 1 ? '' : 's'}</th><td class="num"><b>${money(t.spend)}</b></td><td class="num">${d.anyOrders ? t.orders : '–'}</td><td class="num">${t.cpo != null ? money(t.cpo) : '–'}</td><td colspan="2" class="hint">${t.sent} sent · ${t.unsent} not sent${t.nogroup ? ` · ${t.nogroup} no group` : ''}</td></tr>` : '';
    const cidOf = (el) => Number(el.closest('[data-rpc]').dataset.rpc), dlg = (cid) => openReportDlg({ kind: 'client', cid, from: d.day, to: d.day, label: nice(d.day) });
    $('rpBody').querySelectorAll('[data-rpview],[data-rpsend]').forEach((b) => b.onclick = () => dlg(cidOf(b)));
    $('rpBody').querySelectorAll('[data-rpopen]').forEach((b) => b.onclick = () => { location.hash = 'client:' + cidOf(b); });
  }
  // ---- Handoff (Dashboard): the media buyer's morning → the PM's evening, and the note each leaves the other ----
  let hoData = null, hoEdit = false;
  async function loadHandoff() {
    const host = $('hoCard'); if (!host || !me) return;
    if (document.body.dataset.site === 'admin') { host.hidden = true; return; }
    try { hoData = await api('/handoff'); } catch (_) { host.hidden = true; return; }
    paintHandoff();
  }
  function paintHandoff() {
    const host = $('hoCard'), d = hoData; if (!host || !d) return;
    try { paintDayBoard(); } catch (_) {}
    dashPlace();
    const mb = d.me.kind === 'mb';
    if (!mb && !d.hasTeam) { host.hidden = true; return; } // a PM working alone has nobody to hand over to
    host.hidden = false;
    const noteHtml = (n) => `<div class="ho-note"><div class="ho-nh"><b>${esc(n.by)}</b><span class="hint">${n.today ? 'today' : 'last night'} ${esc(n.time)}</span></div><div class="ho-nt">${esc(n.text).replace(/\n/g, '<br>')}</div></div>`;
    const tk = (t, done) => `<li class="${done ? 'done' : 'open'}"><i aria-hidden="true">${done ? '✓' : ''}</i><span>${t.client ? `<b>${esc(t.client)}</b> ` : ''}${esc(t.text)}</span>${done && t.at ? `<small>${esc(t.at)}</small>` : ''}</li>`;
    const left = mb
      ? `<div class="ho-col"><div class="ho-t"><b>📝 Note from ${esc(d.pmName)}</b><span class="hint">their latest note for you</span></div>
          ${d.theirs.length ? d.theirs.map(noteHtml).join('') : `<div class="hl-empty">No note from ${esc(d.pmName)} yet. It also comes to your Telegram at ${esc(d.times.brief)}.</div>`}</div>`
      : `<div class="ho-col"><div class="ho-t"><b>🌅 What your media buyer did today</b><span class="hint">tasks you gave them</span></div>
          ${d.team.map((b) => `<div class="ho-mb"><div class="ho-mh"><span class="avatar">${initials(b.name)}</span><b>${esc(b.name)}</b><span class="ho-pill ${b.total && b.done === b.total ? 'ok' : b.total ? '' : 'mute'}">${b.total ? `${b.done} / ${b.total} done` : 'no tasks today'}</span>${b.linked ? '' : '<span class="ho-pill warn">Telegram not connected</span>'}</div>
            ${b.total ? `<ul class="ho-tk">${b.doneList.map((t) => tk(t, true)).join('')}${b.open.map((t) => tk(t, false)).join('')}</ul>` : ''}</div>`).join('')}
          <div class="ho-t ho-t2"><b>📝 Note for tonight</b></div>
          ${d.theirs.length ? d.theirs.map(noteHtml).join('') : `<div class="hl-empty">No note yet. Your media buyer is asked for one on Telegram at ${esc(d.times.remind)}.</div>`}</div>`;
    const forWho = mb ? esc(d.pmName) : 'your media buyer', when = mb ? 'They see it here at once' + (d.telegram.on ? ' and on Telegram' : '') : `Sent to them on Telegram at ${esc(d.times.brief)} tomorrow`;
    const right = `<div class="ho-col ho-me"><div class="ho-t"><b>✍ Your note for ${forWho}</b><span class="hint">${mb ? 'before you leave' : 'for tomorrow morning'}</span></div>
      ${d.mine && !hoEdit ? `${noteHtml({ ...d.mine, by: 'You' })}<div class="ho-act"><span class="hint">✓ Saved · ${when.replace(/^Sent/, 'goes')}</span><button type="button" class="sm" data-ho="edit">Edit</button></div>`
        : `<form id="hoForm"><textarea id="hoText" rows="4" maxlength="${d.max}" placeholder="${mb ? 'What should the PM know tonight? e.g. LR wants live at 7:00 · CPM high on sneakers post · J.Mey has not answered the plan' : 'What should they do first tomorrow? e.g. top up KHM-01 $50 before 9:00 · boost 2 posts for J.Mey · do not pause sneakers'}">${d.mine ? esc(d.mine.text) : ''}</textarea>
          <div class="ho-act"><span class="hint">${when}. One line per point.</span>${d.mine ? '<button type="button" class="ghost sm" data-ho="cancel">Cancel</button>' : ''}<button type="submit" class="primary sm">Save note</button></div></form>`}</div>`;
    host.innerHTML = `<div class="ho-top"><h2>🤝 Handoff</h2><span class="hint">${mb ? 'your morning → the PM\'s evening' : 'media buyer\'s morning → your evening'}</span>
        <span class="ho-tg">${!d.telegram.bot ? '<span class="hint">Telegram not set up</span>' : !d.telegram.on ? '<span class="ho-pill mute">Telegram messages off</span>' : d.telegram.mine ? `<span class="hint">Telegram: brief ${esc(d.times.brief)} · reminder ${esc(d.times.remind)} · digest ${esc(d.times.digest)}</span>` : '<span class="ho-pill warn">Connect your Telegram in Settings to get the digest</span>'}
        <button type="button" class="ghost sm" data-ho="preview">See the messages</button>${mb ? '' : `<button type="button" class="ghost sm" data-ho="toggle">${d.telegram.on ? 'Turn off' : 'Turn on'}</button>`}</span></div>
      <div class="ho-grid">${left}${right}</div>`;
    const f = $('hoForm'); if (f) f.onsubmit = async (ev) => { ev.preventDefault(); const text = $('hoText').value.trim(); if (!text) { toast('Write the note first'); return; }
      const b = f.querySelector('[type=submit]'); b.disabled = true;
      try { hoData = await api('/handoff', { method: 'POST', body: { text } }); hoEdit = false; paintHandoff(); successBadge('Note saved'); } catch (e) { toast(e.message); b.disabled = false; } };
    host.querySelectorAll('[data-ho]').forEach((b) => b.onclick = async () => {
      const k = b.dataset.ho;
      if (k === 'edit') { hoEdit = true; paintHandoff(); const t = $('hoText'); if (t) t.focus(); }
      if (k === 'cancel') { hoEdit = false; paintHandoff(); }
      if (k === 'toggle') { const on = !d.telegram.on; if (!on && !confirm('Turn off the morning brief, the 16:45 reminder and the evening digest for your team? Notes in Boost Desk keep working.')) return; try { await api('/handoff/prefs', { method: 'PUT', body: { on } }); hoData.telegram.on = on; paintHandoff(); toast(on ? 'Telegram messages on' : 'Telegram messages off'); } catch (e) { toast(e.message); } }
      if (k === 'preview') openHandoffPreview();
    });
  }
  async function openHandoffPreview() {
    let dlg = $('hoDlg'); if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'hoDlg'; dlg.className = 'ho-dlg'; document.body.appendChild(dlg); dlg.addEventListener('click', (ev) => { if (ev.target === dlg || ev.target.closest('[data-hoclose]')) dlg.close(); }); }
    dlg.innerHTML = '<div class="ho-dw"><div class="ho-dh"><h2>Telegram messages</h2><button type="button" class="ghost sm" data-hoclose aria-label="Close">✕</button></div><p class="hint">Loading…</p></div>';
    dlg.showModal();
    try { const p = await api('/handoff/preview'), box = (time, who, text) => `<div class="ho-ph"><div class="ho-phh"><b>${who}</b><span class="hint">${esc(time)}</span></div><pre>${esc(text)}</pre></div>`;
      dlg.querySelector('.ho-dw').innerHTML = `<div class="ho-dh"><h2>Telegram messages</h2><button type="button" class="ghost sm" data-hoclose aria-label="Close">✕</button></div>
        <p class="hint">What the bot would send with today's numbers. Nothing is sent from here.</p>
        <div class="ho-phs">${box(p.times.brief, '🌅 Morning brief → media buyer', p.brief)}${box(p.times.remind, '⏰ Before leaving → media buyer', p.remind)}${box(p.times.digest, '🌙 Evening digest → PM and media buyer', p.digest)}</div>`; }
    catch (e) { dlg.querySelector('p').textContent = e.message; }
  }

  // ---- Team reports (leaders): the day's reports of every team, grouped by Project Manager ----
  let arDay = '', arFilter = 'all', arData = null, arTeam = '', arV2Init = false; const arShut = {};
  async function loadAllRep() {
    const host = $('arList'); if (!arData) host.innerHTML = '<div class="card hint">Loading…</div>';
    try { arData = await api('/admin/reports' + (arDay ? '?day=' + arDay : '')); } catch (e) { host.innerHTML = `<div class="card hint">${esc(e.message)}</div>`; return; }
    arDay = arData.day; paintAllRep();
  }
  function paintAllRep() {
    const d = arData, tmOf = (g) => g.team || g.name, tms = [...new Set(d.teams.map(tmOf))]; // several Project Managers can share one team
    if (arTeam && !tms.includes(arTeam)) arTeam = '';
    const v2 = document.documentElement.classList.contains('admin-v2'); // the Admin redesign (owner, 14 Dec 2026): 4 cards, one filter bar, PM names, no tinted rows
    if (v2 && !arV2Init) { arV2Init = true; if (d.totals.unsent && d.day === d.today) arFilter = 'unsent'; }
    // the numbers on top follow the chosen team
    const sel = d.teams.filter((g) => tmOf(g) === arTeam), add = (f) => sel.reduce((n, g) => n + (Number(g.totals[f]) || 0), 0), sp = Math.round(add('spend') * 100) / 100;
    const t = arTeam ? { sent: add('sent'), unsent: add('unsent'), nogroup: add('nogroup'), nospend: add('nospend'), clients: add('clients'), spend: sp, orders: add('orders'), cpo: add('orders') ? sp / add('orders') : null, teams: sel.length, teamsDone: sel.filter((g) => !g.totals.unsent).length } : d.totals;
    const isToday = d.day === d.today, hm = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), due = t.sent + t.unsent;
    $('arDay').value = d.day; $('arDay').max = d.today; $('arNext').disabled = isToday;
    $('arSub').textContent = `${nice(d.day)} · ${t.teams} team${t.teams === 1 ? '' : 's'} · ${t.clients} clients`;
    if (v2) $('arSub').textContent += ' · media buyers send from their own Reports page';
    const nb = $('allRepN'); if (nb) nb.textContent = isToday && d.totals.unsent ? d.totals.unsent : '';
    const tile = (k, cls, big, lab, sub) => `<button type="button" class="ca ${cls}" data-arf="${k}"${k === 'all' ? '' : ` aria-pressed="${arFilter === k}"`}><span class="ca-l">${lab}</span><b>${big}</b><small>${sub}</small></button>`;
    if (v2) $('arTiles').innerHTML = tile('sent', '', `${t.sent} / ${due}`, 'Reports sent', `${due ? Math.round(t.sent / due * 100) + '% · ' : ''}${t.teamsDone} / ${t.teams} teams finished`)
      + tile('unsent', t.unsent ? 'blue' : '', t.unsent, 'Not sent yet', t.unsent ? `in ${(arTeam ? sel : d.teams).filter((x) => x.totals.unsent).length} teams` : 'all done ✓')
      + tile('nogroup', t.nogroup ? 'amber' : '', t.nogroup, 'No Telegram group', t.nogroup ? 'cannot get a report' : 'every client linked')
      + tile('all', '', money(t.spend), 'Spend', d.anyOrders ? `${t.orders} orders${t.cpo != null ? ' · ' + money(t.cpo) + '/order' : ''}` : 'all teams');
    else $('arTiles').innerHTML = tile('sent', due && t.sent === due ? '' : 'mid', `${t.sent} / ${due}`, 'Reports sent', due ? `${Math.round(t.sent / due * 100)}% of clients with spend` : 'no spend yet')
      + tile('unsent', t.unsent ? 'bad' : '', t.unsent, 'Not sent yet', t.unsent ? `in ${(arTeam ? sel : d.teams).filter((x) => x.totals.unsent).length} team${(arTeam ? sel : d.teams).filter((x) => x.totals.unsent).length === 1 ? '' : 's'}` : 'all done ✓')
      + tile('nogroup', t.nogroup ? 'mid' : '', t.nogroup, 'No Telegram group', t.nogroup ? 'cannot get a report' : 'every client linked')
      + tile('all', '', `${t.teamsDone} / ${t.teams}`, 'Teams finished', 'no report left to send')
      + tile('all', '', money(t.spend), 'Spend', d.anyOrders ? `${t.orders} orders${t.cpo != null ? ' · ' + money(t.cpo) + '/order' : ''}` : 'all teams');
    const F = [['all', 'All', t.clients, ''], ['unsent', 'Not sent', t.unsent, 'bad'], ['sent', 'Sent', t.sent, 'ok'], ['nogroup', 'No Telegram group', t.nogroup, 'warn'], ['nospend', 'No spend', t.nospend, '']];
    if (v2) { const pmOf = (tm) => d.teams.filter((g) => tmOf(g) === tm).map((g) => g.name).join(' + ');
      $('arFilters').innerHTML = `<label class="v2-sel">Team <select id="arTeamSel" aria-label="Team"><option value="">All teams (${tms.length})</option>${tms.map((tm) => `<option value="${esc(tm)}"${arTeam === tm ? ' selected' : ''}>${esc(pmOf(tm) || tm)}</option>`).join('')}</select></label>`
        + `<div class="v2-seg" role="group" aria-label="Show">${[F[1], F[2], F[3], F[0], F[4]].filter((f) => f[0] === 'all' || f[2]).map(([k, l, n]) => `<button type="button" class="rp-f" data-arf="${k}" aria-pressed="${arFilter === k}">${l} <b>${n}</b></button>`).join('')}</div>`; }
    else $('arFilters').innerHTML = F.filter((f) => f[0] === 'all' || f[2]).map(([k, l, n, c]) => `<button type="button" class="rp-f ${c}" data-arf="${k}" aria-pressed="${arFilter === k}">${l} <b>${n}</b></button>`).join('') + '<span class="hint rp-auto">View only — each Project Manager sends from their own Reports page</span>';
    const ST = { sent: (r) => `<span class="rp-st ok">✓ Sent ${hm(r.sent.at)}${r.sent.by ? ' · ' + esc(r.sent.by) : ''}</span>`, unsent: () => `<span class="rp-st ${v2 ? 'info' : 'bad'}">● Not sent</span>`, nogroup: (r) => `<span class="rp-st warn">⚠ No Telegram group</span>${r.spend > 0 ? '<small class="hint">has spend</small>' : ''}`, nospend: () => '<span class="rp-st mute">No spend</span>' };
    // One row of teams (21 Nov 2026): a tap shows only that team, opened, with one row per client
    const byF = (g) => g.rows.filter((r) => arFilter === 'all' || r.status === arFilter);
    $('arTeams').hidden = v2;
    $('arTeams').innerHTML = `<button type="button" class="bchip" data-arteam="" aria-pressed="${!arTeam}">All teams <span class="num">${d.teams.reduce((n, g) => n + byF(g).length, 0)}</span></button>` + tms.map((t) => { const gs = d.teams.filter((g) => tmOf(g) === t); return `<button type="button" class="bchip${gs.some((g) => g.totals.unsent) ? ' has-bad' : ''}" data-arteam="${esc(t)}" aria-pressed="${arTeam === t}">${esc(t)} <span class="num">${gs.reduce((n, g) => n + byF(g).length, 0)}</span></button>`; }).join('');
    const groups = d.teams.filter((g) => !arTeam || tmOf(g) === arTeam).map((g) => ({ g, rows: byF(g) })).filter((x) => x.rows.length || arTeam);
    $('arList').innerHTML = groups.length ? groups.map(({ g, rows }) => {
      const gt = g.totals, gd = gt.sent + gt.unsent, pct = gd ? Math.round(gt.sent / gd * 100) : 100, cls = gt.unsent ? 'bad' : gt.nogroup ? 'mid' : 'ok', shut = arShut[g.owner] != null ? arShut[g.owner] : arTeam ? false : (arFilter === 'all' && !gt.unsent && !gt.nogroup);
      return `<section class="card ar-g ${cls}${shut ? ' shut' : ''}" data-arg="${esc(g.owner)}">
        <button type="button" class="ar-h" aria-expanded="${!shut}"><span class="avatar">${initials(g.name)}</span>
          <span class="ar-who"><b>${esc(g.name)}</b><span class="hint">${[g.team ? esc(g.team) : '', g.buyers.length ? 'MB ' + g.buyers.map(esc).join(', ') : 'no media buyer', g.auto.on ? 'auto ' + esc(g.auto.time) : 'auto report off'].filter(Boolean).join(' · ')}</span></span>
          <span class="ar-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
          <span class="ar-cnt"><b>${gt.sent} / ${gd}</b><small>${gt.unsent ? gt.unsent + ' not sent' : gd ? 'all sent ✓' : 'no spend'}${gt.nogroup ? ` · ${gt.nogroup} no group` : ''}</small></span>
          <span class="ar-sp num"><b>${money(gt.spend)}</b><small>${gt.orders ? gt.orders + ' orders' : gt.clients + ' clients'}</small></span>
          <span class="ar-chev" aria-hidden="true">▾</span></button>
        <div class="tablewrap ar-body"><table class="rp-table"><caption class="sr">${esc(g.name)} — client reports</caption>
          <thead><tr><th scope="col">Client</th><th scope="col" class="num">Spend</th><th scope="col" class="num">Orders</th><th scope="col" class="num">Cost / order</th><th scope="col">Report</th></tr></thead>
          <tbody>${rows.map((r) => `<tr class="rp-r ${r.status}"><th scope="row"><span class="rp-cl"><span class="cr-av" aria-hidden="true">${esc(String(r.name || '?').trim().slice(0, 1).toUpperCase())}${pagePic(r.page, 'av')}</span><span class="rp-n"><b title="${esc(r.name)}">${esc(r.name)}</b><span class="hint">${typeTags(r.type)}${r.group ? ` ✈ ${esc(r.group)}` : ''}${r.lives ? ` · ${r.lives} live${r.lives === 1 ? '' : 's'}` : ''}</span><span class="ar-mst">${ST[r.status](r)}</span></span></span></th>
            <td class="num"><b>${r.spend > 0 ? money(r.spend) : '–'}</b></td><td class="num">${r.orders != null ? r.orders : '–'}</td><td class="num">${r.cpo != null ? money(r.cpo) : '–'}</td><td>${ST[r.status](r)}</td></tr>`).join('')}</tbody></table></div></section>`;
    }).join('') : `<div class="card hint rp-empty">${d.teams.length ? 'Nothing in this filter.' : 'No team has clients yet.'}</div>`;
  }
  (() => {
    const go = (n) => { arDay = addDaysIso(arDay || (arData && arData.day) || me.today, n); loadAllRep(); };
    document.addEventListener('click', (ev) => {
      if (ev.target.closest('#arPrev')) return go(-1);
      if (ev.target.closest('#arNext')) return go(1);
      const tmb = ev.target.closest('#tab-allrep [data-arteam]'); if (tmb && arData) { arTeam = tmb.dataset.arteam; for (const k of Object.keys(arShut)) delete arShut[k]; paintAllRep(); return; }
      const f = ev.target.closest('#tab-allrep [data-arf]'); if (f && arData) { arFilter = arFilter === f.dataset.arf ? 'all' : f.dataset.arf; for (const k of Object.keys(arShut)) delete arShut[k]; paintAllRep(); return; }
      const h = ev.target.closest('#arList .ar-h'); if (h) { const s = h.closest('[data-arg]'), shut = !s.classList.contains('shut'); arShut[s.dataset.arg] = shut; s.classList.toggle('shut', shut); h.setAttribute('aria-expanded', String(!shut)); }
    });
    document.addEventListener('change', (ev) => { if (ev.target.id === 'arDay' && ev.target.value) { arDay = ev.target.value; loadAllRep(); } if (ev.target.id === 'arTeamSel' && arData) { arTeam = ev.target.value; for (const k of Object.keys(arShut)) delete arShut[k]; paintAllRep(); } });
  })();
  (() => { // controls are wired once; the report dialog closing refreshes the list
    const go = (n) => { rpDay = addDaysIso(rpDay || (rpData && rpData.day) || me.today, n); loadReports(); };
    document.addEventListener('click', async (ev) => {
      if (ev.target.closest('#rpPrev')) return go(-1);
      if (ev.target.closest('#rpNext')) return go(1);
      const sa = ev.target.closest('#rpSendAll'); if (!sa || !rpData) return;
      const n = rpData.totals.unsent; if (!n || !confirm(`Send ${n} report${n === 1 ? '' : 's'} for ${nice(rpData.day)} to the clients' Telegram groups now?`)) return;
      sa.disabled = true; sa.textContent = 'Sending…';
      try { const r = await api('/auto-report/run', { method: 'POST', body: { day: rpData.day } }); const f = (r.failed || []).length;
        if (f) toast(`${(r.sent || []).length} sent · ${f} failed: ${r.failed.map((x) => x.name + ' — ' + x.error).join('; ')}`); else successBadge(`${(r.sent || []).length} report${(r.sent || []).length === 1 ? '' : 's'} sent`); }
      catch (e) { toast(e.message); }
      loadReports();
    });
    document.addEventListener('change', (ev) => { if (ev.target.id === 'rpDay' && ev.target.value) { rpDay = ev.target.value; loadReports(); } });
    const ck = document.getElementById('ckDlg'); if (ck) ck.addEventListener('close', () => { const s = document.getElementById('tab-reports'); if (s && !s.hidden) loadReports(); });
  })();
  async function openReportDlg(o) {
    const dlg = $('ckDlg'); ckTarget = o; $('ckOrdersLbl').hidden = o.kind !== 'client';
    $('ckTitle').textContent = 'Report'; $('ckTo').textContent = ''; $('ckPic').hidden = true; $('ckKind').hidden = true; $('ckText').value = 'Loading…'; $('ckSend').disabled = true;
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    const bot = me.telegram && me.telegram.bot;
    try {
      if (o.kind === 'client') {
        const r = await api(`/client-report/${o.cid}?from=${o.from}&to=${o.to}${o.only ? '&kind=' + o.only : ''}${o.parts ? '&parts=' + encodeURIComponent(o.parts.join(',')) : ''}${o.skip ? '&skip=' + encodeURIComponent(JSON.stringify(o.skip)) : ''}${ckOrders() ? '' : '&orders=0'}`);
        if (ckTarget !== o) return;
        $('ckTitle').textContent = `${r.client.name} · ${o.label}${o.only === 'post' ? ' · Boost posts only' : o.only === 'live' ? ' · Lives only' : ''}${o.parts ? ' · ticked only' : ''}${o.skip ? ' · some Pages left out' : ''}`;
        $('ckText').value = r.text;
        // a client with both Lives and posts in the period: choose what this report covers (not when single lines were ticked)
        const kb = $('ckKind'); kb.hidden = !(r.mix && r.mix.live && r.mix.post) || !!o.parts;
        if (!kb.hidden) {
          kb.innerHTML = `<span class="hint">Report covers</span><button type="button" data-ckkind="" aria-pressed="${!o.only}">All</button><button type="button" data-ckkind="live" aria-pressed="${o.only === 'live'}">Live only</button><button type="button" data-ckkind="post" aria-pressed="${o.only === 'post'}">Post only</button>`;
          kb.querySelectorAll('[data-ckkind]').forEach((b) => b.onclick = () => { if ((o.only || '') !== b.dataset.ckkind) openReportDlg({ ...o, only: b.dataset.ckkind, routes: null, route: null }); });
        }
        $('ckTo').textContent = !r.client.telegram ? 'No Telegram group for this client yet — copy the text, or pick a group in the Clients tab.'
          : !bot ? 'Telegram bot is not set up on the server, so you can only copy the text.'
          : `Sends to Telegram group: ${r.client.telegramTitle || r.client.telegram}`;
        $('ckSend').textContent = 'Send to Telegram';
        $('ckSend').disabled = !r.client.telegram || !bot;
        o.routes = r.routes || null; o.route = null; o.allText = r.text;
        if (o.routes) drawRoutes(o); else { $('ckRoutes').hidden = true; $('ckText').readOnly = false; loadReportPic(o); }
      } else {
        const r = await api(`/summary?from=${o.from}&to=${o.to}`);
        if (ckTarget !== o) return;
        $('ckTitle').textContent = `Team summary · ${o.label}`;
        $('ckText').value = r.text;
        $('ckTo').textContent = me.telegram.configured ? 'Sends to your team Telegram group.' : 'Team Telegram group not set (TELEGRAM_CHAT_ID), so you can only copy the text.';
        $('ckSend').textContent = 'Send to team group';
        $('ckSend').disabled = !me.telegram.configured;
      }
      $('ckText').focus();
    } catch (e) { $('ckText').value = e.message; }
  }
  // Pages with their own Telegram topic: send all (one report per topic) or pick one Page.
  function drawRoutes(o) {
    const bot = me.telegram && me.telegram.bot, rs = o.routes;
    $('ckRoutes').hidden = false;
    $('ckRoutes').innerHTML = `<button type="button" data-rt="" aria-pressed="${o.route == null}">Each Page → its topic (${rs.length})</button>` + rs.map((r, i) => `<button type="button" data-rt="${i + 1}" aria-pressed="${o.route === r.key}">${esc(r.label)}</button>`).join('');
    document.querySelectorAll('#ckRoutes [data-rt]').forEach((b) => b.onclick = () => { o.route = b.dataset.rt ? rs[Number(b.dataset.rt) - 1].key : null; drawRoutes(o); });
    const r = o.route != null && rs.find((x) => x.key === o.route);
    if (!rs.length) { $('ckText').value = o.allText; $('ckText').readOnly = true; $('ckTo').textContent = 'No boost spend to report.'; $('ckSend').disabled = true; $('ckPic').hidden = true; return; }
    if (!r) {
      $('ckText').value = rs.map((x) => `➜ ${x.chat ? x.title || 'Telegram' : 'No group — not sent'}\n${x.text}`).join('\n\n────────\n\n');
      $('ckText').readOnly = true;
      $('ckTo').textContent = `Sends ${rs.filter((x) => x.chat).length} report${rs.filter((x) => x.chat).length === 1 ? '' : 's'}, one to each Page's topic. Pick a Page above to edit its text.`;
      $('ckSend').disabled = !bot || !rs.some((x) => x.chat); $('ckSend').textContent = 'Send all';
      picOk = true; $('ckPic').hidden = false; $('ckImg').hidden = true; $('ckImgMsg').hidden = false; $('ckImgMsg').textContent = 'Each Page gets its own ads picture.'; $('ckWithImg').disabled = false; $('ckImgBox').classList.remove('loading');
    } else {
      $('ckText').value = r.text; $('ckText').readOnly = false;
      $('ckTo').textContent = r.chat ? `Sends to: ${r.title || r.chat}` : 'This part has no Telegram group yet — pick one in the Clients tab.';
      $('ckSend').disabled = !bot || !r.chat; $('ckSend').textContent = 'Send to Telegram';
      loadReportPic(o);
    }
  }
  // 7) after sending, a plane zooms off the right side of the screen
  let sentFlash = null;
  function planeOff(fromEl) {
    if (calm || !fromEl || !document.body.animate) return;
    const r = fromEl.getBoundingClientRect(), p = document.createElement('div'); p.className = 'flyplane'; p.innerHTML = PLANE_SVG; document.body.appendChild(p);
    const x0 = r.right + scrollX - 40, y0 = r.top + scrollY + r.height / 2 - 10, x1 = scrollX + innerWidth + 80, y1 = y0 - 160;
    p.animate([{ transform: `translate(${x0}px, ${y0}px) rotate(0deg) scale(1)` }, { transform: `translate(${x0 + 60}px, ${y0 + 12}px) rotate(8deg) scale(1.3)`, offset: .2 }, { transform: `translate(${x1}px, ${y1}px) rotate(-25deg) scale(1.9)` }], { duration: 900, easing: 'cubic-bezier(.5,0,.8,.4)' }).onfinish = () => p.remove();
  }
  const openDayReport = (cid) => openReportDlg({ kind: 'client', cid, from: date, to: date, label: nice(date) });
  $('dTeamReport').onclick = () => { const [from, to] = dRange(); openReportDlg({ kind: 'team', from, to, label: periodLabel() }); };
  $('ckDlg').addEventListener('close', () => { ckTarget = null; });
  $('ckDlg').addEventListener('click', (ev) => { if (ev.target === $('ckDlg')) $('ckDlg').close(); });
  $('ckCopy').onclick = async () => {
    try { await navigator.clipboard.writeText($('ckText').value); toast('Report copied'); }
    catch (_) { $('ckText').select(); try { document.execCommand('copy'); toast('Report copied'); } catch (__) { toast('Select the text and copy it'); } }
  };
  // The ads picture (a table of the client's ads, drawn by the server from Meta) sent with the report.
  let picOk = false, picUrl = null;
  async function loadReportPic(o, fresh = false) {
    picOk = false; $('ckPic').hidden = false; $('ckImg').hidden = true; $('ckImgMsg').hidden = false;
    $('ckImgMsg').textContent = 'Making the ads picture from Meta…'; $('ckImgBox').classList.add('loading');
    $('ckWithImg').disabled = true;
    try {
      const res = await fetch(`/api/client-report/${o.cid}/image?from=${o.from}&to=${o.to}${o.only ? '&kind=' + o.only : ''}${o.parts ? '&parts=' + encodeURIComponent(o.parts.join(',')) : ''}${o.skip ? '&skip=' + encodeURIComponent(JSON.stringify(o.skip)) : ''}${fresh ? '&fresh=1' : ''}${o.route != null ? '&page=' + encodeURIComponent(o.route) : ''}`);
      if (ckTarget !== o) return;
      if (res.status === 204) { $('ckImgMsg').textContent = 'No ads with spend in this period — the report goes as text only.'; return; }
      if (!res.ok) { const b = await res.json().catch(() => ({})); throw new Error(b.error || 'Could not make the picture.'); }
      if (picUrl) URL.revokeObjectURL(picUrl);
      picUrl = URL.createObjectURL(await res.blob());
      $('ckImg').src = picUrl; $('ckImg').hidden = false; $('ckImgMsg').hidden = true; picOk = true; $('ckWithImg').disabled = false;
      if (!calm && $('ckImg').animate) $('ckImg').animate([{ opacity: 0, transform: 'scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' });
    } catch (e) { if (ckTarget === o) $('ckImgMsg').textContent = e.message + ' The report can still go as text.'; }
    finally { if (ckTarget === o) $('ckImgBox').classList.remove('loading'); }
  }
  $('ckImgRefresh').onclick = () => { if (ckTarget && ckTarget.kind === 'client' && !(ckTarget.routes && ckTarget.route == null)) loadReportPic(ckTarget, true); };
  $('ckImg').onclick = () => { if (picUrl) window.open(picUrl, '_blank'); };

  $('ckSend').onclick = async () => {
    const o = ckTarget; if (!o) return;
    const b = $('ckSend'); b.disabled = true; b.classList.add('busy');
    try {
      if (o.kind === 'client') {
        const r = await api(`/client-report/${o.cid}/send`, { method: 'POST', body: { from: o.from, to: o.to, text: $('ckText').value, withImage: picOk && $('ckWithImg').checked, kind: o.only || '', parts: o.parts || null, skip: o.skip || [], page: o.routes && o.route != null ? o.route : undefined, orders: ckOrders() } });
        if (o.from === o.to && o.from === date) { day.entries[o.cid] = merge(day.entries[o.cid] || {}, { reportSent: { at: r.sentAt, by: me.name } }); refreshValues(); }
        planeOff(b); $('ckDlg').close();
        successBadge('Sent to ' + r.sentTo);
        loadTodo();
        sentFlash = { cid: o.cid, until: Date.now() + 2600 };
        if (!$('tab-dashboard').hidden) { loadDash(); setTimeout(() => { if (dData) renderDash(); }, 2700); }
      } else { await api('/summary/send', { method: 'POST', body: { from: o.from, to: o.to, text: $('ckText').value } }); planeOff(b); $('ckDlg').close(); successBadge('Sent to the team group'); }
    } catch (e) { toast(e.message); } finally { b.disabled = false; b.classList.remove('busy'); }
  };

  // ---------- live videos ----------
  let lPreset = '7', lData = null, lShown = 20, lEnter = false; const lOpen = new Set();
  const OBJ = { OUTCOME_ENGAGEMENT: 'Engagement', OUTCOME_AWARENESS: 'Awareness', OUTCOME_TRAFFIC: 'Traffic', OUTCOME_LEADS: 'Leads', OUTCOME_SALES: 'Sales', OUTCOME_APP_PROMOTION: 'App promotion', MESSAGES: 'Messages', POST_ENGAGEMENT: 'Post engagement', VIDEO_VIEWS: 'Video views', REACH: 'Reach', BRAND_AWARENESS: 'Brand awareness', LINK_CLICKS: 'Traffic', CONVERSIONS: 'Conversions' };
  const GOAL = { CONVERSATIONS: 'Messages (conversations)', REPLIES: 'Messages', POST_ENGAGEMENT: 'Post engagement', THRUPLAY: 'ThruPlay', VIDEO_VIEWS: 'Video views', REACH: 'Reach', IMPRESSIONS: 'Impressions', LINK_CLICKS: 'Link clicks', LANDING_PAGE_VIEWS: 'Landing page views', PAGE_LIKES: 'Page likes', LEAD_GENERATION: 'Leads', OFFSITE_CONVERSIONS: 'Conversions' };
  const nice$ = (v) => '$' + (Math.round(v * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const dur = (m) => (m == null ? '' : m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : ''));
  const num = (n) => Math.round(n).toLocaleString('en-US');
  const setupsOf = (l) => l.campaigns.map((c) => lData.setups[c.id]).filter(Boolean);
  const mainSetup = (l) => setupsOf(l)[0] || null;
  const lSig = (st) => { if (!st) return ''; const t = st.targeting || {}; return JSON.stringify([st.goal, t.gender, t.ageMin, t.ageMax, [...(t.places || [])].sort(), [...(t.interests || [])].sort(), [...(t.placements || [])].sort(), t.advantage]); };
  const ageTxt = (t) => (t.ageMin || t.ageMax ? `${t.ageMin || 18}–${t.ageMax && t.ageMax < 65 ? t.ageMax : '65+'}` : 'All ages');
  const setupName = (st) => { const t = st.targeting || {}; return `${t.gender === 'All' ? 'Everyone' : t.gender} ${ageTxt(t)} · ${(t.places || [])[0] || 'Anywhere'}`; };
  // "3 campaigns · $180 total · 2h 30m each"
  function budgetLine(sts) {
    if (!sts.length) return '';
    const life = sts.filter((x) => x.lifetimeBudget != null), daily = sts.filter((x) => x.dailyBudget != null && x.lifetimeBudget == null);
    const mins = [...new Set(sts.map((x) => x.minutes).filter((m) => m != null))].sort((a, b) => a - b);
    const parts = [sts.length + ' campaign' + (sts.length > 1 ? 's' : '')];
    if (life.length) parts.push(`${nice$(life.reduce((a, x) => a + x.lifetimeBudget, 0))} total budget`);
    if (daily.length) parts.push(`${nice$(daily.reduce((a, x) => a + x.dailyBudget, 0))}/day budget`);
    if (mins.length) parts.push(mins.length === 1 ? `runs ${dur(mins[0])}${sts.length > 1 ? ' each' : ''}` : `runs ${dur(mins[0])}–${dur(mins[mins.length - 1])}`);
    return parts.join(' · ');
  }
  const campBudget = (st) => (!st ? '' : st.lifetimeBudget != null ? `${nice$(st.lifetimeBudget)} budget` : st.dailyBudget != null ? `${nice$(st.dailyBudget)}/day` : '') + (st && st.minutes != null ? ` for ${dur(st.minutes)}` : '');
  const tags = (xs) => (xs && xs.length ? `<div class="tags">${xs.map((x) => `<i>${esc(x)}</i>`).join('')}</div>` : '<b class="muted">–</b>');
  function setupText(st, sts = [st]) {
    const t = st.targeting || {};
    return [`Objective: ${OBJ[st.objective] || st.objective || '–'}`, `Optimised for: ${GOAL[st.goal] || st.goal || '–'}`, `Budget & run time: ${budgetLine(sts)}`,
      `Location: ${(t.places || []).join(', ') || '–'}`, `Age: ${ageTxt(t)} · Gender: ${t.gender || 'All'}`, `Interests: ${(t.interests || []).join(', ') || 'None (broad)'}${t.advantage ? ' · Advantage+ audience on' : ''}`,
      `Placements: ${(t.placements || []).join(', ')}`].join('\n');
  }

  document.querySelectorAll('#lChips button').forEach((b) => b.onclick = () => { lPreset = b.dataset.p; lShown = 20; loadLives(); });
  $('lSort').onchange = () => { lShown = 20; renderLives(); fetchSetups(); };
  $('lClient').onchange = () => { lShown = 20; renderLives(); fetchSetups(); };
  // Chips mirror the (hidden) selects, per the design canvas.
  $('lSortSeg').querySelectorAll('button').forEach((b) => b.onclick = () => { $('lSort').value = b.dataset.k; $('lSortSeg').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); $('lSort').onchange(); });
  function renderLiveClientChips() {
    const cur = $('lClient').value, opts = [...$('lClient').options];
    $('lClientSeg').innerHTML = opts.length > 9 ? '' : opts.map((o) => `<button type="button" class="chip-btn" data-cid="${esc(o.value)}" aria-pressed="${o.value === cur}">${esc(o.textContent)}</button>`).join('');
    $('lClient').hidden = opts.length <= 9;
    $('lClientSeg').querySelectorAll('button').forEach((b) => b.onclick = () => { $('lClient').value = b.dataset.cid; renderLiveClientChips(); $('lClient').onchange(); });
  }
  $('lMore').onclick = () => { lShown += 20; lEnter = true; renderLives(); fetchSetups(); };
  async function loadLives() {
    document.querySelectorAll('#lChips button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.p === lPreset)));
    const [from, to] = aRange(lPreset);
    if (!lData) $('lList').innerHTML = '<div class="sk" style="--w:90%;height:90px"></div><div class="sk" style="--w:80%;height:90px"></div>';
    try {
      lData = await api(`/lives?from=${from}&to=${to}`);
      const cl = [...new Map(lData.lives.map((l) => [l.clientId, l.client])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
      const cur = $('lClient').value;
      $('lClient').innerHTML = '<option value="">All clients</option>' + cl.map(([id, n]) => `<option value="${id}"${String(id) === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
      renderLiveClientChips();
      lEnter = true; renderLives(); fetchSetups();
    } catch (e) { $('lList').innerHTML = `<div class="muted">${esc(e.message)}</div>`; }
  }
  function visibleLives() {
    const cid = $('lClient').value, k = $('lSort').value;
    const list = lData.lives.filter((l) => !cid || String(l.clientId) === cid);
    const cmp = { comments: (a, b) => (b.comments ?? -1) - (a.comments ?? -1), messages: (a, b) => (b.messages ?? -1) - (a.messages ?? -1), spend: (a, b) => b.spend - a.spend,
      cpc: (a, b) => (a.perComment == null) - (b.perComment == null) || (a.perComment - b.perComment), new: (a, b) => (b.day + b.time).localeCompare(a.day + a.time) }[k];
    return list.sort((a, b) => cmp(a, b) || b.spend - a.spend);
  }
  // Load how each shown live was boosted (Meta is only asked once per campaign; after that it's saved).
  let lFetching = false;
  async function fetchSetups() {
    if (!lData || lFetching) return;
    const need = visibleLives().slice(0, lShown).flatMap((l) => l.campaigns).filter((c) => c.id && c.accountId && !lData.setups[c.id] && !c.tried);
    if (!need.length) return;
    need.forEach((c) => { c.tried = true; });
    lFetching = true; const my = lData;
    try { const got = await api('/lives/setups', { method: 'POST', body: { campaigns: need.map((c) => ({ id: c.id, accountId: c.accountId })) } }); if (my === lData) { Object.assign(lData.setups, got); renderLives(); } }
    catch (e) { toast(e.message); }
    finally { lFetching = false; }
  }
  function renderLives() {
    const all = visibleLives(), list = all.slice(0, lShown);
    const withC = all.filter((l) => l.comments != null);
    const T = all.reduce((a, l) => ({ spend: a.spend + l.spend, comments: a.comments + (l.comments || 0), messages: a.messages + (l.messages || 0), cSpend: a.cSpend + (l.comments != null ? l.spend : 0) }), { spend: 0, comments: 0, messages: 0, cSpend: 0 });
    rollTo($('lCount'), String(all.length)); $('lCountSub').textContent = all.length ? `from ${new Set(all.map((l) => l.clientId)).size} client${new Set(all.map((l) => l.clientId)).size === 1 ? '' : 's'}` : 'no boosted lives in this period';
    { const sum = $('lCount').closest('.summary'); if (sum) sum.classList.toggle('is-empty', !all.length); }
    rollTo($('lComments'), num(T.comments)); rollTo($('lCpc'), T.comments ? '$' + (T.cSpend / T.comments).toFixed(2) : '–');
    rollTo($('lMsgs'), num(T.messages)); $('lMsgSub').textContent = T.messages ? `$${(T.cSpend / T.messages).toFixed(2)} per message` : 'from boosts';
    rollTo($('lSpend'), money(T.spend)); $('lSpendSub').textContent = all.length ? `${money(T.spend / all.length)} per live` : '';
    $('lTitle').textContent = `Live videos · ${{ comments: 'most comments', cpc: 'cheapest per comment', messages: 'most messages', spend: 'most spend', new: 'newest' }[$('lSort').value]}`;
    const missing = all.length - withC.length;
    $('lNote').hidden = !missing;
    $('lNote').textContent = missing ? `${missing} live${missing === 1 ? ' has' : 's have'} no comment counts yet — tap Sync from Meta on the Dashboard (use Custom for older dates) to load them.` : '';
    const most = withC.length ? withC.reduce((a, b) => (b.comments > a.comments ? b : a)) : null;
    const cheap = withC.filter((l) => l.comments >= 20).reduce((a, b) => (!a || b.perComment < a.perComment ? b : a), null);
    $('lList').innerHTML = list.map((l, i) => {
      const st = mainSetup(l), open = lOpen.has(l.key), thumb = setupsOf(l).map((x) => x.thumb).find(Boolean);
      const badges = (l === most && l.comments ? '<span class="badge">🏆 Most comments</span>' : '') + (l === cheap ? '<span class="badge g">Cheapest</span>' : '');
      const text = setupsOf(l).map((x) => x.text).find(Boolean);
      const stat = (lbl, v, hi) => `<div class="st${hi ? ' hi' : ''}"><span>${lbl}</span><b class="num">${v}</b></div>`;
      const nd = '<span class="muted" title="Sync from Meta to load">–</span>';
      return `<div class="lv${lEnter ? ' enter' : ''}${i === 0 && l.comments ? ' top' : ''}${open ? ' open' : ''}" data-lk="${esc(l.key)}" style="--i:${i}">
        <div class="rank">${i + 1}</div>
        <div class="thumb">${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy" onerror="this.remove()">` : ''}<span class="lb">LIVE</span><span class="rk">#${i + 1}</span>${st && st.minutes != null ? `<span class="dur">${dur(st.minutes)}</span>` : ''}</div>
        <div class="lv-t"><b>${esc(l.client)}</b>${badges}
          <div class="meta">${text ? `“${esc(text.length > 70 ? text.slice(0, 70) + '…' : text)}” · ` : ''}${esc(nice(l.day).replace(/ \d{4}$/, ''))}${l.time ? ', ' + esc(l.time) : ''}${l.page && l.page !== l.client ? ' · ' + esc(l.page) : ''}</div>
          <div class="stats">${stat('Comments', l.comments == null ? nd : num(l.comments), 1)}${stat('Messages', l.messages == null ? nd : num(l.messages))}${stat('Boost spend', money(l.spend))}${stat('Per comment', l.perComment != null ? '$' + l.perComment.toFixed(l.perComment < 0.1 ? 3 : 2) : nd, 1)}${stat('Campaigns', l.campaigns.length)}</div>
        </div>
        <div class="lv-a">${st ? `<button class="primary" data-lsave="${esc(l.key)}"${lData.saved.some((x) => x.sig === lSig(st)) ? ' disabled' : ''}>${lData.saved.some((x) => x.sig === lSig(st)) ? '✓ Saved' : '★ Save setup'}</button>` : ''}<button data-ltog="${esc(l.key)}">${open ? 'Hide setup ▴' : 'Show setup ▾'}</button></div>
        ${open ? liveSetup(l) : ''}
      </div>`;
    }).join('') || `<div class="empty-row">No boosted lives in this period${$('lClient').value ? ' for this client' : ''}.</div>`;
    lEnter = false;
    $('lMore').hidden = all.length <= lShown;
    document.querySelectorAll('#lList [data-ltog]').forEach((b) => b.onclick = () => {
      const k = b.dataset.ltog; if (lOpen.has(k)) lOpen.delete(k); else lOpen.add(k);
      renderLives();
      const box = document.querySelector(`#lList .lv[data-lk="${CSS.escape(k)}"] .setup`);
      if (box && !calm) { const h = box.offsetHeight; box.style.overflow = 'hidden'; const a = box.animate([{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' }); a.onfinish = () => { box.style.overflow = ''; }; }
    });
    document.querySelectorAll('#lList [data-lsave]').forEach((b) => b.onclick = async () => {
      const l = lData.lives.find((x) => x.key === b.dataset.lsave), st = mainSetup(l); if (!st) return;
      const name = prompt('Name this setup', setupName(st)); if (name === null) return;
      try {
        lData.saved = await api('/live-setups', { method: 'POST', body: { name: name.trim() || setupName(st), sig: lSig(st), setup: { ...st, budgetLine: budgetLine(setupsOf(l)) }, from: { client: l.client, day: l.day, time: l.time } } });
        renderLives(); successBadge('Setup saved');
      } catch (e) { toast(e.message); }
    });
    renderSaved();
  }
  function liveSetup(l) {
    const sts = setupsOf(l), st = sts[0];
    if (!st) return `<div class="setup"><div class="muted" style="grid-column:1/-1">${l.campaigns.some((c) => !c.accountId || !c.id) ? 'This live was synced before setups were saved. Sync this day again from the Dashboard to load it.' : 'Loading how this live was boosted…'}</div></div>`;
    const t = st.targeting || {};
    const kv = (k, v) => `<div class="kv"><span>${k}</span>${v}</div>`;
    return `<div class="setup">
      <h3>How this live was boosted <button class="ghost sm" data-lcopy="${esc(l.key)}">Copy setup</button></h3>
      ${kv('Objective', `<b>${esc(OBJ[st.objective] || st.objective || '–')}</b>`)}
      ${kv('Optimised for', `<b>${esc(GOAL[st.goal] || st.goal || '–')}</b>`)}
      ${kv('Budget & run time', `<b>${esc(budgetLine(sts))}</b>`)}
      ${kv('Location', tags(t.places))}
      ${kv('Age · Gender', `<b>${esc(ageTxt(t))} · ${esc(t.gender || 'All')}</b>`)}
      ${kv('Placements', tags(t.placements))}
      ${kv('Interests', (t.interests || []).length ? tags(t.interests) : `<b>None — broad audience${t.advantage ? ' (Advantage+ audience)' : ''}</b>`)}
      ${(t.customAudiences || []).length ? kv('Custom audiences', tags(t.customAudiences)) : ''}
      <div class="camps">${l.campaigns.map((c) => { const s2 = lData.setups[c.id]; return `<div><b>${esc(c.time || '–')}</b> · ${esc(campBudget(s2) || 'budget –')} · spent ${money(c.spend)}${c.comments != null ? ` · ${num(c.comments)} comments` : ''}</div>`; }).join('')}</div>
    </div>`;
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-lcopy]'); if (!b || !lData) return;
    const l = lData.lives.find((x) => x.key === b.dataset.lcopy), sts = l && setupsOf(l); if (!sts || !sts.length) return;
    navigator.clipboard.writeText(setupText(sts[0], sts)).then(() => toast('Setup copied'), () => toast('Could not copy'));
  });
  function renderSaved() {
    const saved = lData.saved || [];
    const bySig = {};
    for (const l of lData.lives) { const st = mainSetup(l); if (!st) continue; const k = lSig(st); (bySig[k] = bySig[k] || []).push(l); }
    $('lSaved').innerHTML = saved.map((x) => {
      const ls = (bySig[x.sig] || []).filter((l) => l.comments != null), c = ls.reduce((a, l) => a + l.comments, 0), sp = ls.reduce((a, l) => a + l.spend, 0);
      const t = x.setup.targeting || {};
      return `<div class="tp"><b>★ ${esc(x.name)}</b>
        <span class="muted">${esc(GOAL[x.setup.goal] || x.setup.goal || '')}${x.setup.budgetLine ? ' · ' + esc(x.setup.budgetLine) : ''}</span>
        <span class="muted">${esc(ageTxt(t))} · ${esc(t.gender || 'All')} · ${esc((t.places || []).slice(0, 2).join(', ') || 'Anywhere')}${(t.interests || []).length ? ` · ${t.interests.length} interest${t.interests.length === 1 ? '' : 's'}` : ' · broad'}</span>
        <span class="muted">${ls.length ? `Used on <b>${ls.length} live${ls.length === 1 ? '' : 's'}</b> this period · avg <b style="color:var(--brand)">${c ? '$' + (sp / c).toFixed(2) + ' / comment' : 'no comments'}</b>` : 'Not used on a live in this period'}${x.from ? ` · saved from ${esc(x.from.client)}` : ''}</span>
        <div class="tp-a"><button data-scopy="${x.id}">Copy setup</button><button class="ghost" data-sdel="${x.id}" aria-label="Remove">Remove</button></div></div>`;
    }).join('') || '<div class="hint">No saved setups yet.</div>';
    document.querySelectorAll('#lSaved [data-scopy]').forEach((b) => b.onclick = () => { const x = saved.find((y) => y.id === b.dataset.scopy); navigator.clipboard.writeText(`${x.name}\n` + setupText(x.setup).replace(/Budget & run time: .*/, 'Budget & run time: ' + (x.setup.budgetLine || '–'))).then(() => toast('Setup copied'), () => toast('Could not copy')); });
    document.querySelectorAll('#lSaved [data-sdel]').forEach((b) => b.onclick = async () => { if (!confirm('Remove this saved setup?')) return; lData.saved = await api('/live-setups/' + b.dataset.sdel, { method: 'DELETE' }); renderLives(); });
  }

  // ---------- payments: service fees + invoices ----------
  let payMonth = null, payData = null, payEnter = true;
  const DEF_DESC = 'សេវាកម្មគ្រប់គ្រង Page';
  const dlgOpen = (d) => { if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); } else d.setAttribute('open', ''); };
  const dueDate = (c, ym) => `${ym}-${pad(Math.min(c.service.day || 1, lastDay(ym)))}`;
  const hasSvc = (c) => c.service && Number(c.service.price) > 0;
  $('payPrev').onclick = () => { const d = parse(payMonth + '-01'); d.setMonth(d.getMonth() - 1); payMonth = iso(d).slice(0, 7); payEnter = true; loadPayments(); };
  $('payNext').onclick = () => { const d = parse(payMonth + '-01'); d.setMonth(d.getMonth() + 1); payMonth = iso(d).slice(0, 7); payEnter = true; loadPayments(); };
  $('paySearch').oninput = () => renderPayments();
  if ($('payOONew')) $('payOONew').onclick = () => openOtherInvoice({ after: loadPayments });
  async function loadPayments() {
    if (!payMonth) payMonth = me.today.slice(0, 7);
    $('payMonth').textContent = monthLabel(payMonth);
    if (!payData) $('payList').innerHTML = '<div class="sk" style="--w:92%;height:64px"></div><div class="sk" style="--w:84%;height:64px"></div>';
    try { payData = await api('/payments?month=' + payMonth); renderPayments(); }
    catch (e) { $('payList').innerHTML = `<div class="muted">${esc(e.message)}</div>`; }
  }
  // «New customers from ADS BOX» (owner, 22 Dec 2026): invoices made in ADS BOX for a customer Boost Desk could not match.
  // The PM links it to one of their clients (it then sits under that client, and the next one matches by itself), or picks
  // the Telegram group by hand and sends. Paid / cancelled ones are greyed and cannot be sent.
  function renderAbNew(d, q) {
    const host = $('payABList'), panel = $('payABPanel'); if (!host || !panel) return;
    const list = (d.abNew || []).filter((r) => !q || [r.customer, r.company, r.page, r.number, r.phone].some((x) => String(x || '').toLowerCase().includes(q)));
    panel.hidden = !list.length;
    if (!list.length) { host.innerHTML = ''; return; }
    const clients = d.clients.slice().sort((a, b) => a.name.localeCompare(b.name));
    const groups = []; for (const c of d.clients) if (c.telegram && !groups.some((g) => g.id === c.telegram)) groups.push({ id: c.telegram, title: c.telegramTitle || c.telegram });
    for (const g of (d.abGroups || [])) if (!groups.some((x) => x.id === g.id)) groups.push(g);
    const amt = (r) => (r.currency && r.currency !== 'USD' ? `${Number(r.total).toLocaleString('en-US')} ${esc(r.currency)}` : money(r.total)) + (r.deposit > 0 ? ` · deposit ${money(r.deposit)} · balance ${money(r.balance)}` : '');
    host.innerHTML = list.map((r) => {
      const off = r.paid || r.void, tag = r.void ? '<span class="ab-tag off">cancelled</span>' : r.paid ? '<span class="ab-tag off">paid</span>' : r.sent ? `<span class="ab-tag">sent · ${esc(r.sent.to)}</span>` : '';
      return `<div class="payinv ab-new${off ? ' ab-off' : ''}" data-ab="${esc(r.id)}">
        <div class="invno"><b>${esc(r.number)} · ${esc(r.customer || '–')} ${tag}</b><span class="hint">${esc(nice(r.date).replace(/ \d{4}$/, ''))} · ${amt(r)}${r.page ? ' · Page ' + esc(r.page) : ''}${r.phone ? ' · ' + esc(r.phone) : ''}${r.team ? ' · ' + esc(r.team) : ''}${r.by ? ' · by ' + esc(r.by) : ''}</span>${r.note ? `<span class="hint">${esc(r.note)}</span>` : ''}</div>
        <span class="spacer"></span>
        <div class="inv-acts"><a class="btn sm" href="/api/adsbox-invoices/${encodeURIComponent(r.id)}/png" target="_blank" rel="noopener">Picture</a><a class="btn sm" href="/api/adsbox-invoices/${encodeURIComponent(r.id)}/pdf" target="_blank" rel="noopener">PDF</a>
        ${off ? '' : `<select class="ab-sel" data-ablink="${esc(r.id)}" aria-label="Link ${esc(r.customer)} to one of your clients"><option value="">Link to my client…</option>${clients.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
        <select class="ab-sel" data-abchat="${esc(r.id)}" aria-label="Telegram group for ${esc(r.customer)}"><option value="">Telegram group…</option>${groups.map((g) => `<option value="${esc(g.id)}">${esc(g.title)}</option>`).join('')}</select>
        <button type="button" class="sm primary" data-absend="${esc(r.id)}">${r.sent ? 'Send again' : 'Send'}</button>`}</div></div>`;
    }).join('');
    host.querySelectorAll('[data-ablink]').forEach((sel) => sel.onchange = async () => {
      if (!sel.value) return; const name = sel.options[sel.selectedIndex].text; sel.disabled = true;
      try { await api(`/adsbox-invoices/${encodeURIComponent(sel.dataset.ablink)}/link`, { method: 'POST', body: { clientId: Number(sel.value) } }); successBadge('Linked to ' + name); loadPayments(); }
      catch (e) { toast(e.message); sel.disabled = false; sel.value = ''; }
    });
    host.querySelectorAll('[data-absend]').forEach((b) => b.onclick = async () => {
      const id = b.dataset.absend, sel = host.querySelector(`[data-abchat="${CSS.escape(id)}"]`), chat = sel ? sel.value : '';
      if (!chat) return toast('Pick the Telegram group first — or link the customer to one of your clients.');
      b.disabled = true; b.classList.add('busy');
      try { const r = await api(`/adsbox-invoices/${encodeURIComponent(id)}/send`, { method: 'POST', body: { chat } }); successBadge('Invoice sent to ' + r.to); loadPayments(); }
      catch (e) { toast(e.message); b.disabled = false; b.classList.remove('busy'); }
    });
  }
  // Payments, redesigned (owner, 22 Dec 2026 — preview «Payments (PM) · before / after»): rows sorted by what to do next.
  // To do now (pay date passed, no invoice or not sent) · Coming up · Waiting payment · Paid. One big «next step» button per
  // client; PDF, Slip, Edit in ADS BOX, New invoice, Delete sit in the ⋯ menu. Status says how late. Delete only on an
  // invoice that was never sent or paid. Two invoices in a month, or an invoice that is not the client's price, are flagged.
  let payFilter = 'todo';
  function renderPayments() {
    const d = payData; if (!d) return;
    const q = $('paySearch').value.trim().toLowerCase(), ym = d.month;
    // ADS BOX invoices (owner, 22 Dec 2026): a cancelled one or a Boost Desk draft replaced by one is shown greyed and left out of
    // the counts; riel invoices are not added to the dollar totals.
    const live = (i) => !i.void && !i.replacedBy, usdOnly = (i) => !i.currency || i.currency === 'USD';
    const invOf = (c) => d.invoices.filter((i) => i.clientId === c.id && live(i));
    const offOf = (c) => d.invoices.filter((i) => i.clientId === c.id && !live(i));
    const allInv = d.invoices.filter((i) => live(i) && usdOnly(i));
    const hit = (c) => !q || [c.name, (c.service || {}).company || '', ...(c.pages || [])].some((x) => String(x).toLowerCase().includes(q));
    const short = (s) => parse(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const dayN = (n) => `${n} day${n === 1 ? '' : 's'}`;
    const plane = '<svg class="pl" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.5 11.2 3.4 3.1a.9.9 0 0 0-1.2 1.1L4.6 11 2.2 17.8a.9.9 0 0 0 1.2 1.1l18.1-8.1a.9.9 0 0 0 0-1.6Z" fill="currentColor"/></svg>';
    const abUrl = (v) => d.adsBoxUrl ? d.adsBoxUrl + '/invoices?q=' + encodeURIComponent(v.number) : '';
    const amt = (v) => (v.currency && v.currency !== 'USD' ? `${Number(v.total).toLocaleString('en-US')} ${esc(v.currency)}` : money(v.total)) + (v.deposit > 0 ? ` · deposit ${money(v.deposit)} · balance ${money(v.balance)}` : '');
    const invLine = (v) => `<button type="button" class="pinv-no" data-view="${v.id}" title="Open this invoice">${esc(v.number)}</button>${v.abInv ? ' <span class="ab-tag">ADS BOX</span>' : ''} · ${esc(short(v.date))} · ${amt(v)}${v.abInv && v.issuedBy ? ' · by ' + esc(v.issuedBy) : ''}`;

    // One entry per client with a service fee, plus clients whose fee was removed but still have an invoice this month.
    const svcIds = new Set(d.clients.filter(hasSvc).map((c) => c.id)), items = [];
    for (const c of d.clients.filter(hasSvc)) items.push(stageOf(c, invOf(c), true));
    const looseIds = [...new Set(d.invoices.filter((v) => !svcIds.has(v.clientId) && !(v.clientId === 0 && v.oneOff) && live(v)).map((v) => v.clientId))];
    for (const id of looseIds) { const c = d.clients.find((x) => x.id === id) || { id, name: 'Removed client', service: {}, pages: [] }; items.push(stageOf(c, d.invoices.filter((v) => v.clientId === id && live(v)), false)); }
    function stageOf(c, list, fee) {
      const due = fee ? dueDate(c, ym) : (list[0] ? list[0].date : d.today), days = Math.round((parse(due) - parse(d.today)) / 864e5);
      const unsent = list.filter((v) => !v.sentAt && !v.paidAt), waiting = list.filter((v) => v.sentAt && !v.paidAt);
      const main = unsent[0] || waiting[0] || list[0] || null;
      const stage = !list.length ? 'create' : unsent.length ? 'send' : waiting.length ? 'wait' : 'paid';
      const group = stage === 'wait' ? 'wait' : stage === 'paid' ? 'paid' : days <= 0 ? 'now' : 'soon';
      return { c, fee, due, days, list, main, stage, group };
    }
    const order = { now: 0, soon: 1, wait: 2, paid: 3 };
    items.sort((a, b) => order[a.group] - order[b.group] || a.due.localeCompare(b.due) || a.c.name.localeCompare(b.c.name));
    const shown = items.filter((x) => hit(x.c));
    const n = { now: 0, soon: 0, wait: 0, paid: 0 }, sum = { now: 0, soon: 0, wait: 0, paid: 0 };
    for (const x of items) { n[x.group]++; sum[x.group] += x.main && usdOnly(x.main) ? Number(x.main.total) || 0 : Number(x.c.service.price) || 0; }
    const toCreate = items.filter((x) => x.group === 'now' && x.stage === 'create').length;

    // the four cards: what to do, not what was made (click = filter)
    const exp = d.clients.filter(hasSvc).reduce((a, c) => a + Number(c.service.price), 0), paid = allInv.filter((i) => i.paidAt).reduce((a, i) => a + i.total, 0);
    rollTo($('payExp'), `${n.now}\u00a0client${n.now === 1 ? '' : 's'}`); $('payExpSub').textContent = n.now ? `${toCreate} to create · ${n.now - toCreate} to send · ${money(sum.now)}` : 'Nothing late — well done';
    rollTo($('payInv'), `${n.soon}\u00a0client${n.soon === 1 ? '' : 's'}`); $('payInvSub').textContent = n.soon ? `next pay dates · ${money(sum.soon)}` : 'nothing coming up';
    rollTo($('payDue'), money(sum.wait)); $('payDueSub').textContent = `${n.wait} invoice${n.wait === 1 ? '' : 's'} sent, not paid`;
    rollTo($('payPaid'), money(paid)); const nPaid = allInv.filter((i) => i.paidAt).length; $('payPaidSub').textContent = `${nPaid} invoice${nPaid === 1 ? '' : 's'} paid · of ${money(exp)} expected`;
    document.querySelectorAll('#tab-payments [data-pf]').forEach((b) => { b.classList.toggle('on', b.dataset.pf === payFilter || (payFilter === 'todo' && b.dataset.pf === 'now')); b.onclick = () => { payFilter = b.dataset.pf === 'now' ? 'todo' : b.dataset.pf; renderPayments(); }; b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.onclick(); } }; });
    $('payTitle').textContent = 'Clients · ' + monthLabel(ym);
    const seg = [['todo', 'To do now', n.now], ['soon', 'Coming up', n.soon], ['wait', 'Waiting payment', n.wait], ['paid', 'Paid', n.paid], ['all', 'All', items.length]];
    $('payFilters').innerHTML = seg.map(([k, l, c]) => `<button type="button" class="${payFilter === k ? 'on' : ''}" data-pseg="${k}" aria-pressed="${payFilter === k}">${l} <b class="num">${c}</b></button>`).join('');

    const stat = (x) => {
      const late = -x.days;
      if (x.stage === 'paid') return ['ok', 'Paid'];
      if (x.stage === 'wait') { const s = Math.max(0, Math.round((parse(d.today) - parse(String(x.main.sentAt).slice(0, 10))) / 864e5)); return [s > 14 ? 'bad' : 'warn', `Sent · waiting ${dayN(s)}`]; }
      if (x.stage === 'send') return x.days < 0 ? ['bad', `Not sent · ${dayN(late)} late`] : x.days === 0 ? ['warn', 'Not sent · due today'] : ['info', `Ready · send by ${short(x.due)}`];
      return x.days < 0 ? ['bad', `No invoice · ${dayN(late)} late`] : x.days === 0 ? ['warn', 'Due today'] : [x.days <= 3 ? 'warn' : '', `Due in ${dayN(x.days)}`];
    };
    const abLiveOf = (x) => x.list.find((v) => v.abInv && v.date.slice(0, 7) === ym);
    // the ⋯ menu: everything that is not the next step
    const menu = (x) => {
      const v = x.main, it = [], ab = abLiveOf(x);
      if (v) {
        it.push(`<a role="menuitem" href="/api/invoices/${v.id}/pdf" target="_blank" rel="noopener">Open PDF</a>`);
        if (x.stage === 'paid') it.push(`<button type="button" role="menuitem" data-send="${v.id}">Send again</button>`);
        if (d.tgSent && d.tgSent[v.id]) it.push(`<button type="button" role="menuitem" data-unsend="${v.id}">Unsend from Telegram</button>`);
        if (v.adsBox && v.adsBox.line && d.adsBoxUrl && !v.paidAt) it.push(`<a role="menuitem" href="${esc(d.adsBoxUrl + '/customers?month=all' + (v.adsBox.code ? '&q=' + encodeURIComponent(v.adsBox.code) : ''))}" target="_blank" rel="noopener">🧾 Slip in ADS BOX</a>`);
        if (v.abInv && abUrl(v)) it.push(`<a role="menuitem" href="${esc(abUrl(v))}" target="_blank" rel="noopener">✎ Edit in ADS BOX</a>`);
      }
      if (x.fee && v && !ab) it.push(`<button type="button" role="menuitem" data-newinv2="${x.c.id}">+ Another invoice this month</button>`);
      if (x.fee) it.push(`<button type="button" role="menuitem" data-svc="${x.c.id}">Edit service fee</button>`);
      if (v && !v.sentAt && !v.paidAt && !v.abInv) it.push(`<hr><button type="button" role="menuitem" class="danger" data-delinv="${v.id}">Delete ${esc(v.number)}</button>`);
      return it.length ? `<details class="pmore"><summary aria-label="More for ${esc(x.c.name)}">⋯</summary><div class="pmenu" role="menu">${it.join('')}</div></details>` : '';
    };
    const next = (x) => {
      const v = x.main, big = x.group === 'now' ? 'primary' : '';
      if (x.stage === 'create') return `<button type="button" class="${big}" data-newinv="${x.c.id}">Create invoice</button>`;
      if (x.stage === 'send') return x.list.length > 1 ? `<button type="button" data-view="${v.id}">Check first</button>` : `<button type="button" class="${big} rbtn${x.c.telegram ? ' tg' : ''}" data-send="${v.id}"><span class="plane">${plane}</span> Send</button>`;
      if (x.stage === 'wait') return `<button type="button" class="rbtn${x.c.telegram ? ' tg' : ''}" data-send="${v.id}"><span class="plane">${plane}</span> Resend</button>`;
      return v && v.adsBox && v.adsBox.line ? '<span class="paidbtn" title="Paid in ADS BOX (ABA slip)">✓ Paid · ADS BOX</span>' : '<span class="paidbtn">✓ Paid</span>';
    };
    const row = (x, i) => {
      const c = x.c, v = x.main, [cls, st] = stat(x), price = Number(c.service.price) || 0;
      const others = x.list.filter((o) => o !== v), off = offOf(c);
      const notes = [];
      if (x.list.length > 1) notes.push(`<div class="pwarn"><b>${x.list.length} invoices this month</b> ${others.map((o) => `<button type="button" class="pinv-no" data-view="${o.id}">${esc(o.number)}</button> (${money(o.total)}${o.paidAt ? ', paid' : o.sentAt ? ', sent' : ', not sent'})`).join(' · ')}. ${v && !v.sentAt && !v.paidAt && !v.abInv ? `If ${esc(v.number)} is a copy, delete it from ⋯ — else send it.` : 'Check that this is right.'}</div>`);
      if (v && v.numberClash) notes.push(`<div class="pwarn"><b>Number ${esc(v.number)} is used twice</b> — also on a Boost Desk invoice of ${esc(v.numberClash.client)}${v.numberClash.paid ? ' (paid)' : v.numberClash.sent ? ' (sent)' : ' (not sent)'}. Ask ADS BOX to give this one a new number before you send it.</div>`);
      if (x.fee && v && usdOnly(v) && !(v.deposit > 0) && price && Math.abs(Number(v.total) - price) > 0.009 && x.stage !== 'paid') notes.push(`<div class="pnote">Invoice ${money(v.total)} ≠ price ${money(price)} — right amount?</div>`);
      const sub = v ? invLine(v) + (others.length ? '' : '') : esc(x.fee ? [(c.service.company || c.pages[0] || ''), 'no invoice yet'].filter(Boolean).join(' · ') : 'no service fee');
      const offHtml = off.map((o) => `<div class="pinv-off"><button type="button" class="pinv-no" data-view="${o.id}">${esc(o.number)}</button> · ${amt(o)} <span class="ab-tag off">${o.void ? 'cancelled in ADS BOX' : `replaced by ${esc(o.replacedBy)} (ADS BOX)`}</span></div>`).join('');
      return `<div class="prow${payEnter ? ' enter' : ''} g-${x.group}" style="--i:${i}">
        <div class="prow-top">
          <div class="pwho"><b>${esc(c.name)}</b><span class="hint">${sub}${x.fee ? '' : ' · <i>no service fee</i>'}</span></div>
          <div class="paydate"><span>Pay date</span><b class="num">${x.fee ? esc(short(x.due)) : '–'}</b></div>
          <div class="payprice"><span>Price</span><b class="num">${x.fee ? money(price) : '–'}</b></div>
          <span class="paystat ${cls}">${esc(st)}</span>
          <div class="pnext">${next(x)}${menu(x)}</div>
        </div>${notes.join('')}${offHtml}</div>`;
    };
    const head = '<div class="payhead"><span>Client · invoice</span><span>Pay date</span><span>Price</span><span>Status</span><span style="text-align:right">Next step</span></div>';
    const sec = (g, label) => { const l = shown.filter((x) => x.group === g); return l.length ? `<div class="psec">${label} · ${l.length}</div>` + l.map(row).join('') : ''; };
    const bar = (g, label, extra) => { const l = shown.filter((x) => x.group === g); return l.length ? `<button type="button" class="pbar" data-pseg="${g}">▸ <b>${label} · ${l.length}</b><span>${extra(l)}</span></button>` : ''; };
    let html = '';
    if (payFilter === 'todo') {
      const now = shown.filter((x) => x.group === 'now');
      html = head + (now.length ? now.map(row).join('') : `<div class="empty-row">${q ? 'No client matches your search.' : 'Nothing late. 🎉'}</div>`)
        + sec('soon', 'Coming up')
        + '<div class="pbars">' + bar('wait', 'Waiting payment', (l) => l.slice(0, 3).map((x) => `${esc(x.c.name)} · ${esc(x.main.number)}`).join(' · '))
        + bar('paid', 'Paid', (l) => l.slice(0, 5).map((x) => esc(x.c.name)).join(', ')) + '</div>';
    } else if (payFilter === 'all') {
      html = head + sec('now', 'To do now') + sec('soon', 'Coming up') + sec('wait', 'Waiting payment') + sec('paid', 'Paid');
    } else {
      const l = shown.filter((x) => x.group === payFilter);
      html = head + (l.length ? l.map(row).join('') : `<div class="empty-row">${q ? 'No client matches your search.' : 'Nothing here this month.'}</div>`);
    }
    if (!items.length) html = `<div class="empty-row">${d.clients.some(hasSvc) ? 'No client matches your search.' : 'No service clients yet. Add a price and pay date to a client below.'}</div>`;
    $('payList').innerHTML = html;
    payEnter = false;

    // One-off invoices (customers in neither Boost Desk nor ADS BOX): their own list, Paid marked here.
    const oo = d.invoices.filter((v) => v.clientId === 0 && v.oneOff && (!q || [v.customer, v.company, v.number].some((x) => String(x || '').toLowerCase().includes(q))));
    $('payOOPanel').hidden = !oo.length && !!q;
    $('payOOList').innerHTML = oo.length ? oo.map((v) => `<div class="payinv" data-inv="${v.id}">
          <button type="button" class="invno" data-ooview="${v.id}" title="Open this invoice"><b>${esc(v.number)} · ${esc(v.customer || '')}</b><span class="hint">${esc(nice(v.date).replace(/ \d{4}$/, ''))} · ${money(v.total)}${v.company ? ' · ' + esc(v.company) : ''}${v.sentAt ? ' · sent' : ''}</span></button>
          <span class="spacer"></span>
          <div class="inv-acts"><a class="btn sm" href="/api/invoices/other/${v.id}/pdf" target="_blank" rel="noopener">PDF</a>
          <button type="button" class="sm" data-ooview="${v.id}">${v.sentAt ? 'Resend' : 'Send'}</button>
          <button type="button" class="sm${v.paidAt ? ' paidbtn' : ''}" data-oopaid="${v.id}" data-on="${v.paidAt ? 1 : 0}">${v.paidAt ? '✓ Paid' : 'Mark paid'}</button>
          ${v.sentAt || v.paidAt ? '' : `<button type="button" class="sm ghost" data-oodel="${v.id}" aria-label="Delete invoice ${esc(v.number)}">Delete</button>`}</div></div>`).join('') : '<div class="empty-row">No invoice for another customer this month.</div>';
    renderAbNew(d, q);
    const others = d.clients.filter((c) => !hasSvc(c));
    $('payOtherPanel').hidden = !others.length;
    $('payOtherCount').textContent = others.length;
    $('payOther').innerHTML = others.map((c) => `<button type="button" data-svc="${c.id}">+ ${esc(c.name)}</button>`).join('');

    const tab = $('tab-payments');
    tab.querySelectorAll('[data-pseg]').forEach((b) => b.onclick = () => { payFilter = b.dataset.pseg; renderPayments(); });
    tab.querySelectorAll('[data-svc]').forEach((b) => b.onclick = () => openSvc(Number(b.dataset.svc)));
    tab.querySelectorAll('#payList details.pmore').forEach((dt) => dt.addEventListener('toggle', () => { if (dt.open) tab.querySelectorAll('#payList details.pmore[open]').forEach((o) => { if (o !== dt) o.open = false; }); }));
    document.querySelectorAll('#payList [data-newinv]').forEach((b) => b.onclick = () => openInvoice(payData.clients.find((c) => c.id === Number(b.dataset.newinv)), null));
    document.querySelectorAll('#payList [data-newinv2]').forEach((b) => b.onclick = () => {
      const c = payData.clients.find((x) => x.id === Number(b.dataset.newinv2)), has = payData.invoices.filter((v) => v.clientId === c.id && !v.void && !v.replacedBy).map((v) => v.number);
      if (has.length && !confirm(`${c.name} already has ${has.join(', ')} this month. Make another invoice?`)) return;
      openInvoice(c, null);
    });
    document.querySelectorAll('#payList [data-view]').forEach((b) => b.onclick = () => { const v = payData.invoices.find((x) => x.id === Number(b.dataset.view)); openInvoice(payData.clients.find((c) => c.id === v.clientId) || { id: v.clientId, name: v.customer || 'Client', service: {}, pages: [] }, v); });
    document.querySelectorAll('#payList [data-send]').forEach((b) => b.onclick = () => sendInvoice(Number(b.dataset.send), b));
    document.querySelectorAll('#payOOList [data-ooview]').forEach((b) => b.onclick = () => openOtherInvoice({ saved: payData.invoices.find((x) => x.id === Number(b.dataset.ooview)), after: loadPayments }));
    document.querySelectorAll('#payOOList [data-oopaid]').forEach((b) => b.onclick = async () => { try { await api('/invoices/other/' + b.dataset.oopaid, { method: 'PATCH', body: { paid: b.dataset.on !== '1' } }); if (b.dataset.on !== '1') successBadge('Marked as paid'); loadPayments(); } catch (e) { toast(e.message); } });
    document.querySelectorAll('#payOOList [data-oodel]').forEach((b) => b.onclick = async () => { if (!confirm('Delete this invoice? Its number will not be used again.')) return; try { await api('/invoices/other/' + b.dataset.oodel, { method: 'DELETE' }); loadPayments(); } catch (e) { toast(e.message); } });
    document.querySelectorAll('#payList [data-unsend]').forEach((b) => b.onclick = async () => {
      const v = payData.invoices.find((x) => x.id === Number(b.dataset.unsend));
      if (!confirm(`Delete invoice ${v ? v.number : ''} from the Telegram group? The invoice stays in Boost Desk.`)) return;
      b.disabled = true; b.textContent = 'Deleting…';
      try {
        const x = await api(`/invoices/${b.dataset.unsend}/unsend`, { method: 'POST' });
        if (x.failed && !x.deleted) toast('Telegram did not allow deleting it (older than 48 hours, or already deleted). Delete it in the group as an admin.');
        else successBadge('Invoice deleted from the group');
        loadPayments();
      } catch (e) { toast(e.message); b.disabled = false; b.textContent = 'Unsend from Telegram'; }
    });
    document.querySelectorAll('#payList [data-delinv]').forEach((b) => b.onclick = async () => {
      if (!confirm('Delete this invoice? Its number will not be used again.')) return;
      try { await api('/invoices/' + b.dataset.delinv, { method: 'DELETE' }); loadPayments(); } catch (e) { toast(e.message); }
    });
  }

  async function sendInvoice(id, btn) {
    const v = payData.invoices.find((x) => x.id === id), c = v && payData.clients.find((x) => x.id === v.clientId);
    if (c && !c.telegram) return toast(`${c.name} has no Telegram group yet. Pick one in the Clients tab.`);
    if (!payData.bot) return toast('Telegram bot is not set up on the server (TELEGRAM_BOT_TOKEN).');
    if (btn) { btn.disabled = true; btn.classList.add('busy'); }
    try { const r = await api(`/invoices/${id}/send`, { method: 'POST' }); if (btn && typeof planeOff === 'function') planeOff(btn); successBadge('Invoice sent to ' + r.sentTo); loadPayments(); return true; }
    catch (e) { toast(e.message); return false; }
    finally { if (btn) { btn.disabled = false; btn.classList.remove('busy'); } }
  }

  // service fee per client
  let svcId = null;
  function openSvc(id) {
    const c = payData.clients.find((x) => x.id === id), v = c.service || {}; svcId = id;
    $('svcTitle').textContent = `Service fee · ${c.name}`;
    $('svcPrice').value = v.price || ''; $('svcDay').value = v.day || ''; $('svcDesc').value = v.description || (hasSvc(c) ? '' : DEF_DESC);
    $('svcCustomer').value = v.customer || c.name; $('svcCompany').value = v.company || c.pages.find((p) => !/^\d{6,}$/.test(p) && p !== c.name) || ''; $('svcPhone').value = v.phone || '';
    $('svcAdsBox').value = v.adsBox || '';
    $('svcRemove').hidden = !hasSvc(c);
    dlgOpen($('svcDlg')); setTimeout(() => $('svcPrice').focus(), 60);
  }
  async function saveSvc(remove) {
    const price = remove ? 0 : Number($('svcPrice').value) || 0, day = parseInt($('svcDay').value, 10) || 0;
    const adsBox = remove ? '' : $('svcAdsBox').value.trim().toUpperCase();
    // with an ADS BOX code the price and pay date come from ADS BOX (owner, 5 Dec 2026), so they may stay empty here
    if (!remove && !adsBox && !(price > 0)) return toast('Type the price.');
    if (!remove && !adsBox && !(day >= 1 && day <= 31)) return toast('Type the pay date as a day from 1 to 31.');
    try {
      await api('/clients/' + svcId, { method: 'PATCH', body: { service: { price, day, description: $('svcDesc').value, customer: $('svcCustomer').value, company: $('svcCompany').value, phone: $('svcPhone').value, adsBox } } });
      $('svcDlg').close(); successBadge(remove ? 'Service fee removed' : 'Service fee saved'); loadPayments();
    } catch (e) { toast(e.message); }
  }
  $('svcSave').onclick = () => saveSvc(false);
  $('svcRemove').onclick = () => { if (confirm('Remove the service fee from this client? Existing invoices stay.')) saveSvc(true); };

  // invoice: create (editable, live preview) or view (saved)
  let invClient = null, invSaved = null, invPrevUrl = null, invTimer = null;
  // One-off invoice (owner, 22 Dec 2026): a customer in neither Boost Desk nor ADS BOX. invClient = { oneOff: true }; the
  // Admin website uses /admin/invoices/other (with ?owner= for a PM's invoice), the PM site /invoices/other.
  let invOO = null; // { base, owner, chats, after }
  const ooQ = () => (invOO && invOO.owner ? '?owner=' + encodeURIComponent(invOO.owner) : '');
  const invBase = () => (invOO ? invOO.base : '/invoices');
  const ooChatSel = (cur) => `<label class="oo-tg">Telegram group <select id="invTg"><option value="">— None · download the PDF and send it yourself —</option>${(invOO.chats || []).map((ch) => `<option value="${esc(ch.id)}"${ch.id === cur ? ' selected' : ''}>${esc(ch.title)}</option>`).join('')}</select></label>`;
  async function openOtherInvoice(opts) { // opts: { admin, owner, saved, after }
    const base = opts.admin ? '/admin/invoices/other' : '/invoices/other';
    let chats = []; try { chats = (await api(base + '/chats')).chats || []; } catch (_) {}
    invOO = { base, owner: opts.owner || '', chats, after: opts.after || (() => {}) };
    openInvoice({ id: 0, oneOff: true, name: '', service: {}, pages: [] }, opts.saved || null);
  }
  const itemRow = (it = {}) => `<div class="invitem"><input type="text" class="i-d" maxlength="160" placeholder="Description" value="${esc(it.description || '')}"><input type="number" class="i-q" min="0" step="1" inputmode="numeric" value="${it.qty == null ? 1 : it.qty}"><input type="number" class="i-p" min="0" step="0.01" inputmode="decimal" value="${it.price || ''}"><button type="button" class="ghost sm i-x" aria-label="Remove line">✕</button></div>`;
  function invBody() {
    const items = [...document.querySelectorAll('#invItems .invitem')].map((r) => ({ description: r.querySelector('.i-d').value.trim(), qty: Number(r.querySelector('.i-q').value) || 0, price: Number(r.querySelector('.i-p').value) || 0 })).filter((it) => it.description || it.price);
    return { clientId: invClient.id, ...(invClient.oneOff && $('invTg') ? { telegram: $('invTg').value } : {}), number: $('invNumber').value.trim(), date: $('invDate').value, customer: $('invCustomer').value, company: $('invCompany').value, phone: $('invPhone').value, items, discount: Number($('invDiscount').value) || 0 };
  }
  function invRecalc() {
    const b = invBody(), sub = b.items.reduce((a, it) => a + it.qty * it.price, 0);
    $('invTotal').textContent = money(Math.max(0, sub - Math.min(sub, b.discount)));
    $('invAdd').hidden = !!invSaved || document.querySelectorAll('#invItems .invitem').length >= 6;
    if (invSaved) return;
    clearTimeout(invTimer); invTimer = setTimeout(invPreview, 450);
  }
  async function invPreview() {
    const my = invSaved || invClient; $('invPrevBox').classList.add('loading');
    try {
      const res = invSaved ? await fetch(`/api${invBase()}/${invSaved.id}/png${ooQ()}`) : await fetch(`/api${invBase()}/preview`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(invBody()) });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || 'Could not draw the invoice.'); }
      const url = URL.createObjectURL(await res.blob());
      if (my !== (invSaved || invClient)) return URL.revokeObjectURL(url);
      if (invPrevUrl) URL.revokeObjectURL(invPrevUrl); invPrevUrl = url;
      $('invPrev').src = url; $('invPrev').hidden = false; $('invPrevMsg').hidden = true;
    } catch (e) { $('invPrev').hidden = true; $('invPrevMsg').hidden = false; $('invPrevMsg').textContent = e.message; }
    finally { $('invPrevBox').classList.remove('loading'); }
  }
  function invFooter() {
    const f = $('invFoot');
    if (!invSaved) { f.innerHTML = '<span class="hint">The preview updates as you type. You can change the invoice number.</span><span class="spacer"></span><button type="button" class="primary" id="invCreate">Create invoice</button>'; $('invCreate').onclick = createInvoice; return; }
    const v = invSaved;
    if (invClient.oneOff) {
      const pdf = `/api${invBase()}/${v.id}/pdf${ooQ()}`;
      f.innerHTML = `<span class="hint">${v.paidAt ? 'Paid.' : v.sentAt ? 'Sent.' : 'Created — not sent yet.'}</span><span class="spacer"></span><button type="button" id="invPaid" class="${v.paidAt ? 'paidbtn' : ''}">${v.paidAt ? '✓ Paid' : 'Mark paid'}</button><a class="btn" href="${pdf}${ooQ() ? '&' : '?'}download=1">Download PDF</a><a class="btn" href="${pdf}" target="_blank" rel="noopener">Open PDF</a><button type="button" class="primary" id="invSend">${v.sentAt ? 'Send again' : 'Send to group'}</button>`;
      $('invPaid').onclick = async () => { try { invSaved = await api(`${invBase()}/${v.id}${ooQ()}`, { method: 'PATCH', body: { paid: !v.paidAt } }); if (invSaved.paidAt) successBadge('Marked as paid'); invFooter(); invOO.after(); } catch (e) { toast(e.message); } };
      $('invSend').onclick = async () => {
        const chat = $('invTg') ? $('invTg').value : ''; if (!chat) return toast('Pick the Telegram group first — or download the PDF and send it yourself.');
        const b = $('invSend'); b.disabled = true; b.classList.add('busy');
        try { const r = await api(`${invBase()}/${v.id}/send${ooQ()}`, { method: 'POST', body: { chat } }); successBadge('Invoice sent to ' + r.sentTo); invSaved = r; invFooter(); invOO.after(); }
        catch (e) { toast(e.message); } finally { b.disabled = false; b.classList.remove('busy'); }
      };
      return;
    }
    f.innerHTML = `<span class="hint">${v.paidAt ? 'Paid.' : v.sentAt ? 'Sent to the group as a picture.' : 'Created — not sent yet.'}</span><span class="spacer"></span><a class="btn" href="/api/invoices/${v.id}/pdf?download=1">Download PDF</a><a class="btn" href="/api/invoices/${v.id}/pdf" target="_blank" rel="noopener">Open PDF</a><button type="button" class="primary" id="invSend">${v.sentAt ? 'Send again' : 'Send to group'}</button>`;
    $('invSend').onclick = async () => { if (await sendInvoice(v.id, $('invSend'))) $('invDlg').close(); };
  }
  function openInvoice(c, saved) {
    invClient = c; invSaved = saved || null;
    if (!c.oneOff) invOO = null;
    const v = saved || {}, s2 = c.service || {};
    $('invTitle').textContent = saved ? `Invoice ${saved.number}` : c.oneOff ? 'New invoice · another customer' : `New invoice · ${c.name}`;
    if (c.oneOff) $('invSub').innerHTML = ooChatSel(v.telegram || '');
    else $('invSub').textContent = c.telegram ? `Sends to Telegram group: ${c.telegramTitle || c.telegram}` : 'No Telegram group for this client yet — you can still download the PDF.';
    const due = !c.oneOff && payData && payMonth !== payData.today.slice(0, 7) ? dueDate(c, payMonth) : (payData ? payData.today : me.today);
    $('invDate').value = v.date || due; $('invCustomer').value = v.customer || s2.customer || c.name; $('invCompany').value = v.company != null && saved ? v.company : (s2.company || ''); $('invPhone').value = v.phone != null && saved ? v.phone : (s2.phone || '');
    if (c.oneOff && !saved) { $('invCustomer').value = ''; $('invCompany').value = ''; $('invPhone').value = ''; $('invCustomer').placeholder = 'Customer name'; }
    $('invItems').innerHTML = (saved ? v.items : [{ description: c.oneOff ? '' : (s2.description || DEF_DESC), qty: 1, price: s2.price || '' }]).map(itemRow).join('');
    $('invDiscount').value = v.discount || '';
    $('invForm').querySelectorAll('input, button').forEach((el) => { el.disabled = !!saved; });
    // The invoice number can always be changed: before creating, and on a saved invoice.
    $('invNumber').disabled = false; $('invNumber').value = saved ? saved.number : ''; $('invNumber').dataset.auto = '';
    if (c.oneOff && $('invTg')) $('invTg').disabled = false;
    if (!saved) api((c.oneOff ? invBase() + '/next' : '/invoice-next') + '?date=' + $('invDate').value).then((n) => { if (invClient === c && !invSaved && !$('invNumber').value) { $('invNumber').value = n.number; $('invNumber').dataset.auto = n.number; invPreview(); } }).catch(() => {});
    $('invPrev').hidden = true; $('invPrevMsg').hidden = false; $('invPrevMsg').textContent = 'Drawing the invoice…';
    invFooter(); dlgOpen($('invDlg')); invRecalc(); invPreview();
  }
  $('invForm').addEventListener('input', invRecalc);
  $('invSub').addEventListener('change', async (ev) => { if (ev.target.id !== 'invTg' || !invSaved || !invClient || !invClient.oneOff) return; try { await api(`${invBase()}/${invSaved.id}${ooQ()}`, { method: 'PATCH', body: { telegram: ev.target.value } }); } catch (e) { toast(e.message); } });
  // Changing the number of a saved invoice: saved when you leave the box or press Enter.
  async function saveInvNumber() {
    if (!invSaved) return; const n = $('invNumber').value.trim();
    if (!n) { $('invNumber').value = invSaved.number; return; }
    if (n === invSaved.number) return;
    try { invSaved = await api(`${invBase()}/${invSaved.id}${ooQ()}`, { method: 'PATCH', body: { number: n } }); $('invNumber').value = invSaved.number; $('invTitle').textContent = `Invoice ${invSaved.number}`; invPreview(); successBadge('Invoice number changed'); if (invOO) invOO.after(); else loadPayments(); }
    catch (e) { toast(e.message); $('invNumber').value = invSaved.number; }
  }
  $('invNumber').addEventListener('change', saveInvNumber);
  $('invNumber').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); $('invNumber').blur(); } });
  $('invForm').addEventListener('click', (ev) => { const x = ev.target.closest('.i-x'); if (x && !invSaved) { if (document.querySelectorAll('#invItems .invitem').length > 1) x.closest('.invitem').remove(); else x.closest('.invitem').querySelectorAll('input').forEach((i) => { i.value = i.classList.contains('i-q') ? 1 : ''; }); invRecalc(); } });
  $('invAdd').onclick = () => { if (document.querySelectorAll('#invItems .invitem').length < 6) { $('invItems').insertAdjacentHTML('beforeend', itemRow({ qty: 1 })); invRecalc(); $('invItems').lastElementChild.querySelector('.i-d').focus(); } };
  async function createInvoice() {
    const b = $('invCreate'); b.disabled = true; b.classList.add('busy');
    try {
      invSaved = await api(invClient.oneOff ? invBase() : '/invoices', { method: 'POST', body: invBody() });
      $('invTitle').textContent = `Invoice ${invSaved.number}`;
      $('invForm').querySelectorAll('input, button').forEach((el) => { el.disabled = true; });
      $('invNumber').disabled = false; $('invNumber').value = invSaved.number;
      if ($('invTg')) $('invTg').disabled = false;
      invFooter(); invPreview(); successBadge(`Invoice ${invSaved.number} created`); if (invOO) invOO.after(); else loadPayments();
    } catch (e) { toast(e.message); b.disabled = false; b.classList.remove('busy'); }
  }

  // invoice settings (company, bank, pictures)
  const SET_F = { setCompany: 'company', setAddress1: 'address1', setAddress2: 'address2', setPhone: 'phone', setBankName: 'bankName', setAccountNo: 'accountNo', setAccountName: 'accountName', setSeller: 'seller', setIssuedBy: 'issuedBy' };
  let setImgs = {};
  const drawSetImg = (k, src) => { const box = document.querySelector(`.setimg[data-img="${k}"]`), img = box.querySelector('img'); img.src = src || ''; img.hidden = !src; box.classList.toggle('empty', !src); const up = box.querySelector('.up'); if (k !== 'logo') up.textContent = src ? 'Change' : 'Add'; const rm = box.querySelector('.rm'); if (rm) rm.hidden = !src; };
  $('paySettings').onclick = async () => {
    try {
      const [p, n] = await Promise.all([api('/invoice-profile'), api('/invoice-next')]);
      for (const [id, k] of Object.entries(SET_F)) $(id).value = p[k] || '';
      setImgs = {}; for (const k of ['logo', 'qr', 'sign']) drawSetImg(k, p[k]);
      $('setNext').value = n.next; $('setNext').dataset.was = n.next; $('setNextBox').hidden = !n.canSet;
      $('setMessage').value = p.message; $('setMessage').dataset.def = p.defaultMessage; drawMsgPrev();
      dlgOpen($('setDlg'));
    } catch (e) { toast(e.message); }
  };
  // Telegram message template: tap a {word} to insert it; the preview fills it with sample values.
  const MSG_TAGS = { date: ['Pay date', '30/10/2026'], price: ['Service price', '120'], pages: ['Pages / quantity', '1'], total: ['Amount to pay', '120'], discount: ['Discount', '0'], customer: ['Customer', 'Mut Sopheak'], company: ['Company', 'CosMe'], number: ['Invoice number', 'IN26-1468'], subtotal: ['Price before discount', '120'], invoice_date: ['Invoice date', '05/10/2026'], service: ['Service', 'សេវាកម្មគ្រប់គ្រង Page'] };
  $('setMsgTags').innerHTML = Object.entries(MSG_TAGS).map(([k, [label]]) => `<button type="button" data-tag="${k}" title="${esc(label)}">{${k}} <span>${esc(label)}</span></button>`).join('');
  const drawMsgPrev = () => { $('setMsgPrev').textContent = ($('setMessage').value || $('setMessage').dataset.def || '').replace(/\{(\w+)\}/g, (m, k) => (MSG_TAGS[k] ? MSG_TAGS[k][1] : m)); };
  $('setMessage').addEventListener('input', drawMsgPrev);
  $('setMsgTags').addEventListener('click', (ev) => { const b = ev.target.closest('[data-tag]'); if (!b) return; const t = $('setMessage'), a = t.selectionStart ?? t.value.length, z = t.selectionEnd ?? a, ins = `{${b.dataset.tag}}`; t.value = t.value.slice(0, a) + ins + t.value.slice(z); t.focus(); t.setSelectionRange(a + ins.length, a + ins.length); drawMsgPrev(); });
  // Ready-made messages: tap one to load it into the box, then edit as you like.
  const MSG_PRESETS = {
    'Polite': `សួស្តីបង {customer} 🙏

ខាងក្រុមការងារ Ads Box សូមជម្រាបជូនបងថា សេវាកម្មរបស់បងនឹងដល់ថ្ងៃបង់ប្រាក់ នៅថ្ងៃទី {date}។

🧾 វិក្កយបត្រលេខ ៖ {number}
📄 សេវាកម្ម ៖ {service}
📌 ចំនួន Page ៖ {pages}
💵 តម្លៃសេវាកម្ម ៖ \${price}

💰 ទឹកប្រាក់ត្រូវបង់សរុប ៖ \${total}

បងអាចស្កេន QR ក្នុងវិក្កយបត្រខាងលើ ដើម្បីទូទាត់បាន។
សូមអរគុណបងសម្រាប់ការគាំទ្រ! 🙏`,
    'Short': `សួស្តីបង 🙏
សេវាកម្មរបស់បងដល់ថ្ងៃបង់ នៅថ្ងៃទី {date}។

💰 ទឹកប្រាក់ត្រូវបង់ ៖ \${total}

សូមអរគុណបង!`,
    'Friendly reminder': `ជម្រាបសួរបង {customer} 😊

ខាងប្អូនសូមរំលឹកបងបន្តិច វិក្កយបត្រសេវាកម្មប្រចាំខែ ត្រូវបង់នៅថ្ងៃទី {date}។

• សេវាកម្ម ៖ {service}
• តម្លៃ ៖ \${price} x {pages} Page
• សរុបត្រូវបង់ ៖ \${total}

បើបងបានបង់រួចហើយ សូមផ្ញើវិក្កយបត្របង់ប្រាក់មកខាងប្អូនផង។
អរគុណច្រើនបង! 🙏`,
    'With discount': `សួស្តីបង {customer} 🙏

សេវាកម្មរបស់បងដល់ថ្ងៃបង់ នៅថ្ងៃទី {date}។

💵 តម្លៃសេវាកម្ម ៖ \${subtotal}
🎁 បញ្ចុះតម្លៃ ៖ \${discount}
💰 ទឹកប្រាក់ត្រូវបង់ ៖ \${total}

សូមអរគុណបង!`,
    'English': `Hello {customer},

Your service payment is due on {date}.

Invoice: {number}
Service: {service}
Price: \${price} x {pages} Page
Amount due: \${total}

You can pay by scanning the QR code on the invoice.
Thank you for working with Ads Box!`,
  };
  $('setMsgPresets').innerHTML = Object.keys(MSG_PRESETS).map((k) => `<button type="button" data-preset-msg="${esc(k)}">${esc(k)}</button>`).join('');
  $('setMsgPresets').addEventListener('click', (ev) => { const b = ev.target.closest('[data-preset-msg]'); if (!b) return; $('setMessage').value = MSG_PRESETS[b.dataset.presetMsg]; drawMsgPrev(); $('setMsgPresets').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); });
  $('setMsgReset').onclick = () => { $('setMessage').value = $('setMessage').dataset.def || ''; drawMsgPrev(); };

  // Shrink a picked picture in the browser so it stays small.
  const shrink = (file, max = 700) => new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); resolve(cv.toDataURL('image/png')); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture could not be read.')); }; img.src = url;
  });
  document.querySelectorAll('.setimg').forEach((box) => {
    const k = box.dataset.img, inp = box.querySelector('input');
    box.querySelector('.up').onclick = () => inp.click();
    inp.onchange = async () => { const f = inp.files[0]; inp.value = ''; if (!f) return; try { setImgs[k] = await shrink(f); drawSetImg(k, setImgs[k]); } catch (e) { toast(e.message); } };
    const rm = box.querySelector('.rm'); if (rm) rm.onclick = () => { setImgs[k] = ''; drawSetImg(k, ''); };
  });
  $('setSave').onclick = async () => {
    const body = { ...setImgs, message: $('setMessage').value }; for (const [id, k] of Object.entries(SET_F)) body[k] = $(id).value;
    if (!$('setNextBox').hidden && $('setNext').value !== $('setNext').dataset.was) body.nextNumber = $('setNext').value;
    const b = $('setSave'); b.disabled = true;
    try { await api('/invoice-profile', { method: 'PUT', body }); $('setDlg').close(); successBadge('Invoice settings saved'); } catch (e) { toast(e.message); } finally { b.disabled = false; }
  };

  // ---------- admin dashboard (owner only) ----------
  let aPreset = 'today', aData = null, aTeams = { teams: [], users: [], canEdit: false }; const aOpen = new Set();
  function aRange(v) {
    const t = me.today;
    if (v === 'today') return [t, t];
    if (v === 'yesterday') { const y = addD(t, -1); return [y, y]; }
    if (v === '7') return [addD(t, -6), t];
    if (v === '30') return [addD(t, -29), t];
    if (v === 'thisMonth') return [t.slice(0, 8) + '01', t];
    if (v === 'lastMonth') { const d = parse(t.slice(0, 8) + '01'); d.setMonth(d.getMonth() - 1); const ym = iso(d).slice(0, 7); return [ym + '-01', ym + '-' + pad(lastDay(ym))]; }
    if (v === 'thisYear') return [t.slice(0, 4) + '-01-01', t];
    return [t, t];
  }
  const aLabel = { today: 'Today', yesterday: 'Yesterday', 7: 'Last 7 days', thisMonth: 'This month', lastMonth: 'Last month', thisYear: 'This year' };
  document.querySelectorAll('#aChips button').forEach((b) => b.onclick = () => { aPreset = b.dataset.p; loadAdmin(); });
  async function loadAdmin() {
    if (!me || !me.canAdmin) return;
    document.querySelectorAll('#aChips button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.p === aPreset)));
    const [from, to] = aRange(aPreset);
    $('aTitle').textContent = 'Accounts · ' + (from === to ? nice(from) : aLabel[aPreset]);
    if (!aData) $('aBody').innerHTML = skelRows(3);
    try { const [o, t] = await Promise.all([api(`/admin/overview?from=${from}&to=${to}`), api('/admin/teams')]); aData = o; aTeams = t; renderAdmin(); renderTeams(); }
    catch (e) { $('aBody').innerHTML = `<tr><td colspan="9" class="muted">${esc(e.message)}</td></tr>`; }
  }
  function renderAdmin() {
    const d = aData, t = d.totals, tax = (v) => Math.round(Math.round(v * 100) * (100 + (d.taxRate || 0)) / 100) / 100;
    rollTo($('aSpend'), money(t.spend)); $('aTax').textContent = (t.spend && d.taxRate ? `With tax ${d.taxRate}%: ${money(tax(t.spend))}` : '') + (t.added - t.spend > 0.009 ? ` · ${money(t.added - t.spend)} shared, counted once` : '');
    rollTo($('aLive'), money(t.live)); $('aLives').textContent = `${t.lives} live${t.lives === 1 ? '' : 's'}`;
    rollTo($('aPost'), money(t.post));
    rollTo($('aOrd'), t.orders ? t.orders.toLocaleString('en-US') : '–'); $('aOrdSub').textContent = t.orders ? `${money(t.orderSpend / t.orders)} per order` : 'orders';
    rollTo($('aAcc'), String(t.accounts)); $('aAccSub').textContent = `of ${d.users.length} account${d.users.length === 1 ? '' : 's'} · ${t.clients} client${t.clients === 1 ? '' : 's'} with spend`;
    const dash = '<span class="muted">–</span>';
    const ago = (at) => { if (!at) return '<span class="muted">Never</span>'; const m = Math.round((Date.now() - new Date(at)) / 60000); return m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
    const userRows = (u) => {
      const open = aOpen.has(u.id), tt = u.totals;
      const withSpend = u.clients.filter((c) => c.spend > 0).sort((a, b) => b.spend - a.spend), idle = u.clients.filter((c) => !(c.spend > 0));
      const row = `<tr class="drow${open ? ' open' : ''}${tt.spend > 0 ? '' : ' nospend'}" data-uid="${esc(u.id)}" tabindex="0">
        <td class="cname"><div class="nm"><span class="chev" aria-hidden="true">›</span><span class="avatar sm">${esc((u.name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase())}</span><b>${esc(u.name)}</b>${u.you ? '<span class="chip meta">You</span>' : ''}${u.expired ? '<span class="chip live">Login expired</span>' : ''}</div></td>
        <td class="r num" data-l="Clients">${tt.active} <span class="muted">/ ${u.clientCount}</span></td>
        <td class="r num" data-l="Lives">${tt.lives || dash}</td>
        <td class="r num" data-l="Live">${tt.live > 0 ? money(tt.live) : dash}</td>
        <td class="r num" data-l="Post">${tt.post > 0 ? money(tt.post) : dash}</td>
        <td class="r num tot" data-l="Total"><b>${money(tt.spend)}</b>${tt.spend && d.taxRate ? `<div class="hint">+tax ${money(tax(tt.spend))}</div>` : ''}</td>
        <td class="r num" data-l="Orders">${u.orders ? u.orders.toLocaleString('en-US') : dash}</td><td class="r num" data-l="Cost / order">${u.orders ? '<b class="cpo">' + money(u.orderSpend / u.orders) + '</b>' : dash}</td>
        <td data-l="Last sync" class="hint">${ago(u.lastSync)}</td></tr>`;
      const detail = !open ? '' : `<tr class="dexp"><td colspan="9"><div class="dexp-in">${withSpend.length ? withSpend.map((c) => `<div class="dl ${c.type === 'post' ? 'post' : 'live'}"><span class="dl-n"><b>${esc(c.name)}</b><span class="hint">${c.lives ? ' · ' + c.lives + ' live' + (c.lives === 1 ? '' : 's') : ''}${c.postSpend > 0 ? ' · posts ' + money(c.postSpend) : ''}</span></span><span></span><span class="dl-v"><span class="muted">$</span><span class="box num">${c.spend.toFixed(2)}</span></span></div>`).join('') : '<div class="muted">No client spend in this period.</div>'}${idle.length ? `<div class="hint" style="padding:4px 4px 0">No spend: ${idle.map((c) => esc(c.name)).join(', ')}</div>` : ''}</div></td></tr>`;
      return row + detail;
    };
    const teams = d.teams || [];
    if (!teams.length) $('aBody').innerHTML = d.users.map(userRows).join('') || '<tr><td colspan="9" class="empty-row">Nobody has logged in yet.</td></tr>';
    else {
      // group accounts by team, with a totals row per team
      const groups = teams.map((t) => ({ t, users: d.users.filter((u) => u.team === t.id) }));
      const loose = d.users.filter((u) => !u.team);
      if (loose.length) groups.push({ t: { id: '', name: 'No team' }, users: loose });
      groups.forEach((g) => {
        g.sum = g.users.reduce((a, u) => ({ spend: a.spend + u.totals.spend, live: a.live + u.totals.live, post: a.post + u.totals.post, lives: a.lives + u.totals.lives, clients: a.clients + u.totals.active }), { spend: 0, live: 0, post: 0, lives: 0, clients: 0 });
        g.ord = g.users.reduce((a, u) => a + (u.orders || 0), 0); g.ordSpend = g.users.reduce((a, u) => a + (u.orderSpend || 0), 0);
        const tt = (d.teamTotals || {})[g.t.id];
        if (tt) { g.shared = Math.max(0, Math.round((g.sum.spend - tt.spend) * 100) / 100); g.sum = { spend: tt.spend, live: tt.live, post: tt.post, lives: tt.lives, clients: tt.clients }; }
      });
      groups.sort((a, b) => (!a.t.id) - (!b.t.id) || b.sum.spend - a.sum.spend);
      $('aBody').innerHTML = groups.map((g) => `<tr class="teamrow${g.t.id ? '' : ' loose'}"><td><div class="nm"><span class="teamdot"></span><b>${esc(g.t.name)}</b><span class="hint">${g.users.length} ${g.users.length === 1 ? 'person' : 'people'}</span></div></td>
        <td class="r num" data-l="Clients">${g.sum.clients}</td><td class="r num" data-l="Lives">${g.sum.lives || dash}</td><td class="r num" data-l="Live">${g.sum.live > 0 ? money(g.sum.live) : dash}</td><td class="r num" data-l="Post">${g.sum.post > 0 ? money(g.sum.post) : dash}</td>
        <td class="r num tot" data-l="Total"><b>${money(g.sum.spend)}</b>${g.sum.spend && d.taxRate ? `<div class="hint">+tax ${money(tax(g.sum.spend))}</div>` : ''}${g.shared > 0.009 ? `<div class="sharednote" title="Campaigns synced by more than one person in this team are counted once">${money(g.shared)} shared, counted once</div>` : ''}</td><td class="r num" data-l="Orders">${g.ord ? g.ord.toLocaleString('en-US') : dash}</td><td class="r num" data-l="Cost / order">${g.ord ? money(g.ordSpend / g.ord) : dash}</td><td class="hint">${t.spend ? Math.round(g.sum.spend / t.spend * 100) + '% of all' : ''}</td></tr>`
        + (g.users.map(userRows).join('') || '<tr class="teamempty"><td colspan="9" class="hint">No one in this team yet — add people below.</td></tr>')).join('');
    }
    $('aFoot').innerHTML = d.users.length > 1 ? `<tr><td>Total · ${d.users.length} accounts</td><td class="r num" data-l="Clients">${t.clients}</td><td class="r num" data-l="Lives">${t.lives}</td><td class="r num" data-l="Live">${money(t.live)}</td><td class="r num" data-l="Post">${money(t.post)}</td><td class="r num tot" data-l="Total"><b>${money(t.spend)}</b>${d.taxRate ? `<div class="hint">+tax ${money(tax(t.spend))}</div>` : ''}</td><td class="r num" data-l="Orders">${t.orders ? t.orders.toLocaleString('en-US') : ''}</td><td class="r num" data-l="Cost / order">${t.orders ? money(t.orderSpend / t.orders) : ''}</td><td></td></tr>` : '';
    document.querySelectorAll('#aBody tr.drow').forEach((tr) => {
      const toggle = () => { const id = tr.dataset.uid; aOpen.has(id) ? aOpen.delete(id) : aOpen.add(id); renderAdmin();
        const box = document.querySelector(`#aBody tr.drow[data-uid="${id}"]`)?.nextElementSibling?.querySelector('.dexp-in');
        if (box && !calm && box.animate) { box.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' }); box.querySelectorAll('.dl').forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 40 + i * 45, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.2,1)' })); } };
      tr.onclick = toggle; tr.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } };
    });
  }

  async function loadTeams() { try { aTeams = await api('/admin/teams'); renderTeams(); } catch (e) { $('teamGrid').innerHTML = `<div class="muted">${esc(e.message)}</div>`; } }
  function renderTeams() {
    const { teams, users, canEdit } = aTeams;
    $('teamNewForm').hidden = !canEdit;
    $('teamHint').textContent = canEdit ? 'One team = one account with its Project Manager, one media buyer, the team\'s Facebook accounts and Telegram. Each card shows what is left to fix.' : 'Teams set up by the app owner.';
    const nameOf = (id) => (users.find((u) => u.id === id) || {}).name || 'Unknown';
    const RN = { owner: 'CEO · Owner', ceo: 'CEO', coo: 'COO', cmo: 'CMO', pm: 'Project Manager', mb: 'Media buyer' };
    const LEADS = ['owner', 'ceo', 'coo', 'cmo'], isLead = (u) => LEADS.includes(u.role);
    const inTeam = new Set(teams.flatMap((t) => t.members));
    const pill = (c, t) => `<span class="pill ${c}">${t}</span>`, pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    // One team = one account. What a team has, and what is still to fix.
    const view = (t) => {
      const mem = t.members.map((m) => users.find((x) => x.id === m)).filter(Boolean), pms = mem.filter((u) => !isLead(u)), leads = mem.filter(isLead);
      const main = pms.slice().sort((a, b) => (b.username ? 1 : 0) - (a.username ? 1 : 0) || b.clients - a.clients)[0] || null, extra = pms.filter((u) => u !== main);
      const mbs = main ? main.mbs || [] : [], fbs = main ? [{ name: main.facebook.name, expired: main.facebook.expired }, ...main.extras] : [];
      const fix = [];
      for (const u of extra) fix.push({ t: `<b>${esc(u.name)}</b> is a second account in this team (${pl(u.clients, 'client')}, ${pl(u.adAccounts, 'ad account')}).`, btn: canEdit ? `<button type="button" class="sm primary" data-tmerge="${esc(u.id)}" data-name="${esc(u.name)}" data-into="${esc(main.id)}">Merge into ${esc(main.name)}</button>` : '' });
      if (main) for (const u of leads) { if (u.adAccounts && !main.extras.some((e) => e.id === u.id)) fix.push({ t: `<b>${esc(u.name)}</b> (${RN[u.role]}) works in this team with their own sign-in (${pl(u.adAccounts, 'ad account')}).`, btn: canEdit ? `<button type="button" class="sm primary" data-tshare="${esc(u.id)}" data-name="${esc(u.name)}" data-into="${esc(main.id)}" data-intoname="${esc(main.name)}">Add their Facebook to the team</button>` : '' }); }
      if (!main) fix.push({ t: leads.length ? 'Only leaders are in this team — add its Project Manager account.' : 'No account in this team yet — add its Project Manager.' });
      if (main && !mbs.length) fix.push({ t: 'No media buyer yet — the PM adds one in Settings.' });
      if (mbs.length > 1) fix.push({ t: `${mbs.length} media buyers (${mbs.map((b) => esc(b.name)).join(', ')}) — the plan is one per team. The PM removes the one who left in Settings.` });
      for (const b of mbs) if (!b.linked) fix.push({ t: `Media buyer <b>${esc(b.name)}</b> has not connected Telegram.` });
      if (main && !main.telegram.linked) fix.push({ t: 'The PM has not connected Telegram — digests and notes cannot be sent.' });
      for (const f of fbs) if (f.expired) fix.push({ t: `Facebook login of <b>${esc(f.name)}</b> expired — reconnect it in Settings.` });
      return { mem, main, extra, leads, mbs, fbs, fix, lead: !pms.length && leads.length > 0 };
    };
    const V = Object.fromEntries(teams.map((t) => [t.id, view(t)])), work = teams.filter((t) => !V[t.id].lead);
    const merges = work.reduce((n, t) => n + V[t.id].extra.length + V[t.id].fix.filter((f) => /data-tshare/.test(f.btn || '')).length, 0);
    const tiles = $('teamTiles'); if (tiles) tiles.innerHTML = work.length ? [
      ['Teams ready', `${work.filter((t) => !V[t.id].fix.length).length} of ${work.length}`, 'nothing left to fix', work.every((t) => !V[t.id].fix.length) ? '' : 'mid'],
      ['Accounts to bring in', merges, merges ? 'second accounts and leaders\' Facebook' : 'every team has one account', merges ? 'mid' : ''],
      ['Media buyers', work.reduce((n, t) => n + V[t.id].mbs.length, 0), `${work.filter((t) => V[t.id].mbs.length === 1).length} of ${work.length} teams have exactly one`, ''],
      ['Telegram connected', `${work.filter((t) => V[t.id].main && V[t.id].main.telegram.linked).length} of ${work.length}`, 'the PM\'s own chat', ''],
    ].map(([l, b2, sub, c]) => `<div class="ca tt ${c}"><span class="ca-l">${l}</span><b>${b2}</b><small>${sub}</small></div>`).join('') : '';
    const chip = (u) => `<span class="pchip">${esc(u.name)}${canEdit ? `<button type="button" data-removemember="${esc(u.id)}" aria-label="Remove ${esc(u.name)} from the team">×</button>` : ''}</span>`;
    const row = (k, v, r) => `<div class="tt-row"><span class="tt-k">${k}</span><span class="tt-v">${v}</span>${r || ''}</div>`;
    const addSel = (t) => { if (!canEdit) return ''; const free = users.filter((u) => !t.members.includes(u.id) && !inTeam.has(u.id)).sort((a, b2) => a.name.localeCompare(b2.name)), taken = users.filter((u) => !t.members.includes(u.id) && inTeam.has(u.id)).sort((a, b2) => a.name.localeCompare(b2.name)); const o = (u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`; return `<select data-addmember aria-label="Add a person to ${esc(t.name)}"><option value="">+ Add person…</option>${free.length ? `<optgroup label="Not in a team yet">${free.map(o).join('')}</optgroup>` : ''}${taken.length ? `<optgroup label="Move from another team">${taken.map(o).join('')}</optgroup>` : ''}</select>`; };
    const head = (t, right) => `<div class="tc-head"><span class="avatar tt-av">${initials(t.name)}</span><b class="tc-name">${esc(t.name)}</b>${right}<span class="spacer"></span>${canEdit ? '<button class="ghost" data-rename>Rename</button><button class="ghost danger-t" data-deleteteam>Delete</button>' : ''}</div>`;
    const card = (t) => { const v = V[t.id], m = v.main;
      if (v.lead || (!m && !v.mem.length)) return `<div class="teamcard tt-card${v.lead ? ' lead' : ''}" data-team="${esc(t.id)}">${head(t, v.lead ? pill('', 'Leaders') : pill('warn', 'Empty'))}
        ${v.lead ? row('Leaders', v.leads.map((u) => chip(u) + ` <span class="hint">${RN[u.role]}</span>`).join(' ')) + '<span class="hint">Leaders keep their own sign-in and see every team. This is not a working team.</span>' : '<span class="hint">No one yet.</span>'}${addSel(t)}</div>`;
      return `<div class="teamcard tt-card" data-team="${esc(t.id)}">${head(t, v.fix.length ? pill('warn', `${v.fix.length} to fix`) : pill('ok', 'Ready'))}
        ${m ? row('Account', `${chip(m)}${canEdit ? ` <button type="button" class="ghost sm" data-urename="${esc(m.id)}" data-name="${esc(m.name)}" title="Change this account's name — the Facebook account keeps its own name">Rename</button>` : ''} <span class="hint">${m.username ? 'signs in as <b>' + esc(m.username) + '</b>' : 'Facebook sign-in only'} · ${pl(m.clients, 'client')}</span>`) : ''}
        ${v.extra.length ? row('Also here', v.extra.map(chip).join(' '), pill('warn', 'second account')) : ''}
        ${v.leads.length ? row('Leader', v.leads.map((u) => chip(u) + ` <span class="hint">${RN[u.role]}</span>`).join(' ')) : ''}
        ${m ? row('Media buyer', v.mbs.length ? v.mbs.map((b2) => `${esc(b2.name)} <span class="hint">${b2.linked ? '· Telegram ✓' : '· no Telegram'}</span>${canEdit && b2.linked && b2.id ? ` <button type="button" class="ghost sm" data-tmbpm="${esc(b2.id)}" data-name="${esc(b2.name)}" title="This person is the team's Project Manager, not a media buyer">This is the PM</button>` : ''}`).join(', ') : '<span class="hint">none yet</span>', v.mbs.length === 1 ? pill('ok', '1') : v.mbs.length ? pill('warn', String(v.mbs.length)) : '') : ''}
        ${m ? row('Facebook', v.fbs.map((f) => esc(f.name) + (f.shared ? ' <span class="hint">(shared)</span>' : '')).join(', '), v.fbs.some((f) => f.expired) ? pill('bad', 'Login expired') : pill('ok', `${v.fbs.length} connected`)) + `<span class="hint tt-sub">${pl(m.adAccounts, 'ad account')}</span>` : ''}
        ${m ? row('Telegram', m.telegram.linked ? `PM's chat${m.telegram.name ? ' · ' + esc(m.telegram.name) : ''}` : '<span class="hint">not connected</span>', m.telegram.linked ? pill('ok', 'Connected') : pill('warn', 'Not yet')) : ''}
        ${v.fix.map((f) => `<div class="tt-fix"><span>${f.t}</span>${f.btn || ''}</div>`).join('')}${addSel(t)}</div>`; };
    $('teamGrid').innerHTML = [...work, ...teams.filter((t) => V[t.id].lead)].map(card).join('') || `<div class="empty">${canEdit ? 'No teams yet. Type a name above and tap <b>+ New team</b>.' : 'No teams yet.'}</div>`;
    document.querySelectorAll('#teamGrid [data-urename]').forEach((b2) => b2.onclick = async () => {
      const n = prompt(`New name for this account (now “${b2.dataset.name}”).\nUse the Project Manager's own name. The Facebook account keeps its name.`, b2.dataset.name); if (!n || !n.trim() || n.trim() === b2.dataset.name) return;
      try { const r = await api(`/admin/users/${encodeURIComponent(b2.dataset.urename)}/rename`, { method: 'POST', body: { name: n.trim() } }); successBadge(`Renamed to ${r.name}`); mtPeople = null; loadUsers(); loadTeams(); } catch (e) { toast(e.message); }
    });
    document.querySelectorAll('#teamGrid [data-tmbpm]').forEach((b2) => b2.onclick = async () => {
      const n = b2.dataset.name;
      if (!confirm(`${n} is the Project Manager of this team, not a media buyer?\n\n• ${n}'s Telegram becomes the PM's Telegram for this team.\n• ${n} leaves the media buyer list; tasks given to ${n} become the PM's own.\n\nIf the team already had a PM Telegram, it is replaced.`)) return;
      b2.disabled = true;
      try { const r = await api(`/media-buyers/${encodeURIComponent(b2.dataset.tmbpm)}/make-pm`, { method: 'POST' }); successBadge(`${r.name} is now the PM's Telegram`); mtPeople = null; mtBuyers = null; loadUsers(); loadTeams(); } catch (e) { toast(e.message); b2.disabled = false; }
    });
    document.querySelectorAll('#teamGrid [data-tmerge]').forEach((b2) => b2.onclick = () => openMerge(b2.dataset.tmerge, b2.dataset.name, b2.dataset.into));
    document.querySelectorAll('#teamGrid [data-tshare]').forEach((b2) => b2.onclick = async () => {
      if (!confirm(`Add ${b2.dataset.name}'s Facebook login to ${b2.dataset.intoname}?\n\n${b2.dataset.name} keeps their own sign-in. ${b2.dataset.intoname} will see ${b2.dataset.name}'s ad accounts under Ad accounts and can tick the ones the team works on.\n\nTick each ad account in one place only, so its spend is not shown in two accounts.`)) return;
      b2.disabled = true; try { const r = await api('/admin/teams/share-fb', { method: 'POST', body: { from: b2.dataset.tshare, into: b2.dataset.into } }); successBadge(`${r.name} added to ${r.into} — ${r.found} ad account${r.found === 1 ? '' : 's'} found`); await loadTeams(); } catch (e) { toast(e.message); b2.disabled = false; } });
    document.querySelectorAll('#teamGrid .teamcard').forEach((card) => {
      const id = card.dataset.team, patch = async (body) => { try { await api('/admin/teams/' + id, { method: 'PATCH', body }); await loadTeams(); mData = null; } catch (e) { toast(e.message); } };
      const add = card.querySelector('[data-addmember]'); if (add) add.onchange = () => add.value && patch({ add: add.value }).then(() => toast('Added to team'));
      card.querySelectorAll('[data-removemember]').forEach((b) => b.onclick = () => patch({ remove: b.dataset.removemember }));
      const rn = card.querySelector('[data-rename]'); if (rn) rn.onclick = () => { const n = prompt('Team name', card.querySelector('.tc-name').textContent); if (n && n.trim()) patch({ name: n.trim() }); };
      const del = card.querySelector('[data-deleteteam]'); if (del) del.onclick = async () => {
        if (!del.dataset.arm) { del.dataset.arm = '1'; del.textContent = 'Tap again'; setTimeout(() => { del.dataset.arm = ''; del.textContent = 'Delete'; }, 3000); return; }
        try { await api('/admin/teams/' + id, { method: 'DELETE' }); toast('Team deleted — people keep their data'); await loadTeams(); mData = null; } catch (e) { toast(e.message); }
      };
    });
  }
  $('teamNewForm').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const name = $('teamNewName').value.trim(); if (!name) return $('teamNewName').focus();
    try { await api('/admin/teams', { method: 'POST', body: { name } }); $('teamNewName').value = ''; toast('Team created — now add people'); await loadTeams(); mData = null; } catch (e) { toast(e.message); }
  });

  // ---------- Telegram groups for clients ----------
  let tgChats = [], tgCode = '', tgBot = '';
  async function loadChats() {
    if (!me || !me.telegram || !me.telegram.bot) return;
    try { const r = await api('/telegram/chats'); tgChats = r.chats || []; tgCode = r.code || ''; tgBot = r.bot || ''; } catch (_) { tgChats = []; }
    renderClients();
  }

  // ---------- boot ----------
  const SITE = document.body.dataset.site || '', ADMIN_SITE = SITE === 'admin', PM_SITE = SITE === 'pm' || SITE === 'mb', MB_SITE = SITE === 'mb', OWNER_SITE = SITE === 'owner';
  // ---------- Work as a PM (owner, 11 Dec 2026): a Gmail admin opens a PM's account and does that PM's work ----------
  async function workAsPm() {
    let d = $('waDlg');
    if (!d) { d = document.createElement('dialog'); d.id = 'waDlg'; d.className = 'wa-dlg'; document.body.appendChild(d); }
    d.innerHTML = '<h3>👤 ធ្វើការជំនួស PM</h3><p class="muted">ជ្រើស PM ម្នាក់ ដើម្បីបើកគណនីរបស់គាត់ ហើយធ្វើការងារទាំងអស់ជំនួសគាត់ (Clients, Orders, Reports, Payments…)។ សកម្មភាពនីមួយៗ ចុះឈ្មោះអ្នកក្នុង Activity log។</p><input type="search" id="waQ" placeholder="ស្វែងរកឈ្មោះ…"><div id="waList" class="wa-list"><p class="muted">កំពុងផ្ទុក…</p></div><div class="wa-foot"><button type="button" class="btn ghost" id="waClose">បិទ</button></div>';
    $('waClose').onclick = () => d.close();
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    let people = [];
    const paint = () => {
      const q = $('waQ').value.trim().toLowerCase(), list = people.filter((p) => !q || p.name.toLowerCase().includes(q));
      $('waList').innerHTML = list.length ? list.map((p) => `<button type="button" class="wa-p" data-id="${esc(p.id)}"><b>${esc(p.name)}</b><small>${esc(String(p.role || 'pm').toUpperCase())}</small></button>`).join('') : '<p class="muted">រកមិនឃើញ</p>';
      $('waList').querySelectorAll('.wa-p').forEach((b) => { b.onclick = async () => { b.disabled = true; try { const r = await api('/admin/work-as', { method: 'POST', body: { id: b.dataset.id } }); location.href = r.go; } catch (e) { b.disabled = false; toast(e.message); } }; });
    };
    $('waQ').oninput = paint;
    try { people = (await api('/admin/work-as')).people; paint(); $('waQ').focus(); } catch (e) { $('waList').innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  }
  async function stopWorkAs() { try { const r = await api('/work-as/stop', { method: 'POST' }); location.href = r.go; } catch (e) { toast(e.message); } }
  // /admin menu grouped by job (owner, 14 Dec 2026, UX/UI redesign — Admin only): Daily work · Clients · System
  // owner, 14 Dec 2026 22:24: «keep the left menu as before, change only the UI inside» — no regrouping, only the new page designs
  function adminMenu() {
    document.documentElement.classList.add('admin-v2');
    // owner, 14 Dec 2026 23:24: «design the admin menu the same as the PM's» — one group, one plain list, Settings last
    const nav = document.querySelector('nav.tabs');
    if (nav) {
      const g = $('navGrpAdmin'), btn = (k) => nav.querySelector(`[data-tab=${k}]`);
      if (g) { g.textContent = 'Admin'; g.hidden = false;
        const pl = btn('plans'); if (pl) pl.hidden = false;
        const list = [btn('main'), btn('allrep'), btn('alllive'), btn('allpay'), btn('pmclients'), btn('plans'), btn('adaccts'), btn('admin'), $('waNav'), btn('settings')].filter(Boolean);
        nav.insertBefore(g, nav.firstChild); for (const el of list.slice().reverse()) g.insertAdjacentElement('afterend', el);
        ['navGrpManage', 'navGrpWork'].forEach((id) => { const x = $(id); if (x) x.hidden = true; });
        nav.querySelectorAll('.grp-hidden').forEach((el) => el.classList.remove('grp-hidden')); navGroups(); }
    }
    const h1 = document.querySelector('#tab-main .ohead h1'), hi = $('mHint');
    if (h1 && me) h1.textContent = `សួស្ដី ${me.name}`; if (hi) hi.textContent = 'អ្វីដែលត្រូវធ្វើឥឡូវ · លេខថ្ងៃនេះ · លុយខែនេះ';
  }
  function workAsNav() { // a "Work as PM" link in the admin website's Manage group
    const nav = document.querySelector('nav.tabs'), after = document.querySelector('nav.tabs [data-tab=settings]') || document.querySelector('nav.tabs [data-tab=admin]');
    if (!nav || $('waNav')) return;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'waNav'; b.className = 'navlink navlink-site';
    b.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg><span class="full">ធ្វើការជំនួស PM</span><span class="short">PM</span>';
    b.onclick = workAsPm;
    if (after) after.insertAdjacentElement('afterend', b); else nav.appendChild(b);
  }
  if (MB_SITE) { const sm = document.querySelector('#tab-dashboard .summary'), mm = $('mbMine'); if (sm && mm) sm.before(mm); } // per the design canvas: a media buyer's tasks come first
  (async () => {
    try {
      me = await api('/me');
      if (me.fbWarn) { // Facebook connection running out: say so on every page, with the way to fix it
        const w = me.fbWarn, bar = document.createElement('div'); bar.id = 'fbWarn'; bar.className = 'fbwarn' + (w.expired ? ' bad' : ''); bar.setAttribute('role', 'alert');
        const main = w.days !== null && w.days < 7 ? (w.expired ? '<b>Your Facebook connection has expired</b> — spend is no longer syncing.' : `<b>Your Facebook connection expires in ${w.days} day${w.days === 1 ? '' : 's'}</b> — reconnect so the sync keeps running.`) : '';
        const ex = w.extras.length ? `${main ? ' ' : ''}<b>${w.extras.map(esc).join(', ')}</b> need${w.extras.length === 1 ? 's' : ''} connecting again (Settings → Facebook account).` : '';
        bar.innerHTML = `<span>🔑 ${main}${ex}</span>${main ? '<a class="btn" href="/auth/facebook">Reconnect Facebook</a>' : '<a class="btn" href="#settings">Open Settings</a>'}`;
        const first = document.querySelector('section.wrap'); if (first) first.parentNode.insertBefore(bar, first);
      }
      if (me.actingBy) { // a Gmail admin working as this PM: say so on every page, with the way back
        const bar = document.createElement('div'); bar.id = 'waBar'; bar.className = 'fbwarn wa-bar'; bar.setAttribute('role', 'status');
        bar.innerHTML = `<span>👤 <b>${esc(me.actingBy.name)}</b> កំពុងធ្វើការជំនួស <b>${esc(me.name)}</b> — អ្វីដែលអ្នកធ្វើ នឹងចុះឈ្មោះអ្នកក្នុង Activity log។</span><span class="wa-acts"><button type="button" class="btn ghost" id="waSwitch">ប្ដូរ PM</button><button type="button" class="btn" id="waStop">ត្រឡប់ទៅ Admin</button></span>`;
        const first = document.querySelector('section.wrap'); if (first) first.parentNode.insertBefore(bar, first);
        $('waStop').onclick = stopWorkAs; $('waSwitch').onclick = workAsPm;
        document.querySelectorAll('a[href^="/admin"]').forEach((a) => { a.onclick = (e) => { e.preventDefault(); stopWorkAs(); }; });
        me.login = null; // the PM's own username / password stays with the PM
      }
      if (me.login && me.login.must) setTimeout(() => { location.hash = 'settings'; toast('Welcome — choose your own password in Settings → Username & password.'); }, 1500); // a temporary password must be replaced
      if (ADMIN_SITE && me.google) { // Google-only people on the admin website: only the Main Dashboard and Admin
        document.documentElement.classList.add('adminsite');
        document.querySelectorAll('nav.tabs [data-tab]').forEach((b) => { b.hidden = !['main', 'board', 'allrep', 'pmclients', 'plans', 'adaccts', 'allpay', 'alllive', 'admin', 'mytasks', 'settings'].includes(b.dataset.tab) ; });
        const al = document.querySelector('nav.tabs [data-tab=adaccts] .full'); if (al) al.textContent = 'Ad accounts';
        $('navGrpWork').hidden = true; $('navGrpAdmin').hidden = false; $('navGrpAdmin').textContent = 'Overview'; $('navGrpManage').hidden = false;
        const bn = document.querySelector('.bname small'); if (bn) bn.textContent = 'Admin';
        document.querySelector('.brand').setAttribute('href', '/admin#main');
        $('whoName').textContent = me.name;
        $('whoAvatar').textContent = (me.name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
        if (me.google && me.google.picture) $('whoAvatar').innerHTML = `<img src="${esc(me.google.picture)}" alt="" referrerpolicy="no-referrer">`;
        $('whoName').title = me.google ? me.google.email : '';
        workAsNav();
        adminMenu();
        showTab(['admin', 'board', 'allrep', 'pmclients', 'plans', 'adaccts', 'allpay', 'alllive', 'mytasks', 'settings'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'main');
        window.scrollTo(0, 0); return;
      }
      { const h = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: me.tz || undefined })) % 24; const g = $('dGreet'); if (g) g.textContent = `Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}, ${String(me.name || '').split(/\s+/)[0]}`; }
      loadChats(); loadCheck();
      date = me.today || date;
      $('whoName').textContent = me.name;
      $('whoAvatar').textContent = ((me.buyer && me.buyer.name) || me.name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
      if (!me.buyer && !me.google && me.id) { const im = new Image(); im.alt = ''; im.referrerPolicy = 'no-referrer'; im.onload = () => { const w = $('whoAvatar'); if (w) { w.textContent = ''; w.appendChild(im); } }; im.src = `/api/fb-pic/${encodeURIComponent(me.id)}`; } // my Facebook photo; the initials stay if there is none
      [clients, accounts] = await Promise.all([api('/clients'), api('/accounts')]);
      renderClients(); renderAccounts(); loadPages(); loadClientMonth();
      await loadDay();
      const h = location.hash.slice(1), cm = h.match(/^client:(\d+)$/);
      const bn = document.querySelector('.bname small'); if (bn && SITE) bn.textContent = OWNER_SITE ? 'Owner' : ADMIN_SITE ? ({ coo: 'COO', cmo: 'CMO', ceo: 'CEO · Admin' }[me.role] || 'Admin') : MB_SITE ? 'Media buyer' : 'Project Manager';
      if (SITE) document.querySelector('.brand').setAttribute('href', OWNER_SITE ? '/owner#main' : ADMIN_SITE ? '/admin#main' : MB_SITE ? '/mediabuyer#dashboard' : '/projectmanager#dashboard');
      if (MB_SITE) { // the media buyer site: no Profit, no deleting / pausing / merging clients, no team panels; a My tasks link. Sync, client settings and ad accounts work as for the PM (owner, 20 Nov)
        document.documentElement.classList.add('asbuyer'); me.profitRole = null;
        if (me.buyer) { $('whoName').textContent = me.buyer.name; $('whoName').title = 'Working in ' + me.name + "'s account"; if (me.buyer.photo) setTimeout(() => { $('whoAvatar').innerHTML = `<img src="/mb-pic/${esc(me.buyer.id)}" alt="">`; }, 0); }
        const g = $('dGreet'); if (g) g.textContent = `${me.buyer ? me.buyer.name : me.name} · ${me.name}'s clients`;
        const ah = $('acctUpdated'); if (ah) ah.textContent = 'Balances, limits and status of your PM\'s ad accounts — read-only here; your PM syncs and ticks them.'; // a media buyer sees the team's ad accounts but can't change them
      }
      // /projectmanager shows only the Work pages, even to the owner; /admin shows everything.
      const showAdmin = me.canAdmin && !PM_SITE;
      if (SITE === 'pm' && me.canAdmin) { // CEO / COO / owner on the PM site: links to their other sites
        const nav = document.querySelector('nav.tabs'), mk = (href, label) => { const a = document.createElement('a'); a.href = href; a.className = 'navlink navlink-site'; a.innerHTML = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg><span class="full">${label}</span><span class="short">${label.split(' ')[0]}</span>`; return a; };
        const grp = document.createElement('span'); grp.className = 'navgrp'; grp.textContent = 'Sites'; grp.id = 'navGrpSites'; nav.appendChild(grp); grp.hidden = false;
        if (me.isOwner) nav.appendChild(mk('/owner#main', 'Owner site'));
        nav.appendChild(mk('/admin#main', 'Admin site'));
        if (me.actingBy) nav.querySelectorAll('a[href^="/admin"]').forEach((a) => { a.onclick = (e) => { e.preventDefault(); stopWorkAs(); }; });
      }
      if (ADMIN_SITE) { // /admin: only the Admin group — Main Dashboard, Clients Board, All ad accounts, Target, Profit, Admin
        ['dashboard', 'clients', 'lives', 'orders', 'reports', 'payments', 'accounts'].forEach((k) => { const b = document.querySelector(`nav.tabs [data-tab=${k}]`); if (b) b.hidden = true; });
        $('navGrpWork').hidden = true; document.documentElement.classList.add('adminsite');
        const mt = document.querySelector('nav.tabs [data-tab=mytasks]'), tg = document.querySelector('nav.tabs [data-tab=target]'); if (mt && tg) tg.insertAdjacentElement('afterend', mt); // My Task sits with the Admin pages here
        const stb = document.querySelector('nav.tabs [data-tab=settings]'), adb = document.querySelector('nav.tabs [data-tab=admin]'); if (stb && adb) adb.insertAdjacentElement('afterend', stb);
      }
      if (showAdmin) $('navGrpManage').hidden = false;
      if (showAdmin) ['admin', 'main', 'board', 'allrep', 'pmclients', 'adaccts'].forEach((k) => { document.querySelector(`nav.tabs [data-tab=${k}]`).hidden = false; });
      if (showAdmin) $('navGrpAdmin').hidden = false;
      if (showAdmin && ADMIN_SITE) { // the admin website's own menu (21 Nov 2026): six plain names, two pages of their own
        ['allpay', 'alllive'].forEach((k) => { document.querySelector(`nav.tabs [data-tab=${k}]`).hidden = false; });
        const nm = { main: 'Dashboard', admin: 'Teams and people', adaccts: 'Ad accounts' };
        for (const [k, t] of Object.entries(nm)) { const el = document.querySelector(`nav.tabs [data-tab=${k}] .full`); if (el) el.textContent = t; }
        adminMenu();
      }
      const adminTabs = ['main', 'board', 'allrep', 'pmclients', 'adaccts', 'admin', ...(ADMIN_SITE ? ['allpay', 'alllive', 'plans'] : [])];
      const pcMine = PM_SITE; // PMs and their MBs (owner, 13 Dec 2026) // «ភ្ញៀវរបស់ខ្ញុំ» (owner, 11 Dec 2026: «add it for PMs»)
      if (pcMine) { const b = document.querySelector('nav.tabs [data-tab=pmclients]'), pay = document.querySelector('nav.tabs [data-tab=payments]'); if (b) { if (pay) pay.insertAdjacentElement('afterend', b); b.hidden = false; b.querySelector('.full').textContent = 'My clients'; b.querySelector('.short').textContent = 'My clients'; } }
      if (cm) { showTab('clients'); selectClient(Number(cm[1])); setTimeout(() => { const w = document.querySelector('#cDetail .worksec'); if (w) w.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 500); } // from a Telegram task message: that client's page
      else showTab(['clients', 'accounts', 'lives', 'orders', 'reports', 'payments', 'team', 'mytasks', 'settings', ...(showAdmin ? adminTabs : []), ...(pcMine ? ['pmclients'] : [])].includes(h) ? h : (ADMIN_SITE || OWNER_SITE ? 'main' : 'dashboard'));
      window.scrollTo(0, 0);
    } catch (e) { $('list').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  })();

  // ---------- extra motion ----------
  if (!calm) {
    // Purple ripple from where a button is tapped.
    document.addEventListener('pointerdown', (ev) => {
      const b = ev.target.closest('button, a.btn'); if (!b || b.disabled || b.closest('nav.tabs') || b.classList.contains('ccard')) return;
      const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2.2, w = document.createElement('span');
      w.className = 'ripple'; w.style.width = w.style.height = d + 'px'; w.style.left = ev.clientX - r.left - d / 2 + 'px'; w.style.top = ev.clientY - r.top - d / 2 + 'px';
      if (getComputedStyle(b).position === 'static') b.style.position = 'relative';
      b.classList.add('has-ripple'); b.appendChild(w); w.addEventListener('animationend', () => w.remove());
    }, { passive: true });
    // Light that follows the mouse over the panels and the total card (desktop).
    if (matchMedia('(hover:hover)').matches) {
      document.addEventListener('pointermove', (ev) => {
        const el = ev.target.closest('.summary, .panel, .ccard, .lv, .payrow'); if (!el) return;
        const r = el.getBoundingClientRect(); el.style.setProperty('--mx', ev.clientX - r.left + 'px'); el.style.setProperty('--my', ev.clientY - r.top + 'px');
        // Client cards tilt a little toward the mouse.
        if (el.classList.contains('ccard')) { const x = (ev.clientX - r.left) / r.width - .5, y = (ev.clientY - r.top) / r.height - .5; el.style.transform = `perspective(700px) rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 6).toFixed(2)}deg) translateY(-3px)`; }
      }, { passive: true });
      document.addEventListener('pointerout', (ev) => { const el = ev.target.closest && ev.target.closest('.ccard'); if (el && !el.contains(ev.relatedTarget)) el.style.transform = ''; }, { passive: true });
    }
  }
})();
