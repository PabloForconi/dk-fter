import Phaser from 'phaser';
import { W, H, ANIM_FPS, ANIM_LOOP, STRIKES, PLAYER, COMBO, ENEMY } from '../config.js';

export default class BootScene extends Phaser.Scene {
  constructor() { super('boot'); }

  preload() {
    const bar = this.add.rectangle(W / 2 - 300, H / 2, 0, 16, 0xffd166).setOrigin(0, 0.5);
    this.add.rectangle(W / 2, H / 2, 604, 20).setStrokeStyle(2, 0x48506e);
    this.load.on('progress', (p) => { bar.width = 600 * p; });

    // Multiatlas generado con `npm run atlas`. Rutas relativas: sirven en dev, GitHub Pages y Capacitor.
    this.load.multiatlas('duki', 'assets/duki.json', 'assets/');
    this.load.json('duki_anims', 'assets/duki_anims.json');  // pivote y cantidad de frames
  }

  create() {
    const meta = this.cache.json.get('duki_anims');
    for (const [key, count] of Object.entries(meta.counts)) {
      const loopFps = ANIM_LOOP[key];
      this.anims.create({
        key,
        frames: this.anims.generateFrameNames('duki', { prefix: key + '_', start: 0, end: count - 1, zeroPad: 3 }),
        frameRate: loopFps || ANIM_FPS,
        repeat: loopFps ? -1 : 0,
      });
    }
    this.measureStrikes(meta.pivot);
    this.scene.start('game');
  }

  // Para cada golpe busca el frame donde llega más lejos (contacto) y cuánto llega desde los pies.
  // Así, si se re-exportan las animaciones, el impacto y el alcance se ajustan solos.
  measureStrikes(pivot) {
    let maxReach = 0;
    for (const s of Object.values(STRIKES)) {
      const frames = this.anims.get(s.key).frames;
      let best = -1, bestIdx = 0, srcW = 0;
      frames.forEach((af, i) => {
        const d = af.frame.customData;
        const ext = d.spriteSourceSize.x + d.spriteSourceSize.w;
        srcW = d.sourceSize.w;
        if (ext > best) { best = ext; bestIdx = i; }
      });
      s.frameCount = frames.length;
      s.contactFrame ??= bestIdx;
      s.reach ??= Math.round((best - pivot.x * srcW) * PLAYER.scale);
      if (s.type === 'kick') maxReach = Math.max(maxReach, s.reach);
    }
    // Alcance máximo desde el centro: patada más larga + paso + medio enemigo
    PLAYER.attackRange = maxReach - COMBO.overlap + COMBO.maxStep + COMBO.enemySlack + ENEMY.halfWidth;
  }
}
