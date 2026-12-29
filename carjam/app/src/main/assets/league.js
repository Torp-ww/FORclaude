// Недельная лига. Соперники — боты: их очки считаются на телефоне по номеру недели.
(function (root) {
  'use strict';
  var TIERS = [
    { name: 'Бронза', color: '#d98b52', max: 500 },
    { name: 'Серебро', color: '#b9c6d8', max: 800 },
    { name: 'Золото', color: '#ffc531', max: 1200 },
    { name: 'Платина', color: '#5fd6c8', max: 1700 },
    { name: 'Алмаз', color: '#6fb4ff', max: 2300 },
    { name: 'Мастера', color: '#c58bff', max: 3000 }
  ];
  var SIZE = 20, UP = 5, DOWN = 5;
  var NAMES = ['Клаксон', 'Бампер', 'Поворотник', 'Карбюратор', 'Домкрат', 'Спидометр', 'Глушитель', 'Фара', 'Шестерёнка', 'Антифриз',
    'Покрышка', 'Дворник', 'Сцепление', 'Радиатор', 'Багажник', 'Капот', 'Ручник', 'Свеча', 'Турбина', 'Зеркальце', 'Подвеска', 'Колпак', 'Форсунка', 'Стартер'];

  function localDays(now) { return (now - new Date(now).getTimezoneOffset() * 60000) / 864e5; }
  // неделя начинается в понедельник в 00:00 по местному времени (01.01.1970 — четверг)
  function weekId(now) { return Math.floor((localDays(now) - 4) / 7); }
  function weekFrac(now) { var w = (localDays(now) - 4) / 7; return w - Math.floor(w); }
  function msLeft(now) { return (1 - weekFrac(now)) * 7 * 864e5; }

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function bots(week, tier, frac) {
    var rand = rng(Math.imul(week, 2654435761) ^ (tier * 7919 + 13)), names = NAMES.slice(), out = [], max = TIERS[tier].max;
    for (var i = 0; i < SIZE - 1; i++) {
      var name = names.splice(Math.floor(rand() * names.length), 1)[0];
      var final = max * (0.08 + 0.92 * Math.pow(rand(), 1.6)), pace = 0.6 + rand();
      out.push({ name: 'Бот ' + name, points: Math.floor(final * Math.pow(frac, pace) / 10) * 10, me: false });
    }
    return out;
  }

  function standings(state, frac) {
    var list = bots(state.week, state.tier, frac);
    list.push({ name: 'Вы', points: state.points, me: true });
    return list.sort(function (a, b) { return b.points - a.points || (b.me ? 1 : 0) - (a.me ? 1 : 0); });
  }
  function place(state, frac) { return standings(state, frac).findIndex(function (r) { return r.me; }) + 1; }

  function create(now) { return { week: weekId(now), tier: 0, points: 0, total: 0, scored: {} }; }

  // Если началась новая неделя — подводит итог прошлой. Возвращает итог или null.
  function roll(state, now) {
    var w = weekId(now);
    if (w === state.week) return null;
    var res = null;
    if (w > state.week && state.points > 0) {
      var p = place(state, 1), from = state.tier;
      if (p <= UP && from < TIERS.length - 1) state.tier++;
      else if (p > SIZE - DOWN && from > 0) state.tier--;
      res = { place: p, points: state.points, from: from, to: state.tier };
    }
    state.week = w; state.points = 0; state.scored = {};
    return res;
  }

  function points(stars, hard, daily, towed) {
    if (towed) return 5;
    return stars * 10 * (hard ? 2 : 1) + (daily ? 30 : 0);
  }

  // Уровень приносит кубки один раз в неделю; повторное прохождение добавляет только разницу за лучший результат.
  function award(state, key, pts) {
    var gain = Math.max(0, pts - (state.scored[key] || 0));
    if (gain) { state.scored[key] = pts; state.points += gain; state.total += gain; }
    return gain;
  }

  var api = { TIERS: TIERS, SIZE: SIZE, UP: UP, DOWN: DOWN, weekId: weekId, weekFrac: weekFrac, msLeft: msLeft,
    create: create, roll: roll, standings: standings, place: place, points: points, award: award };
  if (typeof module !== 'undefined') module.exports = api; else root.League = api;
})(this);
