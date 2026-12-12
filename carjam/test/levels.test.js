// Проверяет все уровни: машины не пересекаются и уровень проходится до конца.
const assert = require('assert');
const crypto = require('crypto');
const L = require('../app/src/main/assets/levels.js');
const seen = new Set();
let minCars = 99, maxCars = 0;
for (let n = 1; n <= L.TOTAL; n++) {
  const lv = L.generate(n);
  const occ = new Set(lv.cones.map(String));
  for (const c of lv.cars) for (const p of L.cells(c)) {
    assert(p[0] >= 0 && p[1] >= 0 && p[0] < lv.cols && p[1] < lv.rows, 'за краем ' + n);
    assert(!occ.has(String(p)), 'пересечение ' + n);
    occ.add(String(p));
  }
  let left = lv.cars.length;
  minCars = Math.min(minCars, left); maxCars = Math.max(maxCars, left);
  seen.add(crypto.createHash('md5').update(JSON.stringify([lv.cols, lv.cones, lv.cars.map(c => [c.x, c.y, c.len, c.dir])])).digest('hex'));
  while (left) {
    const free = lv.cars.filter(c => !c.gone && !L.blockedAt(c, lv.cars, lv.cones, lv.cols, lv.rows));
    assert(free.length, 'тупик на уровне ' + n);
    free.forEach(c => { c.gone = true; left--; });
  }
}
console.log('уровней', L.TOTAL, 'разных', seen.size, 'машин', minCars, '-', maxCars);
assert(seen.size > 50000);
