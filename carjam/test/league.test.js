// Проверяет лигу: очки ботов только растут, повышение, понижение, защита от накрутки.
const assert = require('assert');
const G = require('../app/src/main/assets/league.js');
const now = Date.UTC(2026, 11, 29, 12);
const WEEK = 7 * 864e5;

const s = G.create(now);
assert.strictEqual(G.standings(s, 0.5).length, G.SIZE);
assert.strictEqual(G.award(s, '5', 30), 30);
assert.strictEqual(G.award(s, '5', 30), 0, 'повтор уровня не даёт кубки');
assert.strictEqual(G.award(s, '5', 60), 30, 'лучший результат добавляет разницу');
assert.strictEqual(s.points, 60);
assert.strictEqual(G.roll(s, now), null);

for (let tier = 0; tier < G.TIERS.length; tier++) {
  const t = G.create(now); t.tier = tier;
  let prev = {};
  for (let f = 0; f <= 1.0001; f += 0.01) {
    for (const r of G.standings(t, Math.min(1, f))) {
      if (!r.me) { assert(r.points >= (prev[r.name] || 0), 'очки бота уменьшились'); prev[r.name] = r.points; }
    }
  }
  t.points = 100000;
  const up = G.roll(t, now + WEEK);
  assert.strictEqual(up.place, 1);
  assert.strictEqual(t.tier, Math.min(G.TIERS.length - 1, tier + 1));
  assert.strictEqual(t.points, 0);

  const d = G.create(now); d.tier = tier; d.points = 1;
  G.roll(d, now + WEEK);
  assert.strictEqual(d.tier, Math.max(0, tier - 1));

  const idle = G.create(now); idle.tier = tier;
  assert.strictEqual(G.roll(idle, now + 3 * WEEK), null);
  assert.strictEqual(idle.tier, tier, 'без игры лига не меняется');
}

// неделя меняется в понедельник в 00:00 по местному времени
const monday = new Date(2027, 0, 4, 0, 0, 0).getTime();
assert.strictEqual(G.weekId(monday), G.weekId(monday - 1000) + 1);
assert(G.weekFrac(monday) < 0.001 && G.weekFrac(monday - 1000) > 0.999);
console.log('лига: проверки пройдены');
