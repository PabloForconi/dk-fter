import Phaser from 'phaser';
import { W, FLOOR_Y, PLAYER_X, BYSTANDER, HEART, BOTTLE } from '../config.js';

// Cosas en escena que no son enemigos pero se tocan igual, del lado donde están:
// botellas (se devuelven), fans (no hay que pegarles) y corazones (dan vida).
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
  constructor(scene, side, running = false) {
    super();
    this.kind = 'bystander';
    this.scene = scene;
    this.side = side;
    this.state = 'in';
    this.timer = 0;
    this.t = 0;
    this.inSpeed = running ? BYSTANDER.runInSpeed : BYSTANDER.speed;
    const stop = running ? BYSTANDER.spamStopDist : BYSTANDER.stopDist;
    this.stopAt = R.Between(stop[0], stop[1]);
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

  update(dt) {
    if (this.gone) return;
    this.t += dt;
    const d = this.dist();
    if (this.state === 'in') {
      if (d > this.stopAt) {
        this.root.x -= this.side * Math.min(this.inSpeed * dt, d - this.stopAt);
        this.body.y = -Math.abs(Math.sin(this.t * (this.inSpeed > BYSTANDER.speed ? 16 : 7))) * 8;
      } else { this.state = 'pose'; this.timer = 0; this.body.y = 0; }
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
    if (this.state === 'in' || this.state === 'pose') this.flip();
    this.state = 'flee';
    this.flashDot.setVisible(false);
    this.label.setText('¡EY!').setColor('#ff3c5a');
    this.body.angle = 12 * this.side;
  }
}

// Corazón de vida: entra flotando, espera un rato y se va
export class Heart extends Prop {
  constructor(scene, side) {
    super();
    this.kind = 'heart';
    this.scene = scene;
    this.side = side;
    this.state = 'in';
    this.timer = 0;
    this.t = 0;
    const x = side < 0 ? -120 : W + 120;
    this.root = scene.add.container(x, FLOOR_Y - 140).setDepth(12);
    const g = scene.add.graphics();
    g.fillStyle(0xff3c5a, 0.25).fillCircle(0, 0, 70);
    g.fillStyle(0xff3c5a).fillCircle(-20, -12, 24).fillCircle(20, -12, 24).fillTriangle(-43, -4, 43, -4, 0, 42);
    g.fillStyle(0xffffff, 0.7).fillCircle(-26, -20, 7);
    this.root.add(g);
  }

  update(dt) {
    if (this.gone) return;
    this.t += dt;
    this.root.y = FLOOR_Y - 140 + Math.sin(this.t * 4) * 14;
    const d = this.dist();
    if (this.state === 'in') {
      if (d > HEART.hoverDist) this.root.x -= this.side * Math.min(HEART.speed * dt, d - HEART.hoverDist);
      else this.state = 'hover';
    } else if (this.state === 'hover') {
      this.timer += dt;
      if (this.timer > HEART.life - 1) this.root.setAlpha(this.timer % 0.2 < 0.1 ? 0.35 : 1);   // titila antes de irse
      if (this.timer >= HEART.life) this.state = 'out';
    } else {
      this.root.x += this.side * HEART.speed * dt;
      if (d > W / 2 + 200) this.remove();
    }
  }

  collect(toX, toY) {
    this.gone = true;
    this.scene.tweens.add({
      targets: this.root, x: toX, y: toY, scale: 1.6, alpha: 0, duration: 350, ease: 'Quad.in',
      onComplete: () => this.root.destroy(),
    });
  }
}

// Botella del tirador: viaja en arco hacia Duki; si la devolvés, vuelve derecha y le pega a él
export class Bottle extends Prop {
  constructor(scene, from) {
    super();
    this.kind = 'bottle';
    this.scene = scene;
    this.from = from;
    this.side = from.side;
    this.state = 'fly';
    this.baseY = FLOOR_Y - 330 * from.type.scale;
    this.root = scene.add.container(from.x - from.side * 60, this.baseY).setDepth(12);
    this.startDist = this.dist();
    const g = scene.add.graphics();
    g.fillStyle(0x2fa84f, 0.35).fillCircle(0, 0, 40);                 // brillo alrededor
    g.fillStyle(0x2fa84f).fillRoundedRect(-14, -30, 28, 60, 8);       // vidrio verde
    g.fillStyle(0x1d7a37).fillRect(-7, -48, 14, 20);                  // pico
    g.fillStyle(0xd9f7e0, 0.7).fillRect(-8, -22, 6, 38);              // reflejo
    g.lineStyle(3, 0x0b3d1c, 0.9).strokeRoundedRect(-14, -30, 28, 60, 8);
    this.root.add(g);
    this.shadow = scene.add.ellipse(this.root.x, FLOOR_Y, 70, 16, 0x000000, 0.4).setDepth(8.6);
  }

  remove() {
    this.shadow?.destroy();
    super.remove();
  }

  get targetable() { return this.state === 'fly' && this.dist() <= BOTTLE.deflectRange; }

  update(dt) {
    if (this.gone) return;
    this.root.rotation += 14 * dt * this.side;
    this.shadow.x = this.root.x;
    if (this.state === 'fly') {
      this.root.x -= this.side * BOTTLE.speed * dt;
      const p = Phaser.Math.Clamp(1 - this.dist() / this.startDist, 0, 1);
      this.root.y = this.baseY - Math.sin(p * Math.PI) * BOTTLE.arc + p * 60;
      if (this.dist() <= BOTTLE.hitDist) this.scene.bottleHitsPlayer(this);
    } else {
      this.root.x += this.side * BOTTLE.backSpeed * dt;
      if (this.from.alive && this.dist() >= this.from.dist() - 30) this.scene.bottleHitsThrower(this);
      else if (this.dist() > W / 2 + 300) this.remove();
    }
  }

  deflect() {
    this.state = 'back';
    this.root.y = this.baseY + 40;
  }

  // Se rompe: vidrios para todos lados
  shatter() {
    const { x, y } = this.root;
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2, d = R.Between(40, 120);
      const s = this.scene.add.rectangle(x, y, R.Between(8, 18), 5, 0x5fd67e).setDepth(12).setRotation(a);
      this.scene.tweens.add({
        targets: s, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d + 40, alpha: 0, duration: 300, onComplete: () => s.destroy(),
      });
    }
    this.remove();
  }
}
