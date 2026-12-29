(function () {
  'use strict';
  var L = window.Levels, G = window.League, $ = function (id) { return document.getElementById(id); };
  var canvas = $('field'), ctx = canvas.getContext('2d');
  var M = 0.55; // поля вокруг карты, в клетках
  var HEARTS = 3; // сердец на уровень: 3, в сложном режиме 2

  var save = { level: 1, done: {}, skin: 0, sound: true, music: true, vibro: true, hard: false, streak: 0, dailyDone: '', seen: {} };
  try { Object.assign(save, JSON.parse(localStorage.getItem('razezd') || '{}')); } catch (e) {}
  if (!save.seen) save.seen = {};
  function store() { try { localStorage.setItem('razezd', JSON.stringify(save)); } catch (e) {} }

  var SKINS = [
    { name: 'Городские', colors: ['#e5484d', '#3b82f6', '#f5b700', '#22a06b', '#8b5cf6', '#f97316', '#e8ecf4', '#ec4899'] },
    { name: 'Такси', colors: ['#ffc400', '#ffd54a', '#f2b200', '#ffcc22', '#e9a800', '#ffdd66', '#fbbf24', '#f6c500'], deco: 'taxi' },
    { name: 'Патруль', colors: ['#eef2f8', '#dfe6f0', '#2b3a67', '#eef2f8', '#34467a', '#d8dfea', '#eef2f8', '#2b3a67'], deco: 'police' },
    { name: 'Гонки', colors: ['#d90429', '#0077ff', '#111827', '#00b894', '#ff6b00', '#7209b7', '#f8f9fa', '#ffbe0b'], deco: 'stripes' },
    { name: 'Ретро', colors: ['#c8553d', '#588b8b', '#e0a458', '#6a8d73', '#8d6a9f', '#b5838d', '#d9cdb4', '#4a6fa5'] },
    { name: 'Стройка', colors: ['#f4f4f0', '#f2c230', '#e87a1e', '#dcdcd6', '#f4f4f0', '#f2c230', '#e87a1e', '#c9c9c2'], deco: 'hazard' },
    { name: 'Тёмные', colors: ['#2b2f3a', '#3a4150', '#4a2b2b', '#243b2f', '#2e2b4a', '#4a3a24', '#1f2a38', '#3b3b3b'] },
    { name: 'Неон', colors: ['#00e5ff', '#ff2bd6', '#b6ff00', '#ff7a00', '#7c4dff', '#00ff9d', '#ff3d71', '#ffe600'], deco: 'stripes' },
    { name: 'Конфеты', colors: ['#ff8fab', '#8ecae6', '#ffd6a5', '#b9fbc0', '#cdb4db', '#ffadad', '#fdffb6', '#a0c4ff'] }
  ];
  var TIPS = {
    amb: 'Скорая с мигалкой проезжает на красный и сквозь пешеходов',
    mixer: 'Бетономешалка сносит конусы на своём пути',
    light: 'Светофор: на красный ехать нельзя — потеряете сердце',
    turn: 'Стрелка на крыше — маршрут: где она изогнута, там машина повернёт',
    ped: 'Пешеходы переходят дорогу: пока они идут, проезда нет'
  };

  // ---------- звук (синтез Web Audio, файлов нет) ----------
  var ac, master, noiseBuf, musicTimer = 0, musicStep = 0;
  function audio() {
    if (!ac) {
      try {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
        var n = ac.sampleRate, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
        for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        noiseBuf = b;
      } catch (e) { ac = null; }
    }
    if (ac && ac.state === 'suspended') ac.resume();
    return ac;
  }
  function tone(f, dur, type, to, vol, delay, music) {
    if (!audio() || (!save.sound && !music)) return;
    try {
      var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + (delay || 0);
      o.type = type || 'sine';
      o.frequency.setValueAtTime(f, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol || 0.1, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
    } catch (e) {}
  }
  function noise(dur, vol, freq, delay, kind) {
    if (!audio() || !save.sound) return;
    try {
      var s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime + (delay || 0);
      s.buffer = noiseBuf; f.type = kind || 'lowpass'; f.frequency.value = freq || 800;
      g.gain.setValueAtTime(vol || 0.1, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.02);
    } catch (e) {}
  }
  var sfx = {
    click: function () { tone(760, 0.05, 'square', 520, 0.035); },
    go: function () { tone(70, 0.5, 'sawtooth', 190, 0.05); tone(140, 0.45, 'sawtooth', 330, 0.03); noise(0.4, 0.05, 500); },
    honk: function () { tone(415, 0.3, 'square', 415, 0.06); tone(523, 0.3, 'square', 523, 0.06); },
    crash: function () { noise(0.28, 0.22, 900); tone(120, 0.3, 'sine', 38, 0.22); },
    heart: function () { tone(560, 0.14, 'triangle', 420, 0.1, 0.12); tone(400, 0.28, 'triangle', 220, 0.1, 0.26); },
    amb: function () { for (var i = 0; i < 4; i++) tone(i % 2 ? 930 : 690, 0.2, 'square', 0, 0.04, i * 0.21); tone(110, 0.6, 'sawtooth', 160, 0.04); },
    mixer: function () { tone(52, 0.9, 'sawtooth', 68, 0.12); tone(104, 0.8, 'square', 90, 0.03); noise(0.9, 0.07, 220); },
    cone: function () { noise(0.2, 0.2, 1400); tone(240, 0.12, 'triangle', 90, 0.12); },
    tow: function () { tone(260, 0.35, 'sine', 1300, 0.09); noise(0.3, 0.05, 3000, 0, 'highpass'); },
    siren: function () { for (var i = 0; i < 3; i++) { tone(520, 0.45, 'sawtooth', 1050, 0.045, i * 0.9); tone(1050, 0.45, 'sawtooth', 520, 0.045, i * 0.9 + 0.45); } },
    ding: function () { tone(1320, 0.18, 'sine', 0, 0.06); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i === 3 ? 0.7 : 0.18, 'triangle', 0, 0.1, i * 0.11); tone(f * 2, 0.3, 'sine', 0, 0.03, i * 0.11 + 0.02); }); },
    lose: function () { [392, 330, 262, 196].forEach(function (f, i) { tone(f, 0.3, 'sawtooth', f * 0.97, 0.06, i * 0.2); }); }
  };
  // тихая фоновая музыка: пентатоника с басом
  function startMusic() {
    clearInterval(musicTimer); musicTimer = 0;
    if (!save.music || !audio()) return;
    var sc = [261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3], seq = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 7, 5, 4, 2, 4], bass = [130.8, 146.8, 110, 98];
    musicTimer = setInterval(function () {
      if (document.hidden || !save.music) return;
      var i = musicStep++;
      tone(sc[seq[i % 16]], 0.55, 'sine', 0, 0.028, 0, true);
      if (i % 4 === 0) tone(bass[Math.floor(i / 4) % 4], 1.4, 'triangle', 0, 0.04, 0, true);
    }, 360);
  }
  document.addEventListener('pointerdown', function first() { document.removeEventListener('pointerdown', first); audio(); startMusic(); });
  document.addEventListener('visibilitychange', function () { if (ac) { if (document.hidden) ac.suspend(); else ac.resume(); } });
  function buzz(ms) { if (save.vibro && navigator.vibrate) navigator.vibrate(ms); }

  // ---------- состояние ----------
  var level, history, moving, hearts, over, hinted, towMode, scale = 1, ox = 0, oy = 0, winTimer, infoTimer;
  var parts = [], sirenUntil = 0, daily = false, lastT = 0;

  function hash(a, b, n) { var h = Math.imul(a * 73856093 ^ b * 19349663 ^ n * 83492791, 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }

  // дорожная сеть и украшения считаются один раз на уровень
  function prepare(lv) {
    lv.cars.forEach(function (c) {
      // трек: от точки за машиной через центры клеток маршрута и дальше за край карты
      var d = c.dir, bc = [c.hx + 0.5 - L.DX[d] * (c.len - 1) / 2, c.hy + 0.5 - L.DY[d] * (c.len - 1) / 2];
      var pts = [[bc[0] - L.DX[d] * 1.5, bc[1] - L.DY[d] * 1.5], bc, [c.hx + 0.5, c.hy + 0.5]];
      c.path.forEach(function (p) { pts.push([p[0] + 0.5, p[1] + 0.5]); });
      var last = pts[pts.length - 1], e = c.exit;
      pts.push([last[0] + L.DX[e] * 1, last[1] + L.DY[e] * 1], [last[0] + L.DX[e] * 14, last[1] + L.DY[e] * 14]);
      c.track = smooth(pts);
      c.turns = [];
      for (var q = 1; q < c.pd.length; q++) if (c.pd[q] !== c.pd[q - 1]) c.turns.push((c.pd[q] - c.pd[q - 1] + 4) % 4);
      c.center = bc;
    });
    // кварталы: прямоугольники клеток между улицами
    var hs = {}, vs = {}, cuts = function (arr, size) {
      var out = [], start = 0;
      for (var i = 0; i <= size; i++) if (i === size || arr.indexOf(i) >= 0) { if (i > start) out.push([start, i - start]); start = i + 1; }
      return out;
    };
    lv.hs.forEach(function (r) { hs[r] = 1; }); lv.vs.forEach(function (c) { vs[c] = 1; });
    lv.blocks = [];
    cuts(lv.vs, lv.cols).forEach(function (cx) { cuts(lv.hs, lv.rows).forEach(function (cy) { lv.blocks.push({ x: cx[0], y: cy[0], w: cx[1], h: cy[1] }); }); });
    lv.deco = [];
    lv.blocks.forEach(function (bk) {
      for (var y = bk.y; y < bk.y + bk.h; y++) for (var x = bk.x; x < bk.x + bk.w; x++) {
        var r = hash(x, y, lv.n);
        lv.deco.push({ x: x, y: y, t: r < 0.36 ? 'tree' : r < 0.62 ? 'house' : r < 0.78 ? 'bush' : r < 0.84 ? 'pond' : '', v: hash(y, x, lv.n + 5) });
      }
    });
  }
  function cells(c) { return L.cells(c); }

  function smooth(pts) { // срезаем углы, чтобы поворот был плавным
    for (var it = 0; it < 2; it++) {
      var out = [pts[0]];
      for (var i = 0; i < pts.length - 1; i++) {
        var a = pts[i], b = pts[i + 1];
        out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      out.push(pts[pts.length - 1]);
      pts = out;
    }
    var acc = [0];
    for (var j = 1; j < pts.length; j++) acc.push(acc[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]));
    return { p: pts, d: acc, total: acc[acc.length - 1] };
  }
  function at(tr, s) {
    s = Math.max(0, Math.min(tr.total, s));
    var lo = 1, hi = tr.d.length - 1;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (tr.d[mid] < s) lo = mid + 1; else hi = mid; }
    var a = tr.p[lo - 1], b = tr.p[lo], l = tr.d[lo] - tr.d[lo - 1], k = l ? (s - tr.d[lo - 1]) / l : 0;
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  }
  function pose(tr, s) {
    var a = at(tr, s + 0.35), b = at(tr, s - 0.35), p = at(tr, s);
    return [p[0], p[1], Math.atan2(a[0] - b[0], b[1] - a[1])];
  }

  function today(d) { d = d || new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function dailyLevel() { var s = today(), h = 2166136261; for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return 1000 + ((h >>> 0) % 58000); }
  function streak() { var d = save.dailyDone; return d === today() || d === today(new Date(Date.now() - 864e5)) ? save.streak : 0; }
  function finishDaily() {
    if (save.dailyDone === today()) return;
    save.streak = save.dailyDone === today(new Date(Date.now() - 864e5)) ? (save.streak || 0) + 1 : 1;
    save.dailyDone = today(); store();
  }

  function load(n, opts) {
    n = Math.max(1, Math.min(L.TOTAL, Math.floor(n) || 1));
    clearTimeout(winTimer);
    daily = !!(opts && opts.daily);
    var hardM = daily || save.hard;
    HEARTS = hardM ? 2 : 3;
    sirenUntil = 0; parts = [];
    $('siren').classList.remove('sel');
    level = L.generate(n, hardM);
    prepare(level);
    history = []; moving = []; hearts = HEARTS; over = false; hinted = null; towMode = false;
    if (!daily) { save.level = n; store(); }
    $('win').classList.remove('on');
    $('tow').classList.remove('sel');
    $('title').textContent = daily ? 'Испытание дня · уровень ' + n : 'Уровень ' + n + (save.hard ? ' · сложно' : '');
    $('prev').disabled = daily || n === 1;
    $('next').disabled = daily || n === L.TOTAL;
    drawHearts();
    var tip = '';
    if (level.cars.some(function (c) { return c.turns.length; }) && !save.seen.turn) tip = 'turn';
    else if (level.cars.some(function (c) { return c.type === 'amb'; }) && !save.seen.amb) tip = 'amb';
    else if (level.cars.some(function (c) { return c.type === 'mixer'; }) && !save.seen.mixer) tip = 'mixer';
    else if (level.timed.some(function (t) { return t.kind === 'light'; }) && !save.seen.light) tip = 'light';
    else if (level.timed.some(function (t) { return t.kind === 'ped'; }) && !save.seen.ped) tip = 'ped';
    if (tip) { save.seen[tip] = 1; store(); }
    info(tip ? TIPS[tip] : n === 1 ? 'Нажмите на машину — она поедет по дороге' : '', tip ? 6000 : 0);
    show('game');
    resize();
  }

  function left() { return level.cars.filter(function (c) { return !c.gone; }).length; }
  function info(text, ms) {
    clearTimeout(infoTimer);
    var base = (level.hard && !level.hardMode ? 'Сложный уровень · ' : '') + 'Машин осталось: ' + left();
    $('info').textContent = text || base;
    if (text && ms !== 0) infoTimer = setTimeout(function () { $('info').textContent = base; }, ms || 2200);
    $('undo').disabled = !history.length || over;
  }
  function drawHearts(lost) {
    var h = '';
    for (var i = 0; i < HEARTS; i++) h += '<span class="' + (i < hearts ? 'on' : 'off') + (lost && i === hearts ? ' pop' : '') + '">' + (i < hearts ? '♥' : '♡') + '</span>';
    $('hearts').innerHTML = h;
  }

  // скорость: путь в клетках за t секунд
  function travel(t, type) { return (type === 'mixer' ? 0.75 : 1) * (t * 5.5 + t * t * 9); }
  function timeFor(dist, type) { var t = 0; while (travel(t, type) < dist && t < 30) t += 0.02; return t; }

  function drive(c, byTow) {
    c.gone = true;
    var removed = c.type === 'mixer' && !byTow ? L.removeCones(level, c) : [];
    var start = performance.now();
    removed.forEach(function (cn) {
      var idx = c.path.findIndex(function (p) { return p[0] === cn.x && p[1] === cn.y; });
      cn.until = start + timeFor(Math.max(0, (c.len - 1) / 2 + 1 + idx - c.len / 2 + 0.3), 'mixer') * 1000;
      setTimeout(sfx.cone, Math.max(0, cn.until - start));
    });
    history.push({ car: c, cones: removed, tow: byTow });
    hinted = null;
    moving.push({ car: c, start: start, tow: byTow });
    if (byTow) sfx.tow();
    else if (c.type === 'amb') sfx.amb();
    else if (c.type === 'mixer') sfx.mixer();
    else sfx.go();
    buzz(12);
    info();
    if (!left()) {
      var n = level.n, stars = Math.max(1, 3 - (HEARTS - hearts));
      var towed = history.some(function (e) { return e.tow; });
      save.done[n] = Math.max(stars, save.done[n] || 0);
      if (daily) finishDaily();
      checkWeek();
      var gain = G.award(save.league, daily ? 'd' + today() : String(n), G.points(stars, level.hardMode, daily, towed));
      store();
      confetti();
      winTimer = setTimeout(function () { endDialog(true, stars, gain); }, 1100);
    }
  }

  function endDialog(win, h, gain) {
    var n = level.n;
    $('winTitle').textContent = win ? (daily ? 'Испытание пройдено!' : 'Уровень ' + n + ' пройден!') : 'Сердца закончились';
    $('stars').textContent = win ? '★★★'.slice(0, h) + '☆☆☆'.slice(0, 3 - h) : '♡♡♡';
    $('winText').textContent = win ? (daily ? 'Серия дней подряд: ' + streak() + (h === 3 ? ' · без ошибок' : '') : h === 3 ? 'Идеально, ни одной ошибки' : 'Ошибок: ' + (3 - h)) : 'Попробуйте ещё раз — бесплатно и без ограничений';
    $('winCups').textContent = !win ? '' : (gain ? '+' + gain + ' 🏆' : 'Кубки за этот уровень уже получены') + ' · в лиге ' + G.place(save.league, G.weekFrac(Date.now())) + ' место';
    $('winNext').style.display = win && !daily && n < L.TOTAL ? '' : 'none';
    $('win').classList.add('on');
    if (win) sfx.win(); else sfx.lose();
  }

  var CRASH = { car: 'Впереди другая машина', cone: 'Конус на пути', light: 'Красный свет!', ped: 'Пешеход на переходе!' };
  function tap(c) {
    if (over) return;
    if (towMode) { towMode = false; $('tow').classList.remove('sel'); return drive(c, true); }
    var now = performance.now(), b = L.blocker(level, c, now, now > sirenUntil);
    if (!b) return drive(c, false);
    hearts--; hinted = null;
    c.bump = { start: now, dist: b.free + 0.15 };
    if (b.hit) b.hit.flash = now + b.free * 90;
    drawHearts(true);
    info(CRASH[b.kind], 1800);
    sfx.crash(); sfx.honk(); sfx.heart();
    var q = at(c.track, 1.5 + c.len / 2 + b.free);
    burst(q[0], q[1], '#ffd23f', 14, 4, 0.45, 0.05);
    buzz(60);
    if (hearts <= 0) {
      over = true;
      $('undo').disabled = true;
      winTimer = setTimeout(function () { endDialog(false, 0); }, 900);
    }
  }

  // ---------- рисование ----------
  function resize() {
    var r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (!r.width || !level) return;
    canvas.width = r.width * dpr; canvas.height = r.height * dpr;
    var W = level.cols + M * 2, H = level.rows + M * 2;
    scale = Math.min(r.width / W, r.height / H);
    ox = (r.width - level.cols * scale) / 2;
    oy = (r.height - level.rows * scale) / 2;
  }
  window.addEventListener('resize', resize);

  function rr(g, x, y, w, h, r, fill) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
    g.fillStyle = fill; g.fill();
  }
  function dot(g, x, y, r, fill) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); }
  // Стрелка-маршрут на крыше: прямая, если машина едет прямо, и с изгибом там, где она повернёт.
  // turns: список поворотов по порядку, 1 — направо, 3 — налево (показываем первые два)
  function arrow(g, cy, turns) {
    turns = Array.isArray(turns) ? turns.slice(0, 2) : [];
    var seg = turns.length ? 0.24 : 0.42, pts = [[0, 0]], hx = 0, hy = -1, x = 0, y = 0, i;
    for (i = 0; i <= turns.length; i++) {
      x += hx * seg; y += hy * seg; pts.push([x, y]);
      if (i < turns.length) { var nx = turns[i] === 1 ? -hy : hy, ny = turns[i] === 1 ? hx : -hx; hx = nx; hy = ny; }
    }
    var minx = 9, maxx = -9, miny = 9, maxy = -9;
    pts.forEach(function (p) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]); });
    var sx = -(minx + maxx) / 2, sy = cy - (miny + maxy) / 2 - 0.05;
    g.save(); g.translate(sx, sy);
    g.lineJoin = 'round'; g.lineCap = 'butt';
    var tip = [x + hx * 0.17, y + hy * 0.17], px = -hy * 0.14, py = hx * 0.14;
    [['#1c2338', 0.18, 0.04], [turns.length ? '#ffe66d' : '#fff', 0.1, 0]].forEach(function (st) {
      g.strokeStyle = g.fillStyle = st[0]; g.lineWidth = st[1];
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      for (i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.stroke();
      g.beginPath(); g.moveTo(tip[0] + hx * st[2], tip[1] + hy * st[2]);
      g.lineTo(x + px * (1 + st[2] * 3), y + py * (1 + st[2] * 3)); g.lineTo(x - px * (1 + st[2] * 3), y - py * (1 + st[2] * 3));
      g.closePath(); g.fill();
    });
    g.restore();
  }
  function wheels(g, x, w, y, h) {
    [[x - 0.06, y + 0.16], [x + w - 0.08, y + 0.16], [x - 0.06, y + h - 0.52], [x + w - 0.08, y + h - 0.52]].forEach(function (p) { rr(g, p[0], p[1], 0.14, 0.36, 0.05, '#151822'); });
  }
  function lamps(g, x, w, y, h) {
    rr(g, x + 0.08, y + 0.03, 0.16, 0.09, 0.04, '#fff6c2'); rr(g, x + w - 0.24, y + 0.03, 0.16, 0.09, 0.04, '#fff6c2');
    rr(g, x + 0.08, y + h - 0.1, 0.16, 0.07, 0.03, '#ff4d4d'); rr(g, x + w - 0.24, y + h - 0.1, 0.16, 0.07, 0.03, '#ff4d4d');
  }

  function shade(hex, k) { // k>0 светлее, k<0 темнее
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, t = k < 0 ? 0 : 255, a = Math.abs(k);
    return 'rgb(' + Math.round(r + (t - r) * a) + ',' + Math.round(g + (t - g) * a) + ',' + Math.round(b + (t - b) * a) + ')';
  }
  function grad(g, x0, y0, x1, y1, stops) {
    var gr = g.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(function (st) { gr.addColorStop(st[0], st[1]); });
    return gr;
  }

  // машина носом вверх, центр в (0,0), единица — клетка.
  // lift — на сколько (в координатах машины) приподнята крыша, чтобы получился объём
  function drawCar(g, len, color, deco, withArrow, now, lift) {
    var w = 0.8, h = len - 0.14, x = -w / 2, y = -h / 2, i, lx = lift ? lift[0] : 0, ly = lift ? lift[1] : 0;
    wheels(g, x, w, y, h);
    rr(g, x - 0.06, y + 0.38, 0.09, 0.11, 0.04, shade(color, -0.2));          // зеркала
    rr(g, x + w - 0.03, y + 0.38, 0.09, 0.11, 0.04, shade(color, -0.2));
    rr(g, x, y, w, h, 0.27, grad(g, x, 0, x + w, 0, [[0, shade(color, -0.18)], [0.2, shade(color, 0.3)], [0.65, color], [1, shade(color, -0.22)]]));
    rr(g, x + 0.12, y + 0.1, w - 0.24, 0.22, 0.1, 'rgba(255,255,255,.22)');    // блик на капоте
    lamps(g, x, w, y, h);
    var c0 = y + (len === 3 ? 0.36 : 0.42), c1 = y + h - 0.2;
    rr(g, x + 0.06, c0, w - 0.12, c1 - c0, 0.18, '#1d2a4a');                   // стёкла вокруг кабины
    rr(g, x + 0.14, c0 + 0.05, 0.24, 0.07, 0.03, 'rgba(190,230,255,.7)');
    g.save(); g.translate(lx, ly);
    var ry = c0 + 0.27, rh = c1 - 0.17 - ry;
    rr(g, x + 0.08, ry, w - 0.16, rh, 0.15, grad(g, x, 0, x + w, 0, [[0, shade(color, 0.05)], [0.35, shade(color, 0.42)], [1, shade(color, -0.05)]]));
    rr(g, x + 0.13, ry + 0.05, w - 0.26, 0.07, 0.04, 'rgba(255,255,255,.45)');
    if (deco === 'stripes') { g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(-0.13, ry, 0.08, rh); g.fillRect(0.05, ry, 0.08, rh); }
    if (deco === 'taxi') { for (i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#111' : '#fff'; g.fillRect(x + 0.1 + i * 0.1, ry + rh - 0.14, 0.1, 0.09); } rr(g, -0.13, ry + 0.02, 0.26, 0.11, 0.04, '#fff7c2'); }
    if (deco === 'police') { g.fillStyle = '#e5484d'; g.fillRect(-0.26, ry + 0.03, 0.26, 0.11); g.fillStyle = '#3b82f6'; g.fillRect(0, ry + 0.03, 0.26, 0.11); }
    if (deco === 'hazard') { g.fillStyle = '#e8590c'; for (i = 0; i < 4; i++) g.fillRect(x + 0.11 + i * 0.16, ry + rh - 0.12, 0.09, 0.09); }
    if (deco === 'amb') {
      var f = Math.floor(now / 250) % 2;
      rr(g, x + 0.09, ry + 0.02, 0.3, 0.13, 0.05, f ? '#ff3347' : '#3b82f6');
      rr(g, 0.01, ry + 0.02, 0.3, 0.13, 0.05, f ? '#3b82f6' : '#ff3347');
      dot(g, f ? -0.2 : 0.2, ry + 0.08, 0.36, f ? 'rgba(255,51,71,.25)' : 'rgba(59,130,246,.25)');
      g.fillStyle = '#e5484d'; g.fillRect(-0.05, ry + rh - 0.27, 0.1, 0.24); g.fillRect(-0.12, ry + rh - 0.2, 0.24, 0.1);
    }
    if (withArrow) arrow(g, ry + rh / 2 + 0.02, withArrow);
    g.restore();
  }

  function drawMixer(g, withArrow, now) {
    var w = 0.8, h = 2.84, x = -w / 2, y = -h / 2;
    wheels(g, x, w, y, 1.2); wheels(g, x, w, y + 1.55, 1.3);
    rr(g, x + 0.04, y, w - 0.08, 0.95, 0.2, '#f08c00');             // кабина
    rr(g, x + 0.12, y + 0.2, w - 0.24, 0.26, 0.08, '#243049');
    lamps(g, x, w, y, 0.95);
    rr(g, x + 0.02, y + 0.95, w - 0.04, h - 0.95, 0.22, '#cdd3dd'); // барабан
    g.save();
    g.beginPath(); g.rect(x + 0.04, y + 1.0, w - 0.08, h - 1.1); g.clip();
    g.strokeStyle = '#f08c00'; g.lineWidth = 0.16;
    var off = (now / 700) % 0.5;
    for (var k = -2; k < 7; k++) { g.beginPath(); g.moveTo(x - 0.2, y + 0.9 + k * 0.5 + off); g.lineTo(x + w + 0.2, y + 1.3 + k * 0.5 + off); g.stroke(); }
    g.restore();
    dot(g, 0, y + h - 0.28, 0.2, '#8a919e'); dot(g, 0, y + h - 0.28, 0.1, '#5b6270');
    if (withArrow) arrow(g, y + 1.6, withArrow);
  }

  function drawVeh(g, c, color, deco, withArrow, now, lift) {
    if (c.type === 'mixer') drawMixer(g, withArrow, now);
    else if (c.type === 'amb') drawCar(g, c.len, '#f2f5fb', 'amb', withArrow, now, lift);
    else drawCar(g, c.len, color, deco, withArrow, now, lift);
  }

  // объём: тень, боковины (силуэт несколькими слоями) и верх
  function place(p, c, now) {
    var skin = SKINS[save.skin] || SKINS[0], a = p[2], len = c.len;
    var side = c.type === 'mixer' ? '#b9bfcc' : c.type === 'amb' ? '#c3cad8' : skin.colors[c.color];
    ctx.save();
    ctx.translate(p[0] + 0.09, p[1] + 0.17); ctx.rotate(a);
    rr(ctx, -0.45, -len / 2 + 0.03, 0.9, len - 0.06, 0.3, 'rgba(20,30,60,.16)');
    rr(ctx, -0.39, -len / 2 + 0.09, 0.78, len - 0.18, 0.25, 'rgba(20,30,60,.2)');
    ctx.restore();
    for (var i = 0; i < 4; i++) {
      ctx.save(); ctx.translate(p[0], p[1] + 0.09 - i * 0.035); ctx.rotate(a);
      if (i === 0) wheels(ctx, -0.4, 0.8, -(len - 0.14) / 2, len - 0.14);
      rr(ctx, -0.4, -(len - 0.14) / 2, 0.8, len - 0.14, 0.27, shade(side, -0.5 + i * 0.05));
      ctx.restore();
    }
    ctx.save();
    ctx.translate(p[0], p[1] - 0.06); ctx.rotate(a);
    drawVeh(ctx, c, skin.colors[c.color], skin.deco, c.turns, now, [-0.1 * Math.sin(a), -0.1 * Math.cos(a)]);
    if (c === hinted && now % 600 < 360) { ctx.strokeStyle = '#fff23f'; ctx.lineWidth = 0.13; ctx.strokeRect(-0.46, -len / 2, 0.92, len); }
    if (c.flash && now > c.flash && now < c.flash + 350) rr(ctx, -0.4, -len / 2 + 0.07, 0.8, len - 0.14, 0.27, 'rgba(255,40,40,.55)');
    ctx.restore();
  }

  // ---------- частицы ----------
  function puff(x, y) { parts.push({ k: 'smoke', x: x, y: y, vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4, life: 0, max: 0.55, r: 0.07 }); }
  function burst(x, y, c, n, speed, life, r) {
    for (var i = 0; i < n; i++) { var a = Math.random() * 6.3, v = speed * (0.4 + Math.random() * 0.6); parts.push({ k: 'spark', x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, life: 0, max: life * (0.6 + Math.random() * 0.6), r: r, c: c }); }
  }
  function confetti() {
    var cs = ['#ff5a5f', '#ffd23f', '#3bc9db', '#51cf66', '#b197fc', '#ff922b'];
    for (var i = 0; i < 70; i++) parts.push({ k: 'conf', x: Math.random() * level.cols, y: -0.4 - Math.random() * 1.5, vx: (Math.random() - 0.5) * 2, vy: 1.5 + Math.random() * 3, rot: Math.random() * 6, life: 0, max: 1.6 + Math.random() * 0.6, r: 0.08, c: cs[i % cs.length] });
  }
  function drawParts(dt) {
    parts = parts.filter(function (p) { p.life += dt; return p.life < p.max; });
    parts.forEach(function (p) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      var k = p.life / p.max;
      if (p.k === 'smoke') { ctx.globalAlpha = 0.4 * (1 - k); dot(ctx, p.x, p.y, p.r * (1 + k * 2.4), '#eceef5'); }
      else if (p.k === 'spark') { p.vy += 6 * dt; ctx.globalAlpha = 1 - k; dot(ctx, p.x, p.y, p.r, p.c); }
      else { p.vy += 4 * dt; p.rot += dt * 9; ctx.globalAlpha = 1 - k * k; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c; ctx.fillRect(-p.r, -p.r * 0.5, p.r * 2, p.r); ctx.restore(); }
    });
    ctx.globalAlpha = 1;
  }

  function oval(x, y, rx, ry, fill) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fillStyle = fill; ctx.fill(); }
  function drawTree(x, y, v) {
    var cx = x + 0.5, cy = y + 0.42, r = 0.27 + v * 0.06;
    oval(cx + 0.08, y + 0.78, r, r * 0.5, 'rgba(20,50,20,.28)');
    rr(ctx, cx - 0.06, cy + 0.08, 0.12, 0.28, 0.03, '#8a5a34');
    var g = ctx.createRadialGradient(cx - 0.11, cy - 0.13, 0.02, cx, cy, r);
    g.addColorStop(0, v > 0.5 ? '#a6ec6a' : '#8ee37a'); g.addColorStop(1, v > 0.5 ? '#2f9440' : '#237f4a');
    dot(ctx, cx, cy, r, g);
    dot(ctx, cx - 0.1, cy - 0.11, 0.07, 'rgba(255,255,255,.28)');
  }
  function drawHouse(x, y, v) {
    var roofs = ['#f2604a', '#3f86e8', '#a66be0', '#f5a623'], c = roofs[Math.floor(v * 4)];
    rr(ctx, x + 0.18, y + 0.36, 0.76, 0.6, 0.07, 'rgba(20,50,20,.25)');
    rr(ctx, x + 0.13, y + 0.45, 0.74, 0.46, 0.05, '#fff1d6');                 // стена
    ctx.fillStyle = '#e3cfa8'; ctx.fillRect(x + 0.13, y + 0.83, 0.74, 0.08);
    rr(ctx, x + 0.22, y + 0.69, 0.13, 0.12, 0.02, '#6fc3ff');                 // окна и дверь
    rr(ctx, x + 0.65, y + 0.69, 0.13, 0.12, 0.02, '#6fc3ff');
    rr(ctx, x + 0.44, y + 0.67, 0.13, 0.24, 0.03, '#9a6139');
    rr(ctx, x + 0.08, y + 0.08, 0.84, 0.58, 0.08, shade(c, -0.3));             // свес крыши
    rr(ctx, x + 0.08, y + 0.03, 0.43, 0.58, 0.06, shade(c, 0.16));
    rr(ctx, x + 0.49, y + 0.03, 0.43, 0.58, 0.06, shade(c, -0.1));
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(x + 0.49, y + 0.05, 0.03, 0.54);
    rr(ctx, x + 0.68, y + 0.08, 0.11, 0.17, 0.02, '#b0684a');
  }
  function drawCone(cx, cy) {
    oval(cx + 0.07, cy + 0.27, 0.3, 0.14, 'rgba(20,30,60,.3)');
    rr(ctx, cx - 0.3, cy + 0.12, 0.6, 0.18, 0.06, '#d9480f');
    ctx.beginPath(); ctx.moveTo(cx - 0.2, cy + 0.2); ctx.lineTo(cx - 0.05, cy - 0.36); ctx.lineTo(cx + 0.05, cy - 0.36); ctx.lineTo(cx + 0.2, cy + 0.2); ctx.closePath();
    ctx.fillStyle = '#ff7a1a'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(cx - 0.11, cy - 0.11, 0.22, 0.1);
  }

  function drawTimed(t, now) {
    var cx = t.x + 0.5, cy = t.y + 0.5, blocked = now > sirenUntil && L.isBlocked(t, now);
    if (t.kind === 'light') {
      dot(ctx, cx, cy, 0.46, blocked ? 'rgba(229,72,77,.28)' : 'rgba(60,200,110,.22)');
      ctx.strokeStyle = blocked ? 'rgba(255,255,255,.7)' : 'rgba(255,255,255,.35)'; ctx.lineWidth = 0.07;
      ctx.beginPath(); ctx.moveTo(t.x + 0.1, t.y + 0.5); ctx.lineTo(t.x + 0.9, t.y + 0.5); ctx.stroke();
      rr(ctx, t.x + 0.7, t.y + 0.04, 0.26, 0.6, 0.08, '#1b1f2b');
      dot(ctx, t.x + 0.83, t.y + 0.19, 0.075, blocked ? '#ff3b30' : '#4a1d1d');
      dot(ctx, t.x + 0.83, t.y + 0.34, 0.075, '#4a3d12');
      dot(ctx, t.x + 0.83, t.y + 0.49, 0.075, blocked ? '#12331d' : '#34d17a');
    } else {
      var m = (now / 1000 + t.ph) % t.period, cyc = Math.floor((now / 1000 + t.ph) / t.period), p = m < t.walk ? m / t.walk : 1;
      if (cyc % 2) p = 1 - p;
      var px = t.axis === 'h' ? t.x + 0.1 + 0.8 * p : cx, py = t.axis === 'h' ? cy : t.y + 0.1 + 0.8 * p;
      dot(ctx, px + 0.03, py + 0.04, 0.12, 'rgba(0,0,0,.25)');
      dot(ctx, px, py, 0.11, ['#e5484d', '#3b82f6', '#f5b700'][(t.x + t.y) % 3]);
      dot(ctx, px, py - 0.03, 0.065, '#f2c9a0');
    }
  }

  var scene = $('scene'), sctx = scene.getContext('2d');
  function drawScene(now) {
    var r = scene.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (!r.width || !r.height) return;
    var w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (scene.width !== w || scene.height !== h) { scene.width = w; scene.height = h; }
    var cols = 7, rows = 5.4, k = Math.min(r.width / cols, r.height / rows), main = ctx;
    ctx = sctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (r.width - cols * k) / 2, dpr * (r.height - rows * k) / 2);
    rr(ctx, 0.05, 0.5, 6.9, 4.8, 0.55, '#3d8a3a');                // островок
    rr(ctx, 0.05, 0.2, 6.9, 4.8, 0.55, '#8ddb63');
    ctx.save(); ctx.beginPath(); ctx.roundRect(0.05, 0.2, 6.9, 4.8, 0.55); ctx.clip();
    ctx.fillStyle = '#6c748c'; ctx.fillRect(0, 1.45, 7, 0.95); ctx.fillRect(0, 3.35, 7, 0.95);
    ctx.setLineDash([0.3, 0.22]); ctx.strokeStyle = '#ffe566'; ctx.lineWidth = 0.055; ctx.beginPath();
    ctx.moveTo(0, 1.92); ctx.lineTo(7, 1.92); ctx.moveTo(0, 3.82); ctx.lineTo(7, 3.82); ctx.stroke(); ctx.setLineDash([]);
    [[0.5, 0.3, 0.1], [2.3, 0.3, 0.4], [4.1, 0.3, 0.6], [5.6, 0.3, 0.9]].forEach(function (d) { drawHouse(d[0], d[1], d[2]); });
    [[1.5, 0.35, 0.8], [3.2, 0.35, 0.3], [0.4, 2.4, 0.2], [2.9, 2.4, 0.9], [5.9, 2.4, 0.4], [1.2, 4.15, 0.6], [4.4, 4.15, 0.1]].forEach(function (d) { drawTree(d[0], d[1], d[2]); });
    drawHouse(1.6, 2.35, 0.55); drawHouse(4.3, 2.35, 0.3); drawCone(3.5, 4.6);
    var t = now / 1000, skin = SKINS[save.skin] || SKINS[0];
    [[1.92, 1, 1.5, 0, 2, 'car'], [1.92, 1, 1.5, 5, 2, 'amb'], [3.82, -1, 1.1, 1, 3, 'car'], [3.82, -1, 1.1, 6, 3, 'mixer']].forEach(function (v, i) {
      var x = ((t * v[2] + v[3] * 1.15) % 11) - 2;
      if (v[1] < 0) x = 7 - x;
      place([x, v[0], v[1] > 0 ? Math.PI / 2 : -Math.PI / 2], { len: v[4], type: v[5], color: (i * 2) % skin.colors.length, turns: null }, now);
    });
    ctx.restore();
    ctx = main;
  }

  function draw(now) {
    requestAnimationFrame(draw);
    if ($('menu').classList.contains('on')) drawScene(now);
    if (!level || !$('game').classList.contains('on')) return;
    var dpr = window.devicePixelRatio || 1, W = level.cols, H = level.rows;
    var dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
    // панель-карта: машины уезжают за её край
    ctx.save();
    ctx.beginPath(); ctx.roundRect(-M, -M, W + M * 2, H + M * 2, 0.5); ctx.clip();
    ctx.fillStyle = grad(ctx, 0, -M, 0, H + M, [[0, '#93dd66'], [1, '#6cc24e']]); ctx.fillRect(-M, -M, W + M * 2, H + M * 2);
    // улицы идут сквозь всю карту и дальше, за край
    ctx.fillStyle = '#6c748c';
    level.hs.forEach(function (r) { ctx.fillRect(-M, r, W + M * 2, 1); });
    level.vs.forEach(function (c) { ctx.fillRect(c, -M, 1, H + M * 2); });
    // бордюры вдоль кварталов
    level.blocks.forEach(function (bk) {
      rr(ctx, bk.x + 0.03, bk.y + 0.09, bk.w - 0.06, bk.h - 0.06, 0.26, '#8e97ad');   // боковина бордюра
      rr(ctx, bk.x + 0.03, bk.y + 0.01, bk.w - 0.06, bk.h - 0.06, 0.26, '#eef1f8');
      rr(ctx, bk.x + 0.13, bk.y + 0.11, bk.w - 0.26, bk.h - 0.26, 0.2, '#86d45f');
    });
    level.deco.forEach(function (d) {
      if (d.t === 'tree') drawTree(d.x, d.y, d.v);
      else if (d.t === 'house') drawHouse(d.x, d.y, d.v);
      else if (d.t === 'bush') { dot(ctx, d.x + 0.5, d.y + 0.55, 0.2, '#3e9a4a'); dot(ctx, d.x + 0.38, d.y + 0.5, 0.13, '#4cb058'); }
      else if (d.t === 'pond') rr(ctx, d.x + 0.2, d.y + 0.26, 0.6, 0.48, 0.24, '#4aa3d6');
    });
    // сплошные линии у бордюров и пунктир по центру полосы; на перекрёстках разметки нет
    ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 0.025; ctx.beginPath();
    level.blocks.forEach(function (bk) { ctx.rect(bk.x - 0.01, bk.y - 0.01, bk.w + 0.02, bk.h + 0.02); });
    ctx.stroke();
    ctx.setLineDash([0.3, 0.22]); ctx.strokeStyle = '#ffe566'; ctx.lineWidth = 0.055;
    ctx.beginPath();
    level.hs.forEach(function (r) {
      var from = -M;
      level.vs.concat([W + M]).forEach(function (c) { ctx.moveTo(from, r + 0.5); ctx.lineTo(Math.min(c, W + M), r + 0.5); from = c + 1; });
    });
    level.vs.forEach(function (c) {
      var from = -M;
      level.hs.concat([H + M]).forEach(function (r) { ctx.moveTo(c + 0.5, from); ctx.lineTo(c + 0.5, Math.min(r, H + M)); from = r + 1; });
    });
    ctx.stroke(); ctx.setLineDash([]);
    // перекрёстки: стоп-линии на въездах
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    level.hs.forEach(function (r) { level.vs.forEach(function (c) {
      ctx.fillRect(c + 0.08, r - 0.07, 0.84, 0.05); ctx.fillRect(c + 0.08, r + 1.02, 0.84, 0.05);
      ctx.fillRect(c - 0.07, r + 0.08, 0.05, 0.84); ctx.fillRect(c + 1.02, r + 0.08, 0.05, 0.84);
    }); });
    // пешеходные переходы: зебра
    level.timed.forEach(function (t) {
      if (t.kind !== 'ped') return;
      ctx.fillStyle = 'rgba(255,255,255,.78)';
      for (var i = 0; i < 5; i++) {
        if (t.axis === 'h') ctx.fillRect(t.x + 0.08 + i * 0.18, t.y + 0.12, 0.1, 0.76);
        else ctx.fillRect(t.x + 0.12, t.y + 0.08 + i * 0.18, 0.76, 0.1);
      }
    });
    level.cones.forEach(function (cn) {
      if (cn.gone && !(cn.until && now < cn.until)) return;
      drawCone(cn.x + 0.5, cn.y + 0.5);
    });
    level.cars.forEach(function (c) {
      if (c.gone) return;
      var s = 1.5, tr = c.track;
      if (c.bump) {
        var t = (now - c.bump.start) / (160 + c.bump.dist * 110);
        if (t >= 1) c.bump = null; else s += Math.sin(Math.max(0, t) * Math.PI) * c.bump.dist;
      }
      place(pose(tr, s), c, now);
    });
    level.timed.forEach(function (t) { drawTimed(t, now); });
    moving = moving.filter(function (m) {
      var t = Math.max(0, now - m.start) / 1000, c = m.car;
      if (m.tow) {
        if (t > 0.5) return false;
        ctx.save(); ctx.globalAlpha = 1 - t * 2; ctx.translate(c.center[0], c.center[1] - t * 3); ctx.scale(1 + t, 1 + t);
        ctx.rotate(c.dir * Math.PI / 2); drawVeh(ctx, c, (SKINS[save.skin] || SKINS[0]).colors[c.color], null, false, now);
        ctx.restore();
        return true;
      }
      var s = 1.5 + travel(t, c.type);
      if (s > c.track.total - 0.5) return false;
      place(pose(c.track, s), c, now);
      if (Math.random() < 0.5) { var bk = at(c.track, Math.max(0, s - 0.9)); puff(bk[0], bk[1]); }
      return true;
    });
    drawParts(dt);
    if (now < sirenUntil) { ctx.fillStyle = Math.floor(now / 260) % 2 ? 'rgba(229,72,77,.12)' : 'rgba(59,130,246,.12)'; ctx.fillRect(-M, -M, W + M * 2, H + M * 2); }
    ctx.restore();
  }
  requestAnimationFrame(draw);

  canvas.addEventListener('pointerdown', function (e) {
    if (!level) return;
    var r = canvas.getBoundingClientRect();
    var x = Math.floor((e.clientX - r.left - ox) / scale), y = Math.floor((e.clientY - r.top - oy) / scale);
    var car = level.cars.find(function (c) {
      return !c.gone && !c.bump && cells(c).some(function (p) { return p[0] === x && p[1] === y; });
    });
    if (car) tap(car);
  });

  // ---------- экраны ----------
  function show(id) {
    document.querySelectorAll('.screen').forEach(function (s) { s.classList.toggle('on', s.id === id); });
    $('nav').style.display = id === 'game' ? 'none' : '';
    document.querySelectorAll('#nav button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === id); });
    $('settings').classList.remove('on');
    if (id !== 'game') { $('win').classList.remove('on'); clearTimeout(winTimer); }
    if (id === 'menu') home();
  }

  function checkWeek() {
    var now = Date.now();
    if (!save.league) save.league = G.create(now);
    var res = G.roll(save.league, now);
    if (res) {
      var moved = res.to > res.from ? 'Повышение: теперь лига «' + G.TIERS[res.to].name + '»!'
        : res.to < res.from ? 'Вы опустились в лигу «' + G.TIERS[res.to].name + '»' : 'Вы остаётесь в лиге «' + G.TIERS[res.to].name + '»';
      $('newsText').textContent = 'Место: ' + res.place + ' из ' + G.SIZE + ', кубков: ' + res.points + '. ' + moved;
      $('news').classList.add('on');
    }
    store();
  }

  function timeLeft() {
    var h = Math.floor(G.msLeft(Date.now()) / 36e5);
    return h >= 24 ? Math.floor(h / 24) + ' д ' + (h % 24) + ' ч' : h >= 1 ? h + ' ч' : 'меньше часа';
  }

  function leagueScreen() {
    checkWeek();
    var lg = save.league, tier = G.TIERS[lg.tier];
    $('lgName').textContent = 'Лига «' + tier.name + '»';
    $('lgTime').textContent = 'До конца недели: ' + timeLeft() + ' · всего кубков: ' + lg.total;
    $('lgTiers').innerHTML = G.TIERS.map(function (t, i) {
      return '<span class="' + (i === lg.tier ? 'on' : '') + '"><b style="background:' + t.color + '"></b>' + t.name + '</span>';
    }).join('');
    var list = G.standings(lg, G.weekFrac(Date.now()));
    $('lgList').innerHTML = list.map(function (r, i) {
      var zone = i < G.UP && lg.tier < G.TIERS.length - 1 ? ' up' : i >= G.SIZE - G.DOWN && lg.tier > 0 ? ' down' : '';
      return '<div class="row' + zone + (r.me ? ' me' : '') + '"><i>' + (i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1) + '</i><span>' + r.name + '</span>' + r.points + ' 🏆</div>';
    }).join('');
    show('league');
    var me = $('lgList').querySelector('.me');
    $('lgList').scrollTop = me.offsetTop - $('lgList').offsetTop - $('lgList').clientHeight / 2;
  }

  // главная: значки, кнопки и подписи
  function home() {
    checkWeek();
    var lg = save.league, st = streak(), place = G.place(lg, G.weekFrac(Date.now()));
    $('chipLeague').textContent = '🏆 ' + lg.points;
    $('chipStreak').textContent = '🔥 ' + st;
    $('chipDone').textContent = '⭐ ' + Object.keys(save.done).length;
    $('play').innerHTML = 'ИГРАТЬ<small>Уровень ' + save.level + (save.hard ? ' · сложный' : '') + '</small>';
    $('daily').innerHTML = 'Испытание дня' + (save.dailyDone === today() ? ' ✓' : '') + '<small>' + (save.dailyDone === today() ? 'пройдено' : '+30 кубков сверху') + '</small>';
    $('toLeague').innerHTML = G.TIERS[lg.tier].name + ' · ' + place + ' место<small>осталось ' + timeLeft() + '</small>';
  }

  var page = 1;
  function levelsScreen(from) {
    page = Math.floor((Math.max(1, Math.min(L.TOTAL, from)) - 1) / 50) * 50 + 1;
    var grid = $('grid'); grid.innerHTML = ''; grid.scrollTop = 0;
    for (var n = page; n < page + 50 && n <= L.TOTAL; n++) {
      var b = document.createElement('button');
      b.textContent = n;
      b.className = (save.done[n] ? 'done' : '') + (n === save.level ? ' cur' : '');
      b.onclick = load.bind(null, n);
      grid.appendChild(b);
    }
    $('range').textContent = 'Уровни ' + page + '–' + Math.min(page + 49, L.TOTAL);
    show('levels');
  }

  function garage() {
    var box = $('skins'); box.innerHTML = '';
    SKINS.forEach(function (s, i) {
      var b = document.createElement('button'), cv = document.createElement('canvas'), g = cv.getContext('2d');
      cv.width = 240; cv.height = 200; cv.style.width = '110px';
      [0, 1].forEach(function (k) {
        g.save(); g.translate(70 + k * 100, 108); g.scale(90, 90); for (var d = 4; d > 0; d--) rr(g, -0.4, -0.93 + d * 0.025, 0.8, 1.86, 0.27, shade(s.colors[k], -0.5)); drawCar(g, 2, s.colors[k], s.deco, true, 0, [0, -0.1]); g.restore();
      });
      b.appendChild(cv); b.appendChild(document.createTextNode(s.name));
      if (i === save.skin) b.className = 'cur';
      b.onclick = function () { save.skin = i; store(); garage(); };
      box.appendChild(b);
    });
    show('garage');
  }

  function toggles() {
    $('sound').textContent = 'Звук: ' + (save.sound ? 'вкл' : 'выкл');
    $('music').textContent = 'Музыка: ' + (save.music ? 'вкл' : 'выкл');
    $('vibro').textContent = 'Вибрация: ' + (save.vibro ? 'вкл' : 'выкл');
    $('hard').textContent = 'Режим: ' + (save.hard ? 'сложный' : 'обычный');
    home();
  }
  toggles();

  $('play').onclick = function () { load(save.level); };
  document.querySelectorAll('#nav button').forEach(function (b) {
    b.onclick = function () {
      var t = b.dataset.tab;
      if (t === 'levels') levelsScreen(save.level);
      else if (t === 'garage') garage();
      else if (t === 'league') leagueScreen();
      else if (t === 'settings') $('settings').classList.add('on');
      else show('menu');
    };
  });
  $('toLeague').onclick = leagueScreen;
  $('closeSettings').onclick = function () { $('settings').classList.remove('on'); };
  $('newsOk').onclick = function () { $('news').classList.remove('on'); if ($('league').classList.contains('on')) leagueScreen(); };
  $('title').onclick = function () { levelsScreen(level.n); };
  $('winMenu').onclick = function () { show('menu'); };
  $('sound').onclick = function () { save.sound = !save.sound; store(); toggles(); };
  $('vibro').onclick = function () { save.vibro = !save.vibro; store(); toggles(); };
  $('music').onclick = function () { save.music = !save.music; store(); toggles(); startMusic(); };
  $('hard').onclick = function () { save.hard = !save.hard; store(); toggles(); };
  $('daily').onclick = function () { load(dailyLevel(), { daily: true }); };
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('button')) sfx.click(); });
  $('home').onclick = function () { show('menu'); };
  document.querySelectorAll('[data-back]').forEach(function (b) { b.onclick = function () { show('menu'); }; });
  document.querySelectorAll('[data-page]').forEach(function (b) { b.onclick = function () { levelsScreen(page + Number(b.dataset.page)); }; });
  $('jump').onclick = function () { var n = parseInt($('num').value, 10); if (n) { $('num').blur(); load(n); } };
  $('num').onkeydown = function (e) { if (e.key === 'Enter') $('jump').onclick(); };
  $('restart').onclick = $('winAgain').onclick = function () { load(level.n, { daily: daily }); };
  $('prev').onclick = function () { load(level.n - 1); };
  $('next').onclick = $('winNext').onclick = function () { load(level.n + 1); };
  $('hint').onclick = function () {
    if (over) return;
    hinted = L.hint(level, performance.now());
    if (hinted) info('Эта машина может выехать', 2000);
  };
  $('undo').onclick = function () {
    var e = history.pop();
    if (!e || over) return;
    clearTimeout(winTimer);
    e.car.gone = false; e.car.flash = 0; hinted = null;
    e.cones.forEach(function (cn) { cn.gone = false; cn.until = 0; });
    moving = moving.filter(function (m) { return m.car !== e.car; });
    $('win').classList.remove('on');
    info();
  };
  $('tow').onclick = function () {
    if (over) return;
    towMode = !towMode;
    $('tow').classList.toggle('sel', towMode);
    info(towMode ? 'Нажмите на любую машину — эвакуатор уберёт её' : '', towMode ? 0 : 1);
  };

  $('siren').onclick = function () {
    if (over) return;
    sirenUntil = performance.now() + 7000;
    $('siren').classList.add('sel');
    sfx.siren();
    info('Сирена: светофоры и пешеходы стоят 7 секунд', 2500);
    setTimeout(function () { if (performance.now() >= sirenUntil - 50) $('siren').classList.remove('sel'); }, 7050);
  };

  // обновление из GitHub (только в Android-приложении)
  if (window.Android) {
    var upd = $('upd'), mode = 'check';
    var banner = $('updBanner');
    var setUpd = function (text, m) { mode = m; upd.style.display = ''; upd.textContent = text; banner.style.display = m === 'new' ? 'block' : 'none'; banner.textContent = text; };
    banner.onclick = function () { $('settings').classList.add('on'); upd.onclick(); };
    setUpd('Проверить обновления', 'check');
    upd.className = '';
    upd.onclick = function () {
      if (mode === 'new') { $('updInfo').textContent = 'Скачивание…'; window.Android.install(); }
      else if (mode === 'check') { $('updInfo').textContent = 'Проверяю…'; window.Android.check(); }
    };
    window.onUpdate = function (r) {
      if (r.state === 'new') { setUpd('Обновить до сборки ' + r.ver, 'new'); upd.className = 'go'; $('updInfo').textContent = 'Доступно обновление: сборка ' + r.ver + ' (у вас ' + r.cur + ')'; }
      else { $('updInfo').textContent = r.text || ''; if (r.state === 'perm') upd.className = 'go'; else if (r.state === 'none' || r.state === 'error') { setUpd('Проверить обновления', 'check'); upd.className = ''; } }
    };
    window.Android.check();
  }

  // кнопка «Назад» на Android: true — обработано игрой
  window.onBack = function () {
    var open = ['settings', 'news'].filter(function (id) { return $(id).classList.contains('on'); });
    if (open.length) { open.forEach(function (id) { $(id).classList.remove('on'); }); return true; }
    if ($('menu').classList.contains('on')) return false;
    show('menu');
    return true;
  };
  window.__game = { load: load, get level() { return level; }, tap: tap };
})();
