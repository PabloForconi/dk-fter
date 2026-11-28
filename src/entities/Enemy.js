import Phaser from 'phaser';
import { W, FLOOR_Y, PLAYER_X, PLAYER, ENEMY } from '../config.js';

// Enemigo placeholder: silueta armada con formas, color según el tipo.
// Se dibuja mirando a la derecha (+x) con los pies en (0, 0) y se espeja según el lado.

const PANTS = 0x1d1b2b;
const SKIN = 0xc68a5e;
const HAIR = 0x14121c;
const SHOE = 0xe8e8ee;
const GUARD_ARM = 0.9;   // rotación del brazo en guardia (radianes)

const lerp = Phaser.Math.Linear;

export default class Enemy {
  constructor(scene, side, typeKey, type, mods) {
    this.scene = scene;
    this.side = side;                 // -1 viene de la izquierda, +1 de la derecha
    this.facing = side < 0 ? 1 : -1;  // hacia dónde mira (siempre hacia el jugador)
    this.typeKey = typeKey;
    this.type = type;
    this.maxHp = Phaser.Math.Between(type.hp[0], type.hp[1]);
    this.hp = this.maxHp;
    this.speed = type.speed * mods.speedMul * Phaser.Math.FloatBetween(0.9, 1.1);
    this.attackTime = type.attackTime * mods.attackMul;
    this.state = 'approach';
    this.timer = 0;
    this.t = Math.random() * 10;
    this.feintsLeft = type.feints ? Phaser.Math.Between(type.feints[0], type.feints[1]) : 0;
    this.guardUp = !!type.guard;
    this.guardTimer = 0;

    const x = side < 0 ? -ENEMY.spawnOffset : W + ENEMY.spawnOffset;
    this.root = scene.add.container(x, FLOOR_Y).setDepth(9);
    this.shadow = scene.add.ellipse(0, 0, 150 * type.scale, 26, 0x000000, 0.35);
    this.body = scene.add.container(0, 0);
    this.body.setScale(type.scale * this.facing, type.scale);

    const g = scene.add.graphics();
    this.drawSilhouette(g, type.color);
    this.flash = scene.add.graphics();
    this.drawSilhouette(this.flash, 0xffffff, true);
    this.flash.setAlpha(0);

    this.arm = scene.add.container(14, -300);
    const armG = scene.add.graphics();
    armG.fillStyle(type.color).fillRect(0, -13, 70, 26);
    armG.fillStyle(SKIN).fillRect(60, -11, 50, 22).fillCircle(114, 0, 17);
    this.arm.add(armG);
    this.arm.rotation = GUARD_ARM;

    // Guardia: antebrazo levantado delante de la cara
    this.guardG = scene.add.graphics();
    if (type.guard) {
      this.guardG.fillStyle(type.color).fillRoundedRect(34, -400, 26, 110, 10);
      this.guardG.fillStyle(SKIN).fillCircle(47, -404, 17);
      this.guardG.lineStyle(4, 0xffffff, 0.5).strokeRoundedRect(34, -400, 26, 110, 10);
    }
    this.guardG.setVisible(this.guardUp);

    this.body.add([g, this.arm, this.guardG, this.flash]);
    this.pips = scene.add.graphics();
    this.pips.y = -440 * type.scale;
    this.root.add([this.shadow, this.body, this.pips]);
    this.drawPips();
  }

  drawSilhouette(g, shirt, solid = false) {
    const c = (col) => (solid ? shirt : col);
    g.fillStyle(c(PANTS)).fillRect(-34, -170, 30, 170).fillRect(6, -170, 30, 170);
    g.fillStyle(c(SHOE)).fillRect(-40, -18, 42, 18).fillRect(2, -18, 46, 18);
    g.fillStyle(shirt).fillRoundedRect(-48, -330, 96, 170, 18);
    g.fillStyle(c(SKIN)).fillRect(-10, -352, 20, 26).fillCircle(4, -378, 34);
    g.fillStyle(c(HAIR)).fillEllipse(0, -404, 74, 34);
  }

  drawPips() {
    const n = this.maxHp, size = 14, gap = 4;
    const total = n * size + (n - 1) * gap;
    this.pips.clear();
    for (let i = 0; i < n; i++) {
      const on = i < this.hp;
      this.pips.fillStyle(on ? 0xffffff : 0x000000, on ? 0.95 : 0.45);
      this.pips.fillRect(-total / 2 + i * (size + gap), 0, size, 8);
    }
  }

