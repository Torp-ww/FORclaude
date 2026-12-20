/* Синтезированные звуки «Ферзя» (WebAudio, всё сгенерировано кодом — без внешних файлов). */
(function () {
  const Snd = { on: true, vol: 0.8, ctx: null };
  function ctx() {
    if (!Snd.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      Snd.ctx = new AC();
      const comp = Snd.ctx.createDynamicsCompressor();
      Snd.out = Snd.ctx.createGain();
      Snd.out.connect(comp); comp.connect(Snd.ctx.destination);
    }
    if (Snd.ctx.state === 'suspended') Snd.ctx.resume();
    Snd.out.gain.value = Snd.vol;
    return Snd.ctx;
  }
  function noiseBuf(c, dur) {
    const n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    return b;
  }
  function tick(c, t, freq, q, gain, dur) {
    const src = c.createBufferSource(); src.buffer = noiseBuf(c, dur);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(Snd.out); src.start(t);
  }
  function tone(c, t, freq, dur, gain, type, slideTo) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(Snd.out); o.start(t); o.stop(t + dur + 0.02);
  }
  function bell(c, t, f, dur, gain) { tone(c, t, f, dur, gain); tone(c, t, f * 2.01, dur * 0.6, gain * 0.35); tone(c, t, f * 3.02, dur * 0.3, gain * 0.15); }
  const S = {
    move(c, t) { tick(c, t, 1100, 1.2, 1.6, 0.07); tone(c, t, 190, 0.09, 0.5, 'sine', 120); },
    capture(c, t) { tick(c, t, 700, 0.9, 2.4, 0.1); tone(c, t, 140, 0.14, 0.7, 'sine', 70); tick(c, t + 0.05, 1500, 1.5, 0.9, 0.05); },
    castle(c, t) { S.move(c, t); S.move(c, t + 0.11); },
    check(c, t) { bell(c, t, 740, 0.35, 0.28); bell(c, t + 0.12, 988, 0.45, 0.26); },
    promote(c, t) { [523, 659, 784, 1047].forEach((f, i) => bell(c, t + i * 0.075, f, 0.3, 0.22)); },
    start(c, t) { bell(c, t, 392, 0.4, 0.2); bell(c, t + 0.14, 587, 0.5, 0.2); },
    win(c, t) { [523, 659, 784, 1047, 1319].forEach((f, i) => bell(c, t + i * 0.11, f, 0.6, 0.24)); },
    lose(c, t) { [392, 349, 311, 262].forEach((f, i) => tone(c, t + i * 0.2, f, 0.5, 0.2, 'triangle')); },
    draw(c, t) { bell(c, t, 523, 0.5, 0.22); bell(c, t + 0.2, 440, 0.7, 0.22); },
    illegal(c, t) { tone(c, t, 110, 0.16, 0.25, 'square', 80); },
    select(c, t) { tick(c, t, 2400, 2, 0.5, 0.03); },
    low(c, t) { tone(c, t, 1200, 0.06, 0.12, 'square'); }
  };
  Snd.play = function (name) {
    if (!Snd.on || !S[name]) return;
    try { const c = ctx(); if (c) S[name](c, c.currentTime + 0.01); } catch (e) { }
  };
  Snd.unlock = function () { try { ctx(); } catch (e) { } };
  window.Snd = Snd;
})();
