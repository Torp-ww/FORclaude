importScripts('engine.js');
self.onmessage = function (e) {
  const d = e.data;
  const s = d.state;
  s.b = Int8Array.from(s.b);
  const r = self.Chess.think(s, d.level, d.opts || {});
  self.postMessage({ id: d.id, move: r ? r.move : null, score: r ? r.score : 0, depth: r ? r.depth : 0 });
};
