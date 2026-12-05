import Phaser from 'phaser';
import { W, FLOOR_Y, PLAYER_X, CAMERA, BYSTANDER, SELFIE, BOTTLE, FAN_SPRITES, SHADOWS } from '../config.js';
import { textStyle } from '../systems/Text.js';
import { addShadow } from '../systems/Shadow.js';

// Cosas en escena que no son enemigos pero se tocan igual, del lado donde están:
// botellas (se devuelven) y fans (no hay que pegarles; el de la selfie da vida).
// Todas tienen kind, side, dist(), alive, update(dt) y remove().

const R = Phaser.Math;

class Prop {
  get alive() { return !this.gone; }
  get x() { return this.root.x; }
  dist() { return Math.abs(this.root.x - PLAYER_X); }
  remove() {
    if (this.gone) return;
    this.gone = true;
    this.scene.tweens.killTweensOf(this.root);
    this.root.destroy();
  }
}

// Fan que entra a sacarse una foto con Duki y se va. Si le pegás, sale corriendo (y lo pagás).
// Con arte (FAN_SPRITES) usa sus animaciones; si no, el dibujo de siempre (remera blanca y gorra).
export class Bystander extends Prop {
  // running: entra corriendo (el que aparece cuando hacés spam)
  // selfie: el que da vida (se queda lejos sacando fotos y se acerca cuando no hay enemigos cerca)
  // look: qué dibujo usa (FAN_SPRITES; GameScene.fanLook elige uno que no esté en pantalla). Sin dar, uno al azar
  constructor(scene, side, running = false, selfie = false, look) {
    super();
    this.kind = 'bystander';
    this.selfie = selfie;
    this.scene = scene;
    this.side = side;
    this.state = 'in';
    this.timer = 0;
    this.t = 0;
    this.inSpeed = running ? BYSTANDER.runInSpeed : BYSTANDER.speed;
    const stop = running ? BYSTANDER.spamStopDist : BYSTANDER.stopDist;
    this.stopAt = R.Between(stop[0], stop[1]);
    if (selfie) {
      // Lejos, cerca del borde visible por donde entró
      this.inSpeed = SELFIE.walkSpeed;
      this.stopAt = W / (2 * (CAMERA.baseZoom + CAMERA.comboZoomMax)) - CAMERA.shift - SELFIE.edge;
    }
    this.poseTime = R.FloatBetween(BYSTANDER.poseTime[0], BYSTANDER.poseTime[1]);
    const x = PLAYER_X + side * (W / 2 + BYSTANDER.spawnOffset);
    this.root = scene.add.container(x, FLOOR_Y).setDepth(9.3);   // delante de los zombies (9) y detrás de Duki (10): así se ven y no se los confunde
    const looks = Object.keys(FAN_SPRITES).filter((k) => scene.textures.exists(k));
    this.look = look !== undefined ? look : looks.length ? Phaser.Utils.Array.GetRandom(looks) : null;
    this.spr = this.look ? FAN_SPRITES[this.look] : null;
    // cada dibujo puede traer su tamaño (spr.scale) y caminar más rápido (spr.walkMul: al entrar y al irse)
    const sc = this.spr ? this.spr.scale ?? 1 : 0.95;
    this.sc = sc;
    this.walkMul = this.spr?.walkMul ?? 1;
    if (!running && !selfie) this.inSpeed *= this.walkMul;   // (el de la selfie ya entra rápido)
    this.body = scene.add.container(0, 0).setScale((side < 0 ? 1 : -1) * sc, sc);
    this.flashDot = scene.add.circle(32, -386, 26, 0xffffff, 0.95).setVisible(false);
    if (this.spr) {
      // mira a la derecha como Duki: lo espeja el contenedor. La animación avanza con el tiempo del juego
      const pivot = scene.cache.json.get('duki_anims')?.pivot ?? { x: 0.3082, y: 0.9836 };
      this.sprite = scene.add.sprite(0, 0, this.look).setOrigin(pivot.x, pivot.y);
      this.sprite.preUpdate = () => {};
      this.body.add(this.sprite);
      this.anim(running ? 'run' : 'walk', this.inSpeed);
    } else {
      const g = scene.add.graphics();
      g.fillStyle(0x2d4a7a).fillRect(-30, -165, 26, 165).fillRect(6, -165, 26, 165);   // jean
      g.fillStyle(0xffffff).fillRect(-36, -16, 40, 16).fillRect(2, -16, 42, 16);       // zapatillas
      g.fillStyle(0xf4f4f8).fillRoundedRect(-44, -320, 88, 160, 16);                   // remera blanca
      g.fillStyle(0xffd166).fillRect(-44, -262, 88, 14);
      g.fillStyle(0xc68a5e).fillRect(-9, -342, 18, 24).fillCircle(4, -368, 32);
      g.fillStyle(0xffd166).fillRoundedRect(-30, -404, 70, 22, 8);                     // gorra
      g.fillStyle(0xf4f4f8).fillRect(20, -330, 22, 70);                                // brazo levantado
      g.fillStyle(0xc68a5e).fillCircle(31, -336, 13);
      g.fillStyle(0x111111).fillRoundedRect(20, -392, 24, 42, 5);                      // celular
      this.body.add([g, this.flashDot]);
    }
    // sin cartel (el usuario no quiere textos que expliquen): solo aparece "¡EY!" cuando le pegás
    this.label = scene.add.text(0, this.spr ? -405 : -450, '', textStyle(30, '#ff3c5a', 6, { font: 'calle' })).setOrigin(0.5).setVisible(false);
    this.shadow = addShadow(scene, SHADOWS.fanX * (side < 0 ? 1 : -1), SHADOWS.y, SHADOWS.fan);
    this.root.add([this.shadow, this.body, this.label]);
  }