  get x() { return this.root.x; }
  get alive() { return this.state !== 'dead'; }
  dist() { return Math.abs(this.root.x - PLAYER_X); }
  // Distancia del centro al frente del cuerpo (donde tiene que llegar el puño o el pie)
  front() { return this.dist() - ENEMY.halfWidth * this.type.scale; }

  // Lo acomoda (más cerca o más lejos) para que el golpe que viene calce justo
  slideBy(towardPlayer, duration) {
    const tw = this.scene.tweens;
    tw.killTweensOf(this.root);
    tw.add({ targets: this.root, x: this.root.x - this.side * towardPlayer, duration, ease: 'Quad.out' });
  }
  isAttacking() { return this.state === 'attack'; }
  // Mientras pega baja la guardia: interrumpirlo en ese momento le entra
  get guarding() { return this.guardUp && this.state !== 'attack' && this.alive; }

  // stopDist: dónde frena (hacen fila); isFront: solo el primero de la fila pega
  update(dt, stopDist, isFront, frozen) {
    if (!this.alive) return;
    this.t += dt;
    // locked: un golpe de Duki ya salió hacia él y todavía no llegó al frame de contacto
    if (frozen || this.locked) return;

    // La guardia rota vuelve a subir sola
    if (this.type.guard && !this.guardUp) {
      this.guardTimer -= dt;
      if (this.guardTimer <= 0 && this.state !== 'hurt') { this.guardUp = true; this.guardG.setVisible(true); }
    }

    switch (this.state) {
      case 'approach': {
        const d = this.dist();
        // Amague: frena justo afuera del alcance y hace como que pega
        if (isFront && this.feintsLeft > 0 && d <= PLAYER.attackRange + ENEMY.feintMargin) {
          this.state = 'feint';
          this.timer = 0;
          break;
        }
        if (d > stopDist + 0.5) {
          // Embestida: el último tramo lo hacen corriendo (solo el primero de la fila)
          const rush = isFront && d < ENEMY.rushDist ? ENEMY.rushMul : 1;
          const step = Math.min(this.speed * rush * dt, d - stopDist);
          this.root.x -= this.side * step;
          const phase = this.t * this.speed / 45;
          this.body.y = -Math.abs(Math.sin(phase)) * 10;
          this.arm.rotation = GUARD_ARM + Math.sin(phase) * 0.25;
          this.setLean(Math.sin(phase * 0.5) * 2 + 4);
        } else {
          this.body.y = 0;
          this.arm.rotation = GUARD_ARM + Math.sin(this.t * 4) * 0.08;
          this.setLean(0);
          if (isFront && d <= ENEMY.contactDist + 4) this.startAttack();
        }
        break;
      }
      case 'attack': {
        // Sin "carga" aparte: es el movimiento natural de una piña, de punta a punta
        this.timer += dt;
        const p = Math.min(1, this.timer / this.attackTime);
        if (p < 0.6) {
          const q = p / 0.6;
          this.arm.rotation = lerp(GUARD_ARM, -0.45, q);
          this.arm.x = 14 - 22 * q;
          this.setLean(-7 * q);
        } else {
          const q = Phaser.Math.Easing.Cubic.Out((p - 0.6) / 0.4);
          this.arm.rotation = lerp(-0.45, -0.05, q);
          this.arm.x = lerp(-8, 40, q);
          this.setLean(lerp(-7, 10, q));
        }
        if (p >= 1) {
          this.scene.enemyStrikes(this);
          this.startRecover();
        }
        break;
      }
      case 'feint': {
        this.timer += dt;
        const p = Math.min(1, this.timer / ENEMY.feintTime);
        // Misma carga que un golpe de verdad, con un pisotón hacia adelante, y vuelve
        const q = p < 0.5 ? Phaser.Math.Easing.Quadratic.Out(p / 0.5) : 1 - Phaser.Math.Easing.Quadratic.In((p - 0.5) / 0.5);
        this.arm.rotation = lerp(GUARD_ARM, -0.45, q);
        this.arm.x = 14 - 22 * q;
        this.setLean(-7 * q);
        this.body.x = 18 * q * this.facing;
        if (p >= 1) {
          this.feintsLeft--;
          this.body.x = 0;
          this.resetPose();
          this.pushBack(ENEMY.feintBack, 140);
          this.toApproach();
        }
        break;
      }
      case 'recover':
        this.timer += dt;
        if (this.timer >= ENEMY.recoverTime) this.toApproach();
        break;
      case 'hurt':
        this.timer += dt;
        if (this.timer >= ENEMY.hurtTime) this.toApproach();
        break;
    }
  }

