import Phaser from 'phaser';
import { W, H, ANIMS } from '../config.js';

export default class BootScene extends Phaser.Scene {
  constructor() { super('boot'); }

  preload() {
    const bar = this.add.rectangle(W / 2 - 300, H / 2, 0, 16, 0xffd166).setOrigin(0, 0.5);
    this.add.rectangle(W / 2, H / 2, 604, 20).setStrokeStyle(2, 0x48506e);
    this.load.on('progress', (p) => { bar.width = 600 * p; });

    // Rutas relativas: funcionan en dev, en GitHub Pages y en Capacitor
    this.load.atlas('duki', 'assets/duki_atlas.webp', 'assets/duki_atlas.json');
  }

  create() {
    for (const [key, a] of Object.entries(ANIMS)) {
      this.anims.create({
        key,
        frames: this.anims.generateFrameNames('duki', { prefix: key + '_', start: 0, end: a.count - 1, zeroPad: 3 }),
        frameRate: a.fps,
        repeat: a.loop ? -1 : 0,
      });
    }
    this.scene.start('game');
  }
}
