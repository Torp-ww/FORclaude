importScripts('engine.js');
self.onmessage = function (e) {
  const d = e.data;
  const s = d.state;
  s.b = Int8Array.from(s.b);
  if (d.type === 'rate') {
    self.postMessage({ id: d.id, scores: self.Chess.rate(s, d.ms || 800, d.depth || 4) });
    return;
  }
  const r = self.Chess.think(s, d.level, d.opts || {});
  self.postMessage({ id: d.id, move: r ? r.move : null, score: r ? r.score : 0, depth: r ? r.depth : 0 });
};
