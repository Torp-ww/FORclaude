// Правила и генератор уровней. Уровень полностью определяется своим номером.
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

  function config(n) {
    var sizes = [[4, 5], [5, 6], [5, 7], [6, 8], [6, 9], [7, 9], [7, 10], [8, 11]];
    var steps = [1, 3, 8, 20, 50, 120, 300, 700];
    var i = 0;
    while (i + 1 < steps.length && n >= steps[i + 1]) i++;
    var hard = n % 10 === 0;
    if (!hard && n > 700) i -= n % 3; // чередуем размеры, чтобы не было однообразия
    return {
      cols: sizes[i][0], rows: sizes[i][1], hard: hard,
      fill: hard ? 0.9 : Math.min(0.8, 0.5 + n / 1500),
      cones: n < 25 ? 0 : (n % 4 === 1 ? 2 : n % 7 === 3 ? 4 : 0)
    };
  }

  function cells(c) {
    var out = [], h = c.dir === 1 || c.dir === 3;
    for (var i = 0; i < c.len; i++) out.push([c.x + (h ? i : 0), c.y + (h ? 0 : i)]);
    return out;
  }

  // клетки перед машиной до края парковки
  function path(c, cols, rows) {
    var h = c.dir === 1 || c.dir === 3;
    var x = c.dir === 1 ? c.x + c.len - 1 : c.x;
    var y = c.dir === 2 ? c.y + c.len - 1 : c.y;
    var out = [];
    for (;;) {
      x += DX[c.dir]; y += DY[c.dir];
      if (x < 0 || y < 0 || x >= cols || y >= rows) return out;
      out.push([x, y]);
    }
  }

  // сколько свободных клеток до первого препятствия (-1, если выезд свободен)
  function blockedAt(c, cars, cones, cols, rows) {
    var occ = {};
    cones.forEach(function (p) { occ[p[0] + ',' + p[1]] = true; });
    cars.forEach(function (o) {
      if (o !== c && !o.gone) cells(o).forEach(function (p) { occ[p[0] + ',' + p[1]] = o; });
    });
    var pt = path(c, cols, rows);
    for (var i = 0; i < pt.length; i++) {
      var hit = occ[pt[i][0] + ',' + pt[i][1]];
      if (hit) return { free: i, hit: hit };
    }
    return null;
  }

  // Машины ставятся по одной так, что у новой выезд свободен относительно уже стоящих.
  // Значит, выпуская их в обратном порядке, уровень всегда можно пройти.
  function generate(n) {
    var cf = config(n), cols = cf.cols, rows = cf.rows;
    var rand = rng(Math.imul(n, 2654435761) ^ 0x5EED);
    var occ = new Array(cols * rows).fill(0), cones = [], cars = [], i;

    for (i = 0; i < cf.cones; i++) {
      var cx = 1 + Math.floor(rand() * (cols - 2)), cy = 1 + Math.floor(rand() * (rows - 2));
      if (!occ[cy * cols + cx]) { occ[cy * cols + cx] = 1; cones.push([cx, cy]); }
    }

    var all = [];
    for (var len = 2; len <= 3; len++)
      for (var dir = 0; dir < 4; dir++)
        for (var y = 0; y < rows; y++)
          for (var x = 0; x < cols; x++) {
            var h = dir === 1 || dir === 3;
            if (x + (h ? len : 1) > cols || y + (h ? 1 : len) > rows) continue;
            var c = { x: x, y: y, len: len, dir: dir };
            c.c = cells(c).map(function (p) { return p[1] * cols + p[0]; });
            c.p = path(c, cols, rows).map(function (p) { return p[1] * cols + p[0]; });
            all.push(c);
          }

    var target = Math.floor((cols * rows - cones.length) * cf.fill), used = 0;
    var watch = new Array(cols * rows); // чьи пути проходят через клетку
    for (i = 0; i < watch.length; i++) watch[i] = [];
    var blocked = [];
    var free = function (k) { return !occ[k]; };

    while (used < target) {
      all = all.filter(function (c) { return c.c.every(free) && c.p.every(free); });
      if (!all.length) break;
      var best = null, bestScore = -1e9;
      for (var t = 0; t < 40; t++) {
        var cand = all[Math.floor(rand() * all.length)];
        var seen = {}, score = rand() * 1.5 - (cand.len === 3 ? 0.4 : 0);
        for (var j = 0; j < cand.c.length; j++) {
          var w = watch[cand.c[j]];
          for (var k = 0; k < w.length; k++)
            if (!seen[w[k]]) { seen[w[k]] = 1; score += blocked[w[k]] ? 0.2 : 2; }
        }
        score += Math.min(cand.p.length, 4) * 0.25; // выгодны машины с длинным выездом
        if (score > bestScore) { bestScore = score; best = cand; }
      }
      var id = cars.length;
      best.c.forEach(function (k) { occ[k] = 1; watch[k].forEach(function (o) { blocked[o] = true; }); });
      best.p.forEach(function (k) { watch[k].push(id); });
      used += best.len;
      cars.push({ x: best.x, y: best.y, len: best.len, dir: best.dir, color: Math.floor(rand() * 8) });
    }
    cars.forEach(function (c, i) { c.id = i; });
    return { n: n, cols: cols, rows: rows, hard: cf.hard, cones: cones, cars: cars };
  }

  // подсказка: свободная машина, которая мешает наибольшему числу других
  function hint(level) {
    var best = null, bestScore = -1;
    level.cars.forEach(function (c) {
      if (c.gone || blockedAt(c, level.cars, level.cones, level.cols, level.rows)) return;
      var mine = cells(c).map(String), score = 0;
      level.cars.forEach(function (o) {
        if (o !== c && !o.gone && path(o, level.cols, level.rows).some(function (p) { return mine.indexOf(String(p)) >= 0; })) score++;
      });
      if (score > bestScore) { bestScore = score; best = c; }
    });
    return best;
  }

  var api = { TOTAL: TOTAL, generate: generate, cells: cells, path: path, blockedAt: blockedAt, hint: hint, DX: DX, DY: DY };
  if (typeof module !== 'undefined') module.exports = api; else root.Levels = api;
})(this);
