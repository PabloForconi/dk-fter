// Sonido 100% sintetizado con Web Audio: música estilo trap + efectos de golpe.
// No hay archivos de audio; cuando haya música/FX finales, se reemplazan estas funciones.
// El navegador solo deja sonar audio después de un toque o tecla: unlock() se llama en el primer input.

const BPM = 150;
const STEP = 60 / BPM / 4;   // semicorchea

// Progresión Am - F - C - G (una por compás) y raíces del 808
const CHORDS = [[69, 72, 76], [65, 69, 72], [67, 72, 76], [67, 71, 74]];
const BASS = [33, 29, 36, 31];
const KICK = ['x.....x...x.....', 'x.....x...x..x..', 'x.....x...x.....', 'x..x..x...x.x...'];
const CLAP = '....x.......x...';
const HATS = ['x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.xxxx', 'x.x.x.x.x.x.x.x.', 'x.x.x.x.xxx.xrxr'];  // r = redoble de fusas
const ARP = { 0: 0, 3: 1, 6: 2, 8: 1, 11: 2, 14: 0 };   // paso -> nota del acorde

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

class Sound {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('dkfter.muted') === '1';
    this.tempo = 1;
    this.pitch = 1;
    this.playing = false;
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Música: bus con filtro (se cierra en cámara lenta y en game over)
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 20000;
    this.music = ctx.createGain();
    this.music.gain.value = 0.42;
    this.music.connect(this.musicFilter).connect(this.master);