  // Pone una animación (idle, walk, run, raise, photos, hurt, selfie). speed: px/s a los que va caminando o
  // corriendo, para que las piernas vayan a ese ritmo. Si ya está andando, solo cambia la velocidad
  anim(name, speed, timeScale = 1) {
    if (!this.sprite) return;
    if (speed) timeScale = speed / ((name === 'run' ? this.spr.runSpeed : this.spr.walkSpeed) * this.sc);
    const key = this.spr.anims[name], a = this.sprite.anims;
    this.animName = name;
    if (a.currentAnim?.key === key && a.isPlaying) { a.timeScale = timeScale; return; }
    this.sprite.play({ key, timeScale });
  }

  // Sacando fotos: levanta el celu (raise) y después sigue sacando (photos, en loop; el flash está en el video)
  photos() {
    if (!this.sprite) return;
    this.anim('raise');
    this.sprite.once('animationcomplete', () => { if (this.state === 'wait' || this.state === 'pose') this.anim('photos'); });
  }

  // Bamboleo del dibujo viejo al caminar o correr (el sprite ya camina)
  bob(fast) { if (!this.sprite) this.body.y = -Math.abs(Math.sin(this.t * (fast ? 16 : 7))) * 8; }

  flip() { this.body.scaleX = -this.body.scaleX; this.shadow.x = -this.shadow.x; }

  // Con arte, la sombra cambia según la animación (spr.shadows: caminando y corriendo abre los pies), de a poco
  fitShadow(dt) {
    if (!this.spr) return;
    const [fw, fh] = SHADOWS.fan, [w, h, cx] = this.spr.shadows?.[this.animName] ?? [fw, fh, SHADOWS.fanX];
    const k = Math.min(1, dt * SHADOWS.follow), facing = Math.sign(this.body.scaleX), sh = this.shadow;
    sh.setDisplaySize(sh.displayWidth + (w * this.sc - sh.displayWidth) * k, sh.displayHeight + (h - sh.displayHeight) * k);
    sh.x += (cx * this.sc * facing - sh.x) * k;
  }

  // El de la selfie viene corriendo o se la está sacando: mientras, no entra nadie
  get busy() { return this.selfie && (this.state === 'rush' || this.state === 'selfie'); }

