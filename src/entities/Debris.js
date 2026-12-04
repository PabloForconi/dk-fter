import Phaser from 'phaser';
import { FLOOR_Y, ENEMY } from '../config.js';

const R = Phaser.Math;

// Algo que se le cae a un enemigo al salir volando (el palo del policía): sale de donde estaba en el cuadro con su
// propia física (vuela girando, cae, rebota en el piso y queda tirado) y se va con el enemigo. Lo actualiza
// GameScene con el tiempo del mundo (va lento en cámara lenta); clearFx lo saca al reintentar.
export default class Debris {
  // x, y, angle (grados), scale: dónde y cómo estaba en el mundo; dir: hacia dónde sale el enemigo (-1 / 1)
  constructor(scene, key, x, y, angle, scale, dir, power = false) {
    const P = ENEMY.drop;
    this.scene = scene;
    this.img = scene.fxObj(scene.add.image(x, y, key).setAngle(angle).setScale(scale).setDepth(P.depth));
    this.vx = dir * R.FloatBetween(...(power ? P.powerBack : P.back));
    this.vy = -R.FloatBetween(...P.up);
    // gira siempre para el lado al que sale disparado (para la derecha, en el sentido del reloj): nunca al azar
    this.spin = R.FloatBetween(...P.spin) * dir;
    // el piso: queda apoyado sobre el canto (medio grosor del palo)
    this.floor = FLOOR_Y - (this.img.displayHeight / 2) * 0.8;
    this.resting = false;
    this.gone = false;
  }

  update(dt) {
    if (this.gone || !this.img.active) { this.gone = true; return; }
    const P = ENEMY.drop, img = this.img;
    if (this.resting) {
      // tirado: se termina de acostar (horizontal) y frena
      img.x += this.vx * dt;
      this.vx *= Math.max(0, 1 - P.slide * dt);
      const flat = Math.round(img.angle / 180) * 180;
      img.angle += (flat - img.angle) * Math.min(1, dt * 12);
      this.restT += dt;
      if (this.restT >= (ENEMY.deathFade !== false || ENEMY.deathFadeFrames ? P.fadeStay : ENEMY.deathLinger)) this.vanish();
      return;
    }
    this.vy += P.gravity * dt;
    img.x += this.vx * dt;
    img.y += this.vy * dt;
    img.angle += this.spin * dt;
    if (img.y >= this.floor && this.vy > 0) {
      img.y = this.floor;
      // rebota: cada vez menos alto, y gira y corre menos
      this.vy = -this.vy * P.bounce;
      this.vx *= P.friction;
      this.spin *= 0.5;
      if (Math.abs(this.vy) < P.restSpeed) { this.vy = 0; this.spin = 0; this.resting = true; this.restT = 0; }
    }
  }

  vanish() {
    if (this.gone) return;
    this.gone = true;
    this.scene.tweens.add({ targets: this.img, alpha: 0, duration: ENEMY.deathOut * 1000, onComplete: () => this.img.destroy() });
  }
}
