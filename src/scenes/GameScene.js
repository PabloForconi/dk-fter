import Phaser from 'phaser';
import {
  W, H, FLOOR_Y, PLAYER, COMBO, STRIKES, ENEMY, ENEMY_TYPES, DIFFICULTY, SCORE, CAMERA,
} from '../config.js';
import { createBackground } from '../systems/Background.js';
import Player from '../entities/Player.js';
import Enemy from '../entities/Enemy.js';

// Modos: 'ready' (pantalla de inicio) · 'playing' · 'over'
export default class GameScene extends Phaser.Scene {
  constructor() { super('game'); }

  create() {
    createBackground(this);
    this.player = new Player(this);
    this.enemies = [];
    this.best = Number(localStorage.getItem(SCORE.bestKey) || 0);
    this.camX = 0;
    this.camSide = 0;
    this.baseZoom = 1;
    this.camPunch = 0;
    this.camHurt = 0;
    this.lastInputAt = 0;
    this.mode = 'ready';
    this.resetRun();

    // Toque: mitad izquierda o derecha de la pantalla
    this.input.addPointer(2);
    this.input.on('pointerdown', (p) => this.onInput(p.x < W / 2 ? -1 : 1));
    this.input.keyboard.on('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.onInput(-1);
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') this.onInput(1);
      else if (e.code === 'Space' || e.code === 'Enter') this.onInput(0);
    });