    // Eco para el arpegio
    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = STEP * 3;
    const fb = ctx.createGain();
    fb.gain.value = 0.3;
    this.delay.connect(fb).connect(this.delay);
    this.delay.connect(this.music);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);

    // Ruido blanco reutilizable
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Saturación suave para el 808
    this.shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(2.2 * x); }
    this.shaper.curve = curve;
    this.shaper.connect(this.music);
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('dkfter.muted', this.muted ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.02);
    return this.muted;
  }

  // ---------- Primitivas ----------

  env(gainNode, t, peak, decay, attack = 0.003) {
    const g = gainNode.gain;
    g.setValueAtTime(0.0001, t);
    g.exponentialRampToValueAtTime(peak, t + attack);
    g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  tone(type, freq, t, decay, peak, dest, freqEnd = null, glide = 0.05) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + glide);
    this.env(g, t, peak, decay);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + decay + 0.05);
    return g;   // la salida con envolvente, por si hay que mandarla a otro lado (eco)
  }

  hiss(t, decay, peak, dest, filterType, freq, q = 1, freqEnd = null) {
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise;
    f.type = filterType;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + decay);
    f.Q.value = q;
    this.env(g, t, peak, decay);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 0.5);
    s.stop(t + decay + 0.05);
  }

  // ---------- Música ----------

  startMusic() {
    if (!this.ctx || this.playing) return;
    this.playing = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.06;
    this.timer = setInterval(() => this.schedule(), 25);
    this.setMusicState('normal');
  }

  schedule() {
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += STEP / this.tempo;
      this.step = (this.step + 1) % 64;
    }
  }

  playStep(step, t) {
    const bar = Math.floor(step / 16), s = step % 16, p = this.pitch, m = this.music;
    if (KICK[bar][s] === 'x') {
      this.tone('sine', 170 * p, t, 0.35, 0.9, m, 45 * p, 0.08);
      this.tone('sine', midi(BASS[bar]) * 1.5 * p, t, 0.55, 0.55, this.shaper, midi(BASS[bar]) * p, 0.03);
    }
    if (CLAP[s] === 'x') {
      for (let i = 0; i < 3; i++) this.hiss(t + i * 0.011, 0.03, 0.35, m, 'bandpass', 1400, 0.9);
      this.hiss(t + 0.03, 0.16, 0.3, m, 'bandpass', 1300, 0.7);
    }
    const h = HATS[bar][s];
    if (h === 'x') this.hiss(t, 0.035, s % 4 === 0 ? 0.2 : 0.13, m, 'highpass', 7500);
    else if (h === 'r') { this.hiss(t, 0.02, 0.14, m, 'highpass', 7500); this.hiss(t + STEP / this.tempo / 2, 0.02, 0.12, m, 'highpass', 7500); }
    if (s in ARP) {
      const note = CHORDS[bar][ARP[s]] + (s === 8 ? 12 : 0);
      const out = this.tone('triangle', midi(note) * p, t, 0.22, 0.13, m);
      const send = this.ctx.createGain();
      send.gain.value = 0.5;
      out.connect(send).connect(this.delay);
    }
  }

  // 'normal' · 'slow' (cámara lenta) · 'muffled' (game over)
  setMusicState(state) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, f = this.musicFilter.frequency;
    f.cancelScheduledValues(now);
    f.setValueAtTime(f.value, now);
    if (state === 'slow') { this.tempo = 0.5; this.pitch = 0.75; f.exponentialRampToValueAtTime(700, now + 0.25); }
    else if (state === 'muffled') { this.tempo = 1; this.pitch = 1; f.exponentialRampToValueAtTime(450, now + 0.6); }
    else { this.tempo = 1; this.pitch = 1; f.exponentialRampToValueAtTime(20000, now + 0.35); }
  }

  // ---------- Efectos ----------

  swing(type) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.hiss(t, type === 'kick' ? 0.13 : 0.08, 0.12, this.sfxBus, 'bandpass', type === 'kick' ? 500 : 900, 1.2, type === 'kick' ? 1600 : 2600);
  }

  hit(type, killed, finisher) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus, heavy = type === 'kick' || finisher;
    this.tone('sine', heavy ? 140 : 190, t, heavy ? 0.18 : 0.1, heavy ? 1 : 0.8, b, heavy ? 45 : 70, 0.09);
    this.hiss(t, heavy ? 0.12 : 0.07, heavy ? 0.7 : 0.55, b, 'lowpass', heavy ? 1800 : 3200);
    this.hiss(t, 0.03, 0.4, b, 'highpass', 3000);
    if (killed) this.hiss(t + 0.02, 0.18, 0.35, b, 'bandpass', 2400, 1.5, 600);
    if (finisher) this.tone('square', 90, t, 0.5, 0.25, b, 35, 0.4);
  }

  hurt() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    this.tone('sawtooth', 220, t, 0.3, 0.35, b, 70, 0.28);
    this.tone('sine', 120, t, 0.25, 0.9, b, 40, 0.2);
    this.hiss(t, 0.2, 0.5, b, 'lowpass', 1200);
  }

  // Cámara lenta: "cinta que se frena" + música lenta y filtrada; vuelve sola después de 'seconds'
  slowmo(seconds) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    this.tone('sawtooth', 420, t, 0.75, 0.16, b, 50, 0.7);
    this.tone('sine', 260, t, 0.8, 0.3, b, 40, 0.75);
    this.hiss(t, 0.6, 0.25, b, 'bandpass', 2500, 2, 250);
    this.setMusicState('slow');
    clearTimeout(this.slowTimer);
    this.slowTimer = setTimeout(() => {
      const t2 = this.ctx.currentTime;
      this.tone('sine', 80, t2, 0.35, 0.18, b, 600, 0.3);   // vuelve a velocidad normal
      this.setMusicState('normal');
    }, seconds * 1000);
  }

  power() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    this.tone('sine', 60, t, 1.2, 1, b, 30, 1);
    this.tone('sawtooth', 110, t, 0.9, 0.3, b, 40, 0.8);
    this.hiss(t, 1, 0.6, b, 'lowpass', 4000, 1, 200);
  }

  powerReady() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [76, 81, 88].forEach((n, i) => this.tone('triangle', midi(n), t + i * 0.07, 0.25, 0.22, this.sfxBus));
  }

  gameOver() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [64, 60, 57, 52].forEach((n, i) => this.tone('square', midi(n), t + i * 0.16, 0.3, 0.12, this.sfxBus));
    this.setMusicState('muffled');
  }
}

export const sound = new Sound();
