import Phaser from 'phaser';
import { W, FLOOR_Y, PLAYER_X, PLAYER, ENEMY, BOSS, CAMERA } from '../config.js';

// Dónde se para el tirador: cerca del borde visible por donde entró (con el zoom de combo al máximo y la
// cámara corrida para el otro lado, para que no quede afuera)
const throwDist = () => W / (2 * (CAMERA.baseZoom + CAMERA.comboZoomMax)) - CAMERA.shift - ENEMY.throwEdge;

// Enemigo placeholder: silueta armada con formas, color según el tipo.
// Se dibuja mirando a la derecha (+x) con los pies en (0, 0) y se espeja según el lado.
// Estados: approach · attack · recover · hurt · dead, más los de cada tipo:
//   block (guardia, esperando para contraatacar) · feint (amague) · throw (tirador) · jump (saltarín) · grab (agarrador)

const PANTS = 0x1d1b2b;
const SKIN = 0xc68a5e;
const HAIR = 0x14121c;
const SHOE = 0xe8e8ee;
const GUARD_ARM = 0.9;   // rotación del brazo en guardia (radianes)

const lerp = Phaser.Math.Linear;
const R = Phaser.Math;

export default class Enemy {
  constructor(scene, side, typeKey, type, mods) {
    this.scene = scene;
    this.side = side;                 // -1 viene de la izquierda, +1 de la derecha
    this.facing = side < 0 ? 1 : -1;  // hacia dónde mira (siempre hacia el jugador)
    this.typeKey = typeKey;
    this.type = type;
    this.maxHp = R.Between(type.hp[0], type.hp[1]);
    this.hp = this.maxHp;
    this.speed = type.speed * mods.speedMul * R.FloatBetween(0.9, 1.1);
    this.attackTime = type.attackTime * mods.attackMul;
    this.state = 'approach';
    this.timer = 0;
    this.t = Math.random() * 10;
    this.feintsLeft = type.feints ? R.Between(type.feints[0], type.feints[1]) : 0;
    this.guardUp = !!type.guard;
    this.guardTimer = 0;
    this.guardHits = type.guardHits ? R.Between(type.guardHits[0], type.guardHits[1]) : 1;
    this.blocks = 0;          // golpes bloqueados seguidos
    this.bottles = type.bottles ? R.Between(type.bottles[0], type.bottles[1]) : 0;
    this.throwTimer = 0.4;
    this.jumpsLeft = type.jumps ? 1 : 0;
    this.armorCount = 0;

    const x = side < 0 ? -ENEMY.spawnOffset : W + ENEMY.spawnOffset;
    this.root = scene.add.container(x, FLOOR_Y).setDepth(9);
    this.shadow = scene.add.ellipse(0, 0, 150 * type.scale, 26, 0x000000, 0.35);
    this.body = scene.add.container(0, 0);
    this.body.setScale(type.scale * this.facing, type.scale);

    const g = scene.add.graphics();
    this.drawSilhouette(g, type.color);
    if (type.boss) {
      // Jefe: hombreras y una banda en la cabeza para que se distinga
      g.fillStyle(0x1a0006).fillRoundedRect(-62, -336, 124, 34, 12);
      g.fillStyle(0xffd166).fillRect(-36, -398, 80, 10);
    }
    if (type.bottles) g.fillStyle(0x3a2a14).fillRect(-50, -250, 100, 18);   // riñonera
    if (type.grab) g.fillStyle(0x4a5060).fillRect(-48, -330, 96, 30);        // musculosa
    this.flash = scene.add.graphics();
    this.drawSilhouette(this.flash, 0xffffff, true);
    this.flash.setAlpha(0);

    this.arm = scene.add.container(14, -300);
    const armG = scene.add.graphics();
    armG.fillStyle(type.color).fillRect(0, -13, 70, 26);
    armG.fillStyle(SKIN).fillRect(60, -11, 50, 22).fillCircle(114, 0, 17);
    if (type.bottles) armG.fillStyle(0x8a5a2b).fillRoundedRect(104, -46, 18, 40, 5);   // botella en la mano
    this.arm.add(armG);
    this.arm.rotation = GUARD_ARM;
    this.bottleInHand = type.bottles ? armG : null;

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
    // "!" mientras está en guardia esperando para contraatacar
    this.warn = scene.add.text(0, -500 * type.scale, '!', {
      fontFamily: '"Arial Black", Impact, sans-serif', fontSize: '64px', color: '#ffd166', stroke: '#0b0d14', strokeThickness: 8,
    }).setOrigin(0.5).setVisible(false);
    this.root.add([this.shadow, this.body, this.pips, this.warn]);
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

  // Con mucha vida (el jefe) no se dibujan los cuadraditos: hay barra en el HUD
  drawPips() {
    this.pips.clear();
    if (this.maxHp > 12) return;
    const n = this.maxHp, size = 14, gap = 4;
    const total = n * size + (n - 1) * gap;
    for (let i = 0; i < n; i++) {
      const on = i < this.hp;
      this.pips.fillStyle(on ? 0xffffff : 0x000000, on ? 0.95 : 0.45);
      this.pips.fillRect(-total / 2 + i * (size + gap), 0, size, 8);
    }
  }

  get x() { return this.root.x; }
  get alive() { return this.state !== 'dead'; }
  // En el aire (saltando) o agarrándote no se le puede apuntar
  get targetable() { return this.alive && this.state !== 'jump' && this.state !== 'grab'; }
  // Saltarín viniendo de frente por el aire (antes de pasar por arriba de Duki): se lo puede interceptar
  get interceptable() {
    if (!this.alive || this.state !== 'jump' || this.switched) return false;
    const p = this.timer / ENEMY.jumpTime;
    return p >= ENEMY.interceptFrom && p <= ENEMY.interceptTo;
  }
  get airborne() { return this.body.y < -10; }

  // Saltarín: cuántos segundos faltan para que pase a 'd' del centro (caminando hasta jumpDist y después saltando)
  timeToDist(d) {
    const T = ENEMY.jumpTime;
    if (this.state === 'jump') {
      const d0 = Math.abs(this.jumpFrom - PLAYER_X);
      return Math.max(0, ((1 - d / d0) / 2 - this.timer / T) * T);
    }
    const J = ENEMY.jumpDist;
    const sp = this.speed * (this.dist() < ENEMY.rushDist ? ENEMY.rushMul : 1);   // el último tramo lo corre
    return Math.max(0, (this.dist() - J) / sp) + Math.max(0, (1 - d / J) / 2) * T;
  }

  // Si le pegan en el aire, cae al piso de su lado
  land() {
    if (!this.airborne) return;
    this.scene.tweens.add({ targets: this.body, y: 0, angle: 0, duration: 260, ease: 'Quad.in' });
    this.root.setDepth(9);
  }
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

  // Contraataque: golpe rápido del que se cubre cuando le das la espalda
  counter() {
    this.blocks = 0;
    this.warn.setVisible(false);
    this.guardG.setAlpha(1);
    this.startAttack(ENEMY.counterTime);
  }

  // Camina hacia 'stopDist' (con embestida si rush); devuelve true si ya llegó
  walk(dt, stopDist, rush) {
    const d = this.dist();
    if (d <= stopDist + 0.5) {
      this.body.y = 0;
      this.arm.rotation = GUARD_ARM + Math.sin(this.t * 4) * 0.08;
      this.setLean(0);
      return true;
    }
    const step = Math.min(this.speed * (rush ? ENEMY.rushMul : 1) * dt, d - stopDist);
    this.root.x -= this.side * step;
    const phase = this.t * this.speed / 45;
    this.body.y = -Math.abs(Math.sin(phase)) * 10;
    this.arm.rotation = GUARD_ARM + Math.sin(phase) * 0.25;
    this.setLean(Math.sin(phase * 0.5) * 2 + 4);
    return false;
  }

  // stopDist: dónde frena (hacen fila); isFront: solo el primero de la fila pega
  update(dt, stopDist, isFront, frozen) {
    if (!this.alive) return;
    this.t += dt;
    // locked: un golpe de Duki ya salió hacia él y todavía no llegó al frame de contacto
    if (frozen || this.locked) return;

    // La guardia rota vuelve a subir sola
    if (this.type.guard && !this.guardUp) {
      this.guardTimer -= dt;
      if (this.guardTimer <= 0 && this.state !== 'hurt') { this.guardUp = true; this.blocks = 0; this.guardG.setVisible(true).setAlpha(1); }
    }

    switch (this.state) {
      case 'approach': {
        const d = this.dist();
        // Saltarín: salta por encima y cae del otro lado
        if (this.jumpsLeft > 0 && d <= ENEMY.jumpDist) { this.startJump(); break; }
        // Tirador: se queda lejos tirando botellas mientras le queden
        if (this.bottles > 0) {
          if (this.walk(dt, Math.max(stopDist, throwDist()), false)) {
            this.throwTimer -= dt;
            if (this.throwTimer <= 0) { this.state = 'throw'; this.timer = 0; this.thrown = false; }
          }
          break;
        }
        // Amague: frena justo afuera del alcance y hace como que pega
        if (isFront && this.feintsLeft > 0 && d <= PLAYER.attackRange + ENEMY.feintMargin) {
          this.state = 'feint';
          this.timer = 0;
          break;
        }
        // Embestida: el último tramo lo hacen corriendo (solo el primero de la fila)
        if (this.walk(dt, stopDist, isFront && d < ENEMY.rushDist) && isFront && d <= ENEMY.contactDist + 4) this.startAttack();
        break;
      }
      case 'attack': {
        // Sin "carga" aparte: es el movimiento natural de una piña, de punta a punta
        this.timer += dt;
        const p = Math.min(1, this.timer / this.curAttackTime);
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
          this.armorCount = 0;
          if (this.type.grab) this.scene.enemyGrabs(this);
          else { this.scene.enemyStrikes(this); this.startRecover(); }
        }
        break;
      }
      case 'block':
        // En guardia después de bloquear: si no le volvés a pegar a tiempo, contraataca
        this.timer += dt;
        this.warn.setScale(1 + Math.sin(this.timer * 30) * 0.15);
        if (this.timer >= ENEMY.counterWindow) this.counter();
        break;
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
      case 'throw': {
        // Brazo atrás y suelta la botella por arriba
        this.timer += dt;
        const p = Math.min(1, this.timer / ENEMY.throwWind);
        this.arm.rotation = p < 0.6 ? lerp(GUARD_ARM, -2.2, p / 0.6) : lerp(-2.2, -0.2, (p - 0.6) / 0.4);
        this.setLean(p < 0.6 ? -8 * p / 0.6 : lerp(-8, 8, (p - 0.6) / 0.4));
        if (p >= 0.6 && !this.thrown) {
          this.thrown = true;
          this.bottles--;
          this.scene.throwBottle(this);
          if (this.bottles <= 0) this.bottleInHand?.clear().fillStyle(this.type.color).fillRect(0, -13, 70, 26)
            .fillStyle(SKIN).fillRect(60, -11, 50, 22).fillCircle(114, 0, 17);
        }
        if (p >= 1) { this.resetPose(); this.throwTimer = ENEMY.throwEvery; this.toApproach(); }
        break;
      }
      case 'jump': {
        this.timer += dt;
        const p = Math.min(1, this.timer / ENEMY.jumpTime);
        this.root.x = lerp(this.jumpFrom, this.jumpTo, p);
        this.body.y = -Math.sin(p * Math.PI) * ENEMY.jumpHeight;
        this.body.angle = this.facing * -360 * Phaser.Math.Easing.Quadratic.InOut(p);
        // A mitad del salto pasa a ser del otro lado
        if (p >= 0.5 && !this.switched) {
          this.switched = true;
          this.side = -this.side;
          this.facing = -this.facing;
          this.body.scaleX = -this.body.scaleX;
        }
        if (p >= 1) {
          this.root.setDepth(9);
          this.body.y = 0;
          this.resetPose();
          this.state = 'recover';   // aterriza y se acomoda un instante
          this.timer = ENEMY.recoverTime * 0.3;
        }
        break;
      }
      case 'grab':
        // Te tiene agarrado: tironea
        this.timer += dt;
        this.setLean(Math.sin(this.timer * 40) * 4);
        break;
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
    this.body.x = 0;
    this.setLean(0);
  }

  toApproach() { this.state = 'approach'; this.timer = 0; }

  startAttack(time = this.attackTime) { this.state = 'attack'; this.timer = 0; this.curAttackTime = time; }

  startJump() {
    this.jumpsLeft--;
    this.state = 'jump';
    this.timer = 0;
    this.switched = false;
    this.jumpFrom = this.root.x;
    this.jumpTo = PLAYER_X - (this.root.x - PLAYER_X);
    this.scene.tweens.killTweensOf(this.root);
    this.root.setDepth(11);
  }

  startGrab() {
    this.state = 'grab';
    this.timer = 0;
    this.resetPose();
    this.arm.rotation = -0.1;
    this.arm.x = 40;
    this.slideBy(this.dist() - 130, 120);
  }

  releaseGrab() { if (this.alive) this.startRecover(); }

  startRecover() {
    this.state = 'recover';
    this.timer = 0;
    // El jefe vuelve a amagar en cada vuelta
    if (this.type.boss && this.type.feints) this.feintsLeft = R.Between(this.type.feints[0], this.type.feints[1]);
    this.pushBack(ENEMY.recoilDist, 220);
    this.scene.time.delayedCall(120, () => { if (this.alive) this.resetPose(); });
  }

  pushBack(dist, duration = 160) {
    const tw = this.scene.tweens;
    tw.killTweensOf(this.root);
    tw.add({ targets: this.root, x: this.root.x + this.side * dist, duration, ease: 'Cubic.out' });
  }

  // Golpe común contra la guardia: no hace daño. Al guardHits-ésimo seguido se rompe (devuelve true).
  block() {
    this.locked = false;
    this.blocks++;
    this.resetPose();
    if (this.blocks >= this.guardHits) {
      this.breakGuard();
      this.state = 'hurt';
      this.timer = -0.3;          // trastabilla un poco más que un golpe común
      this.setLean(-14);
      this.pushBack(ENEMY.guardKnock, 100);
      return true;
    }
    this.state = 'block';
    this.timer = 0;
    this.setLean(-4);
    this.guardG.setAlpha(1 - 0.6 * this.blocks / this.guardHits);   // la guardia se va "rajando"
    this.warn.setVisible(true);
    this.pushBack(ENEMY.guardKnock, 100);
    return false;
  }

  breakGuard() {
    this.guardUp = false;
    this.blocks = 0;
    this.guardTimer = this.type.guardOpen ?? ENEMY.guardOpen;
    this.guardG.setVisible(false);
    this.warn.setVisible(false);
  }

  hitFlash() {
    this.scene.tweens.killTweensOf(this.flash);
    this.flash.setAlpha(0.95);
    this.scene.tweens.add({ targets: this.flash, alpha: 0, duration: 140 });
  }

  // Devuelve true si lo mató. knockback viene limitado para que no salga del alcance.
  takeHit(strike, knockback = strike.knockback) {
    this.locked = false;
    this.hp -= strike.damage;
    this.drawPips();
    this.hitFlash();
    if (this.hp <= 0) { this.die(strike); return true; }
    // Armadura del jefe: mientras pega, los golpes comunes le hacen daño pero no lo frenan enseguida
    const big = strike.heavy || strike.finisher || strike.power;
    if (this.type.armor && this.state === 'attack' && !big && ++this.armorCount < (this.type.armorHits ?? BOSS.armorHits)) return false;
    // walkArmor (agarrador): mientras se acerca, los golpes comunes le hacen daño pero no lo frenan
    if (this.type.walkArmor && this.state === 'approach' && !big) return false;
    this.armorCount = 0;
    this.state = 'hurt';
    this.timer = 0;
    this.resetPose();
    this.land();
    this.setLean(-12);
    if (knockback > 0) this.pushBack(knockback, 120);
    return false;
  }

  die(strike) {
    this.state = 'dead';
    const tw = this.scene.tweens;
    tw.killTweensOf(this.root);
    this.pips.clear();
    this.warn.setVisible(false);
    this.root.setDepth(11);
    if (strike.power) {
      // Poder: salen volando para todos lados, cada uno distinto
      const dur = R.Between(900, 1300);
      tw.add({ targets: this.root, x: this.root.x + this.side * R.Between(700, 1500), duration: dur, ease: 'Cubic.out' });
      tw.add({ targets: this.body, y: -R.Between(250, 800), duration: dur * 0.45, ease: 'Quad.out', yoyo: true });
      tw.add({ targets: this.body, angle: R.Between(-900, 900), duration: dur });
      tw.add({ targets: this.root, alpha: 0, delay: dur * 0.6, duration: dur * 0.4, onComplete: () => this.destroy() });
      return;
    }
    const fly = 520 + strike.knockback * 2;
    if (this.airborne) {
      // Interceptado en el aire: sale despedido para atrás, sube un poco y cae al piso
      const y0 = this.body.y;
      tw.add({ targets: this.root, x: this.root.x + this.side * fly, duration: 800, ease: 'Cubic.out' });
      tw.add({ targets: this.body, y: y0 - 140, duration: 220, ease: 'Quad.out', onComplete: () => tw.add({ targets: this.body, y: 0, duration: 380, ease: 'Quad.in' }) });
      tw.add({ targets: this.body, angle: -this.facing * 300, duration: 650 });
      tw.add({ targets: this.root, alpha: 0, delay: 650, duration: 300, onComplete: () => this.destroy() });
      return;
    }
    const lift = strike.finisher ? (strike.type === 'punch' ? 420 : 240) : 160;  // el uppercut lo levanta más
    tw.add({ targets: this.root, x: this.root.x + this.side * fly, duration: strike.finisher ? 900 : 650, ease: 'Cubic.out' });
    tw.add({ targets: this.body, y: -lift, duration: strike.finisher ? 380 : 260, ease: 'Quad.out', yoyo: true });
    tw.add({ targets: this.body, angle: -this.facing * 220, duration: 650 });
    tw.add({ targets: this.root, alpha: 0, delay: 350, duration: 300, onComplete: () => this.destroy() });
  }

  destroy() { this.root.destroy(); }
}
