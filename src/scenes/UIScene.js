import Phaser from 'phaser';
import { W, H, POPUP, TITLE_COLOR, FIGHT_TEXT, RAGE_TEXT } from '../config.js';
import { sound } from '../systems/Audio.js';
import { textStyle } from '../systems/Text.js';

const TITLE = '#' + TITLE_COLOR.toString(16).padStart(6, '0');
// En pantallas anchas (celulares) se deja más margen a los costados por el notch
const SIDE = W > 1920 ? 120 : 40;
const BAR_W = 520, BAR_H = 30;
// barra de FLOW: base oscura y relleno del mismo alto (sin borde); el texto es oscuro sobre el relleno y claro sobre la base
const FLOW_BASE = 0x000000, FLOW_BASE_ALPHA = 0.45, FLOW_FILL = 0xd9c47e, FLOW_FULL = 0xffa21a, FLOW_TEXT_LIGHT = '#ffffff', FLOW_TEXT_DARK = '#24160a';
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

    // corazones: uno por vida, cada uno con su base vacía y su relleno (para animarlos de a uno)
    this.hearts = this.add.container(0, 0);
    this.heartIcons = [];
    // la oleada, debajo de los corazones (pedido del usuario)
    this.waveLabel = txt(SIDE, 106, 'WAVE 1', 30, '#aab0c8', { font: 'chico' }).setOrigin(0, 0);
    this.scoreText = txt(W - SIDE, 30, '0', 52, '#ffffff', { font: 'chico' }).setOrigin(1, 0);
    this.bestText = txt(W - SIDE, 92, 'RÉCORD 0', 26, '#aab0c8', { font: 'chico' }).setOrigin(1, 0);
    // el récord, debajo del puntaje con aire entre los dos (medido en las letras: las cajas de texto tienen aire)
    this.bestText.setY(this.scoreText.y + this.inkRows(this.scoreText).bottom + 12 - this.inkRows(this.bestText).top);

    // Barra de poder arriba al centro
    // llena: un blanco encima del relleno que parpadea (powerGlow; antes era un brillo fucsia detrás)
    this.powerGlow = this.add.rectangle(W / 2, 46, BAR_W, BAR_H, 0xffffff, 1).setAlpha(0).setVisible(false);
    this.powerBg = this.add.rectangle(W / 2, 46, BAR_W, BAR_H, FLOW_BASE, FLOW_BASE_ALPHA);   // negro transparente
    this.powerFill = this.add.rectangle(W / 2 - BAR_W / 2, 46, BAR_W, BAR_H, FLOW_FILL).setOrigin(0, 0.5).setScale(0, 1);
    // dos copias del texto, recortadas donde termina el relleno (updateFlowLabel): clara sobre la base, oscura encima
    this.powerLabel = txt(W / 2, 46, 'SUPER FLOW', 22, FLOW_TEXT_LIGHT, { strokeThickness: 0, font: 'chico' }).setOrigin(0.5);
    this.powerLabelDark = txt(W / 2, 46, 'SUPER FLOW', 22, FLOW_TEXT_DARK, { strokeThickness: 0, font: 'chico' }).setOrigin(0.5);
    // centrado en la barra según las letras dibujadas (la caja del texto tiene más aire abajo: se veía bajo)
    const ink = this.inkRows(this.powerLabel), dy = 46 - (this.powerLabel.y - this.powerLabel.displayHeight / 2 + (ink.top + ink.bottom) / 2);
    for (const t of [this.powerLabel, this.powerLabelDark]) t.y += dy;
    this.powerHint = txt(W / 2, 92, '¡Mantené apretados los dos lados!', 30, '#ffd166', { font: 'calle' }).setOrigin(0.5, 0).setVisible(false);
    this.tweens.add({ targets: this.powerHint, alpha: 0.4, duration: 300, yoyo: true, repeat: -1 });

    this.comboText = txt(W / 2, 136, '', 60, '#ffd166', { font: 'chico' }).setOrigin(0.5, 0);
    this.multText = txt(W / 2, 206, '', 30, '#ff7aa8', { font: 'chico' }).setOrigin(0.5, 0);

    // Flechas que muestran las dos zonas de toque
    this.hints = this.add.container(0, 0, [
      txt(SIDE + 30, H - 90, '◀', 60, '#ffffff').setOrigin(0.5).setAlpha(0.18),
      txt(W - SIDE - 30, H - 90, '▶', 60, '#ffffff').setOrigin(0.5).setAlpha(0.18),
    ]);

    // Agarre: "¡Movete rápido!" con barra
    // (barra sin borde: base blanca transparente y el relleno del mismo alto; texto y relleno en amarillo fuerte)
    const GW = 280, GH = 18, GRAB_COLOR = 0xffd000;
    this.grabColor = GRAB_COLOR;
    this.grabText = txt(W / 2, 300, '¡Movete rápido!', 42, '#ffd000', { strokeThickness: 10, font: 'calle' }).setOrigin(0.5).setVisible(false);
    this.grabBg = this.add.rectangle(W / 2, 360, GW, GH, 0xffffff, 0.3).setVisible(false);
    this.grabFill = this.add.rectangle(W / 2 - GW / 2, 360, GW, GH, GRAB_COLOR).setOrigin(0, 0.5).setScale(0, 1).setVisible(false);
    this.tweens.add({ targets: this.grabText, scale: 1.1, duration: 120, yoyo: true, repeat: -1 });

    // Jefe: barra de vida abajo al centro
    this.bossLabel = txt(W / 2, H - 120, 'JEFE', 26, '#ff3c5a', { strokeThickness: 6, font: 'chico' }).setOrigin(0.5).setVisible(false);
    this.bossBg = this.add.rectangle(W / 2, H - 82, 720, 26, 0x0b0d14, 0.85).setStrokeStyle(3, 0xff3c5a).setVisible(false);
    this.bossFill = this.add.rectangle(W / 2 - 355, H - 82, 710, 16, 0xff3c5a).setOrigin(0, 0.5).setVisible(false);
    this.bigText = back(W / 2, H / 2 - 120, '', 150, '#ff3c5a', { strokeThickness: 18, font: 'cartel' }).setOrigin(0.5).setVisible(false);

    // Furia: bordes rojos que laten
    const edge = this.add.graphics().setDepth(3).setVisible(false);
    const R = 0xff2a1a, EW = 240;
    edge.fillGradientStyle(R, R, R, R, 0.6, 0, 0.6, 0).fillRect(0, 0, EW, H);
    edge.fillGradientStyle(R, R, R, R, 0, 0.6, 0, 0.6).fillRect(W - EW, 0, EW, H);
    edge.fillGradientStyle(R, R, R, R, 0.45, 0.45, 0, 0).fillRect(0, 0, W, 160);
    edge.fillGradientStyle(R, R, R, R, 0, 0, 0.45, 0.45).fillRect(0, H - 160, W, 160);
    this.rageEdge = edge;
    this.rageText = back(W / 2, H / 2 + RAGE_TEXT.y, RAGE_TEXT.text, RAGE_TEXT.size, RAGE_TEXT.color, { strokeThickness: 24, font: 'cartel' }).setOrigin(0.5).setVisible(false);

    this.hurtFlash = this.add.rectangle(W / 2, H / 2, W, H, 0xff1030, 0).setDepth(5);
    this.whiteFlash = this.add.rectangle(W / 2, H / 2, W, H, 0xffffff, 0).setDepth(5);
    this.barTop = this.add.rectangle(W / 2, 0, W, CINE_H, 0x000000).setOrigin(0.5, 0).setScale(1, 0).setDepth(4);
    this.barBottom = this.add.rectangle(W / 2, H, W, CINE_H, 0x000000).setOrigin(0.5, 1).setScale(1, 0).setDepth(4);

    // Pantallas de inicio y game over (todo en un contenedor para poder fundirlo junto)
    this.dim = this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 1);
    this.title = txt(W / 2, 290, 'DUKO FIGHTER', 170, TITLE, { strokeThickness: 14, font: 'cartel' }).setOrigin(0.5);
    this.divider = this.add.rectangle(W / 2, 440, 640, 4, TITLE_COLOR, 0.6);
    this.sub = txt(W / 2, 585, '', 28, '#e6e9f5', { align: 'center', lineSpacing: 14, strokeThickness: 6, font: 'chico' }).setOrigin(0.5);
    this.cta = txt(W / 2, 790, '', 34, '#ffffff', { font: 'cartel' }).setOrigin(0.5);
    this.tweens.add({ targets: this.cta, alpha: 0.35, duration: 600, yoyo: true, repeat: -1 });
    this.pcHint = txt(W / 2, 870, 'PC: FLECHAS O A / D  ·  ESPACIO = FLOW  ·  M = SONIDO', 20, '#7d84a8', { strokeThickness: 0, font: 'chico' }).setOrigin(0.5);
    this.overlay = this.add.container(0, 0, [this.dim, this.title, this.divider, this.sub, this.cta, this.pcHint]).setDepth(8);

    this.fightText = back(W / 2, H / 2 - 60, 'FIGHT!', 290, TITLE, { strokeThickness: 24, font: 'cartel' }).setOrigin(0.5).setVisible(false);
    // WAVE N: del tamaño de FIGHT! y con la misma entrada (amarillo)
    this.waveText = back(W / 2, H / 2 - 60, 'WAVE 2', 290, '#ffd166', { strokeThickness: 24, font: 'cartel' }).setOrigin(0.5).setVisible(false);

    // Versión siempre visible, para que todos sepan qué build están probando
    this.versionText = txt(W / 2, H - 16, __APP_VERSION__, 22, '#ffffff', { strokeThickness: 5, font: 'chico' }).setOrigin(0.5, 1).setAlpha(0.45).setDepth(10);
    this.muteText = txt(W - SIDE, H - 16, '', 22, '#ffffff', { strokeThickness: 5, font: 'chico' }).setOrigin(1, 1).setAlpha(0.6).setDepth(10);
    this.onMuted(sound.muted);

    this.debugText = new URLSearchParams(location.search).has('debug')
      ? txt(SIDE, H - 150, '', 22, '#9cff57', { strokeThickness: 4, font: 'chico' }) : null;

    // La interfaz de la partida va junta en un contenedor: en cámara lenta (remate o poder) se esconde con un fundido
    // y solo queda el cartel de la jugada (FINISH!...); vuelve al terminar (ver update)
    this.hud = this.add.container(0, 0, [this.hearts, this.waveLabel, this.scoreText, this.bestText, this.powerBg, this.powerFill, this.powerGlow,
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
    // (la oleada nueva aparece recién con su cartel: onWave; acá solo al empezar otra partida)
    if (!this.waveShown || (h.wave ?? 1) < this.waveShown) { this.waveShown = h.wave ?? 1; this.waveLabel.setText('WAVE ' + this.waveShown); }
    const showCombo = h.combo >= 2;
    this.multText.setText(h.mult > 1 ? 'x' + h.mult : '');   // con SCORE.multiplier apagado, mult es siempre 1: no se ve
    if (showCombo && h.combo !== this.comboLast) {
      this.tweens.killTweensOf(this.comboText);
      this.comboText.setText('COMBO x' + h.combo).setAlpha(1).setScale(1.25);
      this.tweens.add({ targets: this.comboText, scale: 1, duration: 120, ease: 'Back.out' });
    } else if (!showCombo && this.comboLast >= 2) {
      // se cortó: el último número se queda un momento y se desvanece suave (antes desaparecía de golpe)
      this.tweens.killTweensOf(this.comboText);
      this.comboText.setScale(1);
      this.tweens.add({ targets: this.comboText, alpha: 0, delay: POPUP.comboHold * 1000, duration: POPUP.comboFade * 1000,
        onComplete: () => this.comboText.setText('').setAlpha(1) });
    }
    this.comboLast = h.combo;
    this.setPower(h.power);
  }

  setPower(p) {
    this.tweens.killTweensOf(this.powerFill);
    this.tweens.add({ targets: this.powerFill, scaleX: p, duration: 150, ease: 'Quad.out' });
    const full = p >= 1;
    this.powerHint.setVisible(full);
    this.powerFill.setFillStyle(full ? FLOW_FULL : FLOW_FILL);
    // llena: amarillo anaranjado que parpadea con blanco
    if (full && !this.powerGlow.visible) {
      this.powerGlow.setVisible(true).setAlpha(0);
      this.tweens.add({ targets: this.powerGlow, alpha: 0.8, duration: 160, yoyo: true, hold: 60, repeatDelay: 220, repeat: -1, ease: 'Quad.out' });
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
    // Cruza de izquierda a derecha (de afuera a afuera): rápido, muy lento en el medio sin quedarse quieto, rápido
    this.tweens.killTweensOf(f);
    const R = RAGE_TEXT, half = f.width / 2 + 40;
    const ease = (p) => {
      const q = 2 * p - 1;
      return R.slow * p + (1 - R.slow) * (0.5 + 0.5 * Math.sign(q) * Math.pow(Math.abs(q), R.curve));
    };
    f.setVisible(true).setAlpha(1).setScale(1).setX(-half);
    this.tweens.add({ targets: f, x: W + half, duration: R.time * 1000, ease, onComplete: () => f.setVisible(false).setX(W / 2) });
  }

  // Barra del agarre. g.done: zafaste: se llena, se pone blanca y desaparece
  onGrab(g) {
    const parts = [this.grabText, this.grabBg, this.grabFill];
    // (el texto tiene su latido propio en loop: no se le matan los tweens, solo se corta el fundido)
    this.grabFade?.stop();
    this.grabFade = null;
    if (g?.done) {
      this.grabFill.setScale(1, 1).setFillStyle(0xffffff);
      this.grabFade = this.tweens.add({
        targets: parts, alpha: 0, delay: 140, duration: 260, ease: 'Quad.in',
        onComplete: () => { for (const o of parts) o.setVisible(false).setAlpha(1); this.grabFill.setFillStyle(this.grabColor); },
      });
      return;
    }
    const on = !!g;
    if (on && (!this.grabFill.visible || this.grabFill.fillColor !== this.grabColor)) {
      // empieza un agarre: vuelve a su color (por si venía del blanco del anterior)
      for (const o of parts) o.setAlpha(1);
      this.grabFill.setFillStyle(this.grabColor);
    }
    for (const o of parts) o.setVisible(on);
    if (on) this.grabFill.setScale(Math.min(1, g.taps / g.need), 1);
  }

  onBoss(b) {
    const on = !!b;
    for (const o of [this.bossLabel, this.bossBg, this.bossFill]) o.setVisible(on);
    if (!on) return;
    this.tweens.killTweensOf(this.bossFill);
    this.tweens.add({ targets: this.bossFill, scaleX: Math.max(0, b.hp / b.max), duration: 150 });
    if (b.intro) this.showBig('¡JEFE!', '#ff3c5a');
  }

  onWave(n) { this.waveText.setText('WAVE ' + n); this.waveShown = n; this.waveLabel.setText('WAVE ' + n); this.slam(this.waveText, false, () => this.gameScene.festejoRelease()); }   // Duki deja el festejo mientras el cartel lo tapa

  // Carteles de la jugada (FINISH!, ¡PODER!...): arriba al centro, en blanco, con la misma animación que los puntos
  // (POPUP), detrás de los personajes y en px de pantalla (GameScene.textBack), así el zoom de la cámara lenta no los corta
  // Con 'at' (función que da un punto del mundo, ej. arriba de la cabeza de Duki) lo sigue en cada cuadro aunque la
  // cámara se mueva (update); si no, arriba al centro
  onAnnounce(text, size, color = POPUP.text, at = null) {
    const y = H * POPUP.announceY, gs = this.gameScene;
    const t = gs.add.text(W / 2, y, text, textStyle(size, color, 8, { font: 'cartel' })).setOrigin(0.5).setScale(0.6);
    gs.textBack.add(t);
    this.tweens.add({ targets: t, scale: 1, duration: 160, ease: 'Back.out' });
    if (at) {
      t.anchor = { at, rise: 0 };
      (this.anchored ??= []).push(t);
      this.placeAnchored(t);
      this.tweens.add({ targets: t.anchor, rise: -POPUP.rise * 0.6, duration: POPUP.time * 1000, ease: 'Sine.out' });
    } else this.tweens.add({ targets: t, y: y - POPUP.rise * 0.6, duration: POPUP.time * 1000, ease: 'Sine.out' });
    this.tweens.add({ targets: t, alpha: 0, delay: (POPUP.time - POPUP.fade) * 1000, duration: POPUP.fade * 1000, onComplete: () => t.destroy() });
  }

  // un cartel pegado a un punto del mundo: a px de pantalla con la cámara del juego (zoom, corrimiento, inclinación)
  placeAnchored(t) {
    // (cam.matrix no incluye el scroll: se resta antes)
    const cam = this.gameScene.cameras.main, m = cam.matrix, p = t.anchor.at(), x = p.x - cam.scrollX, y = p.y - cam.scrollY;
    const sx = x * m.a + y * m.c + m.e, sy = x * m.b + y * m.d + m.f;
    t.setPosition(sx, Math.max(t.displayHeight * 0.6, sy + t.anchor.rise));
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
    this.cta.setText('Tocá para seguir');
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
      this.cta.setText('Tocá para empezar');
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
      this.time.delayedCall(800, () => { if (this.mode === 'over') this.cta.setText('Tocá para reintentar'); });
    }
  }

  // Cartel de FIGHT! cuando la cámara termina de alejarse: entra por delante de Duki, se acomoda detrás y al irse
  // vuelve a pasar por delante
  showFight() { this.slam(this.fightText, true); }

  // Entrada de cartel grande (FIGHT!, WAVE): desde muy grande, golpe seco detrás de Duki y sale hacia la cámara.
  // sound: el golpe de FIGHT! (WAVE ya tiene su sonido al empezar la oleada)
  slam(f, withSound, onBehind) {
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
    // con onBehind (WAVE N después del festejo) se queda delante más tiempo y avisa mientras tapa a Duki
    const backAt = onBehind ? F.coverBackAt : F.backAt;
    this.tweens.add({
      targets: f, scale: 1, duration: F.inTime * 1000, ease: 'Cubic.in',
      onUpdate: (tw) => {
        const p = tw.data[0].progress;
        if (onBehind && p >= F.coverAt) { const cb = onBehind; onBehind = null; cb(); }   // lo tapa: cambia de pose (una sola vez)
        if (p >= backAt) layer(false);
      },
      onComplete: () => {
        layer(false);
        if (onBehind) { const cb = onBehind; onBehind = null; cb(); }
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
    this.tweens.add({ targets: this.hearts, x: { from: -12, to: 12 }, duration: 45, yoyo: true, repeat: 5, onComplete: () => { this.hearts.x = 0; } });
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

  // Un corazón dibujado alrededor de (0, 0)
  heartShape(color, alpha = 1) {
    const g = this.add.graphics();
    g.fillStyle(color, alpha);
    g.fillCircle(-14, -13, 17).fillCircle(14, -13, 17);
    g.fillTriangle(-30, -7, 30, -7, 0, 25);
    return g;
  }

  // Corazones: al perder una vida el que se vacía revienta (crece blanco y se desvanece) y al ganar una el nuevo
  // aparece con un rebote. Con la última vida, el que queda late como un corazón
  drawHearts(lives, max) {
    while (this.heartIcons.length < max) {
      const i = this.heartIcons.length, x = SIDE + 30 + i * 78, y = 69;
      const base = this.heartShape(0x2a2d3d).setPosition(x, y), fill = this.heartShape(0xff3c5a).setPosition(x, y);
      this.hearts.add([base, fill]);
      this.heartIcons.push({ x, y, base, fill });
    }
    const prev = this.livesShown ?? lives;
    this.livesShown = lives;
    this.heartIcons.forEach((h, i) => {
      const on = i < lives;
      if (on && i >= prev) {
        // vida nueva: aparece de chiquito con rebote
        this.tweens.killTweensOf(h.fill);
        h.fill.setVisible(true).setScale(0).setAlpha(1);
        this.tweens.add({ targets: h.fill, scale: 1, duration: 420, ease: 'Back.out', delay: (i - prev) * 90 });
      } else if (!on && i < prev) {
        // vida perdida: el relleno revienta (blanco, crece y se va) y queda la base vacía
        this.tweens.killTweensOf(h.fill);
        h.fill.setVisible(false).setScale(1);
        const pop = this.heartShape(0xffffff).setPosition(h.x, h.y);
        this.hearts.add(pop);
        this.tweens.add({ targets: pop, scale: 2.1, alpha: 0, duration: 420, ease: 'Quad.out', onComplete: () => pop.destroy() });
        this.tweens.add({ targets: h.base, scale: { from: 0.6, to: 1 }, duration: 300, ease: 'Back.out' });
      } else h.fill.setVisible(on);
    });
    // la última vida late (dos golpes y una pausa, como un corazón)
    const last = this.heartIcons[0].fill;
    if (lives === 1 && !this.heartBeat) {
      this.heartBeat = this.tweens.chain({
        targets: last, loop: -1,
        tweens: [
          { scale: 1.22, duration: 110, ease: 'Quad.out' }, { scale: 1, duration: 130, ease: 'Quad.in' },
          { scale: 1.14, duration: 100, ease: 'Quad.out' }, { scale: 1, duration: 160, ease: 'Quad.in' },
          { scale: 1, duration: 520 },
        ],
      });
    } else if (lives !== 1 && this.heartBeat) {
      this.heartBeat.stop();
      this.heartBeat = null;
      if (lives > 0) last.setScale(1);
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
    if (this.anchored?.length) {
      this.anchored = this.anchored.filter((t) => t.active);
      for (const t of this.anchored) this.placeAnchored(t);
    }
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
      `oleada ${g.wave} ${Math.round(g.waveProgress() * 100)}%  ·  vivos ${g.enemies.filter((e) => e.alive).length}/${g.aliveCap()}  ·  vel x${g.mods().speedMul.toFixed(2)}  ·  ataque x${g.mods().attackMul.toFixed(2)}` +
      `  ·  furia ${g.rage ? (g.rageSpecial ? 'hasta el último' : (g.rageUntil - g.now()).toFixed(1) + 's') : 'lista en ' + Math.max(0, g.rageReadyAt - g.now()).toFixed(1) + 's'}`);
  }
}
