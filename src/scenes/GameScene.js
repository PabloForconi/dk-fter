import Phaser from 'phaser';
import {
  W, H, FLOOR_Y, PLAYER_X, PLAYER, ANIM_FPS, COMBO, STRIKES, CHAINS, FINISHERS, ACCIONES, FX, ENEMY, ENEMY_TYPES, DIFFICULTY, SCORE, CAMERA, POWER, HEAVY, RAGE,
  SPAM, PERFECT, GRAB, BOTTLE, BYSTANDER, SELFIE, BOSS, WAVE, CHALLENGES, POPUP,
} from '../config.js';
import { sound } from '../systems/Audio.js';
import { textStyle } from '../systems/Text.js';
import { createBackground } from '../systems/Background.js';
import Player from '../entities/Player.js';
import Enemy from '../entities/Enemy.js';
import { Bystander, Bottle } from '../entities/Props.js';

// Modos: 'ready' (pantalla de inicio) · 'intro' (la cámara se aleja) · 'playing' · 'over'
export default class GameScene extends Phaser.Scene {
  constructor() { super('game'); }

  create() {
    createBackground(this);
    this.player = new Player(this);
    this.enemies = [];
    this.props = [];          // botellas, fans y corazones
    this.waveTint = null;
    this.best = Number(localStorage.getItem(SCORE.bestKey) || 0);
    this.camX = 0;
    this.camSide = 0;
    this.slowZoom = 0;
    this.slowTilt = 0;
    this.slowSide = 0;
    this.baseZoom = CAMERA.introZoom;
    this.camPunch = 0;
    this.camHurt = 0;
    this.lastInputAt = 0;
    this.mode = 'ready';
    this.resetRun();

    // Toque: mitad izquierda o derecha de la pantalla. Se recuerda qué lados están apretados
    // (dedos y teclas) para el poder, que se dispara manteniendo los dos lados a la vez.
    this.held = new Map();                    // id de dedo -> lado
    this.keysHeld = { '-1': false, '1': false };
    this.bothSince = null;
    this.input.addPointer(2);
    this.input.on('pointerdown', (p) => {
      const side = p.x < W / 2 ? -1 : 1;
      this.held.set(p.id, side);
      this.onInput(side);
    });
    const release = (p) => this.held.delete(p.id);
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
    const keySide = (code) => (code === 'ArrowLeft' || code === 'KeyA' ? -1 : code === 'ArrowRight' || code === 'KeyD' ? 1 : 0);
    this.input.keyboard.on('keyup', (e) => { const s = keySide(e.code); if (s) this.keysHeld[s] = false; });
    this.input.keyboard.on('keydown', (e) => {
      if (e.repeat) return;
      const s = keySide(e.code);
      if (s) { this.keysHeld[s] = true; this.onInput(s); }
      else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        if (this.mode === 'playing') this.tryPower();
        else this.onInput(0);
      } else if (e.code === 'KeyM') this.game.events.emit('muted', sound.toggleMute());
    });

