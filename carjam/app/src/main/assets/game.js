(function () {
  'use strict';
  var L = window.Levels, $ = function (id) { return document.getElementById(id); };
  var canvas = $('field'), ctx = canvas.getContext('2d');
  var M = 0.55; // поля вокруг карты, в клетках
  var HEARTS = 3;

  var save = { level: 1, done: {}, skin: 0, sound: true, vibro: true, seen: {} };
  try { Object.assign(save, JSON.parse(localStorage.getItem('razezd') || '{}')); } catch (e) {}
  if (!save.seen) save.seen = {};
  function store() { try { localStorage.setItem('razezd', JSON.stringify(save)); } catch (e) {} }

  var SKINS = [
    { name: 'Городские', colors: ['#e5484d', '#3b82f6', '#f5b700', '#22a06b', '#8b5cf6', '#f97316', '#e8ecf4', '#ec4899'] },
    { name: 'Такси', colors: ['#ffc400', '#ffd54a', '#f2b200', '#ffcc22', '#e9a800', '#ffdd66', '#fbbf24', '#f6c500'], deco: 'taxi' },
    { name: 'Патруль', colors: ['#eef2f8', '#dfe6f0', '#2b3a67', '#eef2f8', '#34467a', '#d8dfea', '#eef2f8', '#2b3a67'], deco: 'police' },
    { name: 'Гонки', colors: ['#d90429', '#0077ff', '#111827', '#00b894', '#ff6b00', '#7209b7', '#f8f9fa', '#ffbe0b'], deco: 'stripes' },
    { name: 'Ретро', colors: ['#c8553d', '#588b8b', '#e0a458', '#6a8d73', '#8d6a9f', '#b5838d', '#d9cdb4', '#4a6fa5'] },
    { name: 'Конфеты', colors: ['#ff8fab', '#8ecae6', '#ffd6a5', '#b9fbc0', '#cdb4db', '#ffadad', '#fdffb6', '#a0c4ff'] }
  ];
  var TIPS = {
    amb: 'Скорая с мигалкой проезжает на красный и сквозь пешеходов',
    mixer: 'Бетономешалка сносит конусы на своём пути',
    light: 'Светофор: на красный ехать нельзя — потеряете сердце',
    turn: 'Стрелка на крыше — маршрут: где она изогнута, там машина повернёт',
    ped: 'Пешеходы переходят дорогу: пока они идут, проезда нет'
  };

  // ---------- звук и вибрация ----------
  var audio;
  function beep(freq, dur, type, to, vol) {
    if (!save.sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
      var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
      g.gain.setValueAtTime(vol || 0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(audio.destination); o.start(); o.stop(t + dur);
    } catch (e) {}
  }
  function buzz(ms) { if (save.vibro && navigator.vibrate) navigator.vibrate(ms); }

  // ---------- состояние ----------
  var level, history, moving, hearts, over, hinted, towMode, scale = 1, ox = 0, oy = 0, winTimer, infoTimer;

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

  function load(n) {
    n = Math.max(1, Math.min(L.TOTAL, Math.floor(n) || 1));
    clearTimeout(winTimer);
    level = L.generate(n);
    prepare(level);
    history = []; moving = []; hearts = HEARTS; over = false; hinted = null; towMode = false;
    save.level = n; store();
    $('win').classList.remove('on');
    $('tow').classList.remove('sel');
    $('title').textContent = 'Уровень ' + n;
    $('prev').disabled = n === 1;
    $('next').disabled = n === L.TOTAL;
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
    var base = (level.hard ? 'Сложный уровень · ' : '') + 'Машин осталось: ' + left();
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
    });
    history.push({ car: c, cones: removed });
    hinted = null;
    moving.push({ car: c, start: start, tow: byTow });
    if (byTow) beep(500, 0.25, 'triangle', 900);
    else if (c.type === 'amb') { beep(660, 0.18, 'square', 660, 0.07); setTimeout(function () { beep(880, 0.2, 'square', 880, 0.07); }, 200); setTimeout(function () { beep(660, 0.18, 'square', 660, 0.07); }, 420); }
    else if (c.type === 'mixer') beep(90, 0.5, 'sawtooth', 130, 0.1);
    else beep(220, 0.25, 'triangle', 520);
    buzz(12);
    info();
    if (!left()) {
      var n = level.n, h = hearts;
      winTimer = setTimeout(function () {
        save.done[n] = Math.max(h, save.done[n] || 0); store();
        endDialog(true, h);
      }, 1000);
    }
  }

  function endDialog(win, h) {
    var n = level.n;
    $('winTitle').textContent = win ? 'Уровень ' + n + ' пройден!' : 'Сердца закончились';
    $('stars').textContent = win ? '★★★'.slice(0, h) + '☆☆☆'.slice(0, 3 - h) : '♡♡♡';
    $('winText').textContent = win ? (h === 3 ? 'Идеально, ни одной ошибки' : 'Сердец осталось: ' + h) : 'Попробуйте ещё раз — бесплатно и без ограничений';
    $('winNext').style.display = win && n < L.TOTAL ? '' : 'none';
    $('win').classList.add('on');
    if (win) beep(520, 0.4, 'sine', 1040); else beep(300, 0.5, 'sawtooth', 100);
  }

  var CRASH = { car: 'Впереди другая машина', cone: 'Конус на пути', light: 'Красный свет!', ped: 'Пешеход на переходе!' };
  function tap(c) {
    if (over) return;
    if (towMode) { towMode = false; $('tow').classList.remove('sel'); return drive(c, true); }
    var now = performance.now(), b = L.blocker(level, c, now, true);
    if (!b) return drive(c, false);
    hearts--; hinted = null;
    c.bump = { start: now, dist: b.free + 0.15 };
    if (b.hit) b.hit.flash = now + b.free * 90;
    drawHearts(true);
    info(CRASH[b.kind], 1800);
    beep(b.kind === 'light' ? 330 : 130, 0.2, 'square', 70);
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

  // машина носом вверх, центр в (0,0), единица — клетка
  function drawCar(g, len, color, deco, withArrow, now) {
    var w = 0.78, h = len - 0.16, x = -w / 2, y = -h / 2;
    wheels(g, x, w, y, h);
    rr(g, x, y, w, h, 0.22, color);
    lamps(g, x, w, y, h);
    var wy = y + (len === 3 ? 0.34 : 0.42);
    rr(g, x + 0.09, wy, w - 0.18, 0.3, 0.09, '#243049');
    rr(g, x + 0.11, y + h - 0.4, w - 0.22, 0.2, 0.07, '#243049');
    var ry = wy + 0.34, rh = y + h - 0.44 - ry;
    rr(g, x + 0.08, ry, w - 0.16, rh, 0.1, 'rgba(255,255,255,.22)');
    if (deco === 'stripes') { g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(-0.12, ry, 0.07, rh); g.fillRect(0.05, ry, 0.07, rh); }
    if (deco === 'taxi') for (var i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#111' : '#fff'; g.fillRect(x + 0.09 + i * 0.1, ry, 0.1, 0.09); }
    if (deco === 'police') { g.fillStyle = '#e5484d'; g.fillRect(-0.25, ry, 0.25, 0.1); g.fillStyle = '#3b82f6'; g.fillRect(0, ry, 0.25, 0.1); }
    if (deco === 'amb') {
      rr(g, x, y + h * 0.55, w, 0.14, 0.02, '#e5484d');           // полоса по борту
      var f = Math.floor(now / 250) % 2;
      rr(g, x + 0.08, ry - 0.02, 0.3, 0.12, 0.04, f ? '#e5484d' : '#3b82f6'); // мигалки
      rr(g, 0.02 + x + w / 2 - 0.02, ry - 0.02, 0.3, 0.12, 0.04, f ? '#3b82f6' : '#e5484d');
      var gl = f ? 'rgba(229,72,77,.35)' : 'rgba(59,130,246,.35)';
      dot(g, x + 0.2, ry + 0.04, 0.3, f ? 'rgba(229,72,77,.25)' : 'rgba(59,130,246,.0)');
      dot(g, x + w - 0.2, ry + 0.04, 0.3, f ? 'rgba(59,130,246,.0)' : 'rgba(229,72,77,.25)');
      void gl;
      g.fillStyle = '#e5484d'; g.fillRect(-0.05, y + h - 0.37, 0.1, 0.28); g.fillRect(-0.14, y + h - 0.28, 0.28, 0.1); // крест
    }
    if (withArrow) arrow(g, ry + rh / 2 + 0.02, withArrow);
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

  function drawVeh(g, c, color, deco, withArrow, now) {
    if (c.type === 'mixer') drawMixer(g, withArrow, now);
    else if (c.type === 'amb') drawCar(g, c.len, '#f5f7fb', 'amb', withArrow, now);
    else drawCar(g, c.len, color, deco, withArrow, now);
  }

  function place(p, c, now) {
    var skin = SKINS[save.skin] || SKINS[0];
    ctx.save();
    ctx.translate(p[0] + 0.07, p[1] + 0.1); ctx.rotate(p[2]);
    rr(ctx, -0.4, -c.len / 2 + 0.08, 0.8, c.len - 0.16, 0.22, 'rgba(0,0,0,.3)');
    ctx.restore();
    ctx.save();
    ctx.translate(p[0], p[1]); ctx.rotate(p[2]);
    drawVeh(ctx, c, skin.colors[c.color], skin.deco, c.turns, now);
    if (c === hinted && now % 600 < 360) { ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 0.12; ctx.strokeRect(-0.46, -c.len / 2, 0.92, c.len); }
    if (c.flash && now > c.flash && now < c.flash + 350) rr(ctx, -0.39, -c.len / 2 + 0.08, 0.78, c.len - 0.16, 0.22, 'rgba(255,40,40,.55)');
    ctx.restore();
  }

  function drawTree(x, y, v) {
    dot(ctx, x + 0.56, y + 0.62, 0.3, 'rgba(0,0,0,.18)');
    dot(ctx, x + 0.5, y + 0.52, 0.3, '#2f7d3a'); dot(ctx, x + 0.4 + v * 0.1, y + 0.42, 0.18, '#3e9a4a'); dot(ctx, x + 0.6, y + 0.6, 0.13, '#276b32');
  }
  function drawHouse(x, y, v) {
    var roofs = ['#c8553d', '#4a6fa5', '#8d6a9f', '#e0a458'];
    rr(ctx, x + 0.14 + 0.05, y + 0.2, 0.74, 0.7, 0.08, 'rgba(0,0,0,.18)');
    rr(ctx, x + 0.12, y + 0.14, 0.74, 0.7, 0.08, '#e8e1d0');
    rr(ctx, x + 0.08, y + 0.1, 0.82, 0.42, 0.08, roofs[Math.floor(v * 4)]);
    rr(ctx, x + 0.42, y + 0.56, 0.16, 0.24, 0.04, '#6b5b45');
  }

  function drawTimed(t, now) {
    var cx = t.x + 0.5, cy = t.y + 0.5, blocked = L.isBlocked(t, now);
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

  function draw(now) {
    requestAnimationFrame(draw);
    if (!level || !$('game').classList.contains('on')) return;
    var dpr = window.devicePixelRatio || 1, W = level.cols, H = level.rows;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
    // панель-карта: машины уезжают за её край
    ctx.save();
    ctx.beginPath(); ctx.roundRect(-M, -M, W + M * 2, H + M * 2, 0.5); ctx.clip();
    ctx.fillStyle = '#5c9e52'; ctx.fillRect(-M, -M, W + M * 2, H + M * 2);
    // улицы идут сквозь всю карту и дальше, за край
    ctx.fillStyle = '#4a4f5d';
    level.hs.forEach(function (r) { ctx.fillRect(-M, r, W + M * 2, 1); });
    level.vs.forEach(function (c) { ctx.fillRect(c, -M, 1, H + M * 2); });
    // бордюры вдоль кварталов
    level.blocks.forEach(function (bk) {
      rr(ctx, bk.x + 0.03, bk.y + 0.03, bk.w - 0.06, bk.h - 0.06, 0.26, '#c9cdd8');
      rr(ctx, bk.x + 0.13, bk.y + 0.13, bk.w - 0.26, bk.h - 0.26, 0.2, '#6bb15d');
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
    ctx.setLineDash([0.3, 0.22]); ctx.strokeStyle = '#f1e394'; ctx.lineWidth = 0.055;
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
      var cx = cn.x + 0.5, cy = cn.y + 0.5;
      rr(ctx, cx - 0.32, cy - 0.32, 0.64, 0.64, 0.1, '#e8590c');
      dot(ctx, cx, cy, 0.24, '#fff'); dot(ctx, cx, cy, 0.16, '#ff7a1a'); dot(ctx, cx, cy, 0.07, '#fff');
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
      return true;
    });
    ctx.restore();
    rr(ctx, -M, -M, 0, 0, 0, 'transparent');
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
    if (id !== 'game') { $('win').classList.remove('on'); clearTimeout(winTimer); }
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
      cv.width = 240; cv.height = 200; cv.style.width = '120px';
      [0, 1].forEach(function (k) {
        g.save(); g.translate(70 + k * 100, 100); g.scale(90, 90); drawCar(g, 2, s.colors[k], s.deco, true, 0); g.restore();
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
    $('vibro').textContent = 'Вибрация: ' + (save.vibro ? 'вкл' : 'выкл');
  }
  toggles();

  $('play').onclick = function () { load(save.level); };
  $('toLevels').onclick = function () { levelsScreen(save.level); };
  $('title').onclick = function () { levelsScreen(level.n); };
  $('winLevels').onclick = function () { levelsScreen(level.n); };
  $('toGarage').onclick = garage;
  $('sound').onclick = function () { save.sound = !save.sound; store(); toggles(); };
  $('vibro').onclick = function () { save.vibro = !save.vibro; store(); toggles(); };
  $('home').onclick = function () { show('menu'); };
  document.querySelectorAll('[data-back]').forEach(function (b) { b.onclick = function () { show('menu'); }; });
  document.querySelectorAll('[data-page]').forEach(function (b) { b.onclick = function () { levelsScreen(page + Number(b.dataset.page)); }; });
  $('jump').onclick = function () { var n = parseInt($('num').value, 10); if (n) { $('num').blur(); load(n); } };
  $('num').onkeydown = function (e) { if (e.key === 'Enter') $('jump').onclick(); };
  $('restart').onclick = $('winAgain').onclick = function () { load(level.n); };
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

  // обновление из GitHub (только в Android-приложении)
  if (window.Android) {
    var upd = $('upd'), mode = 'check';
    var setUpd = function (text, m) { mode = m; upd.style.display = ''; upd.textContent = text; };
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
    if ($('menu').classList.contains('on')) return false;
    show('menu');
    return true;
  };
  window.__game = { load: load, get level() { return level; }, tap: tap };
})();