  setLean(deg) { this.body.angle = deg * this.facing; }

  resetPose() {
    this.arm.rotation = GUARD_ARM;
    this.arm.x = 14;
    this.body.y = 0;
    this.setLean(0);
  }

  toApproach() { this.state = 'approach'; this.timer = 0; }

  startAttack() { this.state = 'attack'; this.timer = 0; }

  startRecover() {
    this.state = 'recover';
    this.timer = 0;
    this.pushBack(ENEMY.recoilDist, 220);
    this.scene.time.delayedCall(120, () => { if (this.alive) this.resetPose(); });
  }

  pushBack(dist, duration = 160) {
    const tw = this.scene.tweens;
    tw.killTweensOf(this.root);
    tw.add({ targets: this.root, x: this.root.x + this.side * dist, duration, ease: 'Cubic.out' });
  }

  // Golpe común contra la guardia: no hace daño, la rompe y lo hace trastabillar
  block() {
    this.locked = false;
    this.guardUp = false;
    this.guardTimer = ENEMY.guardOpen;
    this.guardG.setVisible(false);
    this.state = 'hurt';
    this.timer = 0;
    this.resetPose();
    this.setLean(-6);
    this.pushBack(ENEMY.guardKnock, 100);
  }

  breakGuard() {
    this.guardUp = false;
    this.guardTimer = ENEMY.guardOpen;
    this.guardG.setVisible(false);
  }

  // Devuelve true si lo mató. knockback viene limitado para que no salga del alcance.
  takeHit(strike, knockback = strike.knockback) {
    this.locked = false;
    this.hp -= strike.damage;
    this.drawPips();
    this.scene.tweens.killTweensOf(this.flash);
    this.flash.setAlpha(0.95);
    this.scene.tweens.add({ targets: this.flash, alpha: 0, duration: 140 });
    if (this.hp <= 0) { this.die(strike); return true; }
    this.state = 'hurt';
    this.timer = 0;
    this.resetPose();
    this.setLean(-12);
    if (knockback > 0) this.pushBack(knockback, 120);
    return false;
  }

  die(strike) {
    this.state = 'dead';
    const tw = this.scene.tweens;
    tw.killTweensOf(this.root);
    this.pips.clear();
    this.root.setDepth(11);
    if (strike.power) {
      // Poder: salen volando para todos lados, cada uno distinto
      const R = Phaser.Math;
      const dur = R.Between(900, 1300);
      tw.add({ targets: this.root, x: this.root.x + this.side * R.Between(700, 1500), duration: dur, ease: 'Cubic.out' });
      tw.add({ targets: this.body, y: -R.Between(250, 800), duration: dur * 0.45, ease: 'Quad.out', yoyo: true });
      tw.add({ targets: this.body, angle: R.Between(-900, 900), duration: dur });
      tw.add({ targets: this.root, alpha: 0, delay: dur * 0.6, duration: dur * 0.4, onComplete: () => this.destroy() });
      return;
    }
    const fly = 520 + strike.knockback * 2;
    const lift = strike.finisher ? (strike.type === 'punch' ? 420 : 240) : 160;  // el uppercut lo levanta más
    tw.add({ targets: this.root, x: this.root.x + this.side * fly, duration: strike.finisher ? 900 : 650, ease: 'Cubic.out' });
    tw.add({ targets: this.body, y: -lift, duration: strike.finisher ? 380 : 260, ease: 'Quad.out', yoyo: true });
    tw.add({ targets: this.body, angle: -this.facing * 220, duration: 650 });
    tw.add({ targets: this.root, alpha: 0, delay: 350, duration: 300, onComplete: () => this.destroy() });
  }

  destroy() { this.root.destroy(); }
}
