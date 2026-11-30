import Phaser from 'phaser';
import { W, H, POPUP, TITLE_COLOR, FIGHT_TEXT } from '../config.js';
import { sound } from '../systems/Audio.js';
import { textStyle } from '../systems/Text.js';

const TITLE = '#' + TITLE_COLOR.toString(16).padStart(6, '0');
// En pantallas anchas (celulares) se deja más margen a los costados por el notch
const SIDE = W > 1920 ? 120 : 40;
const BAR_W = 520, BAR_H = 30;
// barra de FLOW: base oscura y relleno del mismo alto (sin borde); el texto es oscuro sobre el relleno y claro sobre la base
const FLOW_BASE = 0x1c1f2e, FLOW_FILL = 0xffd166, FLOW_FULL = 0xff1aa8, FLOW_TEXT_LIGHT = '#ffffff', FLOW_TEXT_DARK = '#24160a';
const CINE_H = 170;   // alto de cada franja de cine en remates

// HUD en su propia escena para que no le afecte el zoom ni el corrimiento de cámara.
export default class UIScene extends Phaser.Scene {
  constructor() { super('ui'); }

  create() {
    this.gameScene = this.scene.get('game');
    const txt = (x, y, s, size, color = '#ffffff', { strokeThickness = 8, ...extra } = {}) =>
      this.add.text(x, y, s, textStyle(size, color, strokeThickness, extra));
    this.txt = txt;
    // Carteles grandes: en el juego, detrás de los personajes (GameScene.textBack, en px de pantalla)
    const gs = this.gameScene;
    const back = (x, y, s, size, color, { strokeThickness = 8, ...extra } = {}) => {
      const t = gs.add.text(x, y, s, textStyle(size, color, strokeThickness, extra));
      gs.textBack.add(t);
      return t;
    };

    this.hearts = this.add.graphics();
    this.scoreText = txt(W - SIDE, 30, '0', 52).setOrigin(1, 0);
    this.bestText = txt(W - SIDE, 92, 'RÉCORD 0', 26, '#aab0c8').setOrigin(1, 0);
    // el récord, debajo del puntaje con aire entre los dos (medido en las letras: las cajas de texto tienen aire)
    this.bestText.setY(this.scoreText.y + this.inkRows(this.scoreText).bottom + 12 - this.inkRows(this.bestText).top);

    // Barra de poder arriba al centro
    // brillo detrás de la barra cuando está llena (late)
    this.powerGlow = this.add.rectangle(W / 2, 46, BAR_W + 16, BAR_H + 14, FLOW_FULL, 0.5).setVisible(false);
    this.powerBg = this.add.rectangle(W / 2, 46, BAR_W, BAR_H, FLOW_BASE, 0.85);
    this.powerFill = this.add.rectangle(W / 2 - BAR_W / 2, 46, BAR_W, BAR_H, FLOW_FILL).setOrigin(0, 0.5).setScale(0, 1);
    // dos copias del texto, recortadas donde termina el relleno (updateFlowLabel): clara sobre la base, oscura encima
    this.powerLabel = txt(W / 2, 46, 'SUPER FLOW', 22, FLOW_TEXT_LIGHT, { strokeThickness: 0 }).setOrigin(0.5);
    this.powerLabelDark = txt(W / 2, 46, 'SUPER FLOW', 22, FLOW_TEXT_DARK, { strokeThickness: 0 }).setOrigin(0.5);
    // centrado en la barra según las letras dibujadas (la caja del texto tiene más aire abajo: se veía bajo)
    const ink = this.inkRows(this.powerLabel), dy = 46 - (this.powerLabel.y - this.powerLabel.displayHeight / 2 + (ink.top + ink.bottom) / 2);
    for (const t of [this.powerLabel, this.powerLabelDark]) t.y += dy;
    this.powerHint = txt(W / 2, 92, '¡MANTENÉ APRETADOS LOS DOS LADOS!', 30, '#ffd166').setOrigin(0.5, 0).setVisible(false);
    this.tweens.add({ targets: this.powerHint, alpha: 0.4, duration: 300, yoyo: true, repeat: -1 });

    this.comboText = txt(W / 2, 136, '', 60, '#ffd166').setOrigin(0.5, 0);
    this.multText = txt(W / 2, 206, '', 30, '#ff7aa8').setOrigin(0.5, 0);

    // Flechas que muestran las dos zonas de toque
    this.hints = this.add.container(0, 0, [
      txt(SIDE + 30, H - 90, '◀', 60, '#ffffff').setOrigin(0.5).setAlpha(0.18),
      txt(W - SIDE - 30, H - 90, '▶', 60, '#ffffff').setOrigin(0.5).setAlpha(0.18),
    ]);

    // Agarre: "¡TOCÁ RÁPIDO!" con barra
    this.grabText = txt(W / 2, 290, '¡TOCÁ RÁPIDO!', 56, '#ff7aa8', { strokeThickness: 10 }).setOrigin(0.5).setVisible(false);
    this.grabBg = this.add.rectangle(W / 2, 360, 420, 26, 0x0b0d14, 0.85).setStrokeStyle(3, 0xff7aa8).setVisible(false);
    this.grabFill = this.add.rectangle(W / 2 - 205, 360, 410, 16, 0xff7aa8).setOrigin(0, 0.5).setScale(0, 1).setVisible(false);
    this.tweens.add({ targets: this.grabText, scale: 1.1, duration: 120, yoyo: true, repeat: -1 });

    // Jefe: barra de vida abajo al centro
    this.bossLabel = txt(W / 2, H - 120, 'JEFE', 26, '#ff3c5a', { strokeThickness: 6 }).setOrigin(0.5).setVisible(false);
    this.bossBg = this.add.rectangle(W / 2, H - 82, 720, 26, 0x0b0d14, 0.85).setStrokeStyle(3, 0xff3c5a).setVisible(false);
    this.bossFill = this.add.rectangle(W / 2 - 355, H - 82, 710, 16, 0xff3c5a).setOrigin(0, 0.5).setVisible(false);
    this.bigText = back(W / 2, H / 2 - 120, '', 150, '#ff3c5a', { strokeThickness: 18 }).setOrigin(0.5).setVisible(false);

    // Furia: bordes rojos que laten
    const edge = this.add.graphics().setDepth(3).setVisible(false);
    const R = 0xff2a1a, EW = 240;
    edge.fillGradientStyle(R, R, R, R, 0.6, 0, 0.6, 0).fillRect(0, 0, EW, H);
    edge.fillGradientStyle(R, R, R, R, 0, 0.6, 0, 0.6).fillRect(W - EW, 0, EW, H);
    edge.fillGradientStyle(R, R, R, R, 0.45, 0.45, 0, 0).fillRect(0, 0, W, 160);
    edge.fillGradientStyle(R, R, R, R, 0, 0, 0.45, 0.45).fillRect(0, H - 160, W, 160);
    this.rageEdge = edge;
    this.rageText = back(W / 2, H / 2 - 120, '¡MODO DIABLO!', 150, '#ff3c2a', { strokeThickness: 18 }).setOrigin(0.5).setVisible(false);

    this.hurtFlash = this.add.rectangle(W / 2, H / 2, W, H, 0xff1030, 0).setDepth(5);
    this.whiteFlash = this.add.rectangle(W / 2, H / 2, W, H, 0xffffff, 0).setDepth(5);
    this.barTop = this.add.rectangle(W / 2, 0, W, CINE_H, 0x000000).setOrigin(0.5, 0).setScale(1, 0).setDepth(4);
    this.barBottom = this.add.rectangle(W / 2, H, W, CINE_H, 0x000000).setOrigin(0.5, 1).setScale(1, 0).setDepth(4);

    // Pantallas de inicio y game over (todo en un contenedor para poder fundirlo junto)
    this.dim = this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 1);
    this.title = txt(W / 2, 290, 'DUKO FIGHTER', 170, TITLE, { strokeThickness: 14 }).setOrigin(0.5);
    this.divider = this.add.rectangle(W / 2, 440, 640, 4, TITLE_COLOR, 0.6);
    this.sub = txt(W / 2, 585, '', 28, '#e6e9f5', { align: 'center', lineSpacing: 14, strokeThickness: 6 }).setOrigin(0.5);
    this.cta = txt(W / 2, 790, '', 40, '#ffffff').setOrigin(0.5);
    this.tweens.add({ targets: this.cta, alpha: 0.35, duration: 600, yoyo: true, repeat: -1 });
    this.pcHint = txt(W / 2, 870, 'PC: FLECHAS O A / D  ·  ESPACIO = FLOW  ·  M = SONIDO', 20, '#7d84a8', { strokeThickness: 0 }).setOrigin(0.5);
    this.overlay = this.add.container(0, 0, [this.dim, this.title, this.divider, this.sub, this.cta, this.pcHint]).setDepth(8);