    this.scene.launch('ui');
  }

  now() { return this.time.now / 1000; }

  // Para Enemy: cuenta las apariciones de cada tipo en la partida (devuelve el número de este, desde 1)
  countSpawn(key) { this.spawnCounts ??= {}; return (this.spawnCounts[key] = (this.spawnCounts[key] ?? 0) + 1); }
  // Cuántos de este tipo vienen caminando al principio: se sortea una vez por partida entre [mín, máx]
  firstWalkers(key, [a, b]) { this.walkersFirst ??= {}; return (this.walkersFirst[key] ??= Phaser.Math.Between(a, b)); }
  // Cómo se acerca el siguiente de este tipo: de una bolsa con todas las formas mezcladas; cuando se vacía se vuelve
  // a llenar (sin repetir seguida la última). Así cada pocas apariciones se ven todas
  nextApproach(key, all) {
    this.approachBags ??= {};
    let bag = this.approachBags[key];
    if (!bag?.length) {
      const last = bag?.last;
      bag = Phaser.Utils.Array.Shuffle([...all]);
      if (bag.length > 1 && bag[bag.length - 1] === last) bag.unshift(bag.pop());
      this.approachBags[key] = bag;
    }
    const a = bag.pop();
    bag.last = a;
    return a;
  }

  // Dibujo del siguiente de este tipo: se alternan en orden (el primero de la partida, al azar)
  nextLook(key, looks) {
    this.lookTurn ??= {};
    const i = (this.lookTurn[key] ??= Phaser.Math.Between(0, looks.length - 1));
    this.lookTurn[key] = (i + 1) % looks.length;
    return looks[i % looks.length];
  }

  resetRun() {
    for (const e of this.enemies) e.destroy();
    this.enemies = [];
    for (const p of this.props) p.remove();
    this.props = [];
    this.stumbleUntil = 0;
    this.whiffTimes = [];
    this.grab = null;
    this.game.events.emit('grab', null);
    this.bossPending = false;
    this.bossCount = 0;
    this.game.events.emit('boss', null);
    this.wave = 1;
    this.setWaveTint(null);
    this.spawnCounts = {};   // cuántos de cada tipo aparecieron en la partida (Enemy: los primeros vienen caminando)
    this.lookTurn = {};      // a qué dibujo le toca a cada tipo (se alternan)
    this.walkersFirst = {};
    this.approachBags = {};  // formas de acercarse que quedan en la bolsa de cada tipo
    this.selfieReadyAt = 0;
    this.celebrateUntil = 0;
    this.festejoUntil = 0;    // mientras Duki festeja no se puede cortar (ni tocar ni poder) y no le pegan
    this.lastKillAt = { [-1]: -99, [1]: -99 };   // última muerte de cada lado (respiro para no pegarle al fan)
    this.curStreak = 0;
    this.introduced = new Set();   // tipos especiales que ya se presentaron en esta partida
    this.presenting = null;        // los que están entrando solos (lista)
    this.fanReadyAt = 0;
    this.initChallenges();
    this.lives = PLAYER.lives;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.kills = 0;
    this.chainLast = -99;
    this.chainIdx = -1;
    this.power = 0;           // barra de poder, 0..1
    this.powerAt = null;      // momento del impacto del poder
    this.invulnUntil = 0;
    this.freezeUntil = 0;
    this.spawnTimer = 0.8;
    this.alt = { punch: -1, kick: -1 };  // alternancia de variantes por tipo
    this.pending = null;      // golpe en vuelo: { target, strike, at, stepped }
    this.slowUntil = 0;       // cámara lenta de remate (dura toda la animación del remate)
    this.lastSlowAt = -99;    // última cámara lenta (remate o poder)
    this.powerCam = null;
    this.finisherActive = false;
    this.rage = false;
    this.rageUntil = 0;
    this.rageStart = 0;
    this.rageReadyAt = 0;
    this.nextGhostAt = 0;
    sound.rage(false);
    this.game.events.emit('rage', false);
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
    if (this.mode === 'ready') { this.startIntro(); return; }
    if (this.mode === 'over') {
      if (t >= this.overAt + 0.8) { this.resetRun(); this.startIntro(); }
      return;
    }
    if (this.mode !== 'playing' || side === 0) return;

    if (this.finisherActive) return;
    // Festejando no se corta
    if (t < this.festejoUntil) return;
    // Trastabillando (por errar seguido) no se puede pegar
    if (t < this.stumbleUntil) return;
    // Agarrado: cada toque (de cualquier lado) suma para zafar
    if (this.grab) { this.grabTap(); return; }

    // El que se cubre y quedó en guardia contraataca si le das la espalda (pegás para el otro lado)
    for (const e of this.enemies) if (e.alive && e.side === -side && e.state === 'block') e.counter();

    // Si el golpe anterior todavía no llegó al contacto, se resuelve ya
    this.flushPending();

    this.lastInputAt = t;
    this.camSide = side;
    // Tocar el otro lado sin nada cerca de ese lado: Duki solo se da vuelta, en guardia, sin tirar la piña
    if (side !== this.player.dir
      && !this.enemies.some((e) => e.alive && e.side === side && e.dist() < ACCIONES.turnClearDist)
      && !this.props.some((p) => p.alive && p.side === side && p.dist() < ACCIONES.turnClearDist)) {
      this.player.face(side);
      this.player.idle();
      return;
    }
    this.player.face(side);

    const rageMul = this.rage ? RAGE.speed : 1;
    // Botella viniendo de ese lado y ya al alcance del puño: se devuelve de jab (tiene prioridad, es lo que más urge)
    const bottle = this.props.find((p) => p.kind === 'bottle' && p.side === side && p.targetable);
    if (bottle) {
      const st = STRIKES.jab;   // la botella se devuelve siempre de jab
      this.player.strike(st, st.contactTime / rageMul);
      sound.swing(st.type);
      this.deflectBottle(bottle);
      return;
    }

    const target = this.findTarget(side);
    if (!target) {
      // Sin enemigo al alcance: si hay un fan, le pega (mal). Justo después de matar de ese lado no: sale al aire
      let prop = this.findProp(side);
      if (prop && t - this.lastKillAt[side] < BYSTANDER.killGrace) prop = null;
      const s = prop && prop.dist() > COMBO.punchFront ? STRIKES.kick1 : STRIKES.jab;
      this.player.strike(s, s.contactTime / rageMul);
      sound.swing(s.type);
      if (prop?.kind === 'bystander') this.hitBystander(prop);
      else this.whiff(t, side);
      this.emitHud();
      return;
    }
    // Perfecto: le pegás justo cuando arranca su golpe
    const perfect = target.state === 'attack' && target.timer <= PERFECT.window;

    // La distancia elige el tipo; cada tipo alterna sus variantes; el timing arma la cadena
    const type = target.front() < COMBO.punchFront ? 'punch' : 'kick';
    this.chainIdx = t - this.chainLast < COMBO.chainWindow ? this.chainIdx + 1 : 0;
    this.chainLast = t;
    let strike = STRIKES[CHAINS[type][this.alt[type] = (this.alt[type] + 1) % CHAINS[type].length]];
    // Acciones especiales según la situación (ACCIONES en config.js)
    // ¿llega? (alcance + paso + lo que se puede acercar el enemigo); algunos golpes traen un paso más largo
    const reaches = (s) => s.reach - COMBO.overlap + (s.step ?? COMBO.maxStep) + COMBO.enemySlack >= target.front();
    if (target.type.jumps) strike = STRIKES[ACCIONES.antiJump];
    else if (type === 'kick' && target.front() < COMBO.punchFront + ACCIONES.longPunch) strike = STRIKES.uno_dos;
    if (target.guarding && target.blocks + 1 >= target.guardHits && reaches(STRIKES[ACCIONES.guardBreak])) strike = STRIKES[ACCIONES.guardBreak];

    // Pesado o remate: uno al azar entre los que llegan (los nuevos tienen alcances distintos).
    // De piña depende de la altura: contra los más altos el uppercut, contra los de su estatura el puño giratorio
    // (el remate es siempre ese; el pesado elige entre ese y el volado).
    const pick = (kill) => {
      let keys = FINISHERS[type];
      if (type === 'punch') {
        const P = ACCIONES.punchByHeight, tall = target.type.scale >= P.tallScale;
        keys = kill ? [tall ? P.tall : P.normal] : keys.filter((k) => k !== (tall ? P.normal : P.tall));
      }
      const all = keys.map((k) => STRIKES[k]);
      const ok = all.filter(reaches);
      return ok.length ? Phaser.Utils.Array.GetRandom(ok) : all.reduce((a, b) => (b.reach > a.reach ? b : a));
    };
    const fast = (s, extra) => ({
      ...s, contactTime: HEAVY.contactTime[type], recoverSpeed: s.heavyRecover ?? HEAVY.recoverSpeed, ...extra,
    });
    // Contra la guardia el golpe común no hace daño (los pesados y remates sí)
    const willKill = !target.guarding && target.hp - strike.damage <= 0;
    // Saltarín en el aire, o que todavía no saltó: Duki salta a interceptarlo con la patada voladora (nunca pesado ni remate)
    const air = target.state === 'jump' || (target.type.jumps && target.jumpsLeft > 0);
    if (air) strike = { ...STRIKES[ACCIONES.antiAir.key], ...ACCIONES.antiAir.strike };
    if (!air && willKill && this.chainIdx + 1 >= COMBO.finisherFrom) {
      // Remate: en cámara lenta solo a veces; si no, el mismo golpe a velocidad normal
      const gap = t - this.lastSlowAt;
      const slow = gap >= COMBO.slowMaxGap || (gap >= COMBO.slowMinGap && Math.random() < COMBO.slowChance);
      strike = slow ? { ...pick(true), slow: true } : fast(pick(true));
    } else if (!air && (this.chainIdx + 1) % HEAVY.every === 0) {
      // Golpe pesado de la cadena: uppercut o giratoria sin cámara lenta, aunque no mate
      strike = fast(pick(false), { finisher: false, heavy: true, damage: HEAVY.damage[type] });
    }

    let windup = strike.slow ? strike.contactFrame / (24 * strike.speed) : strike.contactTime;
    // Contra el saltarín la patada voladora llega justo cuando él pasa por delante (él no se congela)
    if (air) {
      const A = ACCIONES.antiAir;
      windup = Phaser.Math.Clamp(target.timeToDist(A.meetDist), A.minWindup, A.maxWindup);
    }
    // Furia: los golpes llegan antes y recupera más rápido (los remates en cámara lenta no cambian)
    if (this.rage && !strike.slow) {
      windup /= RAGE.speed;
      strike = { ...strike, recoverSpeed: strike.recoverSpeed * RAGE.speed };
    }

    // Que el puño o el pie calce justo en el frente del enemigo:
    // primero Duki da un paso corto, y lo que falte (o sobre) lo absorbe el enemigo.
    // (al saltarín interceptado no: Duki salta en el lugar y él sigue su salto)
    const gap = air ? 0 : target.front() - (strike.reach - COMBO.overlap);
    const step = Phaser.Math.Clamp(gap, 0, strike.step ?? COMBO.maxStep);
    const rest = air ? 0 : Phaser.Math.Clamp(gap - step, -COMBO.maxPushBack, COMBO.enemySlack);
    const moveTime = Math.min(windup, step / COMBO.stepSpeed) * 1000;
    if (step > 1) this.player.stepTo(PLAYER_X + side * step, moveTime);
    if (Math.abs(rest) > 1) target.slideBy(rest, Math.max(40, windup * 1000 * 0.8));

    this.player.strike(strike, windup);
    sound.swing(strike.type);
    if (!air) target.locked = true;
    this.pending = { target, strike, at: t + windup, stepped: step > 1, perfect };

    if (strike.slow) {
      // El remate se ve completo; mientras dura, el mundo va lento y no te pueden pegar
      const total = strike.frameCount / (24 * strike.speed);
      this.finisherActive = true;
      this.slowUntil = t + total;
      this.lastSlowAt = t;
      this.invulnUntil = Math.max(this.invulnUntil, t + total + 0.3);
      this.startSlowCam(side);
      this.game.events.emit('finisher', total);
      sound.slowmo(total);
    }
  }

  // Cámara lenta: distancia al azar (nunca parecida a la anterior), un poco más cerca con más enemigos;
  // en los planos cerrados encuadra más arriba (pecho y cara). Inclinación al azar.
  startSlowCam(side) {
    const C = CAMERA;
    const n = this.enemies.filter((e) => e.alive && e.dist() < W / 2 / this.cameras.main.zoom).length;
    const crowd = Phaser.Math.Clamp((n - 1) / (C.slowZoomCrowd - 1), 0, 1);
    let z = 0;
    for (let i = 0; i < 6; i++) {
      z = Phaser.Math.FloatBetween(C.slowZoomMin, C.slowZoomMax);
      if (this.lastSlowZoom === undefined || Math.abs(z - this.lastSlowZoom) >= C.slowZoomMinDiff) break;
    }
    this.lastSlowZoom = z;
    this.slowZoom = z + crowd * C.slowZoomCrowdBonus;
    const close = Phaser.Math.Clamp((this.slowZoom - C.slowFullBody) / (C.slowZoomMax + C.slowZoomCrowdBonus - C.slowFullBody), 0, 1);
    this.slowFocus = Phaser.Math.Linear(C.slowFocusY, C.slowFocusCloseY, close);
    const tilt = Phaser.Math.Linear(C.slowTiltMin, C.slowTiltMax, Math.min(1, crowd + Math.random() * 0.4));
    this.slowTilt = Phaser.Math.DegToRad(tilt) * (Math.random() < 0.5 ? -1 : 1);
    this.slowSide = side;
  }

  // Zoom del poder: acercar -> (impacto) alejar de más -> sostener -> volver al zoom normal
  powerZoom(t) {
    const P = this.powerCam, C = CAMERA, E = Phaser.Math.Easing, L = Phaser.Math.Linear;
    const inZoom = C.baseZoom + C.powerZoomIn;
    if (t < P.contactAt) {
      const p = Phaser.Math.Clamp((t - P.start) / (P.contactAt - P.start) * 1.6, 0, 1);
      return L(P.from, inZoom, E.Cubic.Out(p));
    }
    const k = t - P.contactAt;
    if (k < C.powerOutTime) return L(inZoom, C.powerZoomOut, E.Cubic.Out(k / C.powerOutTime));
    if (k < C.powerOutTime + C.powerHold) return C.powerZoomOut;
    const p = (k - C.powerOutTime - C.powerHold) / C.powerBackTime;
    if (p >= 1) { this.powerCam = null; return C.baseZoom; }
    return L(C.powerZoomOut, C.baseZoom, E.Cubic.InOut(p));
  }

  startIntro() {
    this.introStart = this.now();
    this.baseZoom = CAMERA.introZoom;
    this.setMode('intro');
    sound.startMusic();
    sound.setMusicState('normal');
  }

  addPower(v) {
    const wasFull = this.power >= 1;
    this.power = Math.min(1, this.power + v);
    if (!wasFull && this.power >= 1) { sound.powerReady(); this.game.events.emit('powerReady'); }
  }

  // Poder: patada giratoria completa en cámara lenta que vuela a todos los enemigos en pantalla
  tryPower() {
    if (this.mode !== 'playing' || this.power < 1 || this.finisherActive || this.now() < this.festejoUntil) return false;
    const t = this.now();
    this.flushPending();
    if (this.grab) this.endGrab();
    this.power = 0;
    this.bump('powers');
    const strike = { ...STRIKES[ACCIONES.power], speed: POWER.speed, slow: true };
    const windup = strike.contactFrame / (24 * strike.speed);
    const total = strike.frameCount / (24 * strike.speed);
    this.player.returnHome(0);
    this.player.strike(strike, windup);
    for (const e of this.enemies) if (e.alive) e.locked = true;
    this.powerAt = t + windup;
    this.finisherActive = true;
    this.slowUntil = t + total;
    this.lastSlowAt = t;
    this.invulnUntil = Math.max(this.invulnUntil, t + total + 0.3);
    this.camSide = 0;
    this.startSlowCam(0);
    this.slowFocus = CAMERA.slowFocusY;   // el poder tiene su propio zoom: plano entero
    // Cámara propia del poder (sin franjas de cine): se acerca, y al impacto se aleja de más y vuelve
    this.powerCam = { start: t, contactAt: t + windup, from: this.baseZoom };
    this.game.events.emit('power');
    sound.slowmo(total);
    this.emitHud();
    return true;
  }

  powerBlast() {
    this.powerAt = null;
    const reach = (W / 2) / CAMERA.powerZoomOut + 80;   // todo lo que se ve con la cámara alejada
    const victims = this.enemies.filter((e) => e.alive && e.dist() <= reach);
    const blast = { ...STRIKES[ACCIONES.power], power: true };
    victims.forEach((v, i) => this.hitEnemy(v, blast, i));
    this.fx(this.player.sprite.x, FLOOR_Y - 220, 'anillo', { scale: 0.7, grow: 3.2, dur: 600, spin: true, depth: 11 });
    for (const e of this.enemies) e.locked = false;
    for (const p of this.props) if (p.kind === 'bottle') p.shatter();
    this.power = 0;
    // La acción lenta termina en el impacto: los enemigos salen volando a velocidad normal
    this.slowUntil = this.now();
    this.finisherActive = false;
    sound.endSlowmo();
    sound.power();
    const ring = this.add.circle(this.player.sprite.x, FLOOR_Y - 200, 60).setStrokeStyle(18, 0xffd166, 1).setDepth(12);
    this.tweens.add({ targets: ring, scale: 14, alpha: 0, duration: 600, ease: 'Cubic.out', onComplete: () => ring.destroy() });
    this.cameras.main.shake(450, 0.02);
    this.announce(victims.length > 1 ? '¡PODER x' + victims.length + '!' : '¡PODER!', 72);
    this.game.events.emit('powerBlast');
    this.emitHud();
  }

  // El enemigo más cercano de ese lado al que algún golpe puede llegar (con paso incluido)
  findTarget(side) {
    let best = null;
    for (const e of this.enemies) {
      if (!e.targetable || e.side !== side) continue;
      if (e.dist() <= PLAYER.attackRange && (!best || e.dist() < best.dist())) best = e;
    }
    // Si no, el saltarín que viene volando de frente por ese lado
    return best ?? this.enemies.find((e) => e.side === side && e.interceptable) ?? null;
  }

  // Fan al alcance de ese lado (solo si no hay ningún enemigo)
  fanReach() {
    return STRIKES.kick1.reach - COMBO.overlap + ENEMY.halfWidth + BYSTANDER.hitSlack;
  }

  findProp(side) {
    let best = null;
    for (const p of this.props) {
      if (!p.alive || p.side !== side || p.kind === 'bottle') continue;
      // Solo si el golpe lo toca de verdad (contra el fan Duki no da el paso): la patada común más su medio cuerpo
      if (p.dist() <= this.fanReach() && (!best || p.dist() < best.dist())) best = p;
    }
    return best;
  }

  // El golpe llegó al frame de contacto: daño, empujón y efectos
  // Resuelve ya lo que esté pendiente (los golpes dobles, los dos impactos)
  flushPending() {
    while (this.pending) this.resolveHit();
  }

  resolveHit() {
    const { target, strike, stepped, perfect } = this.pending;
    this.pending = null;
    this.player.afterContact();
    // Golpe doble (uno-dos): después del primer impacto queda pendiente el segundo, al ritmo de la animación
    const second = strike.hits === 2 && !strike.second && target.alive;
    if (stepped && !second) this.player.returnHome(strike.slow ? 400 : 90);
    if (!target.alive) return;

    // La patada giratoria se lleva a todos los que estén pegados detrás del primero
    const victims = [target];
    if (strike.sweep) {
      for (const e of this.enemies) {
        if (e !== target && e.alive && e.side === target.side && e.dist() - target.dist() <= COMBO.sweepExtra) victims.push(e);
      }
    }
    if (perfect) this.perfectHit(target);
    victims.forEach((v, i) => this.hitEnemy(v, strike, i));
    if (strike.finisher) this.bump('finishers');

    const big = strike.finisher || strike.heavy;
    const heavy = strike.type === 'kick' || big;
    this.freezeUntil = this.now() + CAMERA.hitstop * (big ? 2 : heavy ? 1.6 : 1);
    this.camPunch = CAMERA.punchZoom * (strike.slow ? 3 : big ? 2.2 : heavy ? 1.6 : 1);
    if (big) this.cameras.main.shake(strike.slow ? 220 : 160, strike.heavy ? 0.007 : 0.01);
    else if (heavy) this.cameras.main.shake(90, 0.004);
    if (strike.finisher) this.announce(victims.length > 1 ? 'FINISH x' + victims.length + '!' : 'FINISH!', 64);
    if (second && target.alive) {
      target.locked = true;
      const wait = (strike.contactFrame2 - strike.contactFrame) / (ANIM_FPS * strike.recoverSpeed);
      this.pending = { target, strike: { ...strike, second: true, knockback: strike.knockback2 ?? strike.knockback }, at: this.now() + wait, stepped, perfect: false };
    }
    this.emitHud();
  }

  hitEnemy(target, strike, order) {
    target.locked = false;
    const hx = target.x - target.side * 40;
    const hy = FLOOR_Y - (strike.type === 'kick' ? 230 : 290) * target.type.scale + Math.min(0, target.body.y);   // en el aire, más arriba
    // los efectos del impacto salen en la punta del golpe (el puño o el pie de Duki en este cuadro)
    const tip = strike.at ?? (order === 0 && !strike.power ? this.strikeTip() : null);   // strike.at: el golpe no es de Duki (la botella)
    const ex = tip ? tip.x : hx, ey = tip ? tip.y : hy;
    // dirección del golpe (del pecho de Duki a la punta): la explosión sale de la mano abierta hacia ahí
    const sp = this.player.sprite, chestY = sp.y - 260 * sp.scaleY;
    const aim = tip && !strike.at ? Math.atan2(ey - chestY, ex - sp.x) : (target.side > 0 ? 0 : Math.PI);
    const burst = { originY: 0.88, rot: aim + Math.PI / 2 };   // la explosión apunta para arriba: se gira hacia el golpe
    const big = strike.finisher || strike.heavy || strike.power;
    if (target.guarding) {
      if (!big) {
        // Golpe común contra la guardia: no hace daño pero la rompe (la cadena sigue)
        const broke = target.block();
        this.combo++;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        this.addPower(POWER.perHit * 0.5);
        sound.block(broke);
        this.sparks(ex, ey, 0x7fd7ff, broke ? 18 : 10);
        if (broke) {
          // la guardia revienta como vidrio: el destello celeste y los pedazos sueltos que salen hacia donde va el golpe
          this.fx(ex, ey, 'destello_0', { scale: 0.36, dur: 220, spin: true, tint: 0x9fe3ff });
          this.shards(ex, ey, target.side, 'esquirlas', 10, { angle: aim, spread: 1.1, speed: [320, 680], scale: 0.4, tint: 0x9fe3ff, life: 0.7 });
        }
        else this.sparkle(ex, ey, aim, target.side, 0x9fe3ff);   // destello celeste contra la guardia
        if (broke) { this.popup(target.x, hy - 110, '¡ROTA!', '#7fd7ff', 44); this.bump('guards'); }
        this.bump('combo', this.combo);
        return;
      }
      target.breakGuard();
      this.bump('guards');
    }
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.bump('combo', this.combo);
    const mult = this.mult();
    this.score += SCORE.hit * mult;

    // Que el empujón no lo saque del alcance (si no, el próximo toque pega al aire)
    const kb = Math.max(0, Math.min(strike.knockback, PLAYER.attackRange - 30 - target.dist())) * (target.type.boss ? BOSS.kbMul : 1);
    const killed = target.takeHit(strike, kb);
    sound.hit(strike.type, killed, strike.finisher || strike.heavy);
    this.addPower(POWER.perHit + (killed ? POWER.perKill : 0));
    if (killed) {
      this.kills++;
      if (this.rage) this.rageUntil = Math.min(this.rageStart + RAGE.maxDuration, this.rageUntil + RAGE.extendPerKill);
      this.score += target.type.score * mult;
      this.enemies = this.enemies.filter((e) => e !== target);
      this.time.delayedCall(order * 60, () => this.popup(target.x, hy - 120, '+' + target.type.score * mult, '#ffd166', 46));
      this.onKill(target);
    } else if (target.type.boss) this.game.events.emit('boss', { hp: target.hp, max: target.maxHp });
    this.sparks(ex, ey, big || strike.type === 'kick' ? 0xffd166 : 0xffffff, strike.finisher ? 24 : big ? 18 : strike.type === 'kick' ? 14 : 8);
    // Efectos de impacto (hoja de efectos): más grandes cuanto más fuerte el golpe
    if (strike.finisher || strike.power) {
      this.fx(ex, ey, 'explosion', { scale: 0.55, dur: 220, popFrom: 0.85, popMs: 35, grow: 1.1, ...burst });   // casi al instante y se va rápido
      // el óvalo rodea el brazo o la pierna: de canto, cruzado a la dirección del golpe (vertical si el golpe va derecho)
      this.fx(ex, ey, 'anillo_amarillo', { scale: 0.28, grow: 1.8, dur: 380, rot: aim + Math.PI / 2 });
      this.burst(ex, ey, 'particulas', 8, { scale: 0.24, dist: [90, 220], dur: 520 });
    } else if (big) {
      this.fx(ex, ey, 'explosion', { scale: 0.38, dur: 180, popFrom: 0.85, popMs: 30, grow: 1.1, ...burst });
    } else {
      this.sparkle(ex, ey, aim, target.side);   // piña o patada común
    }
  }

  // Destello común: la estrella grande en el punto del golpe y tres chicas que salen disparadas con la fuerza del
  // golpe (hacia adelante, en abanico) y caen. tint: para la guardia (celeste)
  sparkle(x, y, aim, side, tint) {
    this.fx(x, y, 'destello_0', { scale: 0.32, dur: 200, spin: true, tint });
    this.shards(x, y, side, 'destello', 3, { keys: ['destello_1', 'destello_2'], angle: aim, spread: 0.9,
      speed: [300, 560], gravity: 1300, life: 0.45, scale: 0.42, tint });
  }

  // Punta del golpe en el mundo: el punto más adelantado (puño o pie) del cuadro actual de Duki.
  // Viene precalculada (duki_puntas.json, de tools/puntas.mjs): leer los píxeles acá obliga al navegador a
  // decodificar la página entera del atlas (~300 ms, el juego se trababa). Solo si falta un cuadro se lee y se guarda.
  strikeTip() {
    const sp = this.player.sprite, fr = sp.frame;
    if (!this.tips) {
      this.tips = new Map();
      const pre = this.cache.json.get('duki_puntas') ?? {};
      for (const [name, p] of Object.entries(pre)) this.tips.set(name, p ? { x: p[0], y: p[1] } : null);
    }
    let tip = this.tips.get(fr.name);
    if (tip === undefined) {
      tip = null;
      try {
        const w = fr.cutWidth, h = fr.cutHeight, cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(fr.source.image, fr.cutX, fr.cutY, w, h, 0, 0, w, h);
        const px = ctx.getImageData(0, 0, w, h).data;
        // primera columna desde la derecha con algo opaco: el promedio de esas filas es la altura de la punta
        for (let x = w - 1; x >= Math.max(0, w - 40) && !tip; x--) {
          let sy = 0, n = 0;
          for (let y = 0; y < h; y++) if (px[(y * w + x) * 4 + 3] > 128) { sy += y; n++; }
          if (n) tip = { x: fr.x + x, y: fr.y + sy / n };
        }
      } catch { tip = null; }
      this.tips.set(fr.name, tip);
    }
    if (!tip) return null;
    const rw = fr.realWidth, rh = fr.realHeight;
    const lx = sp.flipX ? rw - tip.x : tip.x;
    return { x: sp.x + (lx - sp.originX * rw) * sp.scaleX, y: sp.y + (tip.y - sp.originY * rh) * sp.scaleY };
  }

  // Vidrios que revientan contra algo: salen rebotados para 'dir' (-1/1) en abanico, arriba y abajo, y caen con gravedad
  // opts.angle: dirección central (si no, horizontal según dir); opts.keys: qué cuadros usar (si no, prefijo_N)
  shards(x, y, dir, prefix, count, { scale = 0.45, tint, speed = [380, 760], spread = 1.35, gravity = 1700, life = 0.75, angle, keys: only } = {}) {
    const tex = this.textures.exists('fx') && this.textures.get('fx');
    if (!tex) return;
    const re = new RegExp(`^${prefix}_\\d+$`);
    const keys = only ?? tex.getFrameNames().filter((n) => re.test(n));
    if (!keys.length) return;
    for (let i = 0; i < count; i++) {
      const a = (angle ?? (dir > 0 ? 0 : Math.PI)) + Phaser.Math.FloatBetween(-spread, spread) * (dir > 0 ? 1 : -1);
      const v = Phaser.Math.Between(speed[0], speed[1]), vx = Math.cos(a) * v, vy = Math.sin(a) * v - 120;
      const s = scale * FX.scale * Phaser.Math.FloatBetween(0.7, 1.2);
      let spin = Phaser.Math.FloatBetween(-14, 14);
      const img = this.add.image(x, y, 'fx', Phaser.Utils.Array.GetRandom(keys)).setDepth(12).setScale(s).setRotation(Math.random() * 6.3);
      if (tint) img.setTint(tint);
      let px = x, py = y, pvx = vx, pvy = vy, last = 0;
      this.tweens.addCounter({
        from: 0, to: life, duration: life * 1000,
        onUpdate: (tw) => {
          const t = tw.getValue(), dt = t - last; last = t;
          pvy += gravity * dt; px += pvx * dt; py += pvy * dt;
          // rebote chico contra el piso
          if (py > FLOOR_Y - 6 && pvy > 0) { py = FLOOR_Y - 6; pvy *= -0.3; pvx *= 0.6; spin *= 0.5; }
          img.setPosition(px, py); img.rotation += spin * dt;
          img.setAlpha(t > life * 0.65 ? 1 - (t - life * 0.65) / (life * 0.35) : 1);
        },
        onComplete: () => img.destroy(),
      });
    }
  }

  // Piezas sueltas (nombre_0, nombre_1...) que salen disparadas para todos lados, girando y cayendo un poco
  // opts: scale, dist [mín, máx] px, dur (ms), tint, up (cuánto tiran para arriba), fall (cuánto caen al final)
  burst(x, y, prefix, count, { scale = 0.3, dist = [60, 180], dur = 480, tint, up = 0.35, fall = 120, depth = 12 } = {}) {
    const tex = this.textures.exists('fx') && this.textures.get('fx');
    if (!tex) return;
    const keys = tex.getFrameNames().filter((n) => n.startsWith(prefix + '_'));
    if (!keys.length) return;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.4, 0.4);   // repartidas alrededor
      const d = Phaser.Math.Between(dist[0], dist[1]), s = scale * FX.scale * Phaser.Math.FloatBetween(0.7, 1.15);
      const img = this.add.image(x, y, 'fx', Phaser.Utils.Array.GetRandom(keys)).setDepth(depth).setScale(s)
        .setRotation(Math.random() * Math.PI * 2);
      if (tint) img.setTint(tint);
      const tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d * (Math.sin(a) < 0 ? 1 + up : 1);
      this.tweens.add({ targets: img, x: tx, duration: dur, ease: 'Cubic.out' });
      this.tweens.add({ targets: img, y: ty, duration: dur * 0.55, ease: 'Cubic.out',
        onComplete: () => this.tweens.add({ targets: img, y: ty + fall, duration: dur * 0.45, ease: 'Quad.in' }) });
      this.tweens.add({ targets: img, rotation: img.rotation + Phaser.Math.FloatBetween(-6, 6), alpha: 0, scale: s * 0.6,
        duration: dur, ease: 'Quad.in', onComplete: () => img.destroy() });
    }
  }

  // Efecto suelto de la hoja de efectos: aparece chico, crece y se desvanece
  // opts: scale (tamaño final), grow (cuánto más crece al irse), dur (ms), tint, spin (gira al azar), flip, alpha
  // popFrom: tamaño con el que aparece (fracción del final); popMs: cuánto tarda en llegar al tamaño final
  fx(x, y, key, { scale = 0.4, grow = 1.25, dur = 260, tint, spin = false, flip = false, alpha = 1, depth = 12, originY = 0.5, rot, popFrom = 0.4, popMs, fadeEase = 'Quad.in', turn } = {}) {
    if (!this.textures.exists('fx') || !this.textures.get('fx').has(key)) return null;
    scale *= FX.scale;
    const img = this.add.image(x, y, 'fx', key).setOrigin(0.5, originY).setDepth(depth).setAlpha(alpha).setScale(scale * popFrom).setFlipX(flip);
    if (rot != null) img.setRotation(rot);
    if (tint) img.setTint(tint);
    if (spin) img.setRotation(Math.random() * Math.PI * 2);
    const inMs = popMs ?? dur * 0.3;
    this.tweens.add({ targets: img, scale, duration: inMs, ease: 'Back.out' });
    this.tweens.add({
      targets: img, scale: scale * grow, alpha: 0, delay: inMs, duration: dur - inMs, ease: fadeEase,
      rotation: img.rotation + (turn ?? (spin ? 0.6 : 0)) * (Math.random() < 0.5 ? -1 : 1), onComplete: () => img.destroy(),
    });
    return img;
  }

  // Golpe al aire: corta el combo. Uno suelto no se castiga; errar seguido (spam) trae un fan corriendo
  // (y, si SPAM.stumble, hace trastabillar).
  whiff(t = this.now(), side = 0) {
    if (side) this.fx(PLAYER_X + side * 190, FLOOR_Y - 290, 'swoosh', { scale: 0.36, alpha: 0.5, dur: 220, flip: side < 0 });
    this.chainLast = -99;
    this.combo = 0;
    this.whiffTimes = this.whiffTimes.filter((w) => t - w < SPAM.window);
    this.whiffTimes.push(t);
    if (this.whiffTimes.length >= SPAM.whiffs) {
      this.whiffTimes = [];
      if (SPAM.stumble) {
        this.stumbleUntil = t + SPAM.stumbleTime;
        this.player.stumble(SPAM.stumbleTime);
        sound.stumble();
      }
      // Spam: entra un fan corriendo del lado que tocabas
      if (side && this.kills >= SPAM.fromKills) this.spawnFan(side, true);
    }
  }

  spawnFan(side, running) {
    if (this.props.some((p) => p.kind === 'bystander' && !p.selfie)) return;
    this.fanReadyAt = this.now() + BYSTANDER.cooldown;
    this.props.push(new Bystander(this, side, running));
  }

  // --- Cosas nuevas: perfecto, botellas, fans, corazones, agarre, jefe, oleadas, desafíos ---

  perfectHit(target) {
    const mult = this.mult();
    this.score += PERFECT.score * mult;
    this.addPower(PERFECT.power);
    this.bump('perfects');
    sound.perfect();
    this.freezeUntil = this.now() + CAMERA.hitstop * 2.5;
    this.popup(target.x, FLOOR_Y - 560, 'CRITICAL!', '#9cff57', 48);
    this.fx(target.x - target.side * 40, FLOOR_Y - 280 * target.type.scale, 'destello_amarillo', { scale: 0.38, grow: 1.3, dur: 420, spin: true, turn: Math.PI });
  }

  onKill(target) {
    this.lastKillAt[target.side] = this.now();
    this.curStreak++;
    this.bump('streak', this.curStreak);
    this.bump('kills', this.kills);
    if (target.type.boss) {
      this.bossCount++;
      this.bump('bosses');
      this.addPower(1);
      this.game.events.emit('boss', null);
      sound.boss(true);
      this.announce('¡JEFE DERROTADO!', 70);
      this.spawnTimer = Math.max(this.spawnTimer, this.celebrate() + WAVE.rest);
    }
    if (this.kills % BOSS.every === 0) this.bossPending = true;
    if (this.kills % WAVE.every === 0) {
      this.wave++;
      // Primero el festejo completo (si se puede) y recién después el cartel y el color de la oleada nueva
      const wave = this.wave;
      const show = () => {
        if (this.wave !== wave || this.mode !== 'playing') return;
        this.setWaveTint(WAVE.tints[(wave - 2) % WAVE.tints.length]);
        sound.wave();
        this.game.events.emit('wave', wave);
      };
      const fest = this.celebrate();
      this.spawnTimer = Math.max(this.spawnTimer, fest + WAVE.rest);
      if (fest) this.time.delayedCall(fest * 1000, show); else show();
    }
    // A veces, si falta vida, aparece el fan de la selfie (da vida)
    const t = this.now();
    if (this.lives < PLAYER.lives && t >= this.selfieReadyAt && Math.random() < SELFIE.chance
      && !this.props.some((p) => p.selfie && p.alive)) {
      this.selfieReadyAt = t + SELFIE.cooldown;
      this.props.push(new Bystander(this, Math.random() < 0.5 ? -1 : 1, false, true));
    }
  }

  // Color del fondo según la oleada (fundido entre uno y otro)
  setWaveTint(tint) {
    const old = this.waveTint;
    if (old) this.tweens.add({ targets: old, alpha: 0, duration: 1200, onComplete: () => old.destroy() });
    this.waveTint = null;
    if (!tint) return;
    const [color, alpha] = tint;
    this.waveTint = this.add.rectangle(W / 2, H / 2, W * 1.8, H * 1.8, color, alpha).setScrollFactor(0).setDepth(3.9).setAlpha(0);
    this.tweens.add({ targets: this.waveTint, alpha: 1, duration: 1200 });
  }

  throwBottle(enemy) {
    this.props.push(new Bottle(this, enemy));
    sound.throwBottle();
  }

  deflectBottle(b) {
    b.deflect();
    sound.deflect();
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.score += SCORE.hit * 5 * this.mult();
    this.bump('deflects');
    this.bump('combo', this.combo);
    this.sparks(b.x, b.root.y, 0xffd166, 10);
    this.fx(b.x, b.root.y, 'destello_amarillo', { scale: 0.3, dur: 320, spin: true, turn: Math.PI });
    this.popup(b.x, b.root.y - 80, '¡DEVUELTA!', '#ffd166', 40);
    this.emitHud();
  }

  bottleHitsPlayer(b) {
    sound.shatter();
    b.shatter();
    this.enemyStrikes(null, 'cara', b.side);
  }

  bottleHitsThrower(b) {
    const e = b.from, at = { x: b.x, y: b.root.y };   // el efecto, donde revienta la botella
    sound.shatter();
    b.shatter();
    if (e.alive) {
      this.hitEnemy(e, { ...STRIKES.cross, damage: BOTTLE.damage, knockback: 0, at }, 0);
      this.emitHud();
    }
  }

  // Le pegaste a un fan: se va corriendo y perdés combo, poder, puntos y una vida
  hitBystander(b) {
    b.onHit();
    this.whiffTimes = [];
    this.chainLast = -99;
    this.combo = 0;
    this.power = Math.max(0, this.power - BYSTANDER.powerLoss);
    this.score = Math.max(0, this.score - BYSTANDER.scoreLoss);
    sound.innocent();
    this.cameras.main.shake(150, 0.006);
    if (BYSTANDER.texts) this.popup(b.x, FLOOR_Y - 520, '¡ERA UN FAN!', '#ff3c5a', 48);
    // Te cuesta una vida (como un golpe recibido); al de la selfie no, solo te quedás sin la foto
    if (BYSTANDER.lifeLoss && !b.selfie) this.enemyStrikes(null);
  }

  // Fan de la selfie: se acerca cuando no hay ningún enemigo cerca (ni botellas, ni agarre)
  selfieClear() {
    return this.mode === 'playing' && !this.grab && !this.props.some((p) => p.kind === 'bottle')
      && !this.enemies.some((e) => e.alive && e.dist() < SELFIE.clearDist);
  }

  // Llegó al lado de Duki: Duki lo mira para la foto
  selfieStart(b) {
    if (!this.pending) this.player.face(b.side);
  }

  selfieTaken(b) {
    this.lives = Math.min(PLAYER.lives, this.lives + 1);
    sound.shutter();
    sound.heart();
    this.cameras.main.flash(120, 255, 255, 255);
    this.heartPop();
    this.emitHud();
  }

  // +1 vida: un corazón (como los de arriba a la izquierda) que aparece sobre la cabeza de Duki con un rebote,
  // sube y se desvanece. Sin texto
  heartPop() {
    const x = this.player.sprite.x, y = FLOOR_Y - 470 * PLAYER.scale;
    const g = this.add.graphics({ x, y }).setDepth(15).setScale(0);
    g.fillStyle(0xff3c5a, 1);
    g.fillCircle(-14, -8, 17).fillCircle(14, -8, 17);
    g.fillTriangle(-30, -2, 30, -2, 0, 30);
    g.fillStyle(0xffffff, 0.55).fillCircle(-18, -12, 6);   // brillo
    this.tweens.add({ targets: g, scale: 1.3, duration: 260, ease: 'Back.out' });
    this.tweens.add({ targets: g, y: y - 110, duration: 1100, delay: 200, ease: 'Sine.out' });
    this.tweens.add({ targets: g, alpha: 0, duration: 400, delay: 900, onComplete: () => g.destroy() });
  }

  // Agarrador: si su golpe conecta te agarra (si sos invulnerable, falla)
  enemyGrabs(enemy) {
    const t = this.now();
    if (this.mode !== 'playing' || t < this.invulnUntil || this.grab) { enemy.startRecover(); return; }
    this.flushPending();
    this.grab = { enemy, taps: 0, need: GRAB.taps, until: t + GRAB.time };
    enemy.startGrab();
    sound.grab();
    this.cameras.main.shake(150, 0.008);
    this.announce('¡AGARRE!', 50);
    this.game.events.emit('grab', { taps: 0, need: GRAB.taps });
  }

  grabTap() {
    const g = this.grab;
    g.taps++;
    this.cameras.main.shake(60, 0.004);
    sound.swing('punch');
    this.game.events.emit('grab', { taps: g.taps, need: g.need });
    if (g.taps < g.need) return;
    // Zafó: lo empuja y le pega
    const e = g.enemy;
    this.endGrab();
    this.invulnUntil = Math.max(this.invulnUntil, this.now() + 0.4);
    const esc = STRIKES[ACCIONES.escape];
    this.player.strike(esc, esc.contactTime);
    sound.escape();
    this.bump('escapes');
    this.announce('¡ZAFASTE!', 52);
    if (e.alive) {
      this.hitEnemy(e, { ...esc, damage: GRAB.throwDamage }, 0);
      if (e.alive) e.pushBack(220, 200);
    }
    this.emitHud();
  }

  // Festejo (jefe derrotado, oleada nueva): si no hay enemigos cerca, cuando termina el golpe (o el remate en
  // cámara lenta) Duki festeja completo y se queda en la pose final un momento. No se puede cortar: mientras dura
  // los toques y el poder no hacen nada, y no le pegan (festejoUntil).
  // Devuelve cuántos segundos dura todo (0 si no festeja), para que el cartel y los enemigos esperen.
  celebrate() {
    const F = ACCIONES.festejo, t = this.now();
    if (this.mode !== 'playing' || this.grab || !this.anims.exists('festejo')) return 0;
    if (this.enemies.some((e) => e.alive && e.dist() < F.clearDist)) return 0;
    const delay = Math.max(F.delay, this.finisherActive ? this.slowUntil - t + 0.2 : 0);
    const dur = this.anims.get('festejo').frames.length / ANIM_FPS;
    this.time.delayedCall(delay * 1000, () => {
      if (this.mode !== 'playing' || this.grab) return;
      if (this.enemies.some((e) => e.alive && e.dist() < F.clearDist)) return;
      if (this.pending) this.flushPending();
      this.player.celebrate();
      this.festejoUntil = this.now() + dur + F.hold;
      this.invulnUntil = Math.max(this.invulnUntil, this.festejoUntil + 0.3);
    });
    this.celebrateUntil = t + delay + dur + F.hold + WAVE.rest;   // ni el jefe ni las presentaciones entran antes del respiro
    return delay + dur + F.hold;
  }

  endGrab() {
    const e = this.grab.enemy;
    this.grab = null;
    this.game.events.emit('grab', null);
    e.releaseGrab();
  }

  // Desafíos de la partida
  initChallenges() {
    this.stats = {};
    this.challenges = !CHALLENGES.enabled ? [] : Phaser.Utils.Array.Shuffle([...CHALLENGES.list]).slice(0, CHALLENGES.perRun)
      .map((c) => ({ ...c, prog: 0, done: false }));
    this.challengesDone = 0;
    this.game.events.emit('challenges', this.challenges);
  }

  // Suma (o fija el máximo, si viene value) a una estadística y revisa los desafíos
  bump(stat, value) {
    if (this.mode !== 'playing') return;
    this.stats[stat] = value === undefined ? (this.stats[stat] || 0) + 1 : Math.max(this.stats[stat] || 0, value);
    let changed = false;
    for (const c of this.challenges) {
      if (c.done || c.stat !== stat) continue;
      c.prog = this.stats[stat];
      changed = true;
      if (c.prog >= c.goal) {
        c.done = true;
        this.challengesDone++;
        this.score += CHALLENGES.bonus;
        const total = Number(localStorage.getItem(CHALLENGES.totalKey) || 0) + 1;
        localStorage.setItem(CHALLENGES.totalKey, String(total));
        sound.challenge();
        this.game.events.emit('challengeDone', c.text);
      }
    }
    if (changed) this.game.events.emit('challenges', this.challenges);
  }

  mult() { return Math.min(SCORE.maxMult, 1 + Math.floor(this.combo / SCORE.comboStep)); }

  // Lo llama el enemigo cuando su golpe llega al final sin ser interrumpido
  // Golpe recibido. 'donde': 'cara' o 'cuerpo' elige la animación de Duki (al azar si no se dice; sin animación
  // cuando el que pegó fue Duki, al fan). 'side': de qué lado vino (Duki mira para ahí y se va para atrás)
  enemyStrikes(enemy, donde, side = enemy?.side) {
    if (this.mode !== 'playing') return;
    const t = this.now();
    if (t < this.invulnUntil) return;
    this.lives--;
    this.curStreak = 0;
    this.invulnUntil = t + PLAYER.invulnAfterHit;
    this.combo = 0;
    this.chainLast = -99;
    const anim = side ? ACCIONES.hurt[donde ?? (Math.random() < 0.5 ? 'cara' : 'cuerpo')] : null;
    if (this.pending) this.flushPending();
    this.player.hurt(PLAYER.invulnAfterHit, anim, side);   // parpadea mientras es invulnerable
    this.cameras.main.shake(CAMERA.hurtShakeTime * 1000, CAMERA.hurtShake);
    sound.hurt();
    this.camHurt = CAMERA.hurtZoom;
    this.game.events.emit('hurt');
    // Espacio para respirar: empuja a los que están encima
    for (const e of this.enemies) if (e !== enemy && e.alive && e.dist() < 320) e.pushBack(DIFFICULTY.hurtPushBack, 200);
    this.emitHud();
    if (this.lives <= 0) this.gameOver();
  }

  gameOver() {
    this.overAt = this.now();
    if (this.rage) this.endRage(this.overAt);
    this.newBest = this.score > this.best;
    if (this.newBest) {
      this.best = this.score;
      localStorage.setItem(SCORE.bestKey, String(this.best));
    }
    sound.gameOver();
    this.setMode('over');
  }

  // --- Furia ---

  // Se activa sola cuando te acosan: muchos enemigos en pantalla o varios cerca de los dos lados
  updateRage(t) {
    if (this.rage) {
      if (t >= this.rageUntil) this.endRage(t);
      else if (t >= this.nextGhostAt) { this.player.ghost(); this.nextGhostAt = t + RAGE.ghostEvery; }
      return;
    }
    if (this.mode !== 'playing' || this.finisherActive || t < this.rageReadyAt) return;
    const alive = this.enemies.filter((e) => e.alive);
    const close = (side) => alive.filter((e) => e.side === side && e.dist() < RAGE.closeDist).length;
    const l = close(-1), r = close(1);
    if (l >= 1 && r >= 1 && l + r >= RAGE.closeTotal) {
      this.surroundedSince ??= t;
      if (t - this.surroundedSince >= RAGE.surroundTime) this.startRage(t);
    } else this.surroundedSince = null;
  }

  startRage(t) {
    this.rage = true;
    this.bump('rages');
    this.surroundedSince = null;
    this.rageStart = t;
    this.rageUntil = t + RAGE.duration;
    this.nextGhostAt = t;
    sound.rage(true);
    this.game.events.emit('rage', true);
  }

  endRage(t) {
    this.rage = false;
    this.rageReadyAt = t + RAGE.cooldown;
    sound.rage(false);
    this.game.events.emit('rage', false);
  }

  isHeld(side) {
    if (this.keysHeld[side]) return true;
    for (const s of this.held.values()) if (s === side) return true;
    return false;
  }

  // Poder: mantener apretados los dos lados a la vez POWER.holdTime segundos
  updatePowerHold(t) {
    if (this.mode !== 'playing' || !this.isHeld(-1) || !this.isHeld(1)) { this.bothSince = null; return; }
    if (this.bothSince === null) this.bothSince = t;
    else if (this.bothSince !== Infinity && t - this.bothSince >= POWER.holdTime) {
      this.bothSince = Infinity;   // una sola vez por apretada
      this.tryPower();
    }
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

  // Al azar entre los desbloqueados; los especiales solo si ya se presentaron y no hay otro igual vivo
  pickType() {
    const alive = new Set(this.enemies.filter((e) => e.alive).map((e) => e.typeKey));
    const pool = Object.entries(ENEMY_TYPES).filter(([key, t]) => this.kills >= t.unlockKills
      && (!t.intro || (this.introduced.has(key) && !alive.has(key))));
    const total = pool.reduce((s, [, t]) => s + t.weight, 0);
    let r = Math.random() * total;
    for (const [key, t] of pool) { r -= t.weight; if (r <= 0) return key; }
    return pool[0][0];
  }

  boss() { return this.enemies.find((e) => e.alive && e.type.boss); }

  // pair: si es agarrador, si entra en pinza (sin decir: a veces, GRAB.pairChance)
  spawn(side, key = this.pickType(), pair) {
    const count = this.enemies.filter((e) => e.alive && e.side === side).length;
    if (count >= (this.boss() ? BOSS.maxPerSide : DIFFICULTY.maxAlivePerSide)) return false;
    const e = new Enemy(this, side, key, ENEMY_TYPES[key], this.mods());
    this.enemies.push(e);
    if (e.type.grab && (pair ?? Math.random() < GRAB.pairChance)) this.pincer(e);
    return e;
  }

  // Agarrador en pinza: entra otro agarrador del lado contrario, ubicado para que lleguen casi a la vez.
  // El segundo llega un poco después: mientras peleás con uno, el otro te agarra.
  pincer(g) {
    const c = this.spawn(-g.side, GRAB.pincerType, false);
    if (!c) return;
    g.partner = c;
    const travel = (g.dist() - ENEMY.contactDist) * c.speed / g.speed + c.speed * GRAB.pincerDelay;
    c.root.x = PLAYER_X + c.side * (ENEMY.contactDist + travel);
  }

  spawnBoss() {
    this.bossPending = false;
    this.bossMinions = false;
    const e = this.spawn(Math.random() < 0.5 ? -1 : 1, 'boss') || this.spawn(1, 'boss') || this.spawn(-1, 'boss');
    if (!e) { this.bossPending = true; return; }
    e.maxHp = e.hp = ENEMY_TYPES.boss.hp[0] + this.bossCount * BOSS.hpPerBoss;
    e.drawPips();
    sound.boss(false);
    this.game.events.emit('boss', { hp: e.hp, max: e.maxHp, intro: true });
  }

  screenClear() {
    return !this.enemies.some((e) => e.alive) && !this.props.some((p) => p.kind === 'bottle');
  }

  updateSpawner(dt) {
    const rnd = () => (Math.random() < 0.5 ? -1 : 1);
    if (this.props.some((p) => p.busy)) return;
    // Mientras Duki festeja (y el cartel de la oleada) no entra nadie, ni el jefe ni las presentaciones
    if (this.now() < this.celebrateUntil) return;
    // Presentación: mientras el tipo nuevo esté vivo no aparece nadie más
    if (this.presenting) {
      if (this.presenting.some((e) => e.alive)) return;
      this.presenting = null;
      this.spawnTimer = Math.min(this.spawnTimer, 1);
    }
    // Jefe: espera la pantalla vacía, entra solo y recién después se suman enemigos
    const boss = this.boss();
    if (this.bossPending && !boss) { if (this.screenClear()) this.spawnBoss(); return; }
    if (boss) {
      const ratio = boss.hp / boss.maxHp;
      if (ratio > BOSS.minionsBelow) return;
      if (!this.bossMinions) { this.bossMinions = true; this.spawnTimer = 0.6; }
      this.spawnTimer -= dt;
      if (this.spawnTimer > 0) return;
      this.spawn(rnd());
      this.spawnTimer = this.spawnInterval() * BOSS.spawnSlow * (0.4 + ratio);
      return;
    }
    // Tipo especial nuevo: espera la pantalla vacía y entra solo
    const fresh = Object.entries(ENEMY_TYPES).find(([k, t]) => t.intro && !this.introduced.has(k) && this.kills >= t.unlockKills);
    if (fresh) {
      if (!this.screenClear()) return;
      this.introduced.add(fresh[0]);
      const e = this.spawn(rnd(), fresh[0], true);
      this.presenting = e ? [e, e.partner].filter(Boolean) : null;
      return;
    }
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    const side = rnd();
    if (!this.spawn(side)) this.spawn(-side);
    if (this.kills >= DIFFICULTY.doubleSpawnFromKills && Math.random() < DIFFICULTY.doubleSpawnChance) this.spawn(-side);
    // De vez en cuando, un fan que cruza a sacarse una foto
    if (this.kills >= BYSTANDER.fromKills && this.now() >= this.fanReadyAt && Math.random() < BYSTANDER.chance) this.spawnFan(rnd(), false);
    this.spawnTimer = this.spawnInterval() * Phaser.Math.FloatBetween(0.8, 1.2);
  }

  // --- Loop ---

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    const t = this.now();

    if (this.pending && t >= this.pending.at) this.resolveHit();
    if (this.powerAt !== null && t >= this.powerAt) this.powerBlast();
    if (this.mode === 'intro' && t - this.introStart >= CAMERA.introTime) this.setMode('playing');

    this.updatePowerHold(t);
    this.updateRage(t);
    // No zafaste a tiempo: te pega
    if (this.grab && t >= this.grab.until) {
      const e = this.grab.enemy;
      this.endGrab();
      this.enemyStrikes(e, 'cuerpo');
    }

    // Durante un remate el resto del mundo va en cámara lenta (y en furia, un poco más lento)
    const slow = t < this.slowUntil;
    const worldDt = (slow ? dt * COMBO.slowmo : dt) * (this.rage ? RAGE.worldMul : 1);

    if (this.mode === 'playing') this.updateSpawner(worldDt);

    // Fila por lado: el más cercano pega, los demás esperan detrás
    const frozen = t < this.freezeUntil || this.mode === 'over';
    for (const side of [-1, 1]) {
      const row = this.enemies.filter((e) => e.alive && e.side === side).sort((a, b) => a.dist() - b.dist());
      // Mientras te agarran, los demás no pegan
      row.forEach((e, i) => e.update(worldDt, ENEMY.contactDist + i * ENEMY.spacing, i === 0 && !this.grab, frozen));
    }
    if (!frozen) for (const p of this.props) p.update(worldDt);
    this.props = this.props.filter((p) => p.alive);

    this.player.update(dt);
    if (this.finisherActive && !slow && !this.pending && this.powerAt === null) this.finisherActive = false;

    this.updateCamera(dt, t, slow);
  }

  updateCamera(dt, t, slow) {
    const cam = this.cameras.main;
    if (t - this.lastInputAt > CAMERA.idleReturn) this.camSide = 0;
    const lerp = 1 - Math.pow(1 - CAMERA.shiftLerp, dt * 60);
    const slowCam = slow || this.finisherActive;
    const shiftTarget = slowCam ? this.slowSide * CAMERA.slowShift : this.camSide * CAMERA.shift;
    this.camX += (shiftTarget - this.camX) * (slowCam ? 1 - Math.pow(1 - 0.15, dt * 60) : lerp);

    this.camPunch = Math.max(0, this.camPunch - CAMERA.punchDecay * dt);
    this.camHurt = Math.max(0, this.camHurt - CAMERA.hurtDecay * dt);
    const comboZoom = Math.min(CAMERA.comboZoomMax, this.combo * CAMERA.comboZoomPer);
    const target = CAMERA.baseZoom + comboZoom
      + (this.mode === 'over' ? CAMERA.gameOverZoom : 0)
      + (slowCam ? this.slowZoom : 0)
      + (this.rage ? RAGE.zoom : 0);
    if (this.powerCam) {
      this.baseZoom = this.powerZoom(t);
    } else if (this.mode === 'ready') {
      this.baseZoom = CAMERA.introZoom;
    } else if (this.mode === 'intro') {
      // Arranque: de muy cerca a la distancia de juego
      const p = Phaser.Math.Clamp((t - this.introStart) / CAMERA.introTime, 0, 1);
      this.baseZoom = Phaser.Math.Linear(CAMERA.introZoom, CAMERA.baseZoom, Phaser.Math.Easing.Cubic.InOut(p));
    } else {
      const k = slowCam ? CAMERA.slowLerp : 0.97;   // al rematar el zoom entra más rápido
      this.baseZoom += (target - this.baseZoom) * (1 - Math.pow(k, dt * 60));
    }
    const zoom = this.baseZoom + this.camPunch + this.camHurt;

    cam.setZoom(zoom);
    // Inclinación dramática durante la cámara lenta
    const tiltTarget = slowCam || (this.powerCam && t < this.powerCam.contactAt) ? this.slowTilt : 0;
    this.camTilt = (this.camTilt || 0) + (tiltTarget - (this.camTilt || 0)) * (1 - Math.pow(slowCam ? 0.9 : 0.85, dt * 60));
    // Flotación: vaivén suave, como de cámara en mano (ondas lentas de distinta frecuencia, con el reloj real)
    const fl = CAMERA.float, ft = this.time.now / 1000 * fl.speed;
    const wave = (a, b, c) => (Math.sin(ft * a + c) + 0.6 * Math.sin(ft * b + c * 2.3)) / 1.6;
    cam.rotation = this.camTilt + Phaser.Math.DegToRad(fl.tilt * wave(0.31, 0.73, 2.1));
    cam.scrollX = this.camX + fl.x * wave(0.43, 1.07, 0);
    // Mantiene fija la altura del pecho al hacer zoom, así los pies no se van de cuadro. En cámara lenta
    // (más zoom y franjas de cine) centra a Duki en la pantalla para que entre entero entre las franjas.
    this.slowBlend = (this.slowBlend || 0) + ((slowCam ? 1 : 0) - (this.slowBlend || 0)) * (1 - Math.pow(0.85, dt * 60));
    const normalY = (CAMERA.focusY - H / 2) * (1 - 1 / zoom);
    cam.scrollY = Phaser.Math.Linear(normalY, (this.slowFocus ?? CAMERA.slowFocusY) - H / 2, this.slowBlend)
      + fl.y * wave(0.37, 0.91, 1.4);
  }

  // --- Efectos ---

  sparks(x, y, color, count) {
    const k = FX.scale;   // mismo tamaño general que los efectos de la hoja
    const ring = this.add.circle(x, y, 20 * k).setStrokeStyle(2.5 * k, color, 0.9).setDepth(12);   // aro fino
    this.tweens.add({ targets: ring, scale: 3, alpha: 0, duration: 220, onComplete: () => ring.destroy() });
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, d = Phaser.Math.Between(60, 150) * k;
      const s = this.add.rectangle(x, y, Phaser.Math.Between(10, 22) * k, 5 * k, color).setDepth(12).setRotation(a);
      this.tweens.add({
        targets: s, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, alpha: 0, scaleX: 0.2,
        duration: Phaser.Math.Between(200, 320), ease: 'Cubic.out', onComplete: () => s.destroy(),
      });
    }
  }

  // Cartel que sale al pegar (¡REMATE!, puntos...): los textos en blanco y los números en amarillo (POPUP en config.js;
  // el color que se pasa ya no se usa). Aparece con un saltito, sube despacio, se queda legible y recién al final se va
  // Cartel de la jugada (¡REMATE!, ¡PODER!...): lo muestra UIScene arriba al centro, fuera del zoom de la cámara
  announce(text, size) { this.game.events.emit('announce', text, size); }

  popup(x, y, text, color, size) {
    // en cámara lenta solo queda el cartel de la jugada (FINISH!...): los demás no salen
    if (this.now() < this.slowUntil || this.powerCam) return;
    const num = /^[+\-]?\d/.test(text);
    // si quedaría arriba de lo que muestra la cámara (zoom de la cámara lenta), se baja hasta que entre
    const view = this.cameras.main.worldView;
    if (view.height > 0) y = Math.max(y, view.y + size * 0.9);
    const tx = this.add.text(x, y, text, textStyle(size, num ? POPUP.number : POPUP.text)).setOrigin(0.5).setDepth(15).setScale(0.6);
    this.tweens.add({ targets: tx, scale: 1, duration: 160, ease: 'Back.out' });
    this.tweens.add({ targets: tx, y: y - POPUP.rise, duration: POPUP.time * 1000, ease: 'Sine.out' });
    this.tweens.add({ targets: tx, alpha: 0, delay: (POPUP.time - POPUP.fade) * 1000, duration: POPUP.fade * 1000, onComplete: () => tx.destroy() });
  }

  hud() {
    return {
      lives: this.lives, maxLives: PLAYER.lives, score: this.score, best: this.best,
      combo: this.combo, mult: this.mult(), power: this.power, kills: this.kills, maxCombo: this.maxCombo,
      newBest: this.newBest, mode: this.mode,
      challengesDone: this.challengesDone, challengesTotal: CHALLENGES.perRun,
    };
  }

  emitHud() { this.game.events.emit('hud', this.hud()); }
}
