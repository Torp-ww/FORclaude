const C = require('../www/engine.js');
let fail = 0;
function eq(name, got, want) {
  const ok = got === want;
  if (!ok) fail++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + ' = ' + got + (ok ? '' : ' (ожидалось ' + want + ')'));
}
const start = C.newState();
eq('perft start d1', C.perft(start, 1), 20);
eq('perft start d2', C.perft(start, 2), 400);
eq('perft start d3', C.perft(start, 3), 8902);
eq('perft start d4', C.perft(start, 4), 197281);
const kiwi = C.fromFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
eq('perft kiwipete d1', C.perft(kiwi, 1), 48);
eq('perft kiwipete d2', C.perft(kiwi, 2), 2039);
eq('perft kiwipete d3', C.perft(kiwi, 3), 97862);
const p3 = C.fromFEN('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
eq('perft pos3 d4', C.perft(p3, 4), 43238);
const p4 = C.fromFEN('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1');
eq('perft pos4 d3', C.perft(p4, 3), 9467);
const p5 = C.fromFEN('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8');
eq('perft pos5 d3', C.perft(p5, 3), 62379);

// оценки ходов: зевок ферзя должен получить '??', лучший ход — без отметки плохого
const bl = C.fromFEN('4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1');
const sc = C.rate(bl, 1500, 4);
const qxd5 = C.legalMoves(bl).find(m => m.f === 51 && m.t === 27);
eq('Rxd5 лучший ход (не ошибка)', ['', '!', '!!', '!?'].includes(C.classify(bl, qxd5, sc, 10)), true);
const bl2 = C.fromFEN('4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1');
const rd2 = C.legalMoves(bl2).find(m => m.f === 51 && m.t === 52 - 8 + 8 - 0 && false) || C.legalMoves(bl2).find(m => m.f === 60 && m.t === 61);
eq('Kf1 при взятии ферзя -> ошибка', ['??', '?', '?!'].includes(C.classify(bl2, rd2, sc, 10)), true);
// жертва ферзя на защищённое поле ()
const sacPos = C.fromFEN('2r3k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1');
eq('Qd1-d8+ жертва определяется', C.isSacrifice(sacPos, C.legalMoves(sacPos).find(m => m.f === 59 && m.t === 3)), true);
// мат в 1 должен находиться на любом уровне >=2
const mate1 = C.fromFEN('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
const r = C.think(mate1, 3);
eq('мат в 1 (Ra8#)', C.san(mate1, r.move), 'Ra8#');
// мат
const mated = C.fromFEN('R5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1');
eq('статус мата', C.status(mated).reason, 'mate');
const stale = C.fromFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
eq('статус пата', C.status(stale).reason, 'stalemate');
eq('недостаточно материала', C.status(C.fromFEN('8/8/4k3/8/8/3K4/8/6B1 w - - 0 1')).reason, 'insufficient');
// SAN с неоднозначностью
const amb = C.fromFEN('k7/8/8/8/8/8/K7/R6R w - - 0 1');
eq('SAN Rad1', C.legalMoves(amb).map(m => C.san(amb, m)).includes('Rad1'), true);
const cas = C.fromFEN('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
eq('SAN O-O-O', C.legalMoves(cas).map(m => C.san(cas, m)).includes('O-O-O'), true);

// партия ИИ с ИИ: не должно быть исключений и нелегальных ходов
let s = C.newState(), keys = [C.key(s)], n = 0;
const t0 = Date.now();
while (n < 60) {
  const st = C.status(s, keys);
  if (st.over) break;
  const res = C.think(s, 2, { ms: 80 });
  s = C.make(s, res.move); keys.push(C.key(s)); n++;
}
eq('партия ИИ-ИИ сыграна без ошибок (полуходов>=40 или конец)', n >= 40 || C.status(s, keys).over, true);
console.log('время ' + (Date.now() - t0) + ' мс');
process.exit(fail ? 1 : 0);
