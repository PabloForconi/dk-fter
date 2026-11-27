import Phaser from 'phaser';
import { W, H, ANIM_FPS, ANIM_LOOP } from '../config.js';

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
    this.scene.start('game');
  }
}
