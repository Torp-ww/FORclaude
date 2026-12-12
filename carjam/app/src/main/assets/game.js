(function () {
  'use strict';
  var L = window.Levels, $ = function (id) { return document.getElementById(id); };
  var canvas = $('field'), ctx = canvas.getContext('2d');
  var ROAD = 1.5; // ширина дороги вокруг парковки, в клетках

  var save = { level: 1, done: {}, skin: 0, sound: true, vibro: true };
  try { Object.assign(save, JSON.parse(localStorage.getItem('razezd') || '{}')); } catch (e) {}
  function store() { try { localStorage.setItem('razezd', JSON.stringify(save)); } catch (e) {} }

  var SKINS = [
    { name: 'Городские', colors: ['#e5484d', '#3b82f6', '#f5b700', '#22a06b', '#8b5cf6', '#f97316', '#e8ecf4', '#ec4899'] },
    { name: 'Такси', colors: ['#ffc400', '#ffd54a', '#f2b200', '#ffcc22', '#e9a800', '#ffdd66', '#fbbf24', '#f6c500'], deco: 'taxi' },
    { name: 'Патруль', colors: ['#eef2f8', '#dfe6f0', '#2b3a67', '#eef2f8', '#34467a', '#d8dfea', '#eef2f8', '#2b3a67'], deco: 'police' },
    { name: 'Гонки', colors: ['#d90429', '#0077ff', '#111827', '#00b894', '#ff6b00', '#7209b7', '#f8f9fa', '#ffbe0b'], deco: 'stripes' },
    { name: 'Ретро', colors: ['#c8553d', '#588b8b', '#e0a458', '#6a8d73', '#8d6a9f', '#b5838d', '#d9cdb4', '#4a6fa5'] },
    { name: 'Конфеты', colors: ['#ff8fab', '#8ecae6', '#ffd6a5', '#b9fbc0', '#cdb4db', '#ffadad', '#fdffb6', '#a0c4ff'] }
  ];

  // ---------- звук и вибрация ----------
  var audio;
  function beep(freq, dur, type, to) {
    if (!save.sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
      var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(audio.destination); o.start(); o.stop(t + dur);
    } catch (e) {}
  }
  function buzz(ms) { if (save.vibro && navigator.vibrate) navigator.vibrate(ms); }

  // ---------- состояние уровня ----------
  var level, history, moving, bumps, hinted, towMode, scale = 1, ox = 0, oy = 0, winTimer;

  function load(n) {
    n = Math.max(1, Math.min(L.TOTAL, Math.floor(n) || 1));
    clearTimeout(winTimer);
    level = L.generate(n);
    history = []; moving = []; bumps = 0; hinted = null; towMode = false;
    save.level = n; store();
    $('win').classList.remove('on');
    $('tow').classList.remove('sel');
    $('title').textContent = 'Уровень ' + n;
    $('prev').disabled = n === 1;
    $('next').disabled = n === L.TOTAL;
    info();
    show('game');
    resize();
  }

  function left() { return level.cars.filter(function (c) { return !c.gone; }).length; }
  function info(text) {
    $('info').textContent = text || (level.n === 1 && !history.length ? 'Нажмите на машину — она поедет по стрелке' :
      (level.hard ? 'Сложный уровень · ' : '') + 'Машин на парковке: ' + left());
    $('undo').disabled = !history.length;
  }

  function center(c) {
    var h = c.dir === 1 || c.dir === 3;
    return [c.x + (h ? c.len : 1) / 2, c.y + (h ? 1 : c.len) / 2];
  }

  // маршрут выезда: прямо до дороги, затем по часовой стрелке к выезду в правом верхнем углу
  function route(c) {
    var p = center(c), d = [L.DX[c.dir], L.DY[c.dir]], W = level.cols, H = level.rows, m = ROAD / 2;
    var corners = [[-m, -m], [W + m, -m], [W + m, H + m], [-m, H + m]]; // по часовой
    var pts = [[p[0] - d[0] * 2, p[1] - d[1] * 2], p];
    var edge = c.dir === 0 ? [p[0], -m] : c.dir === 1 ? [W + m, p[1]] : c.dir === 2 ? [p[0], H + m] : [-m, p[1]];
    pts.push(edge);
    var next = [1, 2, 3, 0][c.dir]; // следующий угол по ходу
    for (var i = next; i !== 1; i = (i + 1) % 4) pts.push(corners[i]);
    pts.push(corners[1], [W + m, -9]);
    return pts;
  }

  function along(pts, s) {
    for (var i = 1; i < pts.length; i++) {
      var dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], l = Math.hypot(dx, dy);
      if (s <= l || i === pts.length - 1) {
        var k = l ? s / l : 0;
        return [pts[i - 1][0] + dx * k, pts[i - 1][1] + dy * k];
      }
      s -= l;
    }
  }

  function drive(c, byTow) {
    c.gone = true;
    history.push(c);
    hinted = null;
    var pts = route(c), total = 0;
    for (var i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    moving.push({ car: c, pts: pts, total: total, start: performance.now(), tow: byTow });
    beep(byTow ? 500 : 220, 0.25, 'triangle', byTow ? 900 : 520);
    buzz(12);
    info();
    if (!left()) {
      var n = level.n;
      winTimer = setTimeout(function () {
        var stars = bumps === 0 ? 3 : bumps <= 2 ? 2 : 1;
        save.done[n] = Math.max(stars, save.done[n] || 0); store();
        $('winTitle').textContent = 'Уровень ' + n + ' пройден!';
        $('stars').textContent = '★★★'.slice(0, stars) + '☆☆☆'.slice(0, 3 - stars);
        $('winText').textContent = bumps ? 'Столкновений: ' + bumps : 'Чисто, без единого столкновения';
        $('winNext').style.display = n === L.TOTAL ? 'none' : '';
        $('win').classList.add('on');
        beep(520, 0.4, 'sine', 1040);
      }, 900);
    }
  }

  function tap(c) {
    if (towMode) {
      towMode = false; $('tow').classList.remove('sel');
      drive(c, true);
      return;
    }
    var b = L.blockedAt(c, level.cars, level.cones, level.cols, level.rows);
    if (!b) return drive(c, false);
    bumps++;
    c.bump = { start: performance.now(), dist: b.free + 0.12 };
    if (b.hit && b.hit !== true) b.hit.flash = performance.now() + b.free * 60;
    beep(130, 0.18, 'square', 70);
    buzz(40);
  }

  // ---------- рисование ----------
  function resize() {
    var r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (!r.width || !level) return;
    canvas.width = r.width * dpr; canvas.height = r.height * dpr;
    var W = level.cols + ROAD * 2, H = level.rows + ROAD * 2;
    scale = Math.min(r.width / W, r.height / H);
    ox = (r.width - W * scale) / 2 + ROAD * scale;
    oy = (r.height - H * scale) / 2 + ROAD * scale;
  }
  window.addEventListener('resize', resize);

  function rr(g, x, y, w, h, r, fill) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
    g.fillStyle = fill; g.fill();
  }

  // машина носом вверх, центр в (0,0), единица — клетка
  function drawCar(g, len, color, deco, arrow) {
    var w = 0.78, h = len - 0.16, x = -w / 2, y = -h / 2;
    rr(g, x - 0.06, y + 0.16, 0.14, 0.36, 0.05, '#151822');
    rr(g, x + w - 0.08, y + 0.16, 0.14, 0.36, 0.05, '#151822');
    rr(g, x - 0.06, y + h - 0.52, 0.14, 0.36, 0.05, '#151822');
    rr(g, x + w - 0.08, y + h - 0.52, 0.14, 0.36, 0.05, '#151822');
    rr(g, x, y, w, h, 0.22, color);
    rr(g, x + 0.08, y + 0.03, 0.16, 0.09, 0.04, '#fff6c2');
    rr(g, x + w - 0.24, y + 0.03, 0.16, 0.09, 0.04, '#fff6c2');
    rr(g, x + 0.08, y + h - 0.1, 0.16, 0.07, 0.03, '#ff4d4d');
    rr(g, x + w - 0.24, y + h - 0.1, 0.16, 0.07, 0.03, '#ff4d4d');
    var wy = y + (len === 3 ? 0.34 : 0.42);
    rr(g, x + 0.09, wy, w - 0.18, 0.3, 0.09, '#243049'); // лобовое стекло
    rr(g, x + 0.11, y + h - 0.4, w - 0.22, 0.2, 0.07, '#243049');
    var ry = wy + 0.34, rh = y + h - 0.44 - ry;
    rr(g, x + 0.08, ry, w - 0.16, rh, 0.1, 'rgba(255,255,255,.22)');
    if (deco === 'stripes') { g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(-0.12, ry, 0.07, rh); g.fillRect(0.05, ry, 0.07, rh); }
    if (deco === 'taxi') for (var i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#111' : '#fff'; g.fillRect(x + 0.09 + i * 0.1, ry, 0.1, 0.09); }
    if (deco === 'police') { g.fillStyle = '#e5484d'; g.fillRect(-0.25, ry, 0.25, 0.1); g.fillStyle = '#3b82f6'; g.fillRect(0, ry, 0.25, 0.1); }
    if (arrow) {
      var cy = ry + rh / 2 + 0.02;
      g.beginPath();
      g.moveTo(0, cy - 0.24); g.lineTo(0.22, cy); g.lineTo(0.08, cy); g.lineTo(0.08, cy + 0.22);
      g.lineTo(-0.08, cy + 0.22); g.lineTo(-0.08, cy); g.lineTo(-0.22, cy); g.closePath();
      g.fillStyle = '#fff'; g.strokeStyle = '#1c2338'; g.lineWidth = 0.05; g.stroke(); g.fill();
    }
  }

  function place(px, py, angle, c, now) {
    var skin = SKINS[save.skin] || SKINS[0];
    ctx.save();
    ctx.translate(px + 0.07, py + 0.1); ctx.rotate(angle);
    rr(ctx, -0.4, -c.len / 2 + 0.08, 0.8, c.len - 0.16, 0.22, 'rgba(0,0,0,.28)');
    ctx.restore();
    ctx.save();
    ctx.translate(px, py); ctx.rotate(angle);
    drawCar(ctx, c.len, skin.colors[c.color], skin.deco, true);
    if (c === hinted && now % 600 < 360) { ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 0.12; ctx.strokeRect(-0.46, -c.len / 2, 0.92, c.len); }
    if (c.flash && now > c.flash && now < c.flash + 350) rr(ctx, -0.39, -c.len / 2 + 0.08, 0.78, c.len - 0.16, 0.22, 'rgba(255,40,40,.55)');
    ctx.restore();
  }

  function draw(now) {
    requestAnimationFrame(draw);
    if (!level || !$('game').classList.contains('on')) return;
    var dpr = window.devicePixelRatio || 1, W = level.cols, H = level.rows;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
    rr(ctx, -ROAD, -ROAD, W + ROAD * 2, H + ROAD * 2, 0.8, '#555c6e');
    ctx.fillStyle = '#555c6e'; ctx.fillRect(W, -9, ROAD, 9); // выезд
    ctx.setLineDash([0.4, 0.35]); ctx.strokeStyle = '#f4e9a6'; ctx.lineWidth = 0.07;
    ctx.strokeRect(-ROAD / 2, -ROAD / 2, W + ROAD, H + ROAD);
    ctx.setLineDash([]);
    rr(ctx, -0.12, -0.12, W + 0.24, H + 0.24, 0.2, '#cfd5e2');
    rr(ctx, 0, 0, W, H, 0.12, '#8b93a7');
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 0.03; ctx.beginPath();
    for (var x = 1; x < W; x++) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (var y = 1; y < H; y++) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
    level.cones.forEach(function (p) {
      var cx = p[0] + 0.5, cy = p[1] + 0.5;
      rr(ctx, cx - 0.36, cy - 0.36, 0.72, 0.72, 0.1, '#e8590c');
      [[0.27, '#fff'], [0.18, '#ff7a1a'], [0.08, '#fff']].forEach(function (r) {
        ctx.beginPath(); ctx.arc(cx, cy, r[0], 0, 7); ctx.fillStyle = r[1]; ctx.fill();
      });
    });
    level.cars.forEach(function (c) {
      if (c.gone) return;
      var p = center(c), off = 0;
      if (c.bump) {
        var t = (now - c.bump.start) / (140 + c.bump.dist * 110);
        if (t >= 1) c.bump = null; else off = Math.sin(Math.max(0, t) * Math.PI) * c.bump.dist;
      }
      place(p[0] + L.DX[c.dir] * off, p[1] + L.DY[c.dir] * off, c.dir * Math.PI / 2, c, now);
    });
    moving = moving.filter(function (m) {
      var t = Math.max(0, now - m.start) / 1000, c = m.car;
      if (m.tow) {
        if (t > 0.5) return false;
        var q = center(c);
        ctx.save(); ctx.globalAlpha = 1 - t * 2; ctx.translate(q[0], q[1] - t * 3); ctx.scale(1 + t, 1 + t);
        ctx.rotate(c.dir * Math.PI / 2); drawCar(ctx, c.len, (SKINS[save.skin] || SKINS[0]).colors[c.color], null, false);
        ctx.restore();
        return true;
      }
      var s = 2 + t * 7 + t * t * 8;
      if (s > m.total) return false;
      var a = along(m.pts, s + 0.45), b = along(m.pts, s - 0.45);
      place((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(a[0] - b[0], b[1] - a[1]), c, now);
      return true;
    });
  }
  requestAnimationFrame(draw);

  canvas.addEventListener('pointerdown', function (e) {
    if (!level) return;
    var r = canvas.getBoundingClientRect();
    var x = Math.floor((e.clientX - r.left - ox) / scale), y = Math.floor((e.clientY - r.top - oy) / scale);
    var car = level.cars.find(function (c) {
      return !c.gone && !c.bump && L.cells(c).some(function (p) { return p[0] === x && p[1] === y; });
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
        g.save(); g.translate(70 + k * 100, 100); g.scale(90, 90); drawCar(g, 2, s.colors[k], s.deco, true); g.restore();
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
    hinted = L.hint(level);
    if (hinted) info('Эта машина может выехать');
  };
  $('undo').onclick = function () {
    var c = history.pop();
    if (!c) return;
    clearTimeout(winTimer);
    c.gone = false; c.flash = 0; hinted = null;
    moving = moving.filter(function (m) { return m.car !== c; });
    $('win').classList.remove('on');
    info();
  };
  $('tow').onclick = function () {
    towMode = !towMode;
    $('tow').classList.toggle('sel', towMode);
    info(towMode ? 'Нажмите на любую машину — эвакуатор уберёт её' : '');
  };

  // кнопка «Назад» на Android: true — обработано игрой
  window.onBack = function () {
    if ($('menu').classList.contains('on')) return false;
    show('menu');
    return true;
  };
})();
