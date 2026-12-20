/* Ферзь — интерфейс и логика партии */
(function () {
  'use strict';
  const C = window.Chess;
  const $ = id => document.getElementById(id);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  };

  const THEMES = [
    { n: 'Орех', l: '#e8d7b4', d: '#a9784f' }, { n: 'Океан', l: '#dfe9f2', d: '#6c8fb3' },
    { n: 'Лес', l: '#e6ebd0', d: '#7a9a5e' }, { n: 'Сланец', l: '#d6d6dc', d: '#7b7f92' }, { n: 'Роза', l: '#f3dede', d: '#c07a8c' }
  ];
  const LEVELS = [
    { n: 'Новичок', d: 'Часто ошибается и зевает фигуры. Хорош для знакомства с игрой.' },
    { n: 'Любитель', d: 'Видит простые угрозы, но пропускает тактику на пару ходов.' },
    { n: 'Клуб', d: 'Играет осмысленно, замечает двух- и трёхходовые комбинации.' },
    { n: 'Опытный', d: 'Серьёзный соперник: считает тактику и редко подставляется.' },
    { n: 'Мастер', d: 'Самый сильный уровень. Думает дольше всех и почти не ошибается.' }
  ];
  const TCS = [
    { n: 'Без времени', base: 0, inc: 0 }, { n: '3 мин', base: 180, inc: 0 }, { n: '5 мин', base: 300, inc: 0 },
    { n: '10 мин', base: 600, inc: 0 }, { n: '10 + 5', base: 600, inc: 5 }, { n: '15 + 10', base: 900, inc: 10 }
  ];
  const DEF = { marks: true, theme: 0, pstyle: 'classic', hints: true, coords: true, autoq: false, autoflip: false, sound: true, vol: 80, vib: true, lvl: 3, color: 1, tc: 0 };
  let S = Object.assign({}, DEF, store.get('ferz.settings', {}));
  const saveS = () => store.set('ferz.settings', S);

  /* ---------- вспомогательное ---------- */
  function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2200); }
  function vib(p) { if (S.vib && navigator.vibrate) try { navigator.vibrate(p); } catch (e) { } }
  function applySettings() {
    const th = THEMES[S.theme] || THEMES[0];
    const r = document.documentElement.style;
    r.setProperty('--lt', th.l); r.setProperty('--dk', th.d);
    document.body.className = 'pstyle-' + S.pstyle;
    Snd.on = S.sound; Snd.vol = S.vol / 100;
    $('board').classList.toggle('nocoords', !S.coords);
    document.querySelectorAll('.co').forEach(e => e.style.display = S.coords ? '' : 'none');
  }

  /* ---------- экраны ---------- */
  const stack = ['home'];
  function show(id, push) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));
    if (push !== false) { if (stack[stack.length - 1] !== id) stack.push(id); }
    if (id === 'home') { stack.length = 0; stack.push('home'); refreshHome(); }
  }
  function back() {
    if (stack.length > 1) stack.pop();
    show(stack[stack.length - 1], false);
  }
  document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { Snd.unlock(); back(); });
  document.addEventListener('pointerdown', () => Snd.unlock(), { once: true });

  /* ---------- главное меню ---------- */
  function refreshHome() {
    const sv = store.get('ferz.save', null);
    $('bResume').style.display = sv ? '' : 'none';
    if (sv) $('resInfo').textContent = (sv.mode === 'ai' ? 'Компьютер, уровень ' + sv.level : 'Игра вдвоём') + ' · ходов: ' + Math.ceil(sv.moves.length / 2);
  }
  let setupMode = 'ai';
  $('bAI').onclick = () => { setupMode = 'ai'; openSetup(); };
  $('bPVP').onclick = () => { setupMode = 'pvp'; openSetup(); };
  $('bStats').onclick = () => { renderStats(); show('stats'); };
  $('bSet').onclick = () => { renderSettings(); show('settings'); };
  $('bResume').onclick = () => { if (loadGame()) show('game'); };

  /* ---------- настройка партии ---------- */
  function openSetup() {
    $('setupTitle').textContent = setupMode === 'ai' ? 'Игра с компьютером' : 'Игра вдвоём';
    $('aiOpts').style.display = setupMode === 'ai' ? '' : 'none';
    const lv = $('lvl'); lv.innerHTML = '';
    LEVELS.forEach((L, i) => {
      const b = document.createElement('button'); b.className = 'chip' + (S.lvl === i + 1 ? ' on' : '');
      b.innerHTML = '<b>' + (i + 1) + '</b><span>' + L.n + '</span>';
      b.onclick = () => { S.lvl = i + 1; saveS(); openSetup(); }; lv.appendChild(b);
    });
    $('lvlDesc').textContent = LEVELS[S.lvl - 1].d;
    document.querySelectorAll('#colors .chip').forEach(c => {
      c.classList.toggle('on', +c.dataset.v === S.color);
      c.onclick = () => { S.color = +c.dataset.v; saveS(); openSetup(); };
    });
    const tc = $('tcs'); tc.innerHTML = '';
    TCS.forEach((t, i) => {
      const b = document.createElement('button'); b.className = 'chip' + (S.tc === i ? ' on' : ''); b.textContent = t.n;
      b.onclick = () => { S.tc = i; saveS(); openSetup(); }; tc.appendChild(b);
    });
    show('setup');
  }
  $('bStart').onclick = () => {
    const human = S.color === 0 ? (Math.random() < 0.5 ? 1 : -1) : S.color;
    newGame({ mode: setupMode, level: S.lvl, human, tc: TCS[S.tc] });
  };

  /* ---------- доска ---------- */
  const bd = $('board'), pcsEl = $('pcs');
  const sqEls = [];
  for (let i = 0; i < 64; i++) {
    const d = document.createElement('div');
    const r = i >> 3, c = i & 7;
    d.className = 'sq ' + ((r + c) % 2 ? 'd' : 'l');
    d.innerHTML = '<span class="mk"></span>';
    bd.insertBefore(d, pcsEl); sqEls.push(d);
  }
  function addCoords() {
    sqEls.forEach(e => e.querySelectorAll('.co').forEach(x => x.remove()));
    for (let i = 0; i < 64; i++) {
      const dr = G && G.flipped ? 7 - (i >> 3) : (i >> 3), dc = G && G.flipped ? 7 - (i & 7) : (i & 7);
      if (dc === 0) { const s = document.createElement('span'); s.className = 'co r'; s.textContent = 8 - (i >> 3); sqEls[i].appendChild(s); }
      if (dr === 7) { const s = document.createElement('span'); s.className = 'co f'; s.textContent = String.fromCharCode(97 + (i & 7)); sqEls[i].appendChild(s); }
    }
    document.querySelectorAll('.co').forEach(e => e.style.display = S.coords ? '' : 'none');
  }

  let G = null; // текущая партия
  let pcEls = new Map();
  const dpos = sq => { const r = sq >> 3, c = sq & 7; return G.flipped ? [7 - r, 7 - c] : [r, c]; };
  function place(el, sq) { const p = dpos(sq); el.style.transform = 'translate(' + p[1] * 100 + '%,' + p[0] * 100 + '%)'; }
  function mkPiece(p, sq) {
    const el = document.createElement('div'); el.className = 'pc';
    el.innerHTML = window.pieceSVG(p > 0 ? 1 : -1, 'PNBRQK'[Math.abs(p) - 1]);
    el.style.transition = 'none'; place(el, sq); pcsEl.appendChild(el);
    requestAnimationFrame(() => { el.style.transition = ''; });
    return el;
  }
  function renderPieces(st) {
    pcsEl.innerHTML = ''; pcEls = new Map();
    for (let i = 0; i < 64; i++) if (st.b[i]) pcEls.set(i, mkPiece(st.b[i], i));
    sqEls.forEach((e, i) => { const p = dpos(i); e.style.order = p[0] * 8 + p[1]; });
    addCoords();
  }
  function animateMove(prev, m) {
    const t = prev.t, el = pcEls.get(m.f);
    if (!el) return renderPieces(G.states[G.view]);
    const capSq = (m.fl & 2) ? m.t + (t === 1 ? 8 : -8) : m.t;
    const capEl = pcEls.get(capSq);
    if (capEl && capEl !== el) { pcEls.delete(capSq); capEl.classList.add('gone'); setTimeout(() => capEl.remove(), 200); }
    pcEls.delete(m.f); pcEls.set(m.t, el);
    el.classList.remove('drag'); place(el, m.t);
    if (m.pr) el.innerHTML = window.pieceSVG(t, 'PNBRQK'[m.pr - 1]);
    const rook = (f, to) => { const r = pcEls.get(f); if (r) { pcEls.delete(f); pcEls.set(to, r); place(r, to); } };
    if (m.fl & 4) rook(m.f + 3, m.f + 1);
    if (m.fl & 8) rook(m.f - 4, m.f - 1);
  }

  function legalNow() { return G.legal; }
  function paint() {
    const st = G.states[G.view];
    const lm = G.moves[G.view - 1];
    const targets = new Map();
    if (G.sel != null && S.hints) G.legal.filter(m => m.f === G.sel).forEach(m => targets.set(m.t, (m.fl & 1) ? 'cp' : 'mv'));
    const ksq = C.inCheck(st) ? st.b.findIndex(p => p === st.t * 6) : -1;
    pcsEl.querySelectorAll('.bg').forEach(x => x.remove());
    const mkk = lm && S.marks ? G.marks[G.view - 1] : '';
    if (mkk) {
      const bg = document.createElement('div'); bg.className = 'bg'; place(bg, lm.t);
      bg.innerHTML = '<span class="k-' + MK[mkk] + '">' + mkk + '</span>'; pcsEl.appendChild(bg);
    }
    sqEls.forEach((e, i) => {
      let cls = 'sq ' + e.classList.contains('d') ? '' : '';
      e.classList.toggle('last', !!lm && (lm.f === i || lm.t === i));
      e.classList.toggle('sel', G.sel === i);
      e.classList.toggle('chk', i === ksq);
      e.classList.toggle('hint', !!G.hint && (G.hint.f === i || G.hint.t === i) && G.view === G.states.length - 1);
      e.classList.toggle('mv', targets.get(i) === 'mv');
      e.classList.toggle('cp', targets.get(i) === 'cp');
    });
  }

  /* ---------- игроки, захваченные фигуры, часы ---------- */
  const INIT = { 1: 8, 2: 2, 3: 2, 4: 2, 5: 1 }, PV = { 1: 1, 2: 3, 3: 3, 4: 5, 5: 9 };
  function capturedBy(st, side) {
    const cnt = {}; for (let i = 0; i < 64; i++) { const p = st.b[i]; if (p && (p > 0) !== (side > 0)) cnt[Math.abs(p)] = (cnt[Math.abs(p)] || 0) + 1; }
    const out = []; let pts = 0;
    for (const t of [5, 4, 3, 2, 1]) { const n = Math.max(0, INIT[t] - (cnt[t] || 0)); for (let k = 0; k < n; k++) out.push(t); }
    return out;
  }
  function matScore(st, side) { let s = 0; for (let i = 0; i < 64; i++) { const p = st.b[i]; if (p && (p > 0) === (side > 0) && Math.abs(p) < 6) s += PV[Math.abs(p)]; } return s; }
  function names(side) {
    if (G.mode === 'pvp') return [side === 1 ? 'Белые' : 'Чёрные', side === 1 ? '♔' : '♚'];
    return side === G.human ? ['Вы', '🙂'] : ['Компьютер · ур. ' + G.level, '🤖'];
  }
  function paintPlayers() {
    const st = G.states[G.view];
    const bottom = G.flipped ? -1 : 1, top = -bottom;
    [['Top', top], ['Bot', bottom]].forEach(([k, side]) => {
      const n = names(side); $('nm' + k).textContent = n[0]; $('av' + k).textContent = n[1];
      const cap = $('cap' + k); cap.innerHTML = '';
      capturedBy(st, side).forEach(t => { const d = document.createElement('span'); d.innerHTML = window.pieceSVG(-side, 'PNBRQK'[t - 1]); cap.appendChild(d.firstChild); });
      const diff = matScore(st, side) - matScore(st, -side);
      if (diff > 0) { const e = document.createElement('em'); e.textContent = '+' + diff; cap.appendChild(e); }
    });
    paintClocks();
  }
  const fmt = ms => { ms = Math.max(0, ms); const s = Math.ceil(ms / 1000); return ms < 10000 && ms > 0 ? (ms / 1000).toFixed(1) : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function paintClocks() {
    const bottom = G.flipped ? -1 : 1, top = -bottom;
    [['Top', top], ['Bot', bottom]].forEach(([k, side]) => {
      const el = $('clk' + k);
      el.classList.toggle('none', !G.tc.base);
      if (G.tc.base) {
        const ms = G.clock[side];
        el.textContent = fmt(ms);
        el.classList.toggle('act', !G.over && G.states[G.states.length - 1].t === side);
        el.classList.toggle('low', ms < 20000 && !G.over && G.states[G.states.length - 1].t === side);
      }
    });
  }
  function paintMoves() {
    const ml = $('mlist'); ml.innerHTML = '';
    G.sans.forEach((s, i) => {
      if (i % 2 === 0) { const n = document.createElement('span'); n.className = 'mv1 n'; n.textContent = (i / 2 + 1) + '.'; ml.appendChild(n); }
      const b = document.createElement('button'); const mk = S.marks ? (G.marks[i] || '') : ''; b.className = 'mv1' + (G.view === i + 1 ? ' cur' : '') + (mk ? ' k-' + MK[mk] : ''); b.textContent = s + mk;
      b.onclick = () => jump(i + 1); ml.appendChild(b);
    });
    const cur = ml.querySelector('.cur') || ml.lastChild; if (cur) cur.scrollIntoView({ inline: 'center', block: 'nearest' });
    if (!G.sans.length) ml.innerHTML = '<span class="mv1">Ходов пока нет</span>';
  }
  function paintTitle() {
    const st = G.states[G.states.length - 1];
    let t;
    if (G.over) t = 'Партия окончена';
    else if (G.thinking) t = 'Компьютер думает…';
    else if (G.mode === 'ai') t = (st.t === G.human ? 'Ваш ход' : 'Ход компьютера') + (C.inCheck(st) ? ' · шах!' : '');
    else t = 'Ход ' + (st.t === 1 ? 'белых' : 'чёрных') + (C.inCheck(st) ? ' · шах!' : '');
    $('gTitle').textContent = t;
    $('think').classList.toggle('on', !!G.thinking);
    const last = G.states.length - 1;
    $('tPrev').disabled = G.view <= 0; $('tNext').disabled = G.view >= last;
    $('tUndo').disabled = last < 1 || (G.mode === 'ai' && G.thinking && false);
    $('tHint').disabled = G.over || G.thinking || (G.mode === 'ai' && st.t !== G.human);
  }
  function refresh() { paint(); paintPlayers(); paintMoves(); paintTitle(); }

  /* ---------- новая партия / загрузка ---------- */
  function newGame(o) {
    stopAI();
    const st = C.newState();
    G = {
      mode: o.mode, level: o.level || 3, human: o.human || 1, tc: o.tc || TCS[0],
      states: [st], moves: [], sans: [], marks: [], keys: [C.key(st)], view: 0, over: null,
      sel: null, hint: null, flipped: o.mode === 'ai' ? o.human === -1 : false, thinking: false, token: 0
    };
    G.clock = { 1: G.tc.base * 1000, '-1': G.tc.base * 1000 }; G.last = Date.now();
    G.legal = C.legalMoves(st);
    renderPieces(st); show('game'); refresh(); Snd.play('start');
    $('mOver').classList.remove('on'); $('mMenu').classList.remove('on');
    saveGame(); maybeAI();
  }
  function saveGame() {
    if (!G || G.over) { store.set('ferz.save', null); return; }
    store.set('ferz.save', { mode: G.mode, level: G.level, human: G.human, tc: G.tc, flipped: G.flipped, clock: G.clock, moves: G.moves.map(m => [m.f, m.t, m.fl, m.pr]), marks: G.marks });
  }
  function loadGame() {
    const sv = store.get('ferz.save', null); if (!sv) return false;
    try {
      newGameQuiet(sv);
      return true;
    } catch (e) { store.set('ferz.save', null); refreshHome(); return false; }
  }
  function newGameQuiet(sv) {
    stopAI();
    G = {
      mode: sv.mode, level: sv.level, human: sv.human, tc: sv.tc, states: [C.newState()], moves: [], sans: [], marks: (sv.marks || []).slice(), keys: [], view: 0, over: null,
      sel: null, hint: null, flipped: !!sv.flipped, thinking: false, token: 0, clock: sv.clock, last: Date.now()
    };
    G.keys.push(C.key(G.states[0]));
    for (const a of sv.moves) {
      const cur = G.states[G.states.length - 1];
      const legal = C.legalMoves(cur);
      const m = legal.find(x => x.f === a[0] && x.t === a[1] && x.pr === a[3]);
      if (!m) throw new Error('bad save');
      G.sans.push(C.san(cur, m, legal)); G.moves.push(m);
      const ns = C.make(cur, m); G.states.push(ns); G.keys.push(C.key(ns));
    }
    G.view = G.states.length - 1; G.legal = C.legalMoves(G.states[G.view]);
    renderPieces(G.states[G.view]); refresh(); maybeAI();
  }

  /* ---------- ход ---------- */
  function humanTurn() { return G.mode === 'pvp' || G.states[G.states.length - 1].t === G.human; }
  function canInteract() { return G && !G.over && G.view === G.states.length - 1 && !G.thinking && humanTurn() && !document.querySelector('.modal.on'); }

  function play(m) {
    const prev = G.states[G.states.length - 1], mover = prev.t;
    const san = C.san(prev, m, G.legal), ns = C.make(prev, m);
    tickClock();
    if (G.tc.base) G.clock[mover] += G.tc.inc * 1000;
    G.last = Date.now();
    G.states.push(ns); G.moves.push(m); G.sans.push(san); G.marks.push(''); G.keys.push(C.key(ns));
    G.view = G.states.length - 1; G.sel = null; G.hint = null;
    G.legal = C.legalMoves(ns);
    analyze(G, G.moves.length - 1, prev, m);
    animateMove(prev, m);
    const stt = C.status(ns, G.keys);
    // звуки
    const capt = (m.fl & 1), chk = C.inCheck(ns);
    Snd.play(m.pr ? 'promote' : (m.fl & 12) ? 'castle' : capt ? 'capture' : 'move');
    if (chk && !stt.over) setTimeout(() => Snd.play('check'), 130);
    vib(chk ? [18, 40, 18] : capt ? 20 : 8);
    if (stt.over) { G.over = stt; refresh(); setTimeout(() => finish(stt), 650); }
    else {
      if (G.mode === 'pvp' && S.autoflip) setTimeout(() => { G.flipped = ns.t === -1; renderPieces(G.states[G.view]); refresh(); }, 350);
      refresh(); maybeAI();
    }
    saveGame();
  }

  function pickMove(from, to) {
    const ms = G.legal.filter(m => m.f === from && m.t === to);
    if (!ms.length) return false;
    if (ms.length > 1) {
      if (S.autoq) { play(ms.find(m => m.pr === 5)); return true; }
      askPromo(ms); return true;
    }
    play(ms[0]); return true;
  }
  function askPromo(ms) {
    const side = G.states[G.states.length - 1].t, box = $('promoBtns'); box.innerHTML = '';
    [5, 4, 3, 2].forEach(t => {
      const b = document.createElement('button'); b.innerHTML = window.pieceSVG(side, 'PNBRQK'[t - 1]);
      b.onclick = () => { $('mPromo').classList.remove('on'); play(ms.find(m => m.pr === t)); }; box.appendChild(b);
    });
    $('mPromo').classList.add('on');
  }

  /* ---------- ввод: касание и перетаскивание ---------- */
  let drag = null;
  function sqAt(e) {
    const r = bd.getBoundingClientRect();
    let c = Math.floor((e.clientX - r.left) / r.width * 8), rr = Math.floor((e.clientY - r.top) / r.height * 8);
    if (c < 0 || c > 7 || rr < 0 || rr > 7) return -1;
    if (G.flipped) { c = 7 - c; rr = 7 - rr; }
    return rr * 8 + c;
  }
  bd.addEventListener('pointerdown', e => {
    if (!G) return; Snd.unlock();
    if (!canInteract()) return;
    const sq = sqAt(e); if (sq < 0) return;
    const st = G.states[G.view], p = st.b[sq];
    if (G.sel != null && G.sel !== sq && G.legal.some(m => m.f === G.sel && m.t === sq)) {
      const f = G.sel; pickMove(f, sq); return;
    }
    if (p && (p > 0) === (st.t > 0)) {
      G.sel = sq; Snd.play('select'); paint();
      const el = pcEls.get(sq);
      if (el) { drag = { sq, el, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId }; try { bd.setPointerCapture(e.pointerId); } catch (_) { } }
    } else { if (G.sel != null && p === 0 || G.sel != null) { /* нелегальная цель */ } G.sel = null; paint(); }
  });
  bd.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 7) { drag.moved = true; drag.el.classList.add('drag'); }
    if (drag.moved) {
      const r = bd.getBoundingClientRect(), s = r.width / 8;
      drag.el.style.transform = 'translate(' + (e.clientX - r.left - s / 2) + 'px,' + (e.clientY - r.top - s / 2) + 'px)';
    }
  });
  function endDrag(e, cancel) {
    if (!drag) return;
    const d = drag; drag = null;
    try { bd.releasePointerCapture(d.id); } catch (_) { }
    if (!d.moved) return;
    const to = cancel ? -1 : sqAt(e);
    d.el.classList.remove('drag');
    if (to >= 0 && to !== d.sq && G.legal.some(m => m.f === d.sq && m.t === to)) {
      const ms = G.legal.filter(m => m.f === d.sq && m.t === to);
      if (ms.length > 1 && !S.autoq) { place(d.el, d.sq); pickMove(d.sq, to); }
      else pickMove(d.sq, to);
    } else {
      place(d.el, d.sq);
      if (to >= 0 && to !== d.sq) { Snd.play('illegal'); }
    }
  }
  bd.addEventListener('pointerup', e => endDrag(e, false));
  bd.addEventListener('pointercancel', e => endDrag(e, true));

  /* ---------- компьютер ---------- */
  let worker = null, reqId = 0; const pending = new Map();
  let anWorker = null;
  function mkWorker(onFail) {
    try {
      const w = new Worker('ai-worker.js');
      w.onmessage = e => { const cb = pending.get(e.data.id); if (cb) { pending.delete(e.data.id); cb(e.data); } };
      w.onerror = onFail;
      return w;
    } catch (e) { return false; }
  }
  function getWorker() {
    if (worker || worker === false) return worker;
    worker = mkWorker(() => { worker = false; pending.forEach(cb => cb(null)); pending.clear(); });
    return worker;
  }
  function getAnWorker() {
    if (anWorker || anWorker === false) return anWorker;
    anWorker = mkWorker(() => { anWorker = false; });
    return anWorker;
  }
  function askRate(state) {
    return new Promise(res => {
      const w = getAnWorker(), id = ++reqId;
      if (w) { pending.set(id, d => res(d ? d.scores : null)); w.postMessage({ type: 'rate', id, state, ms: 800, depth: 4 }); }
      else setTimeout(() => res(C.rate(state, 600, 3)), 60);
    });
  }
  const MK = { '!!': 'bb', '!': 'g', '!?': 'i', '?!': 'd', '?': 'm', '??': 'bl' };
  function analyze(g, idx, prev, m) {
    askRate(prev).then(sc => {
      if (G !== g || g.moves[idx] !== m) return;
      g.marks[idx] = C.classify(prev, m, sc, idx);
      paint(); paintMoves(); saveGame();
    });
  }
  function askEngine(state, level, opts) {
    return new Promise(res => {
      const w = getWorker(), id = ++reqId;
      if (w) { pending.set(id, d => res(d && d.move ? d : syncThink(state, level, opts))); w.postMessage({ id, state, level, opts }); }
      else setTimeout(() => res(syncThink(state, level, opts)), 30);
    });
  }
  function syncThink(state, level, opts) { const r = C.think(state, level, opts); return r ? { move: r.move, score: r.score } : { move: null }; }
  function stopAI() { if (G) { G.token++; G.thinking = false; } pending.clear(); if (worker) { try { worker.terminate(); } catch (e) { } worker = null; } }

  function maybeAI() {
    if (!G || G.over || G.mode !== 'ai') return;
    const st = G.states[G.states.length - 1];
    if (st.t === G.human) return;
    const token = ++G.token, started = Date.now();
    G.thinking = true; paintTitle();
    const L = C.LEVELS[G.level - 1];
    let ms = L.ms;
    if (G.tc.base) ms = Math.max(120, Math.min(ms, G.clock[st.t] / 30));
    askEngine(st, G.level, { ms }).then(d => {
      if (!G || token !== G.token) return;
      const wait = Math.max(0, 450 - (Date.now() - started));
      setTimeout(() => {
        if (!G || token !== G.token) return;
        G.thinking = false;
        if (d.move) {
          const m = G.legal.find(x => x.f === d.move.f && x.t === d.move.t && x.pr === d.move.pr);
          if (m) { play(m); return; }
        }
        paintTitle();
      }, wait);
    });
  }

  /* ---------- конец партии ---------- */
  const REASONS = { mate: 'Мат', stalemate: 'Пат', insufficient: 'Недостаточно материала', fifty: 'Правило 50 ходов', repetition: 'Троекратное повторение', time: 'Время вышло', resign: 'Сдача', agreed: 'Ничья по согласию' };
  function finish(stt) {
    G.over = stt; saveGame(); refresh();
    let icon, title, mine = null;
    if (G.mode === 'ai') mine = stt.result === 'd' ? 'd' : (stt.result === (G.human === 1 ? 'w' : 'b') ? 'w' : 'l');
    if (stt.result === 'd') { icon = '🤝'; title = 'Ничья'; Snd.play('draw'); }
    else if (G.mode === 'ai') { icon = mine === 'w' ? '🏆' : '😔'; title = mine === 'w' ? 'Вы победили!' : 'Вы проиграли'; Snd.play(mine === 'w' ? 'win' : 'lose'); }
    else { icon = '🏆'; title = 'Победили ' + (stt.result === 'w' ? 'белые' : 'чёрные'); Snd.play('win'); }
    if (mine) { const st = store.get('ferz.stats', {}); const k = 'l' + G.level; st[k] = st[k] || { w: 0, d: 0, l: 0 }; st[k][mine]++; store.set('ferz.stats', st); }
    vib([60, 50, 60]);
    $('ovIcon').textContent = icon; $('ovTitle').textContent = title; let ex = '';
    if (S.marks) {
      const cnt = side => { const o = {}; G.marks.forEach((k, i) => { if (k && (i % 2 === 0) === (side === 1)) o[k] = (o[k] || 0) + 1; }); return ['!!', '!', '!?', '?!', '?', '??'].filter(k => o[k]).map(k => o[k] + '×' + k).join(' ') || '—'; };
      ex = '\nБелые: ' + cnt(1) + '\nЧёрные: ' + cnt(-1);
    }
    $('ovText').textContent = REASONS[stt.reason] + ' · ходов: ' + Math.ceil(G.moves.length / 2) + ex;
    $('mOver').classList.add('on');
  }
  $('ovRe').onclick = () => newGame({ mode: G.mode, level: G.level, human: G.mode === 'ai' ? -G.human : 1, tc: G.tc });
  $('ovNew').onclick = () => { $('mOver').classList.remove('on'); setupMode = G.mode; openSetup(); };
  $('ovReview').onclick = () => { $('mOver').classList.remove('on'); jump(0); };

  /* ---------- панель инструментов ---------- */
  function jump(i) {
    if (!G) return; G.view = Math.max(0, Math.min(G.states.length - 1, i)); G.sel = null;
    renderPieces(G.states[G.view]); refresh();
  }
  $('tPrev').onclick = () => { jump(G.view - 1); Snd.play('move'); };
  $('tNext').onclick = () => { jump(G.view + 1); Snd.play('move'); };
  $('tFlip').onclick = () => { G.flipped = !G.flipped; renderPieces(G.states[G.view]); refresh(); };
  $('tUndo').onclick = () => {
    if (G.states.length < 2) return;
    G.token++; G.thinking = false;
    let n = 1;
    if (G.mode === 'ai') { const turnAfter = (k) => G.states[G.states.length - 1 - k].t; while (n < G.states.length - 1 && turnAfter(n) !== G.human) n++; }
    for (let i = 0; i < n; i++) { G.states.pop(); G.moves.pop(); G.sans.pop(); G.marks.pop(); G.keys.pop(); }
    G.over = null; G.view = G.states.length - 1; G.sel = null; G.hint = null; G.legal = C.legalMoves(G.states[G.view]);
    $('mOver').classList.remove('on'); renderPieces(G.states[G.view]); refresh(); saveGame(); Snd.play('move'); maybeAI();
  };
  $('tHint').onclick = async () => {
    if ($('tHint').disabled) return;
    $('tHint').disabled = true; toast('Ищу лучший ход…');
    const st = G.states[G.states.length - 1], token = G.token;
    const d = await askEngine(st, 4, { ms: 900, noise: 0 });
    if (!G || token !== G.token || !d.move) return;
    G.hint = { f: d.move.f, t: d.move.t }; paint(); paintTitle();
    toast('Подсказка: ' + C.san(st, d.move, G.legal));
  };
  $('gBack').onclick = () => { saveGame(); show('home'); };
  $('gMenu').onclick = () => {
    $('menuInfo').textContent = G.over ? 'Партия окончена' : (G.mode === 'ai' ? 'Компьютер · уровень ' + G.level : 'Игра вдвоём');
    $('mDraw').style.display = $('mRes').style.display = G.over ? 'none' : '';
    $('mMenu').classList.add('on');
  };
  $('mClose').onclick = () => $('mMenu').classList.remove('on');
  $('mNew').onclick = () => { $('mMenu').classList.remove('on'); setupMode = G.mode; openSetup(); };
  $('mRes').onclick = () => {
    $('mMenu').classList.remove('on');
    if (!confirm('Сдаться?')) return;
    const loser = G.mode === 'ai' ? G.human : G.states[G.states.length - 1].t;
    stopAI(); finish({ over: true, result: loser === 1 ? 'b' : 'w', reason: 'resign' });
  };
  $('mDraw').onclick = async () => {
    $('mMenu').classList.remove('on');
    if (G.mode === 'pvp') { if (confirm('Оба игрока согласны на ничью?')) { finish({ over: true, result: 'd', reason: 'agreed' }); } return; }
    const st = G.states[G.states.length - 1];
    if (G.moves.length < 20) { toast('Компьютер: «Рано для ничьей, давайте играть»'); return; }
    const ev = C.evaluate(st) * (st.t === G.human ? -1 : 1); // оценка с точки зрения компьютера
    if (ev <= 60) { stopAI(); finish({ over: true, result: 'd', reason: 'agreed' }); } else toast('Компьютер отказался от ничьей');
  };

  /* ---------- часы ---------- */
  function tickClock() {
    if (!G || G.over || !G.tc.base) { if (G) G.last = Date.now(); return; }
    const now = Date.now(), el = Math.min(now - G.last, 1500); G.last = now;
    const side = G.states[G.states.length - 1].t;
    G.clock[side] -= el;
    if (G.clock[side] <= 0) { G.clock[side] = 0; stopAI(); finish({ over: true, result: side === 1 ? 'b' : 'w', reason: 'time' }); }
  }
  let lowBeep = 0;
  setInterval(() => {
    if (!G || !$('game').classList.contains('on') || G.over) return;
    if (G.tc.base) {
      tickClock(); paintClocks();
      const side = G.states[G.states.length - 1].t;
      if (G.clock[side] < 10000 && G.clock[side] > 0 && (G.mode === 'pvp' || side === G.human) && Math.floor(G.clock[side] / 1000) !== lowBeep) { lowBeep = Math.floor(G.clock[side] / 1000); Snd.play('low'); }
    }
  }, 200);
  document.addEventListener('visibilitychange', () => { if (G) { G.last = Date.now(); if (document.hidden) saveGame(); } });

  /* ---------- статистика и настройки ---------- */
  function renderStats() {
    const st = store.get('ferz.stats', {}); let h = '<div class="stat h"><span>Уровень</span><b>Победы</b><b>Ничьи</b><b>Поражения</b></div>', total = 0;
    LEVELS.forEach((L, i) => { const x = st['l' + (i + 1)] || { w: 0, d: 0, l: 0 }; total += x.w + x.d + x.l; h += '<div class="stat"><span>' + (i + 1) + ' · ' + L.n + '</span><b class="w1">' + x.w + '</b><b>' + x.d + '</b><b class="l1">' + x.l + '</b></div>'; });
    $('statBody').innerHTML = (total ? '' : '<p style="color:var(--tx2)">Сыграйте первую партию с компьютером — результаты появятся здесь.</p>') + h;
  }
  function renderSettings() {
    const th = $('themes'); th.innerHTML = '';
    THEMES.forEach((t, i) => { const b = document.createElement('button'); b.className = 'th' + (S.theme === i ? ' on' : ''); b.title = t.n; b.innerHTML = '<i style="background:' + t.l + '"></i><i style="background:' + t.d + '"></i><i style="background:' + t.d + '"></i><i style="background:' + t.l + '"></i>'; b.onclick = () => { S.theme = i; saveS(); applySettings(); renderSettings(); }; th.appendChild(b); });
    const ps = $('psets'); ps.innerHTML = '';
    [['classic', 'Классика'], ['glass', 'Янтарь'], ['mono', 'Контраст']].forEach(([k, n]) => {
      const b = document.createElement('button'); b.className = 'chip' + (S.pstyle === k ? ' on' : '');
      b.innerHTML = '<span class="pstyle-' + k + '">' + window.pieceSVG(1, 'N') + '</span>' + n;
      b.querySelector('svg').style.cssText = 'width:30px;height:30px;vertical-align:middle;margin-right:6px';
      b.onclick = () => { S.pstyle = k; saveS(); applySettings(); renderSettings(); }; ps.appendChild(b);
    });
    document.querySelectorAll('[data-opt]').forEach(sw => {
      const k = sw.dataset.opt; sw.classList.toggle('on', !!S[k]);
      sw.onclick = () => { S[k] = !S[k]; saveS(); applySettings(); sw.classList.toggle('on', !!S[k]); if (k === 'sound' && S.sound) Snd.play('move'); if ((k === 'hints' || k === 'marks') && G) { paint(); paintMoves(); } };
    });
    $('vol').value = S.vol; $('vol').oninput = () => { S.vol = +$('vol').value; saveS(); applySettings(); };
    $('vol').onchange = () => Snd.play('capture');
  }

  /* ---------- кнопка «Назад» на Android ---------- */
  function onBack() {
    const m = document.querySelector('.modal.on');
    if (m) { if (m.id !== 'mOver') m.classList.remove('on'); return; }
    const cur = document.querySelector('.screen.on').id;
    if (cur === 'home') { const A = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App; if (A) A.exitApp(); }
    else if (cur === 'game') { saveGame(); show('home'); }
    else back();
  }
  try { const A = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App; if (A) A.addListener('backButton', onBack); } catch (e) { }

  applySettings(); addCoords(); refreshHome();
  window.__ferz = { get G() { return G; }, newGame, play };
})();