  update(dt) {
    if (this.gone) return;
    this.t += dt;
    if (this.state === 'pain') {
      // fin de la partida: los cuadros del golpe hasta la cara de dolor los lleva GameScene (deathPain), al ritmo de
      // la cámara lenta
      this.fitShadow(dt);
      return;
    }
    this.sprite?.anims.update(0, dt * 1000);
    this.fitShadow(dt);
    const d = this.dist();
    if (this.state === 'in') {
      if (d > this.stopAt + 0.5) {
        this.root.x -= this.side * Math.min(this.inSpeed * dt, d - this.stopAt);
        this.bob(this.inSpeed > BYSTANDER.speed);
      } else { this.state = this.selfie ? 'wait' : 'pose'; this.timer = 0; this.body.y = 0; this.photos(); }
    } else if (this.state === 'wait') {
      // Te saca fotos de lejos mientras peleás; cuando no queda nadie cerca, viene corriendo
      this.timer += dt;
      if (!this.sprite) this.flashDot.setVisible(this.timer % SELFIE.flashEvery < 0.07);
      if (this.timer >= SELFIE.minWait && this.scene.selfieClear()) {
        this.state = 'rush'; this.flashDot.setVisible(false); this.anim('run', SELFIE.rushSpeed);
      } else if (this.timer >= SELFIE.maxWait) this.leave();
    } else if (this.state === 'rush') {
      this.root.x -= this.side * Math.min(SELFIE.rushSpeed * dt, d - SELFIE.selfieDist);
      this.bob(true);
      if (d - SELFIE.selfieDist <= 1) {
        this.state = 'selfie'; this.timer = 0; this.body.y = 0; this.shot = false;
        // la animación se da vuelta sola (le da la espalda a Duki para salir los dos) y dura lo que la selfie
        if (this.sprite) this.anim('selfie', 0, this.scene.anims.get(this.spr.anims.selfie).frames.length / 24 / SELFIE.selfieTime);
        this.scene.selfieStart(this);
      }
    } else if (this.state === 'selfie') {
      // Se arrima, levanta el celu y saca la selfie
      this.timer += dt;
      const p = Math.min(1, this.timer / SELFIE.selfieTime);
      if (!this.sprite) {
        this.body.angle = -8 * this.side * Math.sin(p * Math.PI);
        this.body.y = -26 * Math.sin(p * Math.PI);
      }
      if (!this.shot && p >= 0.5) { this.shot = true; if (!this.sprite) this.flashDot.setVisible(true).setScale(2.2); this.scene.selfieTaken(this); }
      if (p >= 0.62) this.flashDot.setVisible(false).setScale(1);
      if (p >= 1) { this.state = 'flee'; this.body.angle = 0; this.flip(); this.anim('run', BYSTANDER.fleeSpeed); }
    } else if (this.state === 'pose') {
      // Saca fotos con flash
      this.timer += dt;
      if (!this.sprite) this.flashDot.setVisible(this.timer % 0.45 < 0.07);
      if (this.timer >= this.poseTime) this.leave();
    } else if (this.state === 'hit') {
      // recibió el golpe: termina la animación del golpe y después sale corriendo
      this.timer += dt;
      if (this.timer >= this.hitTime) { this.state = 'flee'; this.flip(); this.anim('run', BYSTANDER.fleeSpeed); }
    } else {
      const flee = this.state === 'flee';
      this.root.x += this.side * (flee ? BYSTANDER.fleeSpeed : BYSTANDER.leaveSpeed * this.walkMul) * dt;
      this.bob(flee);
      if (d > W / 2 + 450) this.remove();
    }
  }

  // Arrancó el modo diablo: se va corriendo por donde vino (el que entra, saca fotos, espera la selfie o viene a
  // sacársela; el que ya se la está sacando la termina). Pedido del usuario: en la furia no hay fans
  scram() {
    if (!['in', 'wait', 'pose', 'rush'].includes(this.state)) return;
    this.flashDot.setVisible(false);
    this.flip();
    this.state = 'flee';
    if (this.sprite) this.anim('run', BYSTANDER.fleeSpeed);
  }

  // Se va caminando por donde vino
  leave() {
    this.state = 'out';
    this.flashDot.setVisible(false);
    this.flip();
    this.anim('walk', BYSTANDER.leaveSpeed * this.walkMul);
  }

  // Pegarle te sacó la última vida: mira a Duki y hace el golpe hasta la cara de dolor (spr.painFrame), donde se
  // queda congelado mientras el juego está parado (GameScene lo sigue actualizando por painHold)
  pain() {
    if (!this.sprite || this.spr.painFrame === undefined) return;
    if (this.state === 'out' || this.state === 'flee') this.flip();
    this.state = 'pain'; this.painHold = true; this.body.y = 0; this.body.angle = 0;
    this.anim('hurt', 0, 1.4);
    const a = this.sprite.anims;
    return { anims: a, from: Math.min(a.currentFrame.index - 1, this.spr.painFrame), to: this.spr.painFrame };
  }

  onHit() {
    this.flashDot.setVisible(false);
    if (BYSTANDER.texts) this.label.setText('¡EY!').setVisible(true);
    if (this.sprite && this.state !== 'out' && this.state !== 'flee') {
      // de frente a Duki: hace el golpe y después sale corriendo (se da vuelta)
      this.state = 'hit'; this.timer = 0; this.body.y = 0; this.body.angle = 0;
      this.anim('hurt', 0, 1.4);
      this.hitTime = this.sprite.anims.currentAnim.frames.length / 24 / 1.4;
      return;
    }
    if (this.state !== 'out' && this.state !== 'flee') this.flip();
    this.state = 'flee';
    if (this.sprite) this.anim('run', BYSTANDER.fleeSpeed);
    else this.body.angle = 12 * this.side;
  }
}

