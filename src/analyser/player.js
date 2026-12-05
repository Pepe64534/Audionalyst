/* Playback via Web Audio. Playback never alters the analysed data. */
(function (AA) {
  'use strict';
  class Player {
    constructor() { this.ctx = null; this.buffer = null; this.doc = null; this.src = null; this.gain = null; this.vol = 0.8; this.loop = false; this.t0 = 0; this.s0 = 0; this.s1 = 0; this.playing = false; this.onEnd = null; }
    setDoc(doc) { this.stop(); this.doc = doc; this.buffer = null; }
    ensure() {
      if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; this.ctx = new C(); this.gain = this.ctx.createGain(); this.gain.gain.value = this.vol; this.gain.connect(this.ctx.destination); }
      if (!this.buffer && this.doc) {
        const d = this.doc;
        this.buffer = this.ctx.createBuffer(d.channels.length, Math.max(1, d.length), d.sr);
        d.channels.forEach((c, i) => this.buffer.copyToChannel(c, i));
      }
    }
    setVolume(v) { this.vol = v; if (this.gain) this.gain.gain.value = v; }
    /** Play from sample a to b (exclusive). */
    play(a, b) {
      if (!this.doc || !this.doc.channels.length) { if (this.doc) AA.ui.toast(AA.t('Keine Tonspur zum Abspielen')); return; }
      this.stop(true);
      this.ensure();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const sr = this.doc.sr;
      const src = this.ctx.createBufferSource(); src.buffer = this.buffer; src.connect(this.gain);
      this.s0 = a; this.s1 = b;
      if (this.loop) { src.loop = true; src.loopStart = a / sr; src.loopEnd = b / sr; src.start(0, a / sr); }
      else src.start(0, a / sr, (b - a) / sr);
      src.onended = () => { if (this.src === src) { this.playing = false; this.src = null; this.onEnd && this.onEnd(); } };
      this.src = src; this.t0 = this.ctx.currentTime; this.playing = true;
    }
    stop(silent) {
      if (this.src) { const s = this.src; this.src = null; try { s.stop(); } catch (e) { } }
      this.playing = false;
      if (!silent && this.onEnd) this.onEnd();
    }
    /** Current playback position in samples. */
    position() {
      if (!this.playing || !this.ctx) return null;
      const sr = this.doc.sr, el = (this.ctx.currentTime - this.t0) * sr;
      if (this.loop && this.s1 > this.s0) return this.s0 + (el % (this.s1 - this.s0));
      return Math.min(this.s1, this.s0 + el);
    }
  }
  AA.Player = Player;
})(globalThis.AA = globalThis.AA || {});