    this.scene.launch('ui');
  }

  now() { return this.time.now / 1000; }

  resetRun() {
    for (const e of this.enemies) e.destroy();
    this.enemies = [];
    this.lives = PLAYER.lives;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.kills = 0;
    this.chainLast = -99;
    this.recoverUntil = 0;
    this.invulnUntil = 0;
    this.freezeUntil = 0;
    this.spawnTimer = 0.8;
    this.whiffing = false;
    this.player.reset();
    this.emitHud();
  }

  setMode(mode) {
    this.mode = mode;
    this.game.events.emit('mode', mode, this.hud());
  }

  // side: -1 izquierda, +1 derecha, 0 solo para empezar/reintentar
  onInput(side) {
    const t = this.now();
    if (this.mode === 'ready') { this.setMode('playing'); return; }
    if (this.mode === 'over') {
      if (t >= this.overAt + 0.8) { this.resetRun(); this.setMode('playing'); }
      return;
    }
    if (side === 0 || t < this.recoverUntil) return;

    this.lastInputAt = t;
    this.camSide = side;
    const dt = t - this.chainLast;
    const strike = dt < COMBO.fastWindow ? STRIKES.jab : dt < COMBO.resetAfter ? STRIKES.kick : STRIKES.jab;
    this.player.face(side);
    this.player.strike(strike);

    const target = this.findTarget(side);
    if (target) this.connect(target, strike, t);
    else this.whiff(t);
    this.emitHud();
  }

  findTarget(side) {
    let best = null;
    for (const e of this.enemies) {
      if (!e.alive || e.side !== side) continue;
      const d = e.dist();
      if (d <= PLAYER.attackRange && (!best || d < best.dist())) best = e;
    }
    return best;
  }

  connect(target, strike, t) {
    this.chainLast = t;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const mult = this.mult();
    this.score += SCORE.hit * mult;

    const hx = target.x - target.side * 40;
    const hy = FLOOR_Y - 280 * target.type.scale;
    const killed = target.takeHit(strike);
    if (killed) {
      this.kills++;
      this.score += target.type.score * mult;
      this.enemies = this.enemies.filter((e) => e !== target);
      this.popup(target.x, hy - 120, '+' + target.type.score * mult, '#ffd166', 46);
    }

    this.freezeUntil = t + CAMERA.hitstop * (strike.key === 'kick' ? 1.6 : 1);
    this.camPunch = CAMERA.punchZoom * (strike.key === 'kick' ? 1.6 : 1);
    if (strike.key === 'kick' || killed) this.cameras.main.shake(90, 0.004);
    this.sparks(hx, hy, strike.key === 'kick' ? 0xffd166 : 0xffffff, strike.key === 'kick' ? 14 : 8);
  }

  whiff(t) {
    // Castigo: un instante sin poder atacar y se corta el combo
    this.recoverUntil = t + PLAYER.whiffRecovery;
    this.chainLast = -99;
    this.combo = 0;
    this.whiffing = true;
    this.player.setWhiff(true);
    this.popup(this.player.sprite.x, FLOOR_Y - 460, '¡AL AIRE!', '#9aa3c7', 38);
  }

  mult() { return Math.min(SCORE.maxMult, 1 + Math.floor(this.combo / SCORE.comboStep)); }

  // Lo llama el enemigo cuando su golpe llega al final sin ser interrumpido
  enemyStrikes(enemy) {
    if (this.mode !== 'playing') return;
    const t = this.now();
    if (t < this.invulnUntil) return;
    this.lives--;
    this.invulnUntil = t + PLAYER.invulnAfterHit;
    this.combo = 0;
    this.chainLast = -99;
    this.player.hurt(PLAYER.invulnAfterHit);
    this.cameras.main.shake(260, 0.012);
    this.camHurt = CAMERA.hurtZoom;
    this.game.events.emit('hurt');
    // Espacio para respirar: empuja a los que están encima
    for (const e of this.enemies) if (e !== enemy && e.alive && e.dist() < 320) e.pushBack(140, 200);
    this.emitHud();
    if (this.lives <= 0) this.gameOver();
  }

  gameOver() {
    this.overAt = this.now();
    this.newBest = this.score > this.best;
    if (this.newBest) {
      this.best = this.score;
      localStorage.setItem(SCORE.bestKey, String(this.best));
    }
    this.setMode('over');
  }

  // --- Aparición de enemigos y dificultad ---

  mods() {
    return {
      speedMul: Math.min(DIFFICULTY.speedMulMax, 1 + this.kills * DIFFICULTY.speedMulPerKill),
      attackMul: Math.max(DIFFICULTY.attackMulMin, 1 - this.kills * DIFFICULTY.attackMulPerKill),
    };
  }

  spawnInterval() {
    return Math.max(DIFFICULTY.spawnIntervalMin, DIFFICULTY.spawnIntervalStart * Math.pow(DIFFICULTY.spawnDecay, this.kills));
  }

  pickType() {
    const pool = Object.entries(ENEMY_TYPES).filter(([, t]) => this.kills >= t.unlockKills);
    let total = pool.reduce((s, [, t]) => s + t.weight, 0);
    let r = Math.random() * total;
    for (const [key, t] of pool) { r -= t.weight; if (r <= 0) return key; }
    return pool[0][0];
  }

  spawn(side) {
    const count = this.enemies.filter((e) => e.alive && e.side === side).length;
    if (count >= DIFFICULTY.maxAlivePerSide) return false;
    const key = this.pickType();
    this.enemies.push(new Enemy(this, side, key, ENEMY_TYPES[key], this.mods()));
    return true;
  }

  updateSpawner(dt) {
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    const side = Math.random() < 0.5 ? -1 : 1;
    if (!this.spawn(side)) this.spawn(-side);
    if (this.kills >= DIFFICULTY.doubleSpawnFromKills && Math.random() < DIFFICULTY.doubleSpawnChance) this.spawn(-side);
    this.spawnTimer = this.spawnInterval() * Phaser.Math.FloatBetween(0.8, 1.2);
  }

  // --- Loop ---

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    const t = this.now();

    if (this.mode === 'playing') this.updateSpawner(dt);

    // Fila por lado: el más cercano pega, los demás esperan detrás
    const frozen = t < this.freezeUntil || this.mode === 'over';
    for (const side of [-1, 1]) {
      const row = this.enemies.filter((e) => e.alive && e.side === side).sort((a, b) => a.dist() - b.dist());
      row.forEach((e, i) => e.update(dt, ENEMY.contactDist + i * ENEMY.spacing, i === 0, frozen));
    }

    if (this.whiffing && t >= this.recoverUntil) {
      this.whiffing = false;
      this.player.setWhiff(false);
    }

    this.updateCamera(dt, t);
  }

  updateCamera(dt, t) {
    const cam = this.cameras.main;
    if (t - this.lastInputAt > CAMERA.idleReturn) this.camSide = 0;
    const lerp = 1 - Math.pow(1 - CAMERA.shiftLerp, dt * 60);
    this.camX += (this.camSide * CAMERA.shift - this.camX) * lerp;

    this.camPunch = Math.max(0, this.camPunch - CAMERA.punchDecay * dt);
    this.camHurt = Math.max(0, this.camHurt - CAMERA.hurtDecay * dt);
    const comboZoom = Math.min(CAMERA.comboZoomMax, this.combo * CAMERA.comboZoomPer);
    const target = 1 + comboZoom + (this.mode === 'over' ? CAMERA.gameOverZoom : 0);
    this.baseZoom += (target - this.baseZoom) * (1 - Math.pow(0.97, dt * 60));
    const zoom = this.baseZoom + this.camPunch + this.camHurt;

    cam.setZoom(zoom);
    cam.scrollX = this.camX;
    // Mantiene fija la altura del pecho al hacer zoom, así los pies no se van de cuadro
    cam.scrollY = (CAMERA.focusY - H / 2) * (1 - 1 / zoom);
  }

  // --- Efectos ---

  sparks(x, y, color, count) {
    const ring = this.add.circle(x, y, 20).setStrokeStyle(6, color, 0.9).setDepth(12);
    this.tweens.add({ targets: ring, scale: 3, alpha: 0, duration: 220, onComplete: () => ring.destroy() });
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, d = Phaser.Math.Between(60, 150);
      const s = this.add.rectangle(x, y, Phaser.Math.Between(10, 22), 5, color).setDepth(12).setRotation(a);
      this.tweens.add({
        targets: s, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, alpha: 0, scaleX: 0.2,
        duration: Phaser.Math.Between(200, 320), ease: 'Cubic.out', onComplete: () => s.destroy(),
      });
    }
  }

  popup(x, y, text, color, size) {
    const tx = this.add.text(x, y, text, {
      fontFamily: '"Arial Black", Impact, sans-serif', fontSize: size + 'px', color,
      stroke: '#0b0d14', strokeThickness: 8,
    }).setOrigin(0.5).setDepth(15);
    this.tweens.add({ targets: tx, y: y - 70, alpha: 0, duration: 700, ease: 'Cubic.out', onComplete: () => tx.destroy() });
  }

  hud() {
    return {
      lives: this.lives, maxLives: PLAYER.lives, score: this.score, best: this.best,
      combo: this.combo, mult: this.mult(), kills: this.kills, maxCombo: this.maxCombo,
      newBest: this.newBest, mode: this.mode,
    };
  }

  emitHud() { this.game.events.emit('hud', this.hud()); }
}
