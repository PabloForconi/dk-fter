import Phaser from 'phaser';
import { FLOOR_Y, PLAYER_X, PLAYER, PIVOT_FALLBACK, ANIM_FPS, RAGE, ACCIONES, SHADOWS } from '../config.js';
import { addShadow } from '../systems/Shadow.js';

// Duki: siempre en el centro, salvo el paso corto para alcanzar a un enemigo.
export default class Player {
  constructor(scene) {
    this.scene = scene;
    this.pivot = scene.cache.json.get('duki_anims')?.pivot || PIVOT_FALLBACK;

    this.shadow = addShadow(scene, PLAYER_X, FLOOR_Y + SHADOWS.y, SHADOWS.duki).setDepth(9.5);
    this.feet = scene.cache.json.get('duki_pies');   // dónde apoya en cada cuadro (tools/pies.mjs)
    this.shadowCx = 0;   // centro de la sombra respecto de Duki
    this.sprite = scene.add.sprite(PLAYER_X, FLOOR_Y, 'duki', 'idle_000')
      .setScale(PLAYER.scale)
      .setDepth(10);
    this.face(1);
    this.idle();
    // golpe partido (uno-dos): se queda en holdFrame esperando el segundo toque
    this.sprite.on('animationupdate', (anim, frame) => {
      if (this.holdFrame != null && anim.key === this.holdKey && frame.index - 1 >= this.holdFrame) { this.holdFrame = null; this.sprite.anims.pause(); }
    });
    this.sprite.on('animationcomplete', (anim) => {
      if (anim.key === 'idle') return;
      // perdió la última vida: se queda en el último cuadro del golpe que recibió
      if (scene.mode === 'over') return;
      // el festejo se queda en la pose final hasta que golpea el cartel WAVE N (GameScene.festejoRelease)
      if (anim.key === 'festejo') return;
      this.idle();
    });
  }

  // Siempre a velocidad 1: si no, Phaser le deja la velocidad del último golpe (timeScale) y el idle
  // se ve acelerado o lento según lo que hayas hecho antes
  idle() { this.holdFrame = null; this.sprite.play({ key: 'idle', timeScale: 1 }); }
  // de una pausa (el uno-dos esperando el segundo toque) a la guardia con el final de otra animación (la vuelta del
  // jab); al terminar pasa a la guardia sola (animationcomplete)
  release(r) {
    if (!r || !this.scene.anims.exists(r.key)) return this.idle();
    this.holdFrame = null;
    this.sprite.play({ key: r.key, timeScale: r.speed ?? 1, startFrame: r.from ?? 0 });
  }
  celebrate() { if (this.scene.anims.exists('festejo')) this.sprite.play({ key: 'festejo', timeScale: ACCIONES.festejo.speed ?? 1 }); }

  face(dir) {
    this.dir = dir;
    this.sprite.setFlipX(dir < 0);
    // Al espejar, el pivote tiene que quedar sobre los pies
    this.sprite.setOrigin(dir < 0 ? 1 - this.pivot.x : this.pivot.x, this.pivot.y);
  }

  // Golpe normal: la animación completa, acelerada para llegar al contacto en 'windup' segundos.
  // Después del contacto (afterContact) sigue a recoverSpeed. Remate en cámara lenta (slow): completo a strike.speed.
  // Cada toque reinicia la animación: el input nunca espera a que termine el golpe anterior.
  // startFrame: arranca desde ese cuadro (el directo del uno-dos sale desde donde quedó el jab); holdFrame: se queda ahí
  strike(strike, windup) {
    const from = strike.startFrame ?? 0;
    const speed = strike.slow ? strike.speed : Math.max(1, strike.contactFrame - from) / (ANIM_FPS * windup);
    this.recoverSpeed = strike.slow ? strike.speed : strike.recoverSpeed;
    this.holdFrame = strike.holdFrame ?? null;
    this.holdKey = strike.key;
    this.sprite.play({ key: strike.key, timeScale: speed, startFrame: from });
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

  // La sombra sigue a los pies del cuadro actual (al recibir un golpe retrocede, al patear se apoya en un pie, ...):
  // centrada en lo que toca el piso, con el ancho de los pies + SHADOWS.dukiExtra (nunca menos de dukiMin). En el aire
  // se achica y se aclara según la altura. Va hacia ahí de a poco (SHADOWS.dukiFollow), así no salta de cuadro a cuadro
  update(dt = 0) {
    const s = this.sprite, f = this.feet?.[s.frame.name], [w0, h0, a0] = SHADOWS.duki;
    let cx = 0, w = w0, lift = 0;
    if (f) {
      const flip = s.flipX ? -1 : 1, sc = PLAYER.scale;
      if (f[0] !== null) { cx = ((f[0] + f[1]) / 2) * flip * sc; w = Math.max(SHADOWS.dukiMin, (f[1] - f[0]) * sc + SHADOWS.dukiExtra); }
      else { cx = this.lastCx ?? 0; w = this.lastW ?? w0; }
      lift = Math.max(0, -f[2] * sc);
      if (f[0] !== null) { this.lastCx = cx; this.lastW = w; }
    }
    this.lift = lift;   // cuánto está en el aire (la cámara lenta lo sigue)
    const air = Math.max(SHADOWS.dukiAirMin, 1 - lift / SHADOWS.dukiAirHeight);
    const k = Math.min(1, dt * SHADOWS.dukiFollow), sh = this.shadow;
    // relativa a Duki (en el mundo quedaba atrás en los pasos rápidos)
    this.shadowCx += (cx - this.shadowCx) * k;
    sh.x = s.x + this.shadowCx;
    sh.setDisplaySize(sh.displayWidth + (w * air - sh.displayWidth) * k, sh.displayHeight + (h0 * air - sh.displayHeight) * k);
    sh.setAlpha(sh.alpha + (a0 * air - sh.alpha) * k);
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
    this.holdFrame = null;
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

  // Perdió la última vida: el golpe recibido sigue hasta el cuadro de la cara de dolor (ACCIONES.hurtPain) y se
  // queda ahí congelado. Si no fue un golpe recibido (le pegó a un fan), se queda en lo que estaba haciendo.
  // Devuelve { anims, from, to } para que GameScene lleve los cuadros al ritmo de la cámara lenta (o null).
  pain() {
    const a = this.sprite.anims, idx = ACCIONES.hurtPain?.[a.currentAnim?.key];
    if (!a.currentAnim?.frames[idx]) return null;
    const from = a.currentFrame.index - 1;
    a.pause();
    return { anims: a, from: Math.min(from, idx), to: idx };
  }

  reset() {
    this.moveTween?.stop();
    this.blinkTween?.stop();
    this.stumbleTween?.stop();
    this.sprite.setAlpha(1).setAngle(0).clearTint();
    this.sprite.x = PLAYER_X;
    this.face(1);
    this.idle();
    this.shadowCx = 0;
  }
}
