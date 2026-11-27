import { FLOOR_Y, PLAYER_X, PLAYER, PIVOT_FALLBACK } from '../config.js';

// Duki. Modos: 'idle' · 'strike' · 'walkStart' · 'walk' · 'walkEnd' (entrada caminando)
export default class Player {
  constructor(scene) {
    this.scene = scene;
    this.pivot = scene.cache.json.get('duki_anims')?.pivot || PIVOT_FALLBACK;

    this.shadow = scene.add.ellipse(PLAYER_X, FLOOR_Y, 220, 34, 0x000000, 0.4).setDepth(9.5);
    this.sprite = scene.add.sprite(PLAYER_X, FLOOR_Y, 'duki', 'idle_000')
      .setScale(PLAYER.scale)
      .setDepth(10);
    this.mode = 'idle';
    this.face(1);
    this.sprite.play('idle');
    this.sprite.on('animationcomplete', (anim) => this.onAnimEnd(anim.key));
  }

  onAnimEnd(key) {
    if (key === 'walk_start' && this.mode === 'walkStart') { this.mode = 'walk'; this.sprite.play('walk'); return; }
    if (key === 'walk_end' && this.mode === 'walkEnd') {
      this.mode = 'idle';
      this.sprite.play('idle');
      const done = this.onWalkDone;
      this.onWalkDone = null;
      if (done) done();
      return;
    }
    if (this.mode === 'strike') { this.mode = 'idle'; this.sprite.play('idle'); }
  }

  face(dir) {
    this.dir = dir;
    this.sprite.setFlipX(dir < 0);
    // Al espejar, el pivote tiene que quedar sobre los pies
    this.sprite.setOrigin(dir < 0 ? 1 - this.pivot.x : this.pivot.x, this.pivot.y);
  }

  strike(strike) {
    // Cada toque reinicia la animación: el input nunca espera a que termine el golpe anterior
    this.mode = 'strike';
    this.sprite.play({ key: strike.key, startFrame: strike.startFrame, timeScale: strike.speed });
  }

  // Paso rápido hacia un enemigo que quedó apenas fuera de alcance
  stepTo(x, duration) {
    this.moveTween?.stop();
    this.moveTween = this.scene.tweens.add({ targets: this.sprite, x, duration, ease: 'Quad.out' });
  }

  returnHome(delay = 0) {
    this.moveTween?.stop();
    if (this.sprite.x === PLAYER_X) return;
    this.moveTween = this.scene.tweens.add({ targets: this.sprite, x: PLAYER_X, delay, duration: 160, ease: 'Quad.inOut' });
  }

  // Entrada caminando desde la izquierda hasta el centro
  walkIn(onDone) {
    const tw = this.scene.tweens;
    tw.killTweensOf(this.sprite);
    this.sprite.setAlpha(1).clearTint();
    this.sprite.x = PLAYER_X - PLAYER.introFrom;
    this.face(1);
    this.mode = 'walkStart';
    this.onWalkDone = onDone;
    this.sprite.play('walk_start');
  }

  update(dt) {
    // Solo se desplaza en el ciclo de caminata (en el arranque, a mitad de velocidad)
    const k = this.mode === 'walk' ? 1 : this.mode === 'walkStart' ? 0.5 : 0;
    if (k) {
      this.sprite.x = Math.min(PLAYER_X, this.sprite.x + PLAYER.walkSpeed * k * dt);
      if (this.sprite.x >= PLAYER_X) { this.mode = 'walkEnd'; this.sprite.play('walk_end'); }
    }
    this.shadow.x = this.sprite.x;
  }

  setWhiff(on) {
    if (on) this.sprite.setTint(0x7d84a8);
    else this.sprite.clearTint();
  }

  hurt(invulnSeconds) {
    const tw = this.scene.tweens;
    this.sprite.setTint(0xff5555);
    this.scene.time.delayedCall(140, () => this.sprite.clearTint());
    // Parpadeo mientras dura la invulnerabilidad
    const blinks = Math.max(1, Math.round(invulnSeconds / 0.14));
    tw.add({ targets: this.sprite, alpha: 0.35, duration: 70, yoyo: true, repeat: blinks - 1, onComplete: () => this.sprite.setAlpha(1) });
  }

  reset() {
    this.scene.tweens.killTweensOf(this.sprite);
    this.sprite.setAlpha(1).clearTint();
    this.sprite.x = PLAYER_X;
    this.mode = 'idle';
    this.onWalkDone = null;
    this.face(1);
    this.sprite.play('idle');
  }
}
