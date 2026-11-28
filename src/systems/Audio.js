// Sonido 100% sintetizado con Web Audio: música techno dura estilo 90s + efectos de golpe.
// No hay archivos de audio; cuando haya música/FX finales, se reemplazan estas funciones.
// El navegador solo deja sonar audio después de un toque o tecla: unlock() se llama en el primer input.

const BPM = 150;
const STEP = 60 / BPM / 4;   // semicorchea
const BARS = 8;              // largo del loop en compases

// Bombo en negras (four on the floor), bajo "rolling" en las semicorcheas que no son bombo,
// línea ácida tipo 303 que se va abriendo a lo largo del loop, y stabs rave en la segunda mitad.
const BASS_ROOT = [33, 33, 33, 33, 33, 33, 29, 31];          // La, ..., Fa, Sol
const STAB = [[57, 60, 64], [57, 60, 64], [57, 60, 64], [57, 60, 64], [57, 60, 64], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
const STAB_STEPS = [0, 3, 6, 10, 13];
const ACID = [45, 45, 57, null, 45, 60, 45, 55, 45, 45, 57, 58, 45, null, 55, 57];
const ACID_ACCENT = [1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const ACID_SHIFT = [0, 0, 0, 0, 0, 0, -4, -2];                // sigue la armonía en los últimos compases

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
    this.music.gain.value = 0.5;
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
      this.step = (this.step + 1) % (16 * BARS);
    }
  }

  playStep(step, t) {
    const bar = Math.floor(step / 16), s = step % 16, p = this.pitch, m = this.music;
    const second = bar >= BARS / 2;
    const lastBar = bar === BARS - 1;

    // Bombo duro y saturado en cada negra (se corta en el redoble del último compás)
    if (s % 4 === 0 && !(lastBar && s >= 12)) {
      this.tone('sine', 210 * p, t, 0.26, 1, this.shaper, 48 * p, 0.06);
      this.hiss(t, 0.008, 0.5, m, 'highpass', 4000);
    }
    // Bajo rolling: las tres semicorcheas entre bombos
    if (s % 4 !== 0) this.pluck('sawtooth', midi(BASS_ROOT[bar]) * p, t, 0.07, 0.3, 380, m);

    // Hats: cerrados en semicorcheas, abiertos en el contratiempo
    this.hiss(t, 0.022, s % 2 ? 0.08 : 0.05, m, 'highpass', 9000);
    if (s % 4 === 2) this.hiss(t, 0.1, 0.2, m, 'highpass', 6500);

    // Aplauso en 2 y 4; redoble de aplausos que sube en la segunda mitad del último compás
    if (s === 4 || s === 12) this.clap(t, 0.4);
    if (lastBar && s >= 8) this.clap(t, 0.12 + (s - 8) * 0.04);

    // Platillo al empezar cada mitad
    if (s === 0 && (bar === 0 || bar === BARS / 2)) this.hiss(t, 1.2, 0.16, m, 'highpass', 5000);

    // Línea ácida: el filtro se abre de a poco en el loop
    const n = ACID[s];
    if (n !== null) {
      const open = 0.45 + 0.75 * (bar / (BARS - 1));
      this.acid(midi(n + ACID_SHIFT[bar]) * p, t, ACID_ACCENT[s], open);
    }

    // Stabs rave en la segunda mitad
    if (second && STAB_STEPS.includes(s)) {
      for (const note of STAB[bar]) {
        for (const det of [-8, 8]) {
          const out = this.pluck('sawtooth', midi(note + 12) * p * Math.pow(2, det / 1200), t, 0.16, 0.05, 2600, m);
          const send = this.ctx.createGain();
          send.gain.value = 0.35;
          out.connect(send).connect(this.delay);
        }
      }
    }
  }

  // Oscilador con filtro pasabajos fijo
  pluck(type, freq, t, decay, peak, cutoff, dest) {
    const o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    this.env(g, t, peak, decay);
    o.connect(f).connect(g).connect(dest);
    o.start(t);
    o.stop(t + decay + 0.05);
    return g;
  }

  // Voz tipo 303: diente de sierra con filtro resonante que se cierra rápido
  acid(freq, t, accent, open) {
    const o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    f.type = 'lowpass';
    f.Q.value = accent ? 18 : 12;
    const top = (accent ? 3400 : 1700) * open;
    f.frequency.setValueAtTime(top, t);
    f.frequency.exponentialRampToValueAtTime(220, t + (accent ? 0.16 : 0.1));
    this.env(g, t, accent ? 0.16 : 0.1, 0.13);
    o.connect(f).connect(g).connect(this.shaper);
    o.start(t);
    o.stop(t + 0.2);
  }

  clap(t, peak) {
    for (let i = 0; i < 3; i++) this.hiss(t + i * 0.01, 0.025, peak, this.music, 'bandpass', 1500, 0.9);
    this.hiss(t + 0.03, 0.12, peak * 0.8, this.music, 'bandpass', 1300, 0.7);
  }

  // 'normal' · 'slow' (cámara lenta) · 'muffled' (game over)
  setMusicState(state) {
    this.state = state;
    if (!this.ctx) return;
    const now = this.ctx.currentTime, f = this.musicFilter.frequency;
    f.cancelScheduledValues(now);
    f.setValueAtTime(f.value, now);
    if (state === 'slow') { this.tempo = 0.5; this.pitch = 0.75; f.exponentialRampToValueAtTime(700, now + 0.25); }
    else if (state === 'muffled') { this.tempo = 1; this.pitch = 1; f.exponentialRampToValueAtTime(450, now + 0.6); }
    else {
      // En furia la música va un poco más rápida y aguda
      this.tempo = this.rageOn ? 1.12 : 1; this.pitch = this.rageOn ? 1.06 : 1;
      f.exponentialRampToValueAtTime(20000, now + 0.35);
    }
  }

  rage(on) {
    this.rageOn = on;
    if (!this.ctx) return;
    if (this.state === 'normal') this.setMusicState('normal');
    if (!on) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    this.tone('sawtooth', 80, t, 0.5, 0.3, b, 400, 0.45);
    this.tone('sine', 160, t, 0.35, 0.8, b, 40, 0.25);
    this.hiss(t, 0.4, 0.4, b, 'bandpass', 600, 1.5, 4000);
  }

  stumble() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    this.tone('triangle', 300, t, 0.25, 0.25, b, 120, 0.2);
    this.tone('triangle', 220, t + 0.12, 0.25, 0.2, b, 90, 0.2);
  }

  grab() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    this.tone('sawtooth', 140, t, 0.3, 0.3, b, 90, 0.25);
    this.hiss(t, 0.2, 0.4, b, 'lowpass', 900);
  }

  escape() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    [60, 67, 72].forEach((n, i) => this.tone('square', midi(n), t + i * 0.05, 0.15, 0.15, b));
    this.hiss(t, 0.2, 0.4, b, 'bandpass', 2000, 1, 500);
  }

  throwBottle() {
    if (!this.ctx) return;
    this.hiss(this.ctx.currentTime, 0.15, 0.2, this.sfxBus, 'bandpass', 700, 1.5, 1800);
  }

  deflect() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    this.tone('square', 900, t, 0.1, 0.25, b, 1400, 0.08);
    this.hiss(t, 0.06, 0.5, b, 'highpass', 3000);
  }

  shatter() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    for (let i = 0; i < 4; i++) this.tone('triangle', 2000 + Math.random() * 2500, t + i * 0.02, 0.08, 0.12, b);
    this.hiss(t, 0.15, 0.4, b, 'highpass', 4000);
  }

  // Obturador de cámara (selfie)
  shutter() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    this.hiss(t, 0.03, 0.5, b, 'bandpass', 3500, 2);
    this.hiss(t + 0.07, 0.05, 0.4, b, 'bandpass', 2500, 2);
  }

  heart() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [72, 76, 79, 84].forEach((n, i) => this.tone('triangle', midi(n), t + i * 0.06, 0.2, 0.2, this.sfxBus));
  }

  innocent() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    this.tone('square', midi(52), t, 0.25, 0.18, b);
    this.tone('square', midi(47), t + 0.18, 0.35, 0.18, b);
  }

  perfect() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    this.tone('sine', midi(88), t, 0.25, 0.25, b);
    this.tone('triangle', midi(95), t + 0.04, 0.2, 0.15, b);
  }

  // Jefe: entrada amenazante, o fanfarria al derrotarlo
  boss(defeated) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    if (defeated) {
      [60, 64, 67, 72, 76].forEach((n, i) => this.tone('square', midi(n), t + i * 0.08, 0.3, 0.14, b));
      return;
    }
    this.tone('sawtooth', 55, t, 1.2, 0.35, b, 40, 1);
    [45, 44, 43].forEach((n, i) => this.tone('square', midi(n), t + i * 0.25, 0.3, 0.15, b));
  }

  wave() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [64, 69, 76].forEach((n, i) => this.tone('sawtooth', midi(n), t + i * 0.08, 0.25, 0.1, this.sfxBus));
  }

  challenge() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [72, 79, 84, 88].forEach((n, i) => this.tone('square', midi(n), t + i * 0.07, 0.18, 0.12, this.sfxBus));
  }

  // Golpe contra la guardia: seco y metálico
  block(broke = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    if (broke) this.hiss(t, 0.25, 0.6, b, 'bandpass', 3000, 1, 500);
    this.tone('square', 620, t, 0.08, 0.25, b, 380, 0.06);
    this.tone('triangle', 1240, t, 0.12, 0.15, b);
    this.hiss(t, 0.05, 0.4, b, 'highpass', 2500);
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
    this.slowTimer = setTimeout(() => this.endSlowmo(), seconds * 1000);
  }

  // Vuelve a velocidad normal (se llama solo al terminar, o antes si la acción lenta se corta)
  endSlowmo() {
    if (!this.ctx) return;
    clearTimeout(this.slowTimer);
    if (this.state !== 'slow') return;
    this.tone('sine', 80, this.ctx.currentTime, 0.35, 0.18, this.sfxBus, 600, 0.3);
    this.setMusicState('normal');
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

  // Golpe de "FIGHT!": bombo enorme, ráfaga de ruido y acorde
  fight() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, b = this.sfxBus;
    this.tone('sine', 220, t, 0.6, 1, b, 38, 0.18);
    this.hiss(t, 0.5, 0.5, b, 'lowpass', 6000, 1, 300);
    for (const n of [57, 64, 69]) this.tone('sawtooth', midi(n), t, 0.45, 0.08, b);
  }

  gameOver() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [64, 60, 57, 52].forEach((n, i) => this.tone('square', midi(n), t + i * 0.16, 0.3, 0.12, this.sfxBus));
    this.setMusicState('muffled');
  }
}

export const sound = new Sound();
