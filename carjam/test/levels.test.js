// Проверяет все уровни: машины не пересекаются, маршруты в границах, уровень проходится до конца.
const assert = require('assert');
const crypto = require('crypto');
const L = require('../app/src/main/assets/levels.js');
const seen = new Set();
const st = { cars: [1e9, 0], turns: 0, amb: 0, mixer: 0, light: 0, ped: 0, cone: 0 };
for (let n = 1; n <= L.TOTAL; n++) {
  const lv = L.generate(n);
  const occ = new Set(lv.cones.map(c => c.x + ',' + c.y));
  for (const c of lv.cars) {
    for (const p of L.cells(c)) {
      assert(p[0] >= 0 && p[1] >= 0 && p[0] < lv.cols && p[1] < lv.rows, 'за краем ' + n);
      assert(!occ.has(String(p)), 'пересечение ' + n);
      occ.add(String(p));
    }
    for (const p of c.path) assert(p[0] >= 0 && p[1] >= 0 && p[0] < lv.cols && p[1] < lv.rows, 'путь за краем ' + n);
    if (c.pd.some((d, i) => i && d !== c.pd[i - 1])) st.turns++;
    if (c.type === 'amb') st.amb++;
    if (c.type === 'mixer') st.mixer++;
  }
  const bodies = new Set(lv.cars.flatMap(c => L.cells(c).map(String)));
  for (const t of lv.timed) { assert(!bodies.has(t.x + ',' + t.y), 'переход под машиной ' + n); st[t.kind]++; }
  st.cone += lv.cones.length ? 1 : 0;
  let left = lv.cars.length;
  st.cars = [Math.min(st.cars[0], left), Math.max(st.cars[1], left)];
  seen.add(crypto.createHash('md5').update(JSON.stringify([lv.cols, lv.cones, lv.timed, lv.cars.map(c => [c.hx, c.hy, c.len, c.dir, c.type, c.path])])).digest('hex'));
  while (left) {
    const free = lv.cars.filter(c => !c.gone && !L.blocker(lv, c, 0, false));
    assert(free.length, 'тупик на уровне ' + n);
    free.forEach(c => { c.gone = true; left--; if (c.type === 'mixer') L.removeCones(lv, c); });
  }
}
console.log('уровней', L.TOTAL, 'разных', seen.size, st);
assert(seen.size > 50000);
assert(st.amb > 1000 && st.mixer > 1000 && st.light > 1000 && st.ped > 1000 && st.turns > 10000);