    this.fightText = back(W / 2, H / 2 - 60, 'FIGHT!', 290, TITLE, { strokeThickness: 24 }).setOrigin(0.5).setVisible(false);
    // WAVE N: del tamaño de FIGHT! y con la misma entrada (amarillo)
    this.waveText = back(W / 2, H / 2 - 60, 'WAVE 2', 290, '#ffd166', { strokeThickness: 24 }).setOrigin(0.5).setVisible(false);

    // Versión siempre visible, para que todos sepan qué build están probando
    this.versionText = txt(W / 2, H - 16, __APP_VERSION__, 22, '#ffffff', { strokeThickness: 5 }).setOrigin(0.5, 1).setAlpha(0.45).setDepth(10);
    this.muteText = txt(W - SIDE, H - 16, '', 22, '#ffffff', { strokeThickness: 5 }).setOrigin(1, 1).setAlpha(0.6).setDepth(10);
    this.onMuted(sound.muted);

    this.debugText = new URLSearchParams(location.search).has('debug')
      ? txt(SIDE, H - 150, '', 22, '#9cff57', { strokeThickness: 4 }) : null;

    // La interfaz de la partida va junta en un contenedor: en cámara lenta (remate o poder) se esconde con un fundido
    // y solo queda el cartel de la jugada (FINISH!...); vuelve al terminar (ver update)
    this.hud = this.add.container(0, 0, [this.hearts, this.scoreText, this.bestText, this.powerGlow, this.powerBg, this.powerFill,
      this.powerLabel, this.powerLabelDark, this.powerHint, this.comboText, this.multText, this.hints, this.bossLabel, this.bossBg, this.bossFill,
      this.versionText, this.muteText]).setDepth(2);