// Botella (de cerveza) del tirador: viaja casi recta hacia Duki girando hacia adelante; si la devolvés, vuelve derecha,
// un poco más rápido y girando menos, y le pega a él
export class Bottle extends Prop {
  constructor(scene, from) {
    super();
    this.kind = 'bottle';
    this.scene = scene;
    this.from = from;
    this.side = from.side;
    this.state = 'fly';
    this.baseY = FLOOR_Y - 330 * from.type.scale;
    this.root = scene.add.container(from.x - from.side * BOTTLE.throwFrom, this.baseY).setDepth(12);
    this.startDist = this.dist();
    if (scene.textures.get('fx')?.has('botella')) {
      // botella de la hoja de efectos (~100 px de alto)
      // marrón o verde, al azar
      this.green = scene.textures.get('fx').has('botella_verde') && Math.random() < 0.5;
      const img = scene.add.image(0, 0, 'fx', this.green ? 'botella_verde' : 'botella');
      this.root.add(img.setScale(BOTTLE.size / img.height));
    } else {
      const g = scene.add.graphics();
      g.fillStyle(0x2fa84f).fillRoundedRect(-14, -30, 28, 60, 8);       // vidrio verde
      g.fillStyle(0x1d7a37).fillRect(-7, -48, 14, 20);                  // pico
      this.root.add(g);
    }
    this.shadow = scene.add.ellipse(this.root.x, FLOOR_Y, 70, 16, 0x000000, 0.4).setDepth(8.6);
  }

  remove() {
    this.shadow?.destroy();
    super.remove();
  }

  get targetable() { return this.state === 'fly' && this.claimDist == null && this.dist() <= BOTTLE.deflectRange; }

  // velocidad de ida en este momento (sale fuerte y llega más lenta)
  speedNow() {
    const p = Phaser.Math.Clamp(1 - this.dist() / this.startDist, 0, 1);
    return Phaser.Math.Linear(BOTTLE.speed[0], BOTTLE.speed[1], p);
  }

  // Duki ya tiró el jab para devolverla: sigue hasta la punta del puño (o se queda, si ya la pasó) y no le pega
  claim(dist) { this.claimDist = Math.min(dist, this.dist()); }

  update(dt) {
    if (this.gone) return;
    this.shadow.x = this.root.x;
    if (this.state === 'fly') {
      // sale con más fuerza de la que llega: más lenta y girando menos a medida que avanza
      const p = Phaser.Math.Clamp(1 - this.dist() / this.startDist, 0, 1);
      const v = Phaser.Math.Linear(BOTTLE.speed[0], BOTTLE.speed[1], p);
      // Giro hacia adelante: va hacia -side, así que gira para ese lado
      this.root.rotation -= BOTTLE.spin * (v / BOTTLE.speed[0]) * dt * this.side;
      this.root.x -= this.side * (this.claimDist == null ? v * dt : Math.min(v * dt, this.dist() - this.claimDist));
      this.root.y = this.baseY + p * BOTTLE.drop;
      if (this.claimDist == null && this.dist() <= BOTTLE.hitDist) this.scene.bottleHitsPlayer(this);
    } else if (this.holdFrame) {
      this.holdFrame = false;   // el cuadro del golpe: se queda en el puño
    } else {
      // devuelta: también sale fuerte y llega más lenta; el giro va con lo recorrido (medio giro en todo el viaje)
      const p = Phaser.Math.Clamp((this.dist() - this.backFrom) / this.backTravel, 0, 1);
      const v = Phaser.Math.Linear(BOTTLE.backSpeed[0], BOTTLE.backSpeed[1], p);
      this.root.rotation += this.backRate * v * dt * this.side;
      this.root.x += this.side * v * dt;
      // le pega al primero que encuentra en el camino (en el piso: el saltarín en el aire pasa por arriba), o al tirador
      const hit = this.scene.enemies.find((e) => e.alive && e.side === this.side && !e.airborne && e.state !== 'dead'
        && this.dist() >= e.dist() - 30 && this.dist() - e.dist() < 120);
      if (hit) this.scene.bottleHitsEnemy(this, hit);
      else if (this.dist() > W / 2 + 300) this.remove();
    }
  }

  deflect() {
    this.state = 'back';
    this.claimDist = null;
    this.holdFrame = true;
    // de vuelta da medio giro nomás (BOTTLE.backTurns) hasta llegar al tirador
    const travel = Math.max(150, (this.from.alive ? this.from.dist() - 30 : W / 2) - this.dist());   // le pega a 30 px del centro del tirador
    this.backFrom = this.dist();
    this.backTravel = travel;
    this.backRate = (Math.PI * 2 * BOTTLE.backTurns) / travel;   // radianes por px recorrido
  }

  // Se rompe: vidrios para todos lados
  shatter() {
    const { x, y } = this.root;
    // revienta: los vidrios salen rebotados (para atrás de hacia donde iba), arriba y abajo, y caen
    const dir = this.state === 'fly' ? this.side : -this.side;
    this.scene.shards(x, y, dir, 'esquirlas', 10, { tint: this.green ? 0x7fd65a : 0xe0902e });
    this.scene.fx(x, y, 'destello', { scale: 0.22, dur: 160, spin: true });
    this.remove();
  }
}
