import Phaser from 'phaser';
import { W, FLOOR_Y, PLAYER_X, CAMERA, BYSTANDER, SELFIE, BOTTLE } from '../config.js';

// Cosas en escena que no son enemigos pero se tocan igual, del lado donde están:
// botellas (se devuelven) y fans (no hay que pegarles; el de la selfie da vida).
// Todas tienen kind, side, dist(), alive, update(dt) y remove().

const FONT = '"Arial Black", Impact, sans-serif';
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
export class Bystander extends Prop {
  // running: entra corriendo (el que aparece cuando hacés spam)
  // selfie: el que da vida (se queda lejos sacando fotos y se acerca cuando no hay enemigos cerca)
  constructor(scene, side, running = false, selfie = false) {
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
    const x = side < 0 ? -BYSTANDER.spawnOffset : W + BYSTANDER.spawnOffset;
    this.root = scene.add.container(x, FLOOR_Y).setDepth(8.5);
    this.body = scene.add.container(0, 0).setScale((side < 0 ? 1 : -1) * 0.95, 0.95);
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
    this.flashDot = scene.add.circle(32, -386, 26, 0xffffff, 0.95).setVisible(false);
    this.body.add([g, this.flashDot]);
    this.label = scene.add.text(0, -450, 'FAN', {
      fontFamily: FONT, fontSize: '30px', color: '#ffd166', stroke: '#0b0d14', strokeThickness: 6,
    }).setOrigin(0.5);
    this.root.add([scene.add.ellipse(0, 0, 130, 24, 0x000000, 0.3), this.body, this.label]);
  }

  flip() { this.body.scaleX = -this.body.scaleX; }

  // El de la selfie viene corriendo o se la está sacando: mientras, no entra nadie
  get busy() { return this.selfie && (this.state === 'rush' || this.state === 'selfie'); }

  update(dt) {
    if (this.gone) return;
    this.t += dt;
    const d = this.dist();
    if (this.state === 'in') {
      if (d > this.stopAt + 0.5) {
        this.root.x -= this.side * Math.min(this.inSpeed * dt, d - this.stopAt);
        this.body.y = -Math.abs(Math.sin(this.t * (this.inSpeed > BYSTANDER.speed ? 16 : 7))) * 8;
      } else { this.state = this.selfie ? 'wait' : 'pose'; this.timer = 0; this.body.y = 0; }
    } else if (this.state === 'wait') {
      // Te saca fotos de lejos mientras peleás; cuando no queda nadie cerca, viene corriendo
      this.timer += dt;
      this.flashDot.setVisible(this.timer % SELFIE.flashEvery < 0.07);
      if (this.timer >= SELFIE.minWait && this.scene.selfieClear()) { this.state = 'rush'; this.flashDot.setVisible(false); }
      else if (this.timer >= SELFIE.maxWait) { this.state = 'out'; this.flashDot.setVisible(false); this.flip(); }
    } else if (this.state === 'rush') {
      this.root.x -= this.side * Math.min(SELFIE.rushSpeed * dt, d - SELFIE.selfieDist);
      this.body.y = -Math.abs(Math.sin(this.t * 16)) * 8;
      if (d - SELFIE.selfieDist <= 1) { this.state = 'selfie'; this.timer = 0; this.body.y = 0; this.shot = false; this.scene.selfieStart(this); }
    } else if (this.state === 'selfie') {
      // Se arrima, levanta el celu y saca la selfie
      this.timer += dt;
      const p = Math.min(1, this.timer / SELFIE.selfieTime);
      this.body.angle = -8 * this.side * Math.sin(p * Math.PI);
      this.body.y = -26 * Math.sin(p * Math.PI);
      if (!this.shot && p >= 0.5) { this.shot = true; this.flashDot.setVisible(true).setScale(2.2); this.scene.selfieTaken(this); }
      if (p >= 0.62) this.flashDot.setVisible(false).setScale(1);
      if (p >= 1) { this.state = 'flee'; this.body.angle = 0; this.flip(); }
    } else if (this.state === 'pose') {
      // Saca fotos con flash
      this.timer += dt;
      this.flashDot.setVisible(this.timer % 0.45 < 0.07);
      if (this.timer >= this.poseTime) { this.state = 'out'; this.flashDot.setVisible(false); this.flip(); }
    } else {
      const flee = this.state === 'flee';
      this.root.x += this.side * (flee ? BYSTANDER.fleeSpeed : BYSTANDER.speed) * dt;
      this.body.y = -Math.abs(Math.sin(this.t * (flee ? 16 : 7))) * 8;
      if (d > W / 2 + 450) this.remove();
    }
  }

  onHit() {
    if (this.state !== 'out' && this.state !== 'flee') this.flip();
    this.state = 'flee';
    this.flashDot.setVisible(false);
    this.label.setText('¡EY!').setColor('#ff3c5a');
    this.body.angle = 12 * this.side;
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

  get targetable() { return this.state === 'fly' && this.dist() <= BOTTLE.deflectRange; }

  update(dt) {
    if (this.gone) return;
    this.shadow.x = this.root.x;
    if (this.state === 'fly') {
      // Giro hacia adelante: va hacia -side, así que gira para ese lado
      this.root.rotation -= BOTTLE.spin * dt * this.side;
      this.root.x -= this.side * BOTTLE.speed * dt;
      const p = Phaser.Math.Clamp(1 - this.dist() / this.startDist, 0, 1);
      this.root.y = this.baseY + p * BOTTLE.drop;
      if (this.dist() <= BOTTLE.hitDist) this.scene.bottleHitsPlayer(this);
    } else {
      this.root.rotation += this.backRate * dt * this.side;
      this.root.x += this.side * BOTTLE.backSpeed * dt;
      if (this.from.alive && this.dist() >= this.from.dist() - 30) this.scene.bottleHitsThrower(this);
      else if (this.dist() > W / 2 + 300) this.remove();
    }
  }

  deflect() {
    this.state = 'back';
    // de vuelta da un solo giro completo hasta llegar al tirador
    const travel = Math.max(150, (this.from.alive ? this.from.dist() - 30 : W / 2) - this.dist());   // le pega a 30 px del centro del tirador
    this.backRate = (Math.PI * 2) * BOTTLE.backSpeed / travel;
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