    const handlers = {
      hud: this.onHud, mode: this.onMode, hurt: this.onHurt, finisher: this.onFinisher,
      powerReady: this.onPowerReady, powerBlast: this.onPowerBlast, muted: this.onMuted, rage: this.onRage,
      grab: this.onGrab, boss: this.onBoss, wave: this.onWave, announce: this.onAnnounce, paused: this.onPaused,
    };
    const ev = this.game.events;
    for (const [name, fn] of Object.entries(handlers)) ev.on(name, fn, this);
    this.events.once('shutdown', () => { for (const [name, fn] of Object.entries(handlers)) ev.off(name, fn, this); });

    const hud = this.gameScene.hud();
    this.onHud(hud);
    this.onMode(hud.mode, hud);
  }

  onHud(h) {
    this.drawHearts(h.lives, h.maxLives);
    // el puntaje "rueda" hasta el nuevo valor (update); al empezar otra partida, de una
    this.scoreTarget = h.score;
    if (this.scoreShown == null || h.score < this.scoreShown) { this.scoreShown = h.score; this.scoreText.setText(h.score.toLocaleString('es-AR')); }
    this.bestText.setText('RÉCORD ' + h.best.toLocaleString('es-AR'));
    const showCombo = h.combo >= 2;
    this.comboText.setText(showCombo ? 'COMBO x' + h.combo : '');
    this.multText.setText(h.mult > 1 ? 'x' + h.mult : '');   // con SCORE.multiplier apagado, mult es siempre 1: no se ve
    if (showCombo) {
      this.tweens.killTweensOf(this.comboText);
      this.comboText.setScale(1.25);
      this.tweens.add({ targets: this.comboText, scale: 1, duration: 120, ease: 'Back.out' });
    }
    this.setPower(h.power);
  }

  setPower(p) {
    this.tweens.killTweensOf(this.powerFill);
    this.tweens.add({ targets: this.powerFill, scaleX: p, duration: 150, ease: 'Quad.out' });
    const full = p >= 1;
    this.powerHint.setVisible(full);
    this.powerFill.setFillStyle(full ? FLOW_FULL : FLOW_FILL);
    // llena: brillo que late detrás de la barra
    if (full && !this.powerGlow.visible) {
      this.powerGlow.setVisible(true).setAlpha(0.2);
      this.tweens.add({ targets: this.powerGlow, alpha: 0.75, duration: 380, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    } else if (!full && this.powerGlow.visible) {
      this.tweens.killTweensOf(this.powerGlow);
      this.powerGlow.setVisible(false);
    }
  }

  onPowerReady() {
    this.tweens.add({ targets: [this.powerLabel, this.powerLabelDark], scale: 1.2, duration: 120, yoyo: true, repeat: 2 });
  }

  onPowerBlast() {
    this.tweens.killTweensOf(this.whiteFlash);
    this.whiteFlash.setFillStyle(0xffffff, 0.8);
    this.tweens.add({ targets: this.whiteFlash, fillAlpha: 0, duration: 450 });
  }

  onRage(on) {
    const e = this.rageEdge, f = this.rageText;
    this.tweens.killTweensOf(e);
    if (!on) {
      if (e.visible) this.tweens.add({ targets: e, alpha: 0, duration: 400, onComplete: () => e.setVisible(false) });
      return;
    }
    e.setVisible(true).setAlpha(0);
    this.tweens.add({ targets: e, alpha: 1, duration: 150 });
    this.tweens.add({ targets: e, alpha: 0.45, delay: 150, duration: 220, yoyo: true, repeat: -1 });
    this.tweens.killTweensOf(f);
    f.setVisible(true).setAlpha(0).setScale(2.2);
    this.tweens.add({ targets: f, alpha: 1, scale: 1, duration: 200, ease: 'Back.out' });
    this.tweens.add({ targets: f, alpha: 0, scale: 1.3, delay: 600, duration: 250, ease: 'Quad.in', onComplete: () => f.setVisible(false) });
  }

  onGrab(g) {
    const on = !!g;
    for (const o of [this.grabText, this.grabBg, this.grabFill]) o.setVisible(on);
    if (on) this.grabFill.setScale(g.taps / g.need, 1);
  }

  onBoss(b) {
    const on = !!b;
    for (const o of [this.bossLabel, this.bossBg, this.bossFill]) o.setVisible(on);
    if (!on) return;
    this.tweens.killTweensOf(this.bossFill);
    this.tweens.add({ targets: this.bossFill, scaleX: Math.max(0, b.hp / b.max), duration: 150 });
    if (b.intro) this.showBig('¡JEFE!', '#ff3c5a');
  }

  onWave(n) { this.waveText.setText('WAVE ' + n); this.slam(this.waveText, false); }

  // Carteles de la jugada (FINISH!, ¡PODER!...): arriba al centro, en blanco, con la misma animación que los puntos
  // (POPUP), detrás de los personajes y en px de pantalla (GameScene.textBack), así el zoom de la cámara lenta no los corta
  onAnnounce(text, size) {
    const y = H * POPUP.announceY, gs = this.gameScene;
    const t = gs.add.text(W / 2, y, text, textStyle(size, POPUP.text)).setOrigin(0.5).setScale(0.6);
    gs.textBack.add(t);
    this.tweens.add({ targets: t, scale: 1, duration: 160, ease: 'Back.out' });
    this.tweens.add({ targets: t, y: y - POPUP.rise * 0.6, duration: POPUP.time * 1000, ease: 'Sine.out' });
    this.tweens.add({ targets: t, alpha: 0, delay: (POPUP.time - POPUP.fade) * 1000, duration: POPUP.fade * 1000, onComplete: () => t.destroy() });
  }

  // Cartel grande al centro que entra y se va
  showBig(text, color) {
    const f = this.bigText;
    this.tweens.killTweensOf(f);
    f.setText(text).setColor(color).setVisible(true).setAlpha(0).setScale(2);
    this.tweens.add({ targets: f, alpha: 1, scale: 1, duration: 220, ease: 'Back.out' });
    this.tweens.add({ targets: f, alpha: 0, scale: 1.3, delay: 900, duration: 300, ease: 'Quad.in', onComplete: () => f.setVisible(false) });
  }

  // Primera y última fila con letras dibujadas en el canvas de un texto (px desde arriba del texto, en pantalla)
  inkRows(text) {
    const c = text.canvas, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let top = -1, bottom = -1;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 40) { if (top < 0) top = y; bottom = y; break; }
    }
    const k = text.displayHeight / c.height;
    return top < 0 ? { top: 0, bottom: text.displayHeight } : { top: top * k, bottom: (bottom + 1) * k };
  }

  // Pausa (GameScene.pauseGame): pantalla oscura con PAUSA; tocar o cualquier tecla sigue
  onPaused(on) {
    if (!on) { this.overlay.setVisible(false); return; }
    this.tweens.killTweensOf(this.overlay);
    this.overlay.setVisible(true).setAlpha(1);
    this.dim.setFillStyle(0x000000, 0.6);
    this.title.setText('PAUSA');
    this.divider.setVisible(true);
    this.sub.setText('');
    this.pcHint.setVisible(false);
    this.cta.setText('TOCÁ PARA SEGUIR');
    const go = () => { this.input.off('pointerdown', go); this.input.keyboard?.off('keydown', go); this.gameScene.resumeGame(); };
    // un instante después, para que el toque que la causó (si hubo) no la saque
    this.time.delayedCall(150, () => { this.input.once('pointerdown', go); this.input.keyboard?.once('keydown', go); });
  }

  onMuted(muted) {
    this.muteText.setText(muted ? 'SIN SONIDO (M)' : 'SONIDO (M)');
  }

  onMode(mode, h) {
    const prev = this.mode;
    this.mode = mode;
    const overlay = mode === 'ready' || mode === 'over';
    this.hints.setVisible(!overlay);

    if (mode === 'intro') {
      // Al tocar: el negro y el texto se funden mientras la cámara se aleja
      this.tweens.killTweensOf(this.overlay);
      this.tweens.add({
        targets: this.overlay, alpha: 0, duration: 650, ease: 'Quad.in',
        onComplete: () => this.overlay.setVisible(false).setAlpha(1),
      });
      return;
    }
    if (mode === 'playing') {
      this.overlay.setVisible(false);
      if (prev === 'intro') this.showFight();
      return;
    }

    this.tweens.killTweensOf(this.overlay);
    this.overlay.setVisible(true).setAlpha(1);
    if (mode === 'ready') {
      this.dim.setFillStyle(0x000000, 1);
      this.sub.setY(585);   // (el game over lo corre)
      this.title.setText('DUKO FIGHTER');
      this.divider.setVisible(true);
      this.sub.setText(
        'TOCÁ IZQUIERDA O DERECHA PARA PEGAR\n' +
        'CERCA: PIÑA  ·  LEJOS: PATADA\n' +
        'ENCADENÁ GOLPES PARA REMATAR\n' +
        'FLOW LLENO: MANTENÉ LOS DOS LADOS');
      this.cta.setText('TOCÁ PARA EMPEZAR');
      this.pcHint.setVisible(true);
    } else if (mode === 'over') {
      // el oscurecido va por encima de todo (juego e interfaz) y los textos del final encima de él; entra con un fundido
      this.dim.setFillStyle(0x000000, 0.6);
      this.title.setText('GAME OVER');
      this.divider.setVisible(true);
      this.overlay.setAlpha(0);
      this.tweens.add({ targets: this.overlay, alpha: 1, duration: 300 });
      this.sub.setText(
        'PUNTAJE ' + h.score.toLocaleString('es-AR') + (h.newBest ? '  ·  ¡NUEVO RÉCORD!' : '') +
        '\nENEMIGOS ' + h.kills + '  ·  MEJOR COMBO ' + h.maxCombo);
      // el puntaje, debajo de la raya a la misma distancia que GAME OVER queda arriba (medido en las letras dibujadas,
      // no en la caja del texto, que tiene aire arriba y abajo)
      const t = this.inkRows(this.title), s = this.inkRows(this.sub);
      const gap = (this.divider.y - this.divider.height / 2) - (this.title.y - this.title.displayHeight * this.title.originY + t.bottom);
      this.sub.setY(this.divider.y + this.divider.height / 2 + gap - s.top + this.sub.displayHeight * this.sub.originY);
      this.pcHint.setVisible(false);
      this.cta.setText('');
      this.time.delayedCall(800, () => { if (this.mode === 'over') this.cta.setText('TOCÁ PARA REINTENTAR'); });
    }
  }

  // Cartel de FIGHT! cuando la cámara termina de alejarse: entra por delante de Duki, se acomoda detrás y al irse
  // vuelve a pasar por delante
  showFight() { this.slam(this.fightText, true); }

  // Entrada de cartel grande (FIGHT!, WAVE): desde muy grande, golpe seco detrás de Duki y sale hacia la cámara.
  // sound: el golpe de FIGHT! (WAVE ya tiene su sonido al empezar la oleada)
  slam(f, withSound) {
    const gs = this.gameScene, F = FIGHT_TEXT;
    const layer = (front) => {
      const to = front ? gs.textFront : gs.textBack;
      if (f.parentContainer === to) return;
      f.parentContainer?.remove(f);
      to.add(f);
    };
    this.tweens.killTweensOf(f);
    layer(true);
    f.setVisible(true).setAlpha(0).setScale(F.from);
    // entra acelerando (sin rebote: golpe seco) y pasa detrás de Duki enseguida
    this.tweens.add({ targets: f, alpha: 1, duration: F.inTime * 300 });
    this.tweens.add({
      targets: f, scale: 1, duration: F.inTime * 1000, ease: 'Cubic.in',
      onUpdate: (tw) => { if (tw.data[0].progress >= F.backAt) layer(false); },
      onComplete: () => {
        layer(false);
        if (withSound) sound.fight();
        gs.cameras.main.shake(F.shake[0], F.shake[1]);
        // vuelve hacia la cámara rápido: pasa delante de Duki apenas arranca y se va
        this.tweens.add({
          targets: f, scale: F.to, delay: F.hold * 1000, duration: F.outTime * 1000, ease: 'Quad.in',
          onUpdate: (tw) => {
            const p = tw.data[0].progress;   // sin contar la espera (tw.progress la incluye)
            if (p >= F.frontAt) layer(true);
            f.setAlpha(p < 0.5 ? 1 : 1 - (p - 0.5) / 0.5);
          },
          onComplete: () => { f.setVisible(false); layer(false); },
        });
      },
    });
  }

  // Golpe recibido: destello rojo fuerte en toda la pantalla, dos pulsos
  onHurt() {
    // los corazones tiemblan
    this.tweens.killTweensOf(this.hearts);
    this.hearts.x = 0;
    this.tweens.add({ targets: this.hearts, x: { from: -9, to: 9 }, duration: 45, yoyo: true, repeat: 3, onComplete: () => { this.hearts.x = 0; } });
    this.tweens.killTweensOf(this.hurtFlash);
    this.hurtFlash.setFillStyle(0xff1030, 0.55);
    this.tweens.add({
      targets: this.hurtFlash, fillAlpha: 0, duration: 160, ease: 'Quad.in',
      onComplete: () => {
        this.hurtFlash.setFillStyle(0xff1030, 0.35);
        this.tweens.add({ targets: this.hurtFlash, fillAlpha: 0, duration: 380 });
      },
    });
  }

  // Remate o poder: franjas de cine que entran y salen
  onFinisher(total = 0.6) {
    for (const bar of [this.barTop, this.barBottom]) {
      this.tweens.killTweensOf(bar);
      bar.setScale(1, 0);
      this.tweens.add({ targets: bar, scaleY: 1, duration: 140, yoyo: true, hold: Math.max(100, total * 1000 - 280), ease: 'Quad.out' });
    }
  }

  drawHearts(lives, max) {
    const g = this.hearts;
    g.clear();
    for (let i = 0; i < max; i++) {
      const x = SIDE + 30 + i * 78, y = 64, on = i < lives;
      g.fillStyle(on ? 0xff3c5a : 0x2a2d3d, 1);
      g.fillCircle(x - 14, y - 8, 17).fillCircle(x + 14, y - 8, 17);
      g.fillTriangle(x - 30, y - 2, x + 30, y - 2, x, y + 30);
    }
  }

  // El texto de la barra: la copia oscura se ve sobre el relleno y la clara sobre la base (cortadas donde termina)
  updateFlowLabel() {
    const edge = this.powerFill.x + BAR_W * this.powerFill.scaleX;
    for (const [t, dark] of [[this.powerLabel, false], [this.powerLabelDark, true]]) {
      const w = t.width, left = t.x - t.displayWidth * t.originX;
      const cut = Phaser.Math.Clamp((edge - left) / t.scaleX, 0, w);
      if (dark) t.setCrop(0, 0, cut, t.height); else t.setCrop(cut, 0, w - cut, t.height);
    }
  }

  update(time, delta) {
    this.updateFlowLabel();
    if (this.scoreTarget != null && this.scoreShown !== this.scoreTarget) {
      const d = this.scoreTarget - this.scoreShown;
      this.scoreShown = Math.abs(d) < 1 ? this.scoreTarget : this.scoreShown + Math.sign(d) * Math.max(1, Math.abs(d) * (1 - Math.pow(0.85, delta / 16.7)));
      this.scoreText.setText(Math.round(this.scoreShown).toLocaleString('es-AR'));
    }
    // En cámara lenta la interfaz se va (rápido) y después vuelve (más despacio); también mientras Duki festeja (el zoom
    // del festejo: vuelve cuando la cámara se aleja) y al morir (no hace falta y molesta en la pantalla final; vuelve
    // al empezar otra partida)
    const g0 = this.gameScene, now = g0.now(), festejo = !!g0.festCam && now < g0.festCam.until;
    const slow = g0.mode === 'over' || (g0.mode === 'playing' && (now < g0.slowUntil || !!g0.powerCam || festejo));
    const target = slow ? 0 : 1, rate = slow ? 1 / POPUP.hudOut : 1 / POPUP.hudIn;
    const a = this.hud.alpha;
    if (a !== target) this.hud.setAlpha(a < target ? Math.min(target, a + rate * delta / 1000) : Math.max(target, a - rate * delta / 1000));
    if (!this.debugText) return;
    const g = this.gameScene;
    this.debugText.setText(
      `fps ${Math.round(this.game.loop.actualFps)}  ·  enemigos ${g.enemies.length}  ·  muertes ${g.kills}  ·  ancho ${W}\n` +
      `intervalo ${g.spawnInterval().toFixed(2)}s  ·  vel x${g.mods().speedMul.toFixed(2)}  ·  ataque x${g.mods().attackMul.toFixed(2)}` +
      `  ·  furia ${g.rage ? (g.rageUntil - g.now()).toFixed(1) + 's' : 'lista en ' + Math.max(0, g.rageReadyAt - g.now()).toFixed(1) + 's'}`);
  }
}
