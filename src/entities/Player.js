import Phaser from 'phaser';
import { FLOOR_Y, PLAYER_X, PLAYER, PIVOT_FALLBACK, ANIM_FPS, RAGE, ACCIONES } from '../config.js';

// Duki: siempre en el centro, salvo el paso corto para alcanzar a un enemigo.
export default class Player {
  constructor(scene) {
    this.scene = scene;
    this.pivot = scene.cache.json.get('duki_anims')?.pivot || PIVOT_FALLBACK;

    this.shadow = scene.add.ellipse(PLAYER_X, FLOOR_Y, 220, 34, 0x000000, 0.4).setDepth(9.5);
    this.sprite = scene.add.sprite(PLAYER_X, FLOOR_Y, 'duki', 'idle_000')
      .setScale(PLAYER.scale)
      .setDepth(10);
    this.face(1);
    this.idle();
    this.sprite.on('animationcomplete', (anim) => {
      if (anim.key === 'idle') return;
      // perdió la última vida: se queda en el último cuadro del golpe que recibió
      if (scene.mode === 'over') return;
      // el festejo se queda un momento en la pose final (si no lo cortó un golpe)
      if (anim.key === 'festejo') {
        scene.time.delayedCall(ACCIONES.festejo.hold * 1000, () => {
          if (this.sprite.anims.currentAnim?.key === 'festejo' && !this.sprite.anims.isPlaying) this.idle();
        });
        return;
      }
      this.idle();
    });
  }

  // Siempre a velocidad 1: si no, Phaser le deja la velocidad del último golpe (timeScale) y el idle
  // se ve acelerado o lento según lo que hayas hecho antes
  idle() { this.sprite.play({ key: 'idle', timeScale: 1 }); }
  celebrate() { if (this.scene.anims.exists('festejo')) this.sprite.play({ key: 'festejo', timeScale: 1 }); }

  face(dir) {
    this.dir = dir;
    this.sprite.setFlipX(dir < 0);
    // Al espejar, el pivote tiene que quedar sobre los pies
    this.sprite.setOrigin(dir < 0 ? 1 - this.pivot.x : this.pivot.x, this.pivot.y);
  }

  // Golpe normal: la animación completa, acelerada para llegar al contacto en 'windup' segundos.
  // Después del contacto (afterContact) sigue a recoverSpeed. Remate en cámara lenta (slow): completo a strike.speed.
  // Cada toque reinicia la animación: el input nunca espera a que termine el golpe anterior.
  strike(strike, windup) {
    const speed = strike.slow ? strike.speed : strike.contactFrame / (ANIM_FPS * windup);
    this.recoverSpeed = strike.slow ? strike.speed : strike.recoverSpeed;
    this.sprite.play({ key: strike.key, timeScale: speed });
  }

  afterContact() {
    if (this.sprite.anims.isPlaying) this.sprite.anims.timeScale = this.recoverSpeed;
  }

  // Paso rápido hacia un enemigo que quedó un poco lejos
  stepTo(x, duration) {
    this.moveTween?.stop();
    this.moveTween = this.scene.tweens.add({ targets: this.sprite, x, duration, ease: 'Quad.out' });
  }

  returnHome(delay = 0) {
    this.moveTween?.stop();
    if (this.sprite.x === PLAYER_X) return;
    this.moveTween = this.scene.tweens.add({ targets: this.sprite, x: PLAYER_X, delay, duration: 160, ease: 'Quad.inOut' });
  }

  update() {
    this.shadow.x = this.sprite.x;
  }

  // Furia: copia del cuadro actual, roja y transparente, que se desvanece (estela de velocidad)
  ghost() {
    const s = this.sprite;
    const g = this.scene.add.image(s.x, s.y, s.texture.key, s.frame.name)
      .setOrigin(s.originX, s.originY).setFlipX(s.flipX).setScale(s.scaleX, s.scaleY)
      .setDepth(9.8).setTint(RAGE.ghostTint).setAlpha(RAGE.ghostAlpha).setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({ targets: g, alpha: 0, duration: RAGE.ghostLife * 1000, onComplete: () => g.destroy() });
  }

  // Tropezón (por errar seguido): se tambalea sobre los pies, grisáceo
  stumble(seconds) {
    this.idle();
    this.sprite.setTint(0x9aa0c0);
    this.stumbleTween?.stop();
    const done = () => { this.sprite.setAngle(0); this.sprite.clearTint(); };
    this.stumbleTween = this.scene.tweens.add({
      targets: this.sprite, angle: { from: -7, to: 7 }, duration: 90, yoyo: true,
      repeat: Math.max(0, Math.round(seconds / 0.18) - 1), onComplete: done, onStop: done,
    });
  }

  hurt(invulnSeconds, anim, side) {
    // Animación de golpe recibido (un toque la corta, como cualquier golpe)
    if (anim && this.scene.anims.exists(anim)) {
      if (side) this.face(side);
      this.sprite.play({ key: anim, timeScale: ACCIONES.hurtSpeed });
    }
    this.sprite.setTint(0xff5555);
    this.scene.time.delayedCall(140, () => this.sprite.clearTint());
    // Sin parpadeo (se sacó a pedido del usuario): la invulnerabilidad (invulnSeconds) no se ve.
    // PLAYER.blink: true lo vuelve a prender
    this.blinkTween?.stop();
    if (!PLAYER.blink) return;
    const half = PLAYER.blinkPeriod * 500;
    const blinks = Math.max(1, Math.round(invulnSeconds / PLAYER.blinkPeriod));
    this.blinkTween = this.scene.tweens.add({
      targets: this.sprite, alpha: 0.2, duration: half, yoyo: true, repeat: blinks - 1,
      onComplete: () => this.sprite.setAlpha(1), onStop: () => this.sprite.setAlpha(1),
    });
  }

  reset() {
    this.moveTween?.stop();
    this.blinkTween?.stop();
    this.stumbleTween?.stop();
    this.sprite.setAlpha(1).setAngle(0).clearTint();
    this.sprite.x = PLAYER_X;
    this.face(1);
    this.idle();
  }
}
