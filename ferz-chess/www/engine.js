/* Ферзь — шахматный движок: правила, генерация ходов, нотация, ИИ. */
(function (root) {
  'use strict';
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const BD = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const RD = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const VAL = [0, 100, 320, 330, 500, 900, 0];
  const LETTER = ['', '', 'N', 'B', 'R', 'Q', 'K'];
  const MATE = 100000;

  function newState() {
    const s = { b: new Int8Array(64), t: 1, c: [true, true, true, true], ep: -1, hm: 0, fm: 1 };
    const back = [R, N, B, Q, K, B, N, R];
    for (let i = 0; i < 8; i++) {
      s.b[i] = -back[i]; s.b[8 + i] = -P; s.b[48 + i] = P; s.b[56 + i] = back[i];
    }
    return s;
  }

  function fromFEN(fen) {
    const parts = fen.trim().split(/\s+/);
    const s = { b: new Int8Array(64), t: 1, c: [false, false, false, false], ep: -1, hm: 0, fm: 1 };
    const map = { p: P, n: N, b: B, r: R, q: Q, k: K };
    let i = 0;
    for (const ch of parts[0]) {
      if (ch === '/') continue;
      if (ch >= '1' && ch <= '8') { i += +ch; continue; }
      const lower = ch.toLowerCase();
      s.b[i++] = (ch === lower ? -1 : 1) * map[lower];
    }
    s.t = parts[1] === 'b' ? -1 : 1;
    const cs = parts[2] || '-';
    s.c = [cs.includes('K'), cs.includes('Q'), cs.includes('k'), cs.includes('q')];
    if (parts[3] && parts[3] !== '-') s.ep = (8 - +parts[3][1]) * 8 + (parts[3].charCodeAt(0) - 97);
    s.hm = +(parts[4] || 0); s.fm = +(parts[5] || 1);
    return s;
  }

  function sqName(i) { return String.fromCharCode(97 + (i & 7)) + (8 - (i >> 3)); }

  function attacked(b, sq, by) {
    const r = sq >> 3, c = sq & 7;
    const pr = r + by;
    if (pr >= 0 && pr < 8) {
      if (c > 0 && b[pr * 8 + c - 1] === by * P) return true;
      if (c < 7 && b[pr * 8 + c + 1] === by * P) return true;
    }
    for (let k = 0; k < 8; k++) {
      const rr = r + KN[k][0], cc = c + KN[k][1];
      if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === by * N) return true;
    }
    for (let k = 0; k < 8; k++) {
      const rr = r + KG[k][0], cc = c + KG[k][1];
      if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === by * K) return true;
    }
    for (let k = 0; k < 4; k++) {
      let rr = r + BD[k][0], cc = c + BD[k][1];
      while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
        const p = b[rr * 8 + cc];
        if (p) { if (p === by * B || p === by * Q) return true; break; }
        rr += BD[k][0]; cc += BD[k][1];
      }
      rr = r + RD[k][0]; cc = c + RD[k][1];
      while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
        const p = b[rr * 8 + cc];
        if (p) { if (p === by * R || p === by * Q) return true; break; }
        rr += RD[k][0]; cc += RD[k][1];
      }
    }
    return false;
  }

  function kingSq(b, side) {
    const k = side * K;
    for (let i = 0; i < 64; i++) if (b[i] === k) return i;
    return -1;
  }
  function inCheck(s) { const k = kingSq(s.b, s.t); return k >= 0 && attacked(s.b, k, -s.t); }

  // флаги: 1 взятие, 2 на проходе, 4 короткая рокировка, 8 длинная, 16 двойной ход пешки
  function pseudo(s) {
    const b = s.b, t = s.t, out = [];
    const push = (f, to, fl, pr) => out.push({ f, t: to, fl, pr: pr || 0 });
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p || (p > 0) !== (t > 0)) continue;
      const a = Math.abs(p), r = i >> 3, c = i & 7;
      if (a === P) {
        const dir = -t, startRow = t === 1 ? 6 : 1, promoRow = t === 1 ? 0 : 7;
        const nr = r + dir;
        if (nr < 0 || nr > 7) continue;
        if (!b[nr * 8 + c]) {
          if (nr === promoRow) { for (const q of [Q, R, B, N]) push(i, nr * 8 + c, 0, q); }
          else {
            push(i, nr * 8 + c, 0);
            if (r === startRow && !b[(nr + dir) * 8 + c]) push(i, (nr + dir) * 8 + c, 16);
          }
        }
        for (const dc of [-1, 1]) {
          const cc = c + dc;
          if (cc < 0 || cc > 7) continue;
          const to = nr * 8 + cc, tp = b[to];
          if (tp && (tp > 0) !== (t > 0)) {
            if (nr === promoRow) { for (const q of [Q, R, B, N]) push(i, to, 1, q); }
            else push(i, to, 1);
          } else if (!tp && to === s.ep) push(i, to, 3);
        }
      } else if (a === N || a === K) {
        const d = a === N ? KN : KG;
        for (let k = 0; k < 8; k++) {
          const rr = r + d[k][0], cc = c + d[k][1];
          if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
          const to = rr * 8 + cc, tp = b[to];
          if (!tp) push(i, to, 0);
          else if ((tp > 0) !== (t > 0)) push(i, to, 1);
        }
        if (a === K) {
          const home = t === 1 ? 60 : 4;
          if (i === home && !attacked(b, i, -t)) {
            const ks = t === 1 ? 0 : 2, qs = t === 1 ? 1 : 3;
            if (s.c[ks] && !b[i + 1] && !b[i + 2] && b[i + 3] === t * R &&
              !attacked(b, i + 1, -t) && !attacked(b, i + 2, -t)) push(i, i + 2, 4);
            if (s.c[qs] && !b[i - 1] && !b[i - 2] && !b[i - 3] && b[i - 4] === t * R &&
              !attacked(b, i - 1, -t) && !attacked(b, i - 2, -t)) push(i, i - 2, 8);
          }
        }
      } else {
        const dirs = a === B ? BD : a === R ? RD : BD.concat(RD);
        for (let k = 0; k < dirs.length; k++) {
          let rr = r + dirs[k][0], cc = c + dirs[k][1];
          while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
            const to = rr * 8 + cc, tp = b[to];
            if (!tp) push(i, to, 0);
            else { if ((tp > 0) !== (t > 0)) push(i, to, 1); break; }
            rr += dirs[k][0]; cc += dirs[k][1];
          }
        }
      }
    }
    return out;
  }

  function make(s, m) {
    const b = Int8Array.from(s.b), t = s.t, p = b[m.f];
    const cap = b[m.t];
    b[m.f] = 0;
    b[m.t] = m.pr ? t * m.pr : p;
    if (m.fl & 2) b[m.t + (t === 1 ? 8 : -8)] = 0;
    if (m.fl & 4) { b[m.f + 1] = b[m.f + 3]; b[m.f + 3] = 0; }
    if (m.fl & 8) { b[m.f - 1] = b[m.f - 4]; b[m.f - 4] = 0; }
    const c = s.c.slice();
    if (p === K) c[0] = c[1] = false;
    else if (p === -K) c[2] = c[3] = false;
    for (const sq of [m.f, m.t]) {
      if (sq === 63) c[0] = false; else if (sq === 56) c[1] = false;
      else if (sq === 7) c[2] = false; else if (sq === 0) c[3] = false;
    }
    return {
      b, t: -t, c, ep: (m.fl & 16) ? (m.f + m.t) >> 1 : -1,
      hm: (Math.abs(p) === P || cap || (m.fl & 2)) ? 0 : s.hm + 1,
      fm: s.fm + (t === -1 ? 1 : 0)
    };
  }

  function legalMoves(s) {
    const res = [], side = s.t;
    for (const m of pseudo(s)) {
      const ns = make(s, m);
      const k = kingSq(ns.b, side);
      if (k >= 0 && !attacked(ns.b, k, -side)) res.push(m);
    }
    return res;
  }

  function insufficient(b) {
    const minors = [];
    for (let i = 0; i < 64; i++) {
      const a = Math.abs(b[i]);
      if (!a || a === K) continue;
      if (a === P || a === R || a === Q) return false;
      minors.push({ a, sq: i });
    }
    if (minors.length <= 1) return true;
    if (minors.every(x => x.a === B)) {
      const col = minors[0].sq % 2 === ((minors[0].sq >> 3) % 2);
      return minors.every(x => (x.sq % 2 === ((x.sq >> 3) % 2)) === col);
    }
    return false;
  }

  function key(s) {
    let k = '';
    for (let i = 0; i < 64; i++) k += String.fromCharCode(72 + s.b[i]);
    return k + s.t + s.c.map(x => x ? 1 : 0).join('') + (s.ep >= 0 ? s.ep : '-');
  }

  // keys — массив ключей всех позиций партии, включая текущую
  function status(s, keys) {
    const legal = legalMoves(s);
    if (!legal.length) return { over: true, result: inCheck(s) ? (s.t === 1 ? 'b' : 'w') : 'd', reason: inCheck(s) ? 'mate' : 'stalemate' };
    if (insufficient(s.b)) return { over: true, result: 'd', reason: 'insufficient' };
    if (s.hm >= 100) return { over: true, result: 'd', reason: 'fifty' };
    if (keys) {
      const k = key(s);
      let n = 0;
      for (const x of keys) if (x === k) n++;
      if (n >= 3) return { over: true, result: 'd', reason: 'repetition' };
    }
    return { over: false, check: inCheck(s) };
  }

  function san(s, m, legal) {
    legal = legal || legalMoves(s);
    const a = Math.abs(s.b[m.f]);
    let out;
    if (m.fl & 4) out = 'O-O';
    else if (m.fl & 8) out = 'O-O-O';
    else {
      out = '';
      if (a === P) { if (m.fl & 1) out += String.fromCharCode(97 + (m.f & 7)) + 'x'; }
      else {
        out += LETTER[a];
        const others = legal.filter(o => o.t === m.t && o.f !== m.f && Math.abs(s.b[o.f]) === a);
        if (others.length) {
          const sameFile = others.some(o => (o.f & 7) === (m.f & 7));
          const sameRank = others.some(o => (o.f >> 3) === (m.f >> 3));
          if (!sameFile) out += String.fromCharCode(97 + (m.f & 7));
          else if (!sameRank) out += (8 - (m.f >> 3));
          else out += sqName(m.f);
        }
        if (m.fl & 1) out += 'x';
      }
      out += sqName(m.t);
      if (m.pr) out += '=' + LETTER[m.pr];
    }
    const ns = make(s, m);
    if (inCheck(ns)) out += legalMoves(ns).length ? '+' : '#';
    return out;
  }

  /* ---------- оценка и поиск ---------- */
  const PAWN_ADV = [0, 0, 5, 12, 24, 42, 70, 0];
  function evaluate(s) {
    const b = s.b;
    let score = 0, mat = 0;
    for (let i = 0; i < 64; i++) { const a = Math.abs(b[i]); if (a > 1 && a < 6) mat += VAL[a]; }
    const endg = mat < 2800;
    let bishops = [0, 0];
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p) continue;
      const a = Math.abs(p), sign = p > 0 ? 1 : -1;
      const r = i >> 3, c = i & 7, rr = sign === 1 ? 7 - r : r;
      const cen = 3.5 - Math.abs(c - 3.5), cenR = 3.5 - Math.abs(rr - 3.5);
      let v = VAL[a];
      if (a === P) {
        v += PAWN_ADV[rr] + (c > 1 && c < 6 ? rr * 3 : 0);
        if (rr === 1 && (c === 3 || c === 4)) v -= 12;
      } else if (a === N) v += (cen + cenR) * 9 - (rr === 0 ? 10 : 0);
      else if (a === B) { v += (cen + cenR) * 4 - (rr === 0 ? 8 : 0); bishops[sign === 1 ? 0 : 1]++; }
      else if (a === R) { if (rr === 6) v += 18; v += cen * 2; }
      else if (a === Q) v += (cen + cenR) * 1.5 - (rr === 0 || mat < 1600 ? 0 : 0);
      else if (a === K) {
        if (endg) v += (cen + cenR) * 12;
        else { v -= rr * 14; if (rr === 0 && (c <= 2 || c >= 6)) v += 22; }
      }
      score += sign * v;
    }
    if (bishops[0] >= 2) score += 30;
    if (bishops[1] >= 2) score -= 30;
    return s.t === 1 ? score : -score;
  }

  function orderMoves(s, moves, ctx, ply) {
    const b = s.b;
    for (const m of moves) {
      let sc = 0;
      if (m.fl & 1) sc = 10000 + 10 * VAL[Math.abs(b[m.t]) || 1] - VAL[Math.abs(b[m.f])] / 10;
      if (m.pr) sc += 9000 + VAL[m.pr];
      if (!sc && ctx.killers[ply] && (ctx.killers[ply][0] === (m.f << 6 | m.t) || ctx.killers[ply][1] === (m.f << 6 | m.t))) sc = 5000;
      m.sc = sc;
    }
    return moves.sort((a, c) => c.sc - a.sc);
  }

  function qsearch(s, alpha, beta, ply, ctx, qd) {
    if ((++ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) ctx.abort = true;
    if (ctx.abort) return 0;
    const stand = evaluate(s);
    if (qd >= 6) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const moves = orderMoves(s, pseudo(s).filter(m => (m.fl & 1) || m.pr === Q), ctx, ply);
    const side = s.t;
    for (const m of moves) {
      const ns = make(s, m);
      const k = kingSq(ns.b, side);
      if (k < 0 || attacked(ns.b, k, -side)) continue;
      const sc = -qsearch(ns, -beta, -alpha, ply + 1, ctx, qd + 1);
      if (ctx.abort) return 0;
      if (sc >= beta) return sc;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }

  function search(s, depth, alpha, beta, ply, ctx) {
    if ((++ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) ctx.abort = true;
    if (ctx.abort) return 0;
    const chk = inCheck(s);
    if (chk && ply < 12) depth++;
    if (depth <= 0) return qsearch(s, alpha, beta, ply, ctx, 0);
    const moves = orderMoves(s, legalMoves(s), ctx, ply);
    if (!moves.length) return chk ? -MATE + ply : 0;
    if (s.hm >= 100) return 0;
    let best = -Infinity;
    for (const m of moves) {
      const sc = -search(make(s, m), depth - 1, -beta, -alpha, ply + 1, ctx);
      if (ctx.abort) return 0;
      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) {
        if (!(m.fl & 1)) {
          const kk = ctx.killers[ply] || (ctx.killers[ply] = [0, 0]);
          kk[1] = kk[0]; kk[0] = m.f << 6 | m.t;
        }
        break;
      }
    }
    return best;
  }

  // Уровни: [макс. глубина, время мс, шум (в сотых пешки)]
  const LEVELS = [
    { depth: 1, ms: 200, noise: 260 },
    { depth: 2, ms: 400, noise: 110 },
    { depth: 3, ms: 900, noise: 35 },
    { depth: 4, ms: 1800, noise: 8 },
    { depth: 6, ms: 3200, noise: 0 }
  ];

  function think(s, level, opts) {
    opts = opts || {};
    const L = LEVELS[Math.max(0, Math.min(4, level - 1))];
    const ms = opts.ms || L.ms, maxDepth = opts.depth || L.depth, noise = opts.noise != null ? opts.noise : L.noise;
    const root = legalMoves(s);
    if (!root.length) return null;
    if (root.length === 1) return { move: root[0], score: 0, depth: 0 };
    if (opts.rnd && Math.random() < opts.rnd) return { move: root[Math.floor(Math.random() * root.length)], score: 0, depth: 0 };
    const ctx = { nodes: 0, deadline: Date.now() + ms, abort: false, killers: [] };
    let bestMove = root[0], bestScore = 0, doneDepth = 0;
    let ordered = orderMoves(s, root.slice(), ctx, 0);
    for (let d = 1; d <= maxDepth; d++) {
      let scores = [];
      let alpha = -Infinity;
      const beta = Infinity;
      for (const m of ordered) {
        let sc;
        if (noise > 0) sc = -search(make(s, m), d - 1, -beta, Infinity, 1, ctx); // полное окно: нужны честные оценки всех ходов
        else { sc = -search(make(s, m), d - 1, -beta, -alpha, 1, ctx); if (sc > alpha) alpha = sc; }
        if (ctx.abort) break;
        scores.push({ m, sc });
      }
      if (ctx.abort) break;
      scores.sort((a, c) => c.sc - a.sc);
      doneDepth = d;
      let pick = scores[0];
      if (noise > 0) {
        let bestN = -Infinity;
        for (const x of scores) {
          const v = x.sc + (Math.random() - 0.5) * 2 * noise;
          if (v > bestN) { bestN = v; pick = x; }
        }
      }
      bestMove = pick.m; bestScore = scores[0].sc;
      ordered = scores.map(x => x.m);
      if (Math.abs(bestScore) > MATE - 100) break;
    }
    return { move: bestMove, score: bestScore, depth: doneDepth };
  }

  function perft(s, d) {
    if (d === 0) return 1;
    let n = 0;
    for (const m of legalMoves(s)) n += d === 1 ? 1 : perft(make(s, m), d - 1);
    return n;
  }


  /* ---------- оценка качества хода ---------- */
  function minAttacker(b, sq, by) {
    const r = sq >> 3, c = sq & 7, pr = r + by;
    if (pr >= 0 && pr < 8 && ((c > 0 && b[pr * 8 + c - 1] === by * P) || (c < 7 && b[pr * 8 + c + 1] === by * P))) return P;
    for (let k = 0; k < 8; k++) {
      const rr = r + KN[k][0], cc = c + KN[k][1];
      if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === by * N) return N;
    }
    const ray = (dirs, types) => {
      for (const d of dirs) {
        let rr = r + d[0], cc = c + d[1];
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const p = b[rr * 8 + cc];
          if (p) { if (types.some(x => p === by * x)) return true; break; }
          rr += d[0]; cc += d[1];
        }
      }
      return false;
    };
    if (ray(BD, [B])) return B;
    if (ray(RD, [R])) return R;
    if (ray(BD.concat(RD), [Q])) return Q;
    for (let k = 0; k < 8; k++) {
      const rr = r + KG[k][0], cc = c + KG[k][1];
      if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === by * K) return K;
    }
    return 0;
  }
  // жертва: фигура ставится под бой дешёвой фигуры или без защиты, и итоговая потеря материала заметна
  function isSacrifice(s, m) {
    const p = Math.abs(s.b[m.f]);
    if (p === P || p === K) return false;
    const ns = make(s, m), side = s.t;
    const capV = (m.fl & 1) ? VAL[Math.abs(s.b[m.t]) || 1] : 0;
    const v = VAL[p];
    const a = minAttacker(ns.b, m.t, -side);
    if (!a) return false;
    const hanging = !attacked(ns.b, m.t, side);
    const lost = hanging ? v : (VAL[a] < v - 50 ? v - VAL[a] : 0);
    return lost - capV >= 200;
  }
  // оценки всех ходов позиции (с точки зрения ходящего), по убыванию
  function rate(s, ms, maxDepth) {
    const root = legalMoves(s);
    if (root.length < 2) return null;
    const ctx = { nodes: 0, deadline: Date.now() + ms, abort: false, killers: [] };
    let ordered = orderMoves(s, root.slice(), ctx, 0), result = null;
    for (let d = 1; d <= maxDepth; d++) {
      const sc = [];
      for (const m of ordered) {
        const v = -search(make(s, m), d - 1, -Infinity, Infinity, 1, ctx);
        if (ctx.abort) break;
        sc.push({ m, sc: v });
      }
      if (ctx.abort) break;
      sc.sort((a, b) => b.sc - a.sc);
      result = sc; ordered = sc.map(x => x.m);
    }
    return result;
  }
  // '!!' блестящий, '!' сильный, '!?' интересный, '?!' сомнительный, '?' ошибка, '??' зевок
  function classify(s, m, scores, ply) {
    if (!scores) return '';
    const cl = x => Math.max(-800, Math.min(800, x));
    const me = scores.find(x => x.m.f === m.f && x.m.t === m.t && (x.m.pr || 0) === (m.pr || 0));
    if (!me) return '';
    const best = cl(scores[0].sc), mine = cl(me.sc), loss = best - mine;
    if (loss >= 300) return '??';
    if (loss >= 150) return '?';
    if (loss >= 70) return '?!';
    if (ply < 6 || best <= -600 || best >= 600) return '';
    const second = scores.length > 1 ? cl(scores[1].sc) : -800;
    if (isSacrifice(s, m) && loss <= 30 && mine >= -50) return mine >= 100 ? '!!' : '!?';
    if (loss <= 10 && !(m.fl & 1) && best - second >= 400 && best > -300) return '!!';
    if (loss <= 10 && best - second >= 150) return '!';
    return '';
  }

  function wprob(cp) { cp = Math.max(-3000, Math.min(3000, cp)); return 1 / (1 + Math.pow(10, -cp / 400)); }
  // Оценка каждого хода по потере ожидаемого результата (0..1) относительно лучшего хода
  function grade(s, m, scores, ply) {
    if (!scores) return { k: 'forced', loss: 0 };
    const me = scores.find(x => x.m.f === m.f && x.m.t === m.t && (x.m.pr || 0) === (m.pr || 0));
    if (!me) return { k: 'good', loss: 0.03 };
    const loss = Math.max(0, wprob(scores[0].sc) - wprob(me.sc));
    const sym = classify(s, m, scores, ply);
    if (sym === '!!') return { k: 'brilliant', loss };
    if (sym === '!') return { k: 'great', loss };
    if (sym === '!?') return { k: 'interesting', loss };
    if (loss > 0.2) return { k: 'blunder', loss };
    if (loss > 0.1) return { k: 'mistake', loss };
    if (loss > 0.05) return { k: 'inaccuracy', loss };
    if (ply < 8 && loss <= 0.02) return { k: 'book', loss };
    if (loss <= 0.005) return { k: 'best', loss };
    if (loss <= 0.02) return { k: 'excellent', loss };
    return { k: 'good', loss };
  }

  const api = { grade, rate, classify, isSacrifice, newState, fromFEN, legalMoves, make, status, san, key, inCheck, think, perft, evaluate, sqName, LEVELS, P, N, B, R, Q, K };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Chess = api;
})(typeof self !== 'undefined' ? self : this);
