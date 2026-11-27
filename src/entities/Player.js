import { FLOOR_Y, PLAYER_X, PLAYER, PIVOT_FALLBACK } from '../config.js';

export default class Player {
  constructor(scene) {
    this.scene = scene;
    const meta = scene.textures.get('duki').customData?.meta;
    this.pivot = meta?.pivot || PIVOT_FALLBACK;

    this.shadow = scene.add.ellipse(PLAYER_X, FLOOR_Y, 220, 34, 0x000000, 0.4).setDepth(9.5);
    this.sprite = scene.add.sprite(PLAYER_X, FLOOR_Y, 'duki', 'idle_000')
      .setOrigin(this.pivot.x, this.pivot.y)
      .setScale(PLAYER.scale)
      .setDepth(10);
    this.sprite.play('idle');
    this.sprite.on('animationcomplete', (anim) => {
      if (anim.key !== 'idle') this.sprite.play('idle');
    });
    this.dir = 1;
  }

  face(dir) {
    this.dir = dir;
    this.sprite.setFlipX(dir < 0);
    // Al espejar, el pivote tiene que quedar sobre los pies
    this.sprite.setOrigin(dir < 0 ? 1 - this.pivot.x : this.pivot.x, this.pivot.y);
  }

  strike(strike) {
    // Cada toque reinicia la animación: el input nunca espera a que termine el golpe anterior
    this.sprite.play({ key: strike.anim, timeScale: strike.speed });
    const tw = this.scene.tweens;
    tw.killTweensOf(this.sprite);
    this.sprite.x = PLAYER_X;
    tw.add({ targets: this.sprite, x: PLAYER_X + this.dir * PLAYER.lunge, duration: 70, yoyo: true, ease: 'Quad.out' });
  }

  setWhiff(on) {
    if (on) this.sprite.setTint(0x7d84a8);
    else this.sprite.clearTint();
  }

  hurt(invulnSeconds) {
    const tw = this.scene.tweens;
    this.sprite.setTint(0xff5555);
    this.scene.time.delayedCall(140, () => this.sprite.clearTint());
    tw.killTweensOf(this.sprite);
    this.sprite.x = PLAYER_X;
    tw.add({ targets: this.sprite, x: PLAYER_X - this.dir * 30, duration: 80, yoyo: true });
    // Parpadeo mientras dura la invulnerabilidad
    const blinks = Math.max(1, Math.round(invulnSeconds / 0.14));
    tw.add({ targets: this.sprite, alpha: 0.35, duration: 70, yoyo: true, repeat: blinks - 1, onComplete: () => this.sprite.setAlpha(1) });
  }

  reset() {
    this.scene.tweens.killTweensOf(this.sprite);
    this.sprite.setAlpha(1).clearTint();
    this.sprite.x = PLAYER_X;
    this.face(1);
    this.sprite.play('idle');
  }
}
