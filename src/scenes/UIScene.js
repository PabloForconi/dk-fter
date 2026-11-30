import Phaser from 'phaser';
import { W, H, POPUP, TITLE_COLOR, FIGHT_TEXT } from '../config.js';
import { sound } from '../systems/Audio.js';
import { textStyle } from '../systems/Text.js';

const TITLE = '#' + TITLE_COLOR.toString(16).padStart(6, '0');
// En pantallas anchas (celulares) se deja más margen a los costados por el notch
const SIDE = W > 1920 ? 120 : 40;
const BAR_W = 520;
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
    this.bestText = txt(W - SIDE, 92, '', 26, '#aab0c8').setOrigin(1, 0);

    // Barra de poder arriba al centro
    this.powerBg = this.add.rectangle(W / 2, 46, BAR_W + 10, 30, 0x0b0d14, 0.85).setStrokeStyle(3, 0x48506e);
    this.powerFill = this.add.rectangle(W / 2 - BAR_W / 2, 46, BAR_W, 20, 0xffd166).setOrigin(0, 0.5).setScale(0, 1);
    this.powerLabel = txt(W / 2, 46, 'FLOW', 20, '#ffffff', { strokeThickness: 5 }).setOrigin(0.5);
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

    // Versión siempre visible, para que todos sepan qué build están probando
    this.versionText = txt(W / 2, H - 16, __APP_VERSION__, 22, '#ffffff', { strokeThickness: 5 }).setOrigin(0.5, 1).setAlpha(0.45).setDepth(10);
    this.muteText = txt(W - SIDE, H - 16, '', 22, '#ffffff', { strokeThickness: 5 }).setOrigin(1, 1).setAlpha(0.6).setDepth(10);
    this.onMuted(sound.muted);

    this.debugText = new URLSearchParams(location.search).has('debug')
      ? txt(SIDE, H - 150, '', 22, '#9cff57', { strokeThickness: 4 }) : null;

    // La interfaz de la partida va junta en un contenedor: en cámara lenta (remate o poder) se esconde con un fundido
    // y solo queda el cartel de la jugada (FINISH!...); vuelve al terminar (ver update)
    this.hud = this.add.container(0, 0, [this.hearts, this.scoreText, this.bestText, this.powerBg, this.powerFill,
      this.powerLabel, this.powerHint, this.comboText, this.multText, this.hints, this.bossLabel, this.bossBg, this.bossFill,
      this.versionText, this.muteText]).setDepth(2);

    const handlers = {
      hud: this.onHud, mode: this.onMode, hurt: this.onHurt, finisher: this.onFinisher,
      powerReady: this.onPowerReady, powerBlast: this.onPowerBlast, muted: this.onMuted, rage: this.onRage,
      grab: this.onGrab, boss: this.onBoss, wave: this.onWave, announce: this.onAnnounce,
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
    this.scoreText.setText(h.score.toLocaleString('es-AR'));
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
    this.powerFill.setFillStyle(full ? 0xff7aa8 : 0xffd166);
    this.powerBg.setStrokeStyle(3, full ? 0xffd166 : 0x48506e);
  }

  onPowerReady() {
    this.tweens.add({ targets: [this.powerBg, this.powerLabel], scale: 1.15, duration: 120, yoyo: true, repeat: 2 });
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

  onWave(n) { this.showBig('WAVE ' + n, '#ffd166'); }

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
      this.pcHint.setVisible(false);
      this.cta.setText('');
      this.time.delayedCall(800, () => { if (this.mode === 'over') this.cta.setText('TOCÁ PARA REINTENTAR'); });
    }
  }

  // Cartel de FIGHT! cuando la cámara termina de alejarse: entra por delante de Duki, se acomoda detrás y al irse
  // vuelve a pasar por delante
  showFight() {
    const f = this.fightText, gs = this.gameScene, F = FIGHT_TEXT;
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
        sound.fight();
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

  update(time, delta) {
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
