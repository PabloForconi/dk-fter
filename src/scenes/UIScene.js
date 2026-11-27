import Phaser from 'phaser';
import { W, H } from '../config.js';

const FONT = '"Arial Black", Impact, sans-serif';

// HUD en su propia escena para que no le afecte el zoom ni el corrimiento de cámara.
export default class UIScene extends Phaser.Scene {
  constructor() { super('ui'); }

  create() {
    this.gameScene = this.scene.get('game');
    const txt = (x, y, s, size, color = '#ffffff', extra = {}) => this.add.text(x, y, s, {
      fontFamily: FONT, fontSize: size + 'px', color, stroke: '#0b0d14', strokeThickness: 8, ...extra,
    });

    this.hearts = this.add.graphics();
    this.scoreText = txt(W - 40, 30, '0', 52).setOrigin(1, 0);
    this.bestText = txt(W - 40, 92, '', 26, '#aab0c8').setOrigin(1, 0);
    this.comboText = txt(W / 2, 40, '', 64, '#ffd166').setOrigin(0.5, 0);
    this.multText = txt(W / 2, 116, '', 30, '#ff7aa8').setOrigin(0.5, 0);

    // Flechas que muestran las dos zonas de toque
    this.hints = this.add.container(0, 0, [
      txt(70, H - 90, '◀', 60, '#ffffff').setOrigin(0.5).setAlpha(0.18),
      txt(W - 70, H - 90, '▶', 60, '#ffffff').setOrigin(0.5).setAlpha(0.18),
    ]);

    this.hurtFlash = this.add.rectangle(W / 2, H / 2, W, H, 0xff2040, 0).setDepth(5);
    this.barTop = this.add.rectangle(W / 2, 0, W, 110, 0x000000).setOrigin(0.5, 0).setScale(1, 0).setDepth(4);
    this.barBottom = this.add.rectangle(W / 2, H, W, 110, 0x000000).setOrigin(0.5, 1).setScale(1, 0).setDepth(4);

    // Pantallas de inicio y game over
    this.dim = this.add.rectangle(W / 2, H / 2, W, H, 0x05060c, 0.55);
    this.title = txt(W / 2, 300, 'DUKI FIGHTER', 130, '#ffd166', { strokeThickness: 14 }).setOrigin(0.5);
    this.sub = txt(W / 2, 470, '', 34, '#e6e9f5', { align: 'center', lineSpacing: 14 }).setOrigin(0.5);
    this.cta = txt(W / 2, 680, '', 42, '#ffffff').setOrigin(0.5);
    this.tweens.add({ targets: this.cta, alpha: 0.35, duration: 600, yoyo: true, repeat: -1 });

    // Versión siempre visible, para que todos sepan qué build están probando
    txt(W / 2, H - 16, __APP_VERSION__, 22, '#ffffff', { strokeThickness: 5 }).setOrigin(0.5, 1).setAlpha(0.45).setDepth(10);

    this.debugText = new URLSearchParams(location.search).has('debug')
      ? txt(30, H - 150, '', 22, '#9cff57', { strokeThickness: 4 }) : null;

    const ev = this.game.events;
    ev.on('hud', this.onHud, this);
    ev.on('mode', this.onMode, this);
    ev.on('hurt', this.onHurt, this);
    ev.on('finisher', this.onFinisher, this);
    this.events.once('shutdown', () => {
      ev.off('finisher', this.onFinisher, this);
      ev.off('hud', this.onHud, this);
      ev.off('mode', this.onMode, this);
      ev.off('hurt', this.onHurt, this);
    });

    const hud = this.gameScene.hud();
    this.onHud(hud);
    this.onMode(hud.mode, hud);
  }

  onHud(h) {
    this.drawHearts(h.lives, h.maxLives);
    this.scoreText.setText(h.score.toLocaleString('es-AR'));
    this.bestText.setText('RÉCORD ' + h.best.toLocaleString('es-AR'));
    const showCombo = h.combo >= 2;
    this.comboText.setText(showCombo ? h.combo + ' COMBO' : '');
    this.multText.setText(h.mult > 1 ? 'x' + h.mult : '');
    if (showCombo) {
      this.tweens.killTweensOf(this.comboText);
      this.comboText.setScale(1.25);
      this.tweens.add({ targets: this.comboText, scale: 1, duration: 120, ease: 'Back.out' });
    }
  }

  onMode(mode, h) {
    const overlay = mode === 'ready' || mode === 'over';
    for (const o of [this.dim, this.title, this.sub, this.cta]) o.setVisible(overlay);
    this.hints.setVisible(!overlay);
    if (mode === 'ready') {
      this.title.setText('DUKI FIGHTER');
      this.sub.setText('Tocá la izquierda o la derecha de la pantalla\n(o las flechas ← →) para pegarle a ese lado.\nCerca: piñas · lejos: patadas · encadená golpes para el remate.\nNo le pegues al aire.');
      this.cta.setText('TOCÁ PARA EMPEZAR');
    } else if (mode === 'over') {
      this.title.setText('GAME OVER');
      this.sub.setText(
        'Puntaje ' + h.score.toLocaleString('es-AR') + (h.newBest ? '   ¡NUEVO RÉCORD!' : '') +
        '\nEnemigos ' + h.kills + '   ·   Mejor combo ' + h.maxCombo);
      this.cta.setText('').setAlpha(1);
      this.time.delayedCall(800, () => this.cta.setText('TOCÁ PARA REINTENTAR'));
    }
  }

  onHurt() {
    this.tweens.killTweensOf(this.hurtFlash);
    this.hurtFlash.setFillStyle(0xff2040, 0.35);
    this.tweens.add({ targets: this.hurtFlash, fillAlpha: 0, duration: 400 });
  }

  // Remate: franjas de cine que entran y salen
  onFinisher(total = 0.6) {
    for (const bar of [this.barTop, this.barBottom]) {
      this.tweens.killTweensOf(bar);
      bar.setScale(1, 0);
      this.tweens.add({ targets: bar, scaleY: 1, duration: 120, yoyo: true, hold: Math.max(100, total * 1000 - 240), ease: 'Quad.out' });
    }
  }

  drawHearts(lives, max) {
    const g = this.hearts;
    g.clear();
    for (let i = 0; i < max; i++) {
      const x = 70 + i * 78, y = 64, on = i < lives;
      g.fillStyle(on ? 0xff3c5a : 0x2a2d3d, 1);
      g.lineStyle(5, 0x0b0d14, 1);
      g.fillCircle(x - 14, y - 8, 17).fillCircle(x + 14, y - 8, 17);
      g.fillTriangle(x - 30, y - 2, x + 30, y - 2, x, y + 30);
    }
  }

  update() {
    if (!this.debugText) return;
    const g = this.gameScene;
    this.debugText.setText(
      `fps ${Math.round(this.game.loop.actualFps)}  ·  enemigos ${g.enemies.length}  ·  muertes ${g.kills}\n` +
      `intervalo ${g.spawnInterval().toFixed(2)}s  ·  vel x${g.mods().speedMul.toFixed(2)}  ·  ataque x${g.mods().attackMul.toFixed(2)}`);
  }
}
