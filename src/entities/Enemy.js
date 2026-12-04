import Phaser from 'phaser';
import { W, FLOOR_Y, PLAYER_X, PLAYER, ENEMY, BOSS, CAMERA, ENEMY_SPRITES, SHADOWS, ANIM_FPS } from '../config.js';
import { textStyle } from '../systems/Text.js';
import { addShadow } from '../systems/Shadow.js';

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

    const x = PLAYER_X + side * (W / 2 + ENEMY.spawnOffset);   // desde el borde de la pantalla (Duki puede haberse corrido)
    this.root = scene.add.container(x, FLOOR_Y).setDepth(9);
    const [sw, sh, sa] = SHADOWS.enemy;
    this.shadow = addShadow(scene, 0, SHADOWS.y, [sw * type.scale, sh, sa]);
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

    // Con arte (ENEMY_SPRITES): el sprite reemplaza a la silueta (que queda oculta: su brazo y su guardia se
    // siguen moviendo por código, sin verse). Mira a la derecha como la silueta: lo espeja el contenedor.
    // type.sprite puede ser una lista (varios zombies normales): se van alternando (GameScene.nextLook), así no se
    // repite el mismo dibujo seguido
    const looks = [].concat(type.sprite ?? []).filter((k) => ENEMY_SPRITES[k] && scene.textures.exists(k));
    this.look = looks.length ? (scene.nextLook?.(typeKey, looks) ?? Phaser.Utils.Array.GetRandom(looks)) : null;
    this.spr = this.look ? ENEMY_SPRITES[this.look] : null;
    if (this.spr) {
      const pivot = scene.cache.json.get('duki_anims')?.pivot ?? { x: 0.3082, y: 0.9836 };
      this.sprite = scene.add.sprite(0, 0, this.look).setOrigin(pivot.x, pivot.y);
      this.sprite.preUpdate = () => {};   // la animación no avanza sola: la avanza update() con el tiempo del juego
      for (const o of [g, this.arm, this.guardG, this.flash]) o.setVisible(false);
      this.body.add(this.sprite);
      // velocidad (px/s) a la que avanza la caminata a 1x: lo que suman sus pasos por vuelta, a 24 fps
      const st = this.spr.walkSteps;
      this.walkNatural = (st.reduce((a, b) => a + b, 0) / st.length) * 24 * type.scale;
      // walk1x: camina siempre a la velocidad del video (la animación a 1x), sin la dificultad de la oleada
      if (this.spr.walk1x) this.speed = this.walkNatural;
      // cómo se acerca (walk, run o walkRun): los primeros de la partida (type.firstWalkers) caminando, después de
      // la bolsa type.approachBag (GameScene.nextApproach: todas las formas antes de repetir); sin bolsa, sorteado
      // con los pesos de type.approach. Después de pegar o de recibir un golpe (calm) vuelve solo caminando
      const n = scene.countSpawn?.(typeKey) ?? 99, early = type.firstWalkers && n <= scene.firstWalkers?.(typeKey, type.firstWalkers);
      const bag = !early && type.approachBag && scene.nextApproach?.(typeKey, type.approachBag);
      const ap = Object.entries(early ? { walk: 1 } : type.approach ?? { walk: 1 });
      let r = Math.random() * ap.reduce((a, [, w]) => a + w, 0);
      this.approach = bag || (ap.find(([, w]) => (r -= w) < 0)?.[0] ?? 'walk');
      this.calm = false;
      this.runSpeed = (type.runSpeed ?? 0) * mods.speedMul * R.FloatBetween(0.9, 1.1);
      this.playAnim('walk');
      if (this.spr.shadow) this.shadow.setDisplaySize(this.spr.shadow[0] * type.scale, this.spr.shadow[1]);
      this.followShadow(0, true);
    }
    this.pips = scene.add.graphics();
    this.pips.y = -440 * type.scale;
    // "!" mientras está en guardia esperando para contraatacar
    this.warn = scene.add.text(0, -500 * type.scale, '!', textStyle(64, '#ffd166', 8, { font: 'cartel' })).setOrigin(0.5).setVisible(false);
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

  // Desde dónde pega (por tipo o por dibujo)
  contact() { return this.spr?.contactDist ?? this.type.contactDist ?? ENEMY.contactDist; }

  // Contraataque: golpe rápido del que se cubre cuando le das la espalda. Si quedó lejos (las patadas de Duki llegan
  // mucho más lejos que su golpe), primero se acerca embistiendo y pega al llegar (counterIn); antes pegaba desde
  // donde estuviera y conectaba igual: el jefe te sacaba vidas desde 420-470 px con un alcance de 190
  counter() {
    this.blocks = 0;
    this.warn.setVisible(false);
    this.guardG.setAlpha(1);
    if (this.dist() > this.contact() + ENEMY.counterReach) { this.counterIn = true; this.toApproach(); return; }
    this.startAttack(ENEMY.counterTime);
  }

  // Camina hacia 'stopDist' (con embestida si rush); devuelve true si ya llegó
  walk(dt, stopDist, rush) {
    const d = this.dist();
    this.moving = false;
    // todavía se ve la animación de recibir golpe: no camina (patinaba); dice que ya llegó para que pueda contraatacar
    if (this.sprite && (this.animName === 'hurt' || this.animName === 'hurtLow') && this.sprite.anims.isPlaying) return d <= stopDist + 0.5;
    if (d <= stopDist + 0.5) {
      this.body.y = 0;
      this.arm.rotation = GUARD_ARM + Math.sin(this.t * 4) * 0.08;
      this.setLean(0);
      return true;
    }
    this.moving = true;
    this.rushing = rush;
    if (this.sprite) {
      // Con arte: corriendo avanza parejo; caminando avanza en animate(), al ritmo de los cuadros (pie clavado)
      this.stopAt = stopDist;
      this.running = !this.calm && (this.approach === 'run' || (this.approach === 'walkRun' && d <= this.type.runFrom));
      if (this.running) this.root.x -= this.side * Math.min(this.runSpeed * dt, d - stopDist);
      return false;
    }
    const step = Math.min(this.speed * (rush ? ENEMY.rushMul : 1) * dt, d - stopDist);
    this.root.x -= this.side * step;
    const phase = this.t * this.speed / 45;
    if (!this.sprite) this.body.y = -Math.abs(Math.sin(phase)) * 10;   // el sprite ya camina
    this.arm.rotation = GUARD_ARM + Math.sin(phase) * 0.25;
    this.setLean(Math.sin(phase * 0.5) * 2 + 4);
    return false;
  }

  // stopDist: dónde frena (hacen fila); isFront: solo el primero de la fila pega
  update(dt, stopDist, isFront, frozen) {
    if (!this.alive) return;
    this.t += dt;
    // locked: un golpe de Duki ya salió hacia él y todavía no llegó al frame de contacto
    // (si se está cubriendo de ese golpe, braceFor, la animación sigue para llegar cubierto al contacto)
    if (frozen || this.locked) { if (this.bracing && !frozen && this.sprite) this.sprite.anims.update(0, dt * 1000); return; }
    // recibió un golpe: recién al terminar la pausa del impacto pasa a la animación de recibir golpe (takeHit)
    if (this.hurtAnimPending) { this.hurtAnimPending = false; this.playAnim('hurt', this.spr?.hurtSpeed, true); }
    this.think(dt, stopDist, isFront);
    this.animate(dt);
    this.followShadow(dt);
  }

  // Con arte, la sombra va debajo de los pies de la animación en curso (spr.feet: centro de lo que toca el piso,
  // promedio de cada animación, sobre su corrimiento). Se acerca suave respecto del zombie (shadowX es relativa a
  // root: si fuera en el mundo, corriendo quedaba ~90 px atrás); al correrse la posición por un empalme, playAnim
  // la compensa para que en pantalla no salte.
  followShadow(dt, snap = false) {
    if (!this.sprite || !this.spr.feet) return;
    const local = (this.spr.offsets?.[this.animName] ?? 0) + (this.spr.feet[this.animName] ?? this.spr.feet.idle);
    const target = local * this.facing * this.type.scale;
    this.shadowX = snap || this.shadowX == null ? target : this.shadowX + (target - this.shadowX) * Math.min(1, dt * SHADOWS.follow);
    this.shadow.x = this.shadowX;
  }

  think(dt, stopDist, isFront) {
    // desde dónde pega (por tipo): la fila se corre lo mismo para que el primero frene justo ahí
    const contact = this.contact();
    stopDist += contact - ENEMY.contactDist;

    // La guardia rota vuelve a subir sola
    if (this.type.guard && !this.guardUp) {
      this.guardTimer -= dt;
      if (this.guardTimer <= 0 && this.state !== 'hurt') { this.guardUp = true; this.blocks = 0; this.guardG.setVisible(!this.sprite).setAlpha(1); }   // (con arte la silueta queda oculta)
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
        if (isFront && !this.counterIn && this.feintsLeft > 0 && d <= PLAYER.attackRange + ENEMY.feintMargin) {
          this.state = 'feint';
          this.timer = 0;
          break;
        }
        // Embestida: el último tramo lo hacen corriendo (solo el primero de la fila)
        const rush = isFront && (this.counterIn || (d < ENEMY.rushDist && this.type.rush !== false));
        // con arte: el primero puede acercarse un poco más mientras espera un cuadro del paso que empalme bien
        const late = isFront ? this.spr?.attackLate ?? 0 : 0;
        if (this.walk(dt, stopDist - late, rush) && isFront && d <= contact + 4) this.startAttack();
        else if (isFront && this.goodAttackFrame()) {
          // dónde queda con los pies clavados (el zarpazo aparece corrido lo que diga blend)
          const r = d - this.attackShift() * this.type.scale;
          if (r >= contact - late && r <= contact + this.spr.attackEarly) this.startAttack();
        }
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
          // si Duki quedó fuera de su alcance mientras pegaba (se corrió, lo empujaron), el golpe sale al aire
          if (this.dist() > this.contact() + ENEMY.missSlack) this.startRecover();
          else if (this.type.grab) this.scene.enemyGrabs(this);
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
        // jumpScale < 1: lo interceptan con la patada voladora y "cuelga" hasta que llega el pie (GameScene.onInput);
        // pasado el tramo en que se lo puede interceptar, vuelve a la velocidad normal
        if (this.jumpScale < 1 && this.timer / ENEMY.jumpTime > ENEMY.interceptTo + 0.35) this.jumpScale = 1;
        this.timer += dt * (this.jumpScale ?? 1);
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
        if (this.timer >= ENEMY.hurtTime) {
          // el jefe, si lo alejaste a golpes, se queda allá burlándose un rato antes de volver
          if (this.type.boss && this.dist() > BOSS.tauntDist && this.t >= (this.tauntReadyAt ?? 0)) {
            this.state = 'taunt'; this.timer = 0;
            this.tauntTime = Phaser.Math.FloatBetween(BOSS.tauntTime[0], BOSS.tauntTime[1]);
          } else this.toApproach();
        }
        break;
      case 'taunt':
        // "se ríe": se sacude de hombros, echado para atrás
        this.timer += dt;
        this.body.y = -Math.abs(Math.sin(this.timer * 17)) * 12;
        this.setLean(-8 + Math.sin(this.timer * 9) * 4);
        if (this.timer >= this.tauntTime) {
          this.resetPose();
          this.tauntReadyAt = this.t + BOSS.tauntCooldown;
          this.toApproach();
        }
        break;
    }
  }

  // Inclinación de la silueta (el sprite no se inclina: su animación ya tiene el movimiento)
  setLean(deg) { this.body.angle = this.sprite ? 0 : deg * this.facing; }

  // --- Sprite (enemigos con arte) ---
  // Pone una animación (name: idle, walk, run, attack, hurt, fly). Si ya está andando solo cambia la velocidad,
  // salvo con restart (recibir otro golpe la empieza de nuevo).
  playAnim(name, timeScale = 1, restart = false) {
    if (!this.sprite) return;
    const key = this.spr.anims[name], a = this.sprite.anims;
    if (!restart && a.currentAnim?.key === key && a.isPlaying) { a.timeScale = timeScale; return; }
    const prev = this.animName, prevFrame = (a.currentFrame?.index ?? 1) - 1;
    // al terminar de recibir un golpe, la caminata arranca en el cuadro que coincide con el último del golpe y la
    // espera o la caminata aparecen donde coincide su silueta (spr.hurtExit; antes la caminata arrancaba en el
    // cuadro 0 y el dibujo saltaba: en el urbano, 80 px)
    const exit = (prev === 'hurt' || prev === 'hurtLow') && a.currentFrame?.isLast ? this.spr.hurtExit?.[prev]?.[name] : null;
    // (recibir golpe puede arrancar más adelante: spr.hurtFrom, ver ENEMY_SPRITES)
    const startFrame = name === 'hurt' ? this.spr.hurtFrom ?? 0 : exit != null && name === 'walk' ? exit[0] : 0;
    this.sprite.play({ key, timeScale, startFrame });
    this.animName = name;
    // cada animación en su lugar respecto de la espera; si viene de caminar o correr, aparece donde coincide su
    // silueta con la anterior (ver blend en config.js): en vez de deslizar el dibujo (patinaba mientras toma
    // impulso), se corre una vez la posición del enemigo, que en pantalla no se mueve
    const off = this.spr.offsets ?? {}, to = off[name] ?? 0, from = this.spr.blend?.[name]?.[prev];
    const dx = exit == null ? (from && prevFrame < from.length ? from[prevFrame] : null) : name === 'walk' ? exit[1] : exit;
    if (dx != null) {
      const shift = (off[prev] ?? 0) + dx - to;   // px del cuadro, hacia donde mira
      this.root.x += shift * this.type.scale * this.facing;
      if (this.shadowX != null) this.shadowX -= shift * this.type.scale * this.facing;   // la sombra se queda donde estaba
    }
    this.sprite.x = to;
  }

  // Caminando, en un cuadro del paso cuyas botas coinciden con las del arranque del zarpazo (attackFrames)
  goodAttackFrame() {
    if (!this.sprite || !this.spr.attackFrames || this.animName !== 'walk' || !this.moving || this.running) return false;
    const f = this.sprite.anims.currentFrame.index - 1, [a, b] = this.spr.attackFrames;
    return f >= a && f <= b;
  }

  // Cuánto se corre hacia adelante (px del cuadro) al pasar de este cuadro de la caminata al zarpazo
  attackShift() {
    const f = this.sprite.anims.currentFrame.index - 1, off = this.spr.offsets ?? {};
    return (off.walk ?? 0) + this.spr.blend.attack.walk[f] - (off.attack ?? 0);
  }

  // Qué animación corresponde al estado, y la avanza con el tiempo del juego (dt ya viene en cámara lenta)
  animate(dt) {
    if (!this.sprite) return;
    const a = this.sprite.anims, cur = a.currentAnim?.key, A = this.spr.anims;
    const playing = (k) => cur === k && a.isPlaying;
    if (this.state === 'approach' && !playing(A.hurt) && !playing(A.hurtLow)) {
      if (!this.moving) this.playAnim('idle');
      else if (this.running) this.playAnim('run', this.runSpeed / (this.spr.runSpeed * this.type.scale));
      else this.playAnim('walk', (this.speed * (this.rushing ? ENEMY.rushMul : 1)) / this.walkNatural);
    } else if (this.state === 'recover' && !playing(A.attack)) this.playAnim('idle');
    const walking = this.state === 'approach' && this.moving && !this.running && a.currentAnim?.key === A.walk;
    let i = a.currentFrame?.index - 1;
    a.update(0, dt * 1000);
    if (walking) {
      // avanza lo que se corrió el pie apoyado en los cuadros que pasaron (sin pasarse de donde frena)
      const steps = this.spr.walkSteps, j = a.currentFrame.index - 1;
      let px = 0;
      for (let k = 0; i !== j && k < steps.length; k++, i = (i + 1) % steps.length) px += steps[i];
      this.root.x -= this.side * Math.min(px * this.type.scale, Math.max(0, this.dist() - this.stopAt));
    }
  }

  resetPose() {
    this.arm.rotation = GUARD_ARM;
    this.arm.x = 14;
    this.body.y = 0;
    this.body.x = 0;
    this.setLean(0);
  }

  toApproach() { this.state = 'approach'; this.timer = 0; }

  startAttack(time = this.attackTime) {
    // el contraataque que tuvo que acercarse pega rápido al llegar
    if (this.counterIn) { this.counterIn = false; time = Math.min(time, ENEMY.counterTime); }
    this.state = 'attack'; this.timer = 0; this.curAttackTime = time;
    // el cuadro del zarpazo que pega (hitFrame) cae justo cuando conecta el golpe
    if (this.sprite) this.playAnim('attack', this.spr.hitFrame / 24 / time, true);
  }

  startJump() {
    this.jumpsLeft--;
    this.state = 'jump';
    this.jumpScale = this.nextJumpScale ?? 1;   // si ya le tiraron la patada voladora antes de saltar
    this.nextJumpScale = null;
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
    this.calm = true;   // ya pegó: vuelve caminando
    this.timer = 0;
    // El jefe vuelve a amagar en cada vuelta
    if (this.type.boss && this.type.feints) this.feintsLeft = R.Between(this.type.feints[0], this.type.feints[1]);
    this.pushBack(ENEMY.recoilDist, 220);
    this.scene.time.delayedCall(120, () => { if (this.alive) this.resetPose(); });
    if (this.sprite) this.sprite.anims.timeScale = 1;   // el resto del zarpazo, a velocidad normal
  }

  pushBack(dist, duration = 160) {
    const tw = this.scene.tweens;
    tw.killTweensOf(this.root);
    tw.add({ targets: this.root, x: this.root.x + this.side * dist, duration, ease: 'Cubic.out' });
  }

  // Golpe común contra la guardia: no hace daño. Al guardHits-ésimo seguido se rompe (devuelve true).
  // low: el golpe es la piña baja (con arte, al romperse se dobla: spr.anims.hurtLow; si no, el golpe de siempre)
  block(low = false) {
    this.locked = false;
    this.counterIn = false;
    this.bracing = false;
    this.calm = true;
    this.blocks++;
    this.resetPose();
    if (this.blocks >= this.guardHits) {
      this.breakGuard();
      this.state = 'hurt';
      this.timer = -0.3;          // trastabilla un poco más que un golpe común
      this.setLean(-14);
      this.pushBack(ENEMY.guardKnock, 100);
      // con arte: si la rompe la piña baja le da abajo (spr.anims.hurtLow: se dobla); si no (no llegaba y la rompió
      // otro golpe), el golpe de siempre
      if (this.spr?.anims.block) this.playAnim(low && this.spr.anims.hurtLow ? 'hurtLow' : 'hurt', this.spr.hurtSpeed, true);
      return true;
    }
    this.state = 'block';
    this.timer = 0;
    this.setLean(-4);
    // con arte: se cubre (y se queda en el último cuadro mientras espera para contraatacar)
    if (this.spr?.anims.block && this.animName !== 'block') this.playAnim('block', this.spr.blockSpeed ?? 1);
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

  // Guardia con arte: le viene un golpe común que va a bloquear. Empieza a cubrirse cuando sale el golpe, desde el
  // cuadro justo para que la pose cubierta caiga en el contacto (antes se cubría recién después del golpe y la
  // reacción se veía tarde)
  braceFor(windup) {
    if (!this.sprite || !this.spr.anims.block || this.animName === 'block') return;
    const sp = this.spr.blockSpeed ?? 1;
    this.playAnim('block', sp, true);
    const fr = this.sprite.anims.currentAnim.frames, need = Math.round(windup * ANIM_FPS * sp);
    this.sprite.anims.setCurrentFrame(fr[Phaser.Math.Clamp(fr.length - 1 - need, 0, fr.length - 1)]);
    this.bracing = true;
  }

  hitFlash() {
    if (this.sprite) {
      this.sprite.setTintFill(0xffffff);
      this.scene.time.delayedCall(90, () => this.sprite.active && this.sprite.clearTint());
      return;
    }
    this.scene.tweens.killTweensOf(this.flash);
    this.flash.setAlpha(0.95);
    this.scene.tweens.add({ targets: this.flash, alpha: 0, duration: 140 });
  }

  // Devuelve true si lo mató. knockback viene limitado para que no salga del alcance.
  takeHit(strike, knockback = strike.knockback) {
    this.locked = false;
    this.counterIn = false;
    this.bracing = false;
    this.calm = true;   // le pegaron: vuelve caminando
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
    // La animación de recibir golpe arranca con la cabeza ya echada para atrás (el video empieza después del
    // impacto): si se pone ya, en el cuadro del contacto el puño queda en el aire. Durante la pausa del impacto
    // (hitstop) queda congelado en la pose que tenía, con el puño en la cara, y recién después la cabeza sale
    // despedida (update). Sin arte, enseguida
    if (this.sprite) this.hurtAnimPending = true;
    else this.playAnim('hurt', this.spr?.hurtSpeed, true);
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
    if (this.sprite) {
      // sale volando con su animación; ya no lo actualiza GameScene: vuelve a animarse solo
      delete this.sprite.preUpdate;
      this.sprite.clearTint();
      this.playAnim('fly', 1.3, true);   // (la caída normal la vuelve a poner con su velocidad, más abajo)
      this.flyShadowStart();
      // lo que se le cae (el palo del policía): sale aparte cuando la animación llega al cuadro donde lo suelta
      const drop = this.spr.drop;
      if (drop && this.scene.textures.exists(drop.key)) {
        const onFrame = (a, frame) => {
          if (frame.index - 1 < drop.frame) return;
          this.sprite.off('animationupdate', onFrame);
          this.dropItem(drop, !!strike.power);
        };
        this.sprite.on('animationupdate', onFrame);
      }
    }
    // el sprite ya se va acostando en la animación: gira poco (la silueta, de canto)
    const spin = this.sprite ? 0.12 : 1;
    // vuelo de este dibujo (ENEMY.flyMul, se ajusta en pantalla con ?debug): distancia, altura y tiempo en el aire
    // (x estos números), para la muerte normal o la fuerte (remate, pesado o poder)
    const fm = ENEMY.flyMul?.[this.look]?.[strike.finisher || strike.heavy || strike.power ? 'fuerte' : 'normal'] ?? {};
    const dist = fm.dist ?? 1, alt = fm.alt ?? 1, T = fm.time ?? 1;
    if (strike.power && this.sprite) {
      // Poder con arte: gira alrededor del torso (no de los pies: el cuerpo de "sale volando" está 200-400 px más
      // arriba y revoleado así daba vueltas locas), menos de una vuelta, y se desvanece antes
      const dur = R.Between(900, 1300) * T, mid = 260 * this.type.scale;
      if (T !== 1) this.sprite.anims.timeScale = 1.3 / T;
      this.sprite.y += mid;
      this.body.y -= mid;
      tw.add({ targets: this.root, x: this.root.x + this.side * R.Between(700, 1500) * dist, duration: dur, ease: 'Cubic.out' });
      tw.add({ targets: this.body, y: this.body.y - R.Between(250, 700) * alt, duration: dur * 0.45, ease: 'Quad.out', yoyo: true });
      tw.add({ targets: this.body, angle: -this.facing * R.Between(150, 360), duration: dur, ease: 'Cubic.out' });
      this.vanish(dur * 0.4, dur * 0.4);
      return;
    }
    if (strike.power) {
      // Poder: salen volando para todos lados, cada uno distinto
      const dur = R.Between(900, 1300);
      tw.add({ targets: this.root, x: this.root.x + this.side * R.Between(700, 1500), duration: dur, ease: 'Cubic.out' });
      tw.add({ targets: this.body, y: -R.Between(250, 800), duration: dur * 0.45, ease: 'Quad.out', yoyo: true });
      tw.add({ targets: this.body, angle: R.Between(-900, 900), duration: dur });
      this.vanish(dur * 0.6, dur * 0.4);
      return;
    }
    const DF = ENEMY.deathFly, fly = (strike.bottle ? DF.bottle : DF.base + strike.knockback * DF.perKnock) * dist;
    if (this.airborne) {
      // Interceptado en el aire: sale despedido para atrás, sube un poco y cae al piso
      const y0 = this.body.y;
      tw.add({ targets: this.root, x: this.root.x + this.side * fly, duration: 800, ease: 'Cubic.out' });
      tw.add({ targets: this.body, y: y0 - 140, duration: 220, ease: 'Quad.out', onComplete: () => tw.add({ targets: this.body, y: 0, duration: 380, ease: 'Quad.in' }) });
      tw.add({ targets: this.body, angle: -this.facing * 300 * spin, duration: 650 });
      this.vanish(300, 300);   // ya no se ve cuando toca el piso (cae a los 600 ms)
      return;
    }
    if (this.sprite) {
      // Sale volando con su animación (que ya lo levanta y lo acuesta) y cae al piso justo en landFrame: ahí la
      // animación se queda quieta, con el cuerpo bajado para que quede tirado en el piso, y se desvanece
      const { landFrame, ground } = this.spr.fly;
      const land = (strike.finisher ? 900 : 620) * T, up = (strike.finisher ? 380 : 220) * T;
      const lift = (strike.finisher ? (strike.type === 'punch' ? 300 : 140) : 40) * alt;   // el uppercut lo levanta más
      this.playAnim('fly', landFrame / 24 / (land / 1000), true);
      this.sprite.on('animationupdate', (a, frame) => { if (frame.index - 1 >= landFrame) this.sprite.anims.pause(); });
      tw.add({ targets: this.root, x: this.root.x + this.side * fly, duration: land + 150, ease: 'Cubic.out' });
      tw.add({ targets: this.body, y: -lift, duration: up, ease: 'Quad.out',
        onComplete: () => tw.add({ targets: this.body, y: ground * this.type.scale, duration: land - up, ease: 'Quad.in' }) });
      // se va acostando mientras cae (landAngle: en el cuadro del video queda torcido), alrededor del centro del dibujo
      const { landAngle, landCenter, landDrop = 0 } = this.spr.fly;
      if (landAngle) {
        const s = this.sprite, x0 = s.x, y0 = s.y;
        const cx = landCenter[0] - s.displayOriginX, cy = landCenter[1] - s.displayOriginY;
        const turn = { k: 0 };
        tw.add({ targets: turn, k: 1, delay: up * 0.5, duration: land - up * 0.5, ease: 'Sine.easeInOut',
          onUpdate: () => {
            const a = Phaser.Math.DegToRad(landAngle * turn.k), c = Math.cos(a), n = Math.sin(a);
            s.rotation = a;
            s.x = x0 + cx - (cx * c - cy * n);
            s.y = y0 + cy - (cx * n + cy * c) + landDrop * turn.k;
          } });
      }
      // se va desvaneciendo en la segunda mitad de la caída: cuando toca el piso ya no se ve
      // empieza a desvanecerse ENEMY.deathFadeFrames cuadros antes del último (landFrame) y en ese ya no se ve. Va con
      // los cuadros de la animación (no con el reloj: si el juego va lento, la animación se atrasa y se iba antes de caer):
      // en cada cuadro baja hacia lo que le toca, suave durante lo que dura un cuadro
      const ff = ENEMY.deathFadeFrames;
      if (ff) {
        this.scene.fxObj?.(this.root);
        const fadeTo = (a, frame) => {
          const f = frame.index - 1;
          if (f < landFrame - ff || !this.root.active) return;
          const to = Phaser.Math.Clamp((landFrame - f) / ff, 0, 1);
          const dur = 1000 / 24 / Math.max(0.05, this.sprite.anims.timeScale);
          this.fadeTw?.stop();   // (solo el desvanecido: el vuelo también es un tween del mismo contenedor)
          this.fadeTw = tw.add({ targets: this.root, alpha: to, duration: dur, onComplete: () => { if (to <= 0) this.destroy(); } });
          if (to <= 0) this.sprite.off('animationupdate', fadeTo);
        };
        this.sprite.on('animationupdate', fadeTo);
      } else this.vanish(land * 0.5, land * 0.5);
      return;
    }
    const lift = strike.finisher ? (strike.type === 'punch' ? 420 : 240) : 160;  // el uppercut lo levanta más
    tw.add({ targets: this.root, x: this.root.x + this.side * fly, duration: strike.finisher ? 900 : 650, ease: 'Cubic.out' });
    tw.add({ targets: this.body, y: -lift, duration: strike.finisher ? 380 : 260, ease: 'Quad.out', yoyo: true });
    tw.add({ targets: this.body, angle: -this.facing * 220 * spin, duration: 650 });
    this.vanish(200, 300);   // ya no se ve cuando toca el piso (cae a los 520 ms; con remate, 760)
  }

  // Tira aparte lo que se le cae (drop: el palo del policía) desde donde estaba en el cuadro: center y angle en px
  // del cuadro, pasados al mundo con la transformación del sprite (escala, espejado y giro del cuerpo)
  dropItem(drop, power) {
    const s = this.sprite, m = s.getWorldTransformMatrix();
    const lx = drop.center[0] - s.displayOriginX, ly = drop.center[1] - s.displayOriginY;
    const a = drop.angle * Math.PI / 180, ux = Math.cos(a) * 50, uy = Math.sin(a) * 50;
    const p0 = m.transformPoint(lx, ly), p1 = m.transformPoint(lx + ux, ly + uy);
    const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180 / Math.PI, scale = Math.hypot(p1.x - p0.x, p1.y - p0.y) / 50;
    this.scene.addDebris?.(drop.key, p0.x, p0.y, ang, scale, this.side, power);
  }

  // Se desvanece desde delay ms durante dur ms; sin ENEMY.deathFade se ve entero hasta donde terminaría de
  // desvanecerse, se queda ENEMY.deathLinger s ahí y se va rápido (para ver la animación de salir volando entera)
  vanish(delay, dur) {
    const E = ENEMY, sc = this.scene;
    sc.fxObj?.(this.root);   // al reintentar se saca (clearFx)
    // los que todavía no tienen arte (placeholders) se desvanecen siempre mientras caen: no quedan tirados a la vista
    if (E.deathFade !== false || !this.sprite) { sc.tweens.add({ targets: this.root, alpha: 0, delay, duration: dur, onComplete: () => this.destroy() }); return; }
    sc.tweens.add({ targets: this.root, alpha: 0, delay: delay + dur + E.deathLinger * 1000, duration: E.deathOut * 1000, onComplete: () => this.destroy() });
  }

  // Sombra al salir volando (con arte): se ensancha con lo que ocupa el cuerpo (el recorte del cuadro: acostado
  // mide mucho más que parado), se centra debajo de él y se achica y aclara con la altura (SHADOWS.fly). Cada cuadro
  // del juego (ya no lo actualiza GameScene), con la posición, la rotación y la escala reales del dibujo
  flyShadowStart() {
    const F = SHADOWS.fly;
    if (!F || !this.sprite) return;
    const idle = this.scene.anims.get(this.spr.anims.idle)?.frames[0]?.frame;
    const sh = this.shadow;
    this.fs = { w0: sh.displayWidth, h0: sh.displayHeight, a0: sh.alpha, w: sh.displayWidth, x: sh.x,
      idleW: (idle?.data.spriteSourceSize?.w ?? 0) * this.type.scale };
    this.flyShadowFn = (time, delta) => this.flyShadow(delta / 1000);
    this.scene.events.on('update', this.flyShadowFn);
  }

  flyShadow(dt) {
    if (!this.root.active || !this.sprite.active) { this.scene.events.off('update', this.flyShadowFn); return; }
    const F = SHADOWS.fly, s = this.sprite, b = s.frame.data.spriteSourceSize, m = s.getWorldTransformMatrix();
    let x0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [u, v] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) {
      const p = m.transformPoint(u - s.displayOriginX, v - s.displayOriginY);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
    }
    const fs = this.fs, k = Math.min(1, dt * F.follow);
    const w = fs.w0 + Math.max(0, x1 - x0 - fs.idleW) * F.grow;
    fs.w += (w - fs.w) * k;
    fs.x += ((x0 + x1) / 2 - this.root.x - fs.x) * k;
    // en el aire: más chica y más clara (lo más bajo del dibujo respecto del piso)
    const air = Math.max(F.airMin, 1 - Math.max(0, this.root.y - y1) / F.airHeight);
    // más ancha y más finita a la vez (si no quedaba enorme), con el centro siempre en la misma línea del piso
    const thin = Math.max(F.minH, fs.h0 * Math.pow(fs.w0 / Math.max(fs.w0, fs.w), F.thin));
    this.shadow.setDisplaySize(fs.w * air, thin * air).setAlpha(fs.a0 * air);
    this.shadow.x = fs.x;
  }

  destroy() { this.root.destroy(); }
}
