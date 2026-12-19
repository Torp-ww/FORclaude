// Правила и генератор уровней. Уровень полностью определяется своим номером.
// Машина едет по своему маршруту (ломаной по клеткам дороги) до края карты.
(function (root) {
  'use strict';
  var TOTAL = 60000;
  var DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0]; // 0 вверх, 1 вправо, 2 вниз, 3 влево

  function rng(seed) { // mulberry32
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function config(n, hardM) {
    var sizes = [[6, 8], [6, 9], [7, 10], [7, 11], [8, 12], [8, 13], [9, 14], [10, 15], [10, 16]];
    var steps = [1, 3, 8, 20, 50, 120, 300, 700, 1500];
    var i = 0;
    while (i + 1 < steps.length && n >= steps[i + 1]) i++;
    var hard = n % 10 === 0 || !!hardM;
    if (!hard && n > 700) i = Math.max(0, i - (n % 3));
    return {
      cols: sizes[i][0], rows: sizes[i][1], hard: hard,
      fill: hard ? 0.94 : Math.min(0.88, 0.66 + n / 1200),
      gap3: n < 5 ? 0.1 : 0.3,
      cones: n < 25 ? 0 : (n % 4 === 1 ? 2 : n % 7 === 3 ? 4 : 0),
      turns: n < 5 ? 0 : n < 15 ? 1 : n < 60 ? 2 : hardM ? 4 : 3,
      turnP: n < 15 ? 0.5 : 0.6,
      amb: n >= 8 && n % 7 === 1 ? (n >= 200 && n % 3 === 0 ? 2 : 1) : 0,
      mixer: n >= 14 && n % 8 === 6 ? (n >= 400 && n % 5 === 1 ? 2 : 1) : 0,
      lights: n >= 10 && n % 4 === 2 ? (n >= 250 && n % 3 === 0 ? 2 : 1) : 0,
      peds: n >= 18 && n % 5 === 3 ? (n >= 300 && n % 3 === 1 ? 2 : 1) : 0
    };
  }

  function cells(c) { // клетки кузова: голова и хвост позади неё
    var out = [];
    for (var i = 0; i < c.len; i++) out.push([c.hx - DX[c.dir] * i, c.hy - DY[c.dir] * i]);
    return out;
  }

  // Машины ставятся по одной так, что у новой выезд свободен относительно уже стоящих.
  // Выпуская их в обратном порядке, уровень всегда можно пройти.
  function generate(n, hardM) {
    var cf = config(n, hardM), cols = cols0(cf), rows = cf.rows, N = cols * rows;
    function cols0(c) { return c.cols; }
    var rand = rng(Math.imul(n, 2654435761) ^ (hardM ? 0x7A3D : 0x5EED)), i;
    var body = new Uint8Array(N), coneAt = new Uint8Array(N), cones = [];
    var owners = [], blocked = [];
    for (i = 0; i < N; i++) owners.push([]);

    // улицы: горизонтальные и вертикальные линии через всю карту, между ними кварталы
    function lines(size) {
      var out = [], p = Math.floor(rand() * 2);
      while (p < size) { out.push(p); p += 2 + (rand() < cf.gap3 ? 1 : 0); }
      return out;
    }
    var hs = lines(rows), vs = lines(cols), road = new Uint8Array(N), roadCells = [], hSet = {}, vSet = {};
    hs.forEach(function (r) { hSet[r] = 1; });
    vs.forEach(function (c) { vSet[c] = 1; });
    for (var yy = 0; yy < rows; yy++) for (var xx = 0; xx < cols; xx++)
      if (hSet[yy] || vSet[xx]) { road[yy * cols + xx] = 1; roadCells.push([xx, yy]); }
    function isRoad(x, y) { return x >= 0 && y >= 0 && x < cols && y < rows && road[y * cols + x] === 1; }

    for (i = 0; i < cf.cones * 3 && cones.length < cf.cones; i++) {
      var rc = roadCells[Math.floor(rand() * roadCells.length)], ck = rc[1] * cols + rc[0];
      if (!coneAt[ck] && rc[0] > 0 && rc[1] > 0 && rc[0] < cols - 1 && rc[1] < rows - 1) { coneAt[ck] = 1; cones.push({ x: rc[0], y: rc[1] }); }
    }

    function sample(type) {
      var len = type === 'mixer' ? 3 : type === 'amb' ? 2 : (rand() < 0.3 ? 3 : 2);
      var dir = Math.floor(rand() * 4), hc = roadCells[Math.floor(rand() * roadCells.length)], hx = hc[0], hy = hc[1];
      var seen = {}, bc = [], k, j;
      for (j = 0; j < len; j++) {
        var x = hx - DX[dir] * j, y = hy - DY[dir] * j;
        if (!isRoad(x, y)) return null;
        k = y * cols + x;
        if (body[k] || coneAt[k]) return null;
        seen[k] = 1; bc.push(k);
      }
      var x2 = hx, y2 = hy, d = dir, turns = 0, path = [], pd = [], coneHits = 0;
      for (;;) {
        var nx = x2 + DX[d], ny = y2 + DY[d];
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) break;
        if (!isRoad(nx, ny)) return null;
        k = ny * cols + nx;
        if (seen[k] || body[k]) return null;
        if (coneAt[k]) { if (type !== 'mixer') return null; coneHits++; }
        seen[k] = 1; path.push([nx, ny]); pd.push(d);
        x2 = nx; y2 = ny;
        if (turns < cf.turns && rand() < cf.turnP) {
          var opts = [(d + 1) % 4, (d + 3) % 4].filter(function (d2) { return isRoad(x2 + DX[d2], y2 + DY[d2]); });
          if (opts.length) { d = opts[Math.floor(rand() * opts.length)]; turns++; }
        }
      }
      return { hx: hx, hy: hy, dir: dir, len: len, bc: bc, path: path, pd: pd, exit: d, turns: turns, coneHits: coneHits, type: type };
    }

    var target = Math.floor((roadCells.length - cones.length) * cf.fill);
    var specials = [], span = Math.max(1, Math.floor(target / 4)); // особые машины ставим в первой половине, чтобы они точно появились
    for (i = 0; i < cf.amb; i++) specials.push({ type: 'amb', at: Math.floor(rand() * Math.min(3, span)) });
    for (i = 0; i < cf.mixer; i++) specials.push({ type: 'mixer', at: Math.floor(rand() * Math.min(3, span)) });

    var cars = [], used = 0, fails = 0;
    while ((used < target || specials.length) && fails < 300) {
      var type = 'car', sp = -1;
      for (i = 0; i < specials.length; i++) if (cars.length >= specials[i].at) { type = specials[i].type; sp = i; break; }
      var best = null, bestScore = -1e9;
      for (var t = 0; t < 40; t++) {
        var cand = sample(type);
        if (!cand) continue;
        var seenO = {}, score = rand() * 1.5 - (cand.len === 3 && type === 'car' ? 0.4 : 0);
        for (var j = 0; j < cand.bc.length; j++) {
          var w = owners[cand.bc[j]];
          for (var q = 0; q < w.length; q++)
            if (!seenO[w[q]]) { seenO[w[q]] = 1; score += blocked[w[q]] ? 0.2 : 2; }
        }
        score += Math.min(cand.path.length, 5) * 0.2 + cand.turns * 0.5 + cand.coneHits * 1.5;
        if (score > bestScore) { bestScore = score; best = cand; }
      }
      if (!best) { fails++; continue; }
      var id = cars.length;
      best.bc.forEach(function (k) { body[k] = 1; owners[k].forEach(function (o) { blocked[o] = true; }); });
      best.path.forEach(function (p) { owners[p[1] * cols + p[0]].push(id); });
      if (sp >= 0) specials.splice(sp, 1);
      used += best.len;
      cars.push({ id: id, hx: best.hx, hy: best.hy, dir: best.dir, len: best.len, type: best.type,
        color: Math.floor(rand() * 8), path: best.path, pd: best.pd, exit: best.exit });
    }

    // светофоры и пешеходные переходы — на клетках дорог, где не стоят машины
    var timed = [], cand2 = [], taken = {};
    cars.forEach(function (c) {
      c.path.forEach(function (p, idx) {
        var k = p[1] * cols + p[0];
        if (!body[k] && !coneAt[k] && !taken[k]) { taken[k] = 1; cand2.push({ x: p[0], y: p[1], d: c.pd[idx], inter: !!(hSet[p[1]] && vSet[p[0]]) }); }
      });
    });
    function pick(kind) {
      var pool = cand2.filter(function (c) { return kind === 'light' ? c.inter : !c.inter; });
      if (!pool.length) pool = cand2;
      if (!pool.length) return;
      var c = pool[Math.floor(rand() * pool.length)];
      cand2.splice(cand2.indexOf(c), 1);
      timed.push(kind === 'light'
        ? { kind: 'light', x: c.x, y: c.y, period: 6, red: 2.6, ph: rand() * 6 }
        : { kind: 'ped', x: c.x, y: c.y, period: 4.8, walk: 2.4, ph: rand() * 4.8, axis: c.d % 2 === 0 ? 'h' : 'v' });
    }
    for (i = 0; i < cf.lights; i++) pick('light');
    for (i = 0; i < cf.peds; i++) pick('ped');

    return { n: n, hardMode: !!hardM, cols: cols, rows: rows, hard: cf.hard, cones: cones, cars: cars, timed: timed, hs: hs, vs: vs };
  }

  function isBlocked(t, now) { // занят ли переход/красный ли свет в момент now (мс)
    var m = (now / 1000 + t.ph) % t.period;
    return t.kind === 'light' ? m >= t.period - t.red : m < t.walk;
  }

  // Что мешает машине выехать. null — путь свободен.
  // free — сколько клеток она проедет до препятствия; kind: car | cone | light | ped
  function blocker(lv, c, now, useTimed) {
    var occ = {}, cone = {}, tm = {}, cols = lv.cols, i;
    lv.cars.forEach(function (o) {
      if (o !== c && !o.gone) cells(o).forEach(function (p) { occ[p[1] * cols + p[0]] = o; });
    });
    lv.cones.forEach(function (cn) { if (!cn.gone) cone[cn.y * cols + cn.x] = cn; });
    if (useTimed) lv.timed.forEach(function (t) { tm[t.y * cols + t.x] = t; });
    for (i = 0; i < c.path.length; i++) {
      var k = c.path[i][1] * cols + c.path[i][0];
      if (occ[k]) return { free: i, kind: 'car', hit: occ[k] };
      if (cone[k] && c.type !== 'mixer') return { free: i, kind: 'cone', hit: cone[k] };
      var t = tm[k];
      if (t && c.type !== 'amb' && isBlocked(t, now)) return { free: i, kind: t.kind, hit: t };
    }
    return null;
  }

  // бетономешалка сносит конусы на своём пути
  function removeCones(lv, c) {
    var out = [];
    lv.cones.forEach(function (cn) {
      if (!cn.gone && c.path.some(function (p) { return p[0] === cn.x && p[1] === cn.y; })) { cn.gone = true; out.push(cn); }
    });
    return out;
  }

  // подсказка: свободная машина, которая мешает наибольшему числу других
  function hint(lv, now) {
    var best = null, bestScore = -1;
    [true, false].forEach(function (timedOn) {
      if (best) return;
      lv.cars.forEach(function (c) {
        if (c.gone || blocker(lv, c, now, timedOn)) return;
        var mine = {};
        cells(c).forEach(function (p) { mine[p[0] + ',' + p[1]] = 1; });
        var score = 0;
        lv.cars.forEach(function (o) {
          if (o !== c && !o.gone && o.path.some(function (p) { return mine[p[0] + ',' + p[1]]; })) score++;
        });
        if (score > bestScore) { bestScore = score; best = c; }
      });
    });
    return best;
  }

  var api = { TOTAL: TOTAL, generate: generate, cells: cells, blocker: blocker, removeCones: removeCones,
    hint: hint, isBlocked: isBlocked, DX: DX, DY: DY };
  if (typeof module !== 'undefined') module.exports = api; else root.Levels = api;
})(this);
