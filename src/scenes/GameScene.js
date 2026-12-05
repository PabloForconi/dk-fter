import Phaser from 'phaser';
import {
  W, H, FLOOR_Y, PLAYER_X, setPlayerX, TRAVEL, SPAWN, PLAYER, ANIM_FPS, COMBO, STRIKES, CHAINS, FINISHERS, ACCIONES, FX, ENEMY, ENEMY_TYPES, DIFFICULTY, SCORE, CAMERA, POWER, HEAVY, RAGE,
  SPAM, PERFECT, FIGHT_TEXT, GRAB, BOTTLE, BYSTANDER, SELFIE, BOSS, WAVE, CHALLENGES, POPUP, FAN_SPRITES, OPENING,
} from '../config.js';
import { sound } from '../systems/Audio.js';
import { textStyle } from '../systems/Text.js';
import { createBackground } from '../systems/Background.js';
import { createCritters } from '../entities/Critters.js';
import Player from '../entities/Player.js';
import Enemy from '../entities/Enemy.js';
import { Bystander, Bottle } from '../entities/Props.js';
import Debris from '../entities/Debris.js';

// Color de un efecto: uno solo o una lista (cada pieza elige uno al azar)
const pickTint = (t) => (Array.isArray(t) ? Phaser.Utils.Array.GetRandom(t) : t);

// Modos: 'ready' (pantalla de inicio) · 'intro' (la cámara se aleja) · 'playing' · 'over'
export default class GameScene extends Phaser.Scene {
  constructor() { super('game'); }

  create() {
    createBackground(this);
    // el fondo va todo en una capa: el modo diablo le pone un filtro de color (rageTintTo)
    this.bgLayer = this.add.layer(this.children.list.filter((o) => o.depth < 4.5)).setDepth(0);
    this.critters = createCritters(this);   // la rata de la pared y el murciélago de los faroles (dentro de bgLayer)
    this.player = new Player(this);
    this.enemies = [];
    this.props = [];          // botellas, fans y corazones
    this.particleTweens = []; // tweens de partículas (van lentas en cámara lenta: particleTween)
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

    // Carteles grandes (FIGHT!, WAVE, MODO DIABLO, FINISH!...): van en el juego para que queden detrás de los
    // personajes (textBack) o delante (textFront), en coordenadas de pantalla: cada cuadro las capas deshacen el zoom y
    // la inclinación de la cámara (fitTextLayers), así no crecen ni se cortan. Los maneja UIScene.
    this.textBack = this.add.container(0, 0).setScrollFactor(0).setDepth(8.4);
    this.textFront = this.add.container(0, 0).setScrollFactor(0).setDepth(13);

    // pausa automática al cambiar de app o perder el foco
    const pause = () => this.pauseGame();
    this.game.events.on('hidden', pause);
    window.addEventListener('blur', pause);
    this.events.once('destroy', () => { this.game.events.off('hidden', pause); window.removeEventListener('blur', pause); });

    this.scene.launch('ui');
  }

  // La cámara dibuja: pantalla = T(centro) · R(rotación) · zoom · T(-centro) · mundo (las capas no se corren con el
  // scroll). Las capas aplican la inversa: lo que tienen adentro queda en px de pantalla.
  fitTextLayers() {
    const cam = this.cameras.main, z = cam.zoom, r = -cam.rotation, c = Math.cos(r), s = Math.sin(r);
    const ox = cam.width * cam.originX, oy = cam.height * cam.originY;
    for (const layer of [this.textBack, this.textFront, this.rageBands]) {
      if (!layer) continue;
      layer.setPosition(ox - (c * ox - s * oy) / z, oy - (s * ox + c * oy) / z).setRotation(r).setScale(1 / z);
    }
  }

  // (sin el tiempo que estuvo en pausa: el reloj de la escena salta al volver)
  now() { return this.time.now / 1000 - (this.pausedTime || 0); }

  // Pausa automática: si cambiás de app, se apaga la pantalla o la ventana pierde el foco en plena partida. Sigue
  // tocando la pantalla (UIScene)
  pauseGame() {
    if (this.mode !== 'playing' || this.paused) return;
    this.paused = true;
    this.pauseStart = this.game.loop.time;
    this.held?.clear?.(); this.keysHeld = {};
    this.scene.pause();
    sound.ctx?.suspend?.();
    this.game.events.emit('paused', true);
  }

  resumeGame() {
    if (!this.paused) return;
    this.paused = false;
    this.pausedTime = (this.pausedTime || 0) + (this.game.loop.time - this.pauseStart) / 1000;
    this.scene.resume();
    sound.ctx?.resume?.();
    this.game.events.emit('paused', false);
  }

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

  // Efectos sueltos (chispas, partículas, vidrios, destellos, carteles de puntos, corazón): se anotan para poder
  // sacarlos al empezar otra partida (al morir quedan congelados en el aire; al reintentar terminaban de caer)
  fxObj(o) {
    this.fxObjects ??= new Set();
    this.fxObjects.add(o);
    o.once('destroy', () => this.fxObjects.delete(o));
    return o;
  }

  // algo que se le cae a un enemigo al salir volando (Enemy.dropItem)
  addDebris(...a) { (this.debris ??= []).push(new Debris(this, ...a)); }

  clearFx() {
    for (const tw of this.particleTweens ?? []) tw.stop();
    this.particleTweens = [];
    for (const o of [...(this.fxObjects ?? [])]) { this.tweens.killTweensOf(o); o.destroy(); }
  }

  resetRun() {
    if (this.tweenBase !== undefined) this.tweens.timeScale = this.tweenBase;   // el frenado del game over
    this.tweenBase = undefined;
    this.clearFx();
    for (const e of this.enemies) e.destroy();
    this.enemies = [];
    for (const p of this.props) p.remove();
    this.props = [];
    this.debris = [];   // (sus imágenes las saca clearFx)
    this.stumbleUntil = 0;
    this.whiffTimes = [];
    this.grab = null;
    this.game.events.emit('grab', null);
    this.bossPending = false;
    this.bossAt = 0;
    this.bossDone = false;
    if (this.bossShade) { this.tweens.killTweensOf(this.bossShade); this.bossShade.setAlpha(0); }
    this.bossDimmed = false;
    this.bossCount = 0;
    this.game.events.emit('boss', null);
    this.wave = 1;
    this.waveSpawned = 0;     // enemigos que entraron en esta oleada (cada una trae WAVE.every; el jefe no cuenta)
    this.setWaveTint(null);
    this.spawnCounts = {};   // cuántos de cada tipo aparecieron en la partida (Enemy: los primeros vienen caminando)
    this.lookTurn = {};      // a qué dibujo le toca a cada tipo (se alternan)
    this.walkersFirst = {};
    this.approachBags = {};  // formas de acercarse que quedan en la bolsa de cada tipo
    this.selfieReadyAt = 0;
    this.lastLifeFanAt = null;   // con 1 vida: cuándo entra el fan de la selfie seguro (updateLastLifeFan)
    this.celebrateUntil = 0;
    this.festejoUntil = 0;
    this.festPose = false;   // pose final del festejo congelada hasta que golpea el cartel WAVE N    // mientras Duki festeja no se puede cortar (ni tocar ni poder) y no le pegan
    this.escapeUntil = 0;     // rodillazo al zafar del agarre: mientras dura los toques no hacen nada
    this.commitUntil = 0;     // movimiento largo en curso: el toque se guarda (bufferedSide) y sale al terminar
    this.bufferedSide = null;
    this.festCam = null;     // zoom a Duki mientras festeja
    this.fanSafeUntil = { [-1]: -99, [1]: -99 }; // hasta cuándo un toque de cada lado no le pega al fan (fanGrace)
    this.curStreak = 0;
    this.introduced = new Set();   // tipos especiales que ya se presentaron en esta partida
    this.swarmed = new Set();      // oleadas en las que ya entró el amontonamiento (WAVE.swarm)
    this.presenting = null;        // los que están entrando solos (lista)
    this.fanReadyAt = 0;
    this.initChallenges();
    this.lives = PLAYER.lives;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboAt = 0;         // último golpe que sumó al combo (se vence a los SCORE.comboTimeout s)
    this.kills = 0;
    this.chainLast = -99;
    this.chainIdx = -1;
    this.power = 0;           // barra de poder, 0..1
    this.powerAt = null;      // momento del impacto del poder
    this.invulnUntil = 0;
    this.freezeUntil = 0;
    this.spawnTimer = 0.8;
    this.burstLeft = 0; this.nextBurst = null; this.burstReady = true;   // tandas (updateSpawner)
    this.opening = OPENING.enabled ? { step: 0, wait: OPENING.firstDelay } : null;   // los tres primeros zombies (updateOpening)
    this.alt = { punch: -1, kick: -1 };  // alternancia de variantes por tipo
    this.firstAlt = { punch: -1, kick: -1 };   // con qué variante arrancó cada tipo en la última cadena
    this.chainTypes = new Set();
    this.oneTwo = null;   // uno-dos partido esperando el segundo toque
    this.pending = null;      // golpe en vuelo: { target, strike, at, stepped }
    this.bottleHit = null;    // jab en vuelo hacia una botella: { bottle, at }
    this.slowUntil = 0;       // cámara lenta de remate (dura toda la animación del remate)
    this.lastSlowAt = -99;    // última cámara lenta (remate o poder)
    this.powerCam = null;
    this.finisherActive = false;
    this.rage = false;
    this.rageSpecial = false;      // la furia del amontonamiento (dura hasta el último de la oleada)
    if (this.rageBands) {
      this.tweens.killTweensOf([this.rageTint, this.rageBands, this.rageFx].filter(Boolean));
      this.rageBands.setAlpha(0);
      this.rageTint?.setAlpha(0);
      if (this.rageFx) { this.bgLayer.postFX.remove(this.rageFx); this.rageFx = null; }
    }
    this.rageUntil = 0;
    this.rageStart = 0;
    this.rageReadyAt = 0;
    this.nextGhostAt = 0;
    sound.rage(false);
    this.game.events.emit('rage', false);
    setPlayerX(W / 2);
    this.camTrack = 0;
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
      if (t >= this.overAt + PLAYER.deathSlow + 0.8) { this.resetRun(); this.startIntro(); }
      return;
    }
    if (this.mode !== 'playing' || side === 0) return;

    if (this.finisherActive) return;
    // Festejando no se corta, ni el rodillazo de zafar del agarre
    if (t < this.festejoUntil || t < this.escapeUntil) return;
    // Movimiento largo en curso (commit): no se corta. Con COMBO.commitBuffer el toque queda guardado y sale cuando
    // termina (update); sin él (pedido del usuario: el golpe automático sobraba) no hace nada
    if (t < this.commitUntil && !this.grab) { if (COMBO.commitBuffer) this.bufferedSide = side; return; }
    // Trastabillando (por errar seguido) no se puede pegar
    if (t < this.stumbleUntil) return;
    // Agarrado: para zafar hay que alternar los lados (izq, der, izq...): un toque del mismo lado que el anterior no suma
    if (this.grab) { this.grabTap(side); return; }

    // El que se cubre y quedó en guardia contraataca si le das la espalda (pegás para el otro lado)
    for (const e of this.enemies) if (e.alive && e.side === -side && e.state === 'block') e.counter();

    // Si el golpe anterior todavía no llegó al contacto, se resuelve ya
    this.flushPending();

    this.lastInputAt = t;
    this.camSide = side;
    // Tocar el otro lado sin nada cerca de ese lado: Duki solo se da vuelta, en guardia, sin tirar la piña
    // (en el modo diablo, si de ese lado hay alguien a quien ir a buscar, va)
    if (side !== this.player.dir
      && !this.enemies.some((e) => e.alive && e.side === side && e.dist() < ACCIONES.turnClearDist)
      && !(this.rage && RAGE.dash?.enabled && this.findTarget(side))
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
      // se devuelve siempre de jab, en su cuadro de contacto y en la punta del puño: el jab tarda lo que le falta a la
      // botella para llegar a la punta (si ya la pasó, lo mínimo, y la botella espera ahí)
      const st = STRIKES.jab, tipDist = st.reach;
      const windup = Phaser.Math.Clamp((bottle.dist() - tipDist) / bottle.speedNow(), ...BOTTLE.deflectWindup) / rageMul;
      bottle.claim(tipDist);
      this.player.strike(st, windup);
      sound.swing(st.type);
      this.bottleHit = { bottle, at: t + windup };
      return;
    }

    const target = this.findTarget(side);
    // Saltarín en el aire de ese lado que ya no se puede interceptar (subiendo pasado el punto de encuentro, o pasando
    // por arriba): no se tira la piña al aire (pasaba a la altura del puño y parecía que le pegabas). Cuenta como errado
    if (!target && this.enemies.some((e) => e.alive && e.state === 'jump' && e.dist() < 520
      && (e.side === side || Math.abs(e.root.x - PLAYER_X) < 150))) {
      this.whiff(t, 0);
      this.emitHud();
      return;
    }
    if (!target) {
      // Sin enemigo al alcance: si hay un fan, le pega (mal). Pero no si hay un zombie cerca de ese lado (el jugador no
      // puede saber si está al alcance y el fan suele estar encimado) ni justo después de pegarle a alguien de ese lado
      // (una patada lo saca del alcance y el toque siguiente le pegaba al fan): en esos casos sale al aire
      let prop = this.findProp(side);
      // (en el modo diablo nunca: el golpe sale al aire)
      if (prop && (this.rage || t < this.fanSafeUntil[side]
        || this.enemies.some((e) => e.alive && e.side === side && e.dist() < BYSTANDER.safeDist))) prop = null;
      const s = prop && prop.dist() > COMBO.punchFront ? STRIKES.kick1 : STRIKES.jab;
      if (!prop && this.advance(side, TRAVEL.whiff) > 0.5) this.player.stepTo(PLAYER_X, TRAVEL.moveTime * 1000);
      this.player.strike(s, s.contactTime / rageMul);
      sound.swing(s.type);
      if (prop?.kind === 'bystander') this.hitBystander(prop);
      else this.whiff(t, side);
      this.emitHud();
      return;
    }
    this.fanGrace(side, BYSTANDER.hitGrace);
    // Perfecto: le pegás justo cuando arranca su golpe
    const perfect = target.state === 'attack' && target.timer <= PERFECT.window;

    // Modo diablo (RAGE.dash): si el enemigo está más lejos que el alcance de siempre, Duki se desliza hasta él (lo
    // necesario para conectar) y le pega; llega a distancia de piña o de patada, una y una. Mientras va no le pegan.
    // Se corre su lugar en el mundo (PLAYER_X, sin el tope de TRAVEL) ya, así todo lo de abajo calcula desde donde llega
    let dash = 0;
    const D = RAGE.dash;
    if (this.rage && D?.enabled && !target.type.jumps && target.state !== 'jump' && target.dist() > PLAYER.attackRange) {
      this.rageDashKick = !this.rageDashKick;
      dash = Math.max(0, target.front() - (this.rageDashKick ? D.kickAt : D.punchAt));
      if (dash > 1) setPlayerX(PLAYER_X + side * dash);
      else dash = 0;
    }
    // La distancia elige el tipo; cada tipo alterna sus variantes; el timing arma la cadena
    const type = target.front() < COMBO.punchFront ? 'punch' : 'kick';
    this.chainIdx = t - this.chainLast < COMBO.chainWindow ? this.chainIdx + 1 : 0;
    this.chainLast = t;
    // El primero de cada tipo en una cadena nueva también alterna entre cadenas (si no, con zombies de dos golpes
    // salía siempre jab y directo, o siempre la misma patada: cada cadena arrancaba igual)
    if (this.chainIdx === 0) { this.chainTypes = new Set(); this.heavyDue = false; }
    // (si sale el dos del uno-dos, la rueda no avanza: el dos es la segunda mitad del uno, no una variante nueva)
    const altBefore = { alt: this.alt[type], first: this.firstAlt[type], had: this.chainTypes.has(type) };
    const nVar = CHAINS[type].length;
    if (!this.chainTypes.has(type)) { this.chainTypes.add(type); this.alt[type] = this.firstAlt[type] = (this.firstAlt[type] + 1) % nVar; }
    else this.alt[type] = (this.alt[type] + 1) % nVar;
    let strike = STRIKES[CHAINS[type][this.alt[type]]];
    // Acciones especiales según la situación (ACCIONES en config.js)
    // ¿llega? (alcance + paso + lo que se puede acercar el enemigo); algunos golpes traen un paso más largo
    const reaches = (s) => s.reach - COMBO.overlap + (s.step ?? COMBO.maxStep) + COMBO.enemySlack >= target.front();
    if (target.type.jumps) strike = STRIKES[ACCIONES.antiJump];
    else if (type === 'kick' && target.front() < COMBO.punchFront + ACCIONES.longPunch) strike = STRIKES.uno_dos;
    // el que termina de romper la guardia es la piña baja (también si la rompería el segundo impacto del uno-dos)
    // (la piña baja es un solo golpe: sale solo si ella misma termina de romperla; antes contaba los dos del uno-dos y
    // salía sin alcanzar, la bloqueaba y se quedaba cubierto en vez de doblarse)
    const gb = STRIKES[ACCIONES.guardBreak];
    if (target.guarding && target.blocks + (gb.hits ?? 1) >= target.guardHits && reaches(gb)) strike = gb;
    // Uno-dos partido (un toque, un golpe): si quedó esperando el segundo toque hacia este mismo enemigo, sale el
    // directo desde el cuadro donde quedó (si no llega, lo que tocaba)
    const ot = this.oneTwo;
    this.oneTwo = null;
    if (ot && ot.target === target && t < ot.until && strike !== gb) {
      const u = STRIKES.uno_dos;
      const second = { ...u, second: true, split: false, hits: 1, holdFrame: null, startFrame: ot.frame,
        contactFrame: u.contactFrame2, reach: u.reach2 ?? u.reach, knockback: u.knockback2 ?? u.knockback };
      if (reaches(second)) {
        strike = second;
        this.alt[type] = altBefore.alt;
        this.firstAlt[type] = altBefore.first;
        if (!altBefore.had) this.chainTypes.delete(type);
      }
    }

    // Pesado o remate: uno al azar entre los que llegan (los nuevos tienen alcances distintos).
    // De piña depende de la altura: contra los más altos el uppercut, contra los de su estatura el puño giratorio
    // (el remate es siempre ese; el pesado elige entre ese y el volado).
    const pick = (kill) => {
      let keys = FINISHERS[type];
      if (type === 'punch') {
        const P = ACCIONES.punchByHeight, tall = target.type.scale >= P.tallScale;
        const mine = tall ? P.tall : P.normal, other = tall ? P.normal : P.tall;
        // remate: los de su altura; pesado: todos menos los que son solo de la otra altura
        keys = kill ? mine : keys.filter((k) => mine.includes(k) || !other.includes(k));
      }
      const all = keys.map((k) => STRIKES[k]);
      const ok = all.filter(reaches);
      return ok.length ? Phaser.Utils.Array.GetRandom(ok) : all.reduce((a, b) => (b.reach > a.reach ? b : a));
    };
    // remate o pesado a velocidad normal: llega rápido al contacto, pero sin acelerar más de HEAVY.maxSpeed el video
    const fast = (s, extra) => ({
      ...s, contactTime: Math.max(HEAVY.contactTime[type], (s.contactFrame ?? 0) / (ANIM_FPS * (s.maxSpeed ?? HEAVY.maxSpeed))),
      recoverSpeed: s.heavyRecover ?? HEAVY.recoverSpeed, ...extra,
    });
    // Contra la guardia el golpe común no hace daño (los pesados y remates sí)
    const willKill = !target.guarding && target.hp - strike.damage <= 0;
    // Saltarín en el aire, o que todavía no saltó: Duki salta a interceptarlo con la patada voladora (nunca pesado ni remate)
    const air = target.state === 'jump' || (target.type.jumps && target.jumpsLeft > 0);
    if (air) strike = { ...STRIKES[ACCIONES.antiAir.key], ...ACCIONES.antiAir.strike };
    // el golpe que mata al último enemigo de la oleada es siempre un remate en cámara lenta (cierra la oleada)
    // (en las oleadas del jefe, el último es él)
    const lastOfWave = willKill && this.waveSpawned >= WAVE.every && !this.enemies.some((e) => e.alive && e !== target)
      && (target.type.boss || !this.bossWave() || this.bossDone);
    if (!air && willKill && (this.chainIdx + 1 >= COMBO.finisherFrom || lastOfWave)) {
      // Remate: en cámara lenta solo a veces; si no, el mismo golpe a velocidad normal
      const gap = t - this.lastSlowAt;
      const slow = lastOfWave || gap >= COMBO.slowMaxGap || (gap >= COMBO.slowMinGap && Math.random() < COMBO.slowChance);
      strike = slow ? { ...pick(true), slow: true } : fast(pick(true));
      this.heavyDue = false;
    } else if (!air && ((this.chainIdx + 1) % HEAVY.every === 0 || this.heavyDue)) {
      // Golpe pesado de la cadena: uppercut o giratoria sin cámara lenta, aunque no mate. Si le toca al dos del
      // uno-dos, sale el dos y el pesado queda para el toque siguiente (no cortar el uno-dos a la mitad)
      if (strike.second) this.heavyDue = true;
      else {
        this.heavyDue = false;
        strike = fast(pick(false), { finisher: false, heavy: true, damage: HEAVY.damage[type] });
        // el pesado no gasta el turno de la rueda: si no, con jab, directo, uno y dos el pesado caía siempre donde
        // tocaba el jab y no salía nunca más
        this.alt[type] = altBefore.alt;
        this.firstAlt[type] = altBefore.first;
        if (!altBefore.had) this.chainTypes.delete(type);
      }
    }

    let windup = strike.slow ? strike.contactFrame / (24 * strike.speed) : strike.contactTime;
    // Contra el saltarín la patada voladora llega justo cuando él pasa por delante (él no se congela)
    if (air) {
      const A = ACCIONES.antiAir, need = target.timeToDist(A.meetDist);
      windup = Phaser.Math.Clamp(need, Math.max(A.minWindup, strike.minWindup ?? 0), A.maxWindup);
      // si ya está saltando y llegaría antes que el pie, su salto se frena un poco (queda "colgado") para que pase
      // por meetDist justo cuando llega la patada
      if (target.state === 'jump' && need < windup) target.jumpScale = Math.max(0.15, need / windup);
      // todavía no saltó (está por saltar): el salto que viene se frena para que se crucen igual a meetDist
      else if (target.state !== 'jump' && need < windup) {
        const sp = target.speed * (target.dist() < ENEMY.rushDist ? ENEMY.rushMul : 1);
        const walk = Math.max(0, (target.dist() - ENEMY.jumpDist) / sp), jumpPart = need - walk;
        if (windup - walk > 0.01) target.nextJumpScale = Math.max(0.15, jumpPart / (windup - walk));
      }
    }
    // Furia: los golpes llegan antes y recupera más rápido (los remates en cámara lenta no cambian)
    if (this.rage && !strike.slow) {
      windup /= RAGE.speed;
      strike = { ...strike, recoverSpeed: strike.recoverSpeed * RAGE.speed };
    }
    // golpes que acelerados se ven mal (la patada voladora) tienen un tiempo mínimo hasta el contacto
    if (!strike.slow && strike.minWindup) windup = Math.max(windup, strike.minWindup);
    // el deslizamiento de la furia tiene que entrar antes del contacto (y mientras va, no le pegan)
    if (dash) {
      windup = Math.max(windup, dash / D.speed);
      this.invulnUntil = Math.max(this.invulnUntil, t + windup);
    }

    // Que el puño o el pie calce justo en el frente del enemigo:
    // primero Duki da un paso corto, y lo que falte (o sobre) lo absorbe el enemigo.
    // (al saltarín interceptado no: Duki salta en el lugar y él sigue su salto)
    // Avance (TRAVEL): Duki se corre hacia el lado del golpe y se queda ahí; nunca tanto que quede encimado al enemigo
    // (como mucho lo que le sobra al golpe más lo que se puede correr al enemigo para atrás)
    // (lo que no pudo avanzar porque el enemigo está pegado lo avanza después del contacto, siguiéndolo: follow)
    const want = air || strike.power || dash ? 0 : this.travelFor(strike);
    const adv = want ? this.advance(side, want, Math.max(0, target.front() - (strike.reach - COMBO.overlap) + COMBO.maxPushBack)) : 0;
    const gap = air ? 0 : target.front() - (strike.reach - COMBO.overlap);
    const step = Phaser.Math.Clamp(gap, 0, strike.step ?? COMBO.maxStep);
    const rest = air ? 0 : Phaser.Math.Clamp(gap - step, -COMBO.maxPushBack, COMBO.enemySlack);
    const moveTime = Math.min(windup, step / COMBO.stepSpeed) * 1000;
    // (con el deslizamiento de la furia el sprite todavía está donde estaba: recorre dash + paso)
    if (dash) this.player.stepTo(PLAYER_X + side * step, Math.min(windup, (dash + step) / D.speed) * 1000);
    else if (step > 1) this.player.stepTo(PLAYER_X + side * step, adv > 0.5 ? Math.max(moveTime, Math.min(windup, (step + adv) / COMBO.stepSpeed) * 1000) : moveTime);
    else if (adv > 0.5) this.player.stepTo(PLAYER_X, Math.max(TRAVEL.moveTime, windup) * 1000);
    if (Math.abs(rest) > 1) target.slideBy(rest, Math.max(40, windup * 1000 * 0.8));

    this.player.strike(strike, windup);
    sound.swing(strike.type);
    if (!air) target.locked = true;
    // el de guardia se cubre ya de un golpe común (llega cubierto al contacto, no se cubre después); del que le rompe
    // la guardia no (la piña baja entra por debajo: se veía cubrirse y recién después doblarse)
    if (!air && target.guarding && !(strike.finisher || strike.heavy || strike.power)
      && target.blocks + (strike.split ? 1 : strike.hits ?? 1) < target.guardHits) target.braceFor(windup);
    this.pending = { target, strike, at: t + windup, stepped: step > 1, perfect, follow: strike.slow ? 0 : want - adv };
    // movimiento largo a velocidad normal: no se corta hasta haber completado buena parte de la recuperación
    if (strike.commit && !strike.slow) {
      const after = Math.max(0, (strike.frameCount ?? 0) - (strike.contactFrame ?? 0)) / (ANIM_FPS * (strike.recoverSpeed || 1));
      this.commitUntil = t + windup + after * COMBO.commitTail;
    }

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
    const n = this.enemies.filter((e) => e.alive && e.dist() < W / 2 / (this.cameras.main.zoom / (this.viewZoom ?? 1))).length;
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

  // Zoom del poder: acercar mientras carga -> (despega el salto) alejar de más hasta el impacto -> sostener -> volver
  powerZoom(t) {
    const P = this.powerCam, C = CAMERA, E = Phaser.Math.Easing, L = Phaser.Math.Linear;
    const inZoom = C.baseZoom + C.powerZoomIn;
    const jump = Math.min(P.jumpAt, P.contactAt), out = Math.max(C.powerOutTime, P.contactAt - jump);
    if (t < jump) {
      // se acerca al ritmo de la carga: llega al máximo cuando termina (kickAt) y se queda en la pausa antes del salto
      const p = Phaser.Math.Clamp((t - P.start) / Math.max(0.05, Math.min(P.kickAt, jump) - P.start), 0, 1);
      return L(P.from, inZoom, E.Sine.InOut(p));
    }
    const k = t - jump;
    if (k < out) return L(inZoom, C.powerZoomOut, E.Cubic.Out(k / out));
    if (k < out + C.powerHold) return C.powerZoomOut;
    const p = (k - out - C.powerHold) / C.powerBackTime;
    if (p >= 1) { this.powerCam = null; return C.baseZoom; }
    return L(C.powerZoomOut, C.baseZoom, E.Cubic.InOut(p));
  }

  startIntro() {
    this.introStart = this.now();
    this.baseZoom = CAMERA.introZoom;
    this.setMode('intro');
    this.dust?.start(CAMERA.introTime);   // cada partida arranca con la neblina, el hueco sobre Duki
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
    this.dust?.hide();   // la neblina no tapa la carga
    const strike = { ...STRIKES[ACCIONES.power], speed: POWER.speed, slow: true };
    // la carga va a POWER.speed y desde que despega hasta el impacto, más lenta (POWER.kickSpeed)
    const jf = strike.jumpFrame ?? strike.contactFrame, ks = POWER.kickSpeed ?? strike.speed;
    const windup = jf / (24 * strike.speed) + (strike.contactFrame - jf) / (24 * ks);
    const total = windup + (strike.frameCount - strike.contactFrame) / (24 * strike.speed);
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
    // kickAt: cuando termina la carga (boom) y empieza la patada; jumpAt: cuando despega (la cámara se aleja)
    const fr = (n) => (n ?? 0) / (24 * strike.speed);
    this.powerCam = { start: t, contactAt: t + windup, kickAt: t + fr(strike.chargeFrames), jumpAt: t + fr(jf), kickSpeed: ks,
      shakeAt: t + fr(Math.min(POWER.shakeFrom ?? strike.chargeFrames, strike.chargeFrames)), from: this.baseZoom };
    this.game.events.emit('power');
    sound.slowmo(total);
    this.emitHud();
    return true;
  }

  powerBlast() {
    this.powerAt = null;
    if (this.player.sprite.anims.currentAnim?.key === STRIKES[ACCIONES.power].key) this.player.sprite.anims.timeScale = POWER.speed;   // cae a la velocidad de siempre
    const reach = (W / 2) / CAMERA.powerZoomOut + 80;   // todo lo que se ve con la cámara alejada
    const victims = this.enemies.filter((e) => e.alive && e.dist() <= reach);
    const blast = { ...STRIKES[ACCIONES.power], power: true };
    // al jefe no lo mata de una: le saca POWER.bossDamage de su vida máxima (si le queda menos, sí)
    victims.forEach((v, i) => this.hitEnemy(v, v.type.boss ? { ...blast, damage: Math.ceil(v.maxHp * POWER.bossDamage) } : blast, i));
    // (el anillo grande de la hoja de efectos que salía delante de Duki se sacó a pedido del usuario)
    for (const e of this.enemies) e.locked = false;
    for (const p of this.props) if (p.kind === 'bottle') p.shatter();
    this.power = 0;
    // La acción lenta termina en el impacto: los enemigos salen volando a velocidad normal
    this.slowUntil = this.now();
    this.finisherActive = false;
    sound.endSlowmo();
    sound.power();
    const ring = this.fxObj(this.add.circle(this.player.sprite.x, FLOOR_Y - 200, 60)).setStrokeStyle(18, 0xffd166, 1).setDepth(12);
    this.tweens.add({ targets: ring, scale: 14, alpha: 0, duration: 600, ease: 'Cubic.out', onComplete: () => ring.destroy() });
    // temblor que se va apagando y termina antes de que Duki caiga al piso (POWER.shake)
    const SH = POWER.shake, step = SH.time / SH.steps;
    for (let i = 0; i < SH.steps; i++) {
      this.time.delayedCall(i * step * 1000, () => this.cameras.main.shake(step * 1000 + 20, SH.intensity * (1 - i / SH.steps), true));
    }
    // (sin cartel FLOW!: pedido del usuario)
    this.game.events.emit('powerBlast');
    this.emitHud();
  }

  // El enemigo más cercano de ese lado al que algún golpe puede llegar (con paso incluido)
  // (en el modo diablo, el más cercano de ese lado que se vea en pantalla, aunque esté lejos: Duki va hasta él, RAGE.dash)
  findTarget(side) {
    let best = null;
    const range = this.rage && RAGE.dash?.enabled ? this.rageReach(side) : PLAYER.attackRange;
    for (const e of this.enemies) {
      if (!e.targetable || e.side !== side) continue;
      if (e.dist() <= range && (!best || e.dist() < best.dist())) best = e;
    }
    // Si no, el saltarín que viene volando de frente por ese lado
    return best ?? this.enemies.find((e) => e.side === side && e.interceptable) ?? null;
  }

  // Hasta dónde llega Duki en el modo diablo hacia 'side': el borde de lo que se ve más RAGE.dash.beyond (antes
  // terminaba 60 px antes del borde: después de deslizarse para un lado, los del otro quedaban justo afuera o
  // asomando, el toque salía al aire y el que tenía en la espalda le pegaba)
  rageReach(side) {
    const v = this.cameras.main.worldView;
    const edge = side > 0 ? v.right - PLAYER_X : PLAYER_X - v.x;
    return Math.max(PLAYER.attackRange, edge + RAGE.dash.beyond);
  }

  // Cuánto avanza Duki con este golpe (TRAVEL)
  travelFor(strike) {
    if (!TRAVEL.enabled) return 0;
    if (strike.finisher || strike.heavy || strike.slow) return TRAVEL.heavy;
    return strike.type === 'kick' ? TRAVEL.kick : TRAVEL.punch;
  }

  // Corre a Duki (su lugar en el mundo, PLAYER_X) hacia 'side'. Hacia afuera del escenario, pasado TRAVEL.soft, cada vez
  // menos (nada en TRAVEL.limit). Devuelve cuánto avanzó (el sprite lo lleva el que llama, con stepTo)
  advance(side, amount, maxForward = Infinity) {
    if (!TRAVEL.enabled || !amount) return 0;
    const out = side * (PLAYER_X - W / 2);
    const k = out <= TRAVEL.soft ? 1 : Phaser.Math.Clamp((TRAVEL.limit - out) / (TRAVEL.limit - TRAVEL.soft), 0, 1);
    const d = Math.max(0, Math.min(amount * k, maxForward));
    if (d > 0.5) setPlayerX(PLAYER_X + side * d);
    return d;
  }

  // Lado por donde entra un enemigo: al azar, pero si Duki se corrió del centro, más del lado que lo trae de vuelta
  spawnSide() {
    const off = PLAYER_X - W / 2;
    if (!TRAVEL.enabled || Math.abs(off) < 1) return Math.random() < 0.5 ? -1 : 1;
    const pBack = 0.5 + 0.5 * TRAVEL.bias * Math.min(1, Math.abs(off) / TRAVEL.limit);
    return Math.random() < pBack ? -Math.sign(off) : Math.sign(off);
  }

  // Respiro para no pegarle al fan de ese lado después de pegarle (o matar) a un enemigo de ahí. Cuenta desde que Duki
  // puede volver a pegar (al terminar la cámara lenta del remate o el movimiento largo, donde sale el toque guardado),
  // no desde el contacto: si no, se gastaba mientras los toques no hacían nada y el primero le pegaba al fan
  fanGrace(side, dur) {
    const free = Math.max(this.now(), this.finisherActive ? this.slowUntil : 0, this.commitUntil);
    this.fanSafeUntil[side] = Math.max(this.fanSafeUntil[side], free + dur);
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
    const { target, strike, stepped, perfect, follow } = this.pending;
    this.pending = null;
    this.player.afterContact();
    // Golpe doble: después del primer impacto queda pendiente el segundo, al ritmo de la animación. El uno-dos es
    // partido (split): queda esperando el segundo toque (onInput) en su holdFrame
    const second = strike.hits === 2 && !strike.second && !strike.split && target.alive;
    if (strike.split && !strike.second) this.oneTwo = { target, frame: strike.holdFrame, until: this.now() + strike.holdWait };
    if (stepped && !second) this.player.returnHome(strike.slow ? 400 : 90);
    if (!target.alive) return;

    // La patada giratoria se lleva a todos los que estén pegados detrás del primero
    const victims = [target];
    if (strike.sweep) {
      for (const e of this.enemies) {
        if (e !== target && e.alive && e.side === target.side && e.dist() - target.dist() <= COMBO.sweepExtra) victims.push(e);
      }
    }
    if (perfect) this.perfectHit(target, strike.at ?? (!strike.power ? this.strikeTip(this.contactFrameOf(strike)) : null));
    this.critHit = perfect;   // con el CRITICAL! no sale además la estrella del golpe común (hitEnemy)
    victims.forEach((v, i) => this.hitEnemy(v, strike, i));
    this.critHit = false;
    if (strike.finisher) this.bump('finishers');
    // lo que le faltó avanzar (el enemigo estaba pegado): sigue al enemigo hasta donde lo empujó (o lo que falte, si murió)
    if (follow > 0.5) {
      const d = this.advance(target.side, Math.min(follow, target.alive ? target.lastKb ?? 0 : follow));
      if (d > 0.5) this.player.stepTo(PLAYER_X, TRAVEL.followTime * 1000);
    }

    const big = strike.finisher || strike.heavy;
    const heavy = strike.type === 'kick' || big;
    this.freezeUntil = this.now() + CAMERA.hitstop * (big ? 2 : heavy ? 1.6 : 1);
    this.camPunch = CAMERA.punchZoom * (strike.slow ? 3 : big ? 2.2 : heavy ? 1.6 : 1);
    // la imagen se va un poco hacia donde va el golpe y vuelve enseguida
    this.camKick = target.side * CAMERA.kick * (strike.slow ? 2.4 : big ? 1.8 : heavy ? 1.3 : 1);
    if (big) this.cameras.main.shake(strike.slow ? 220 : 160, strike.heavy ? 0.007 : 0.01);
    else if (heavy) this.cameras.main.shake(90, 0.004);
    // FINISH! solo con la cámara lenta (franjas de cine); el remate a velocidad normal no lo muestra
    // después de un remate que mata, la cámara se tira un poco para atrás para verlos volar (CAMERA.pullBack): el de
    // velocidad normal enseguida; el de cámara lenta, cuando termina (updateCamera)
    if (strike.finisher && !strike.power && victims.some((v) => !v.alive)) this.pullPending = { side: target.side, slow: !!strike.slow };
    if (strike.finisher && strike.slow) this.announce(victims.length > 1 ? 'FINISH x' + victims.length + '!' : 'FINISH!', POPUP.play.finish, POPUP.play.color, this.overHead);
    if (second && target.alive) {
      target.locked = true;
      const wait = (strike.contactFrame2 - strike.contactFrame) / (ANIM_FPS * strike.recoverSpeed);
      this.pending = { target, strike: { ...strike, second: true, knockback: strike.knockback2 ?? strike.knockback }, at: this.now() + wait, stepped, perfect: false };
    }
    this.emitHud();
  }

  hitEnemy(target, strike, order) {
    target.locked = false;
    target.lastKb = 0;   // cuánto lo empujó este golpe (Duki lo sigue: follow en resolveHit)
    this.fanGrace(target.side, BYSTANDER.hitGrace);
    const hx = target.x - target.side * 40;
    const hy = FLOOR_Y - (strike.type === 'kick' ? 230 : 290) * target.type.scale + Math.min(0, target.body.y);   // en el aire, más arriba
    // los efectos del impacto salen en la punta del golpe (el puño o el pie de Duki en este cuadro)
    // (del cuadro del contacto, no del actual: si un toque nuevo o un golpe recibido resuelve el pendiente antes de
    // tiempo, el cuadro actual es la preparación y su punta suele ser el pie apoyado: los efectos salían en el piso)
    const tip = strike.at ?? (order === 0 && !strike.power ? this.strikeTip(this.contactFrameOf(strike)) : null);   // strike.at: el golpe no es de Duki (la botella)
    const ex = tip ? tip.x : hx, ey = tip ? tip.y : hy;
    // dirección del golpe (del pecho de Duki a la punta): la explosión sale de la mano abierta hacia ahí
    const sp = this.player.sprite, chestY = sp.y - 260 * sp.scaleY;
    const aim = tip && !strike.at ? Math.atan2(ey - chestY, ex - sp.x) : (target.side > 0 ? 0 : Math.PI);
    const burst = { originY: 0.88, rot: aim + Math.PI / 2 };   // la explosión apunta para arriba: se gira hacia el golpe
    const big = strike.finisher || strike.heavy || strike.power;
    if (target.guarding) {
      if (!big) {
        // Golpe común contra la guardia: no hace daño pero la rompe (la cadena sigue)
        const broke = target.block(strike.key === ACCIONES.guardBreak);   // (la piña baja le da abajo)
        this.combo++;
        this.comboAt = this.now();
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        this.addPower(POWER.perHit * 0.5);
        sound.block(broke);
        const gc = broke ? FX.guardBreak : FX.guardBlock;
        this.sparks(ex, ey, gc, broke ? 18 : 10);
        if (broke) {
          // la guardia revienta: el destello y los pedazos sueltos que salen hacia donde va el golpe (colores de FX.guardBreak)
          this.fx(ex, ey, FX.flare.hit.key, { scale: FX.flare.hit.scale * 1.1, dur: 220, spin: true, rate: FX.flare.hit.rate, dir: target.side, tint: gc });
          this.shards(ex, ey, target.side, 'esquirlas', 10, { angle: aim, spread: 1.1, speed: [320, 680], scale: FX.breakScale, tint: gc, life: 0.7 });
        }
        else this.sparkle(ex, ey, aim, target.side, gc);   // destello contra la guardia (FX.guardBlock)
        if (broke) this.bump('guards');   // sin cartel ¡ROTA! (pedido del usuario)
        this.bump('combo', this.combo);
        return;
      }
      target.breakGuard();
      this.bump('guards');
    }
    this.combo++;
    this.comboAt = this.now();
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.bump('combo', this.combo);
    const mult = this.mult();
    this.score += SCORE.hit * mult;

    // Que el empujón no lo saque del alcance (si no, el próximo toque pega al aire)
    // (la patada común sí lo puede sacar un poco, COMBO.kickBeyond: su diferencia con la piña es que te da aire)
    const beyond = strike.type === 'kick' && !strike.finisher && !strike.heavy ? COMBO.kickBeyond : 0;
    const kb = Math.max(0, Math.min(strike.knockback, PLAYER.attackRange - 30 + beyond - target.dist())) * (target.type.boss ? BOSS.kbMul : 1);
    target.lastKb = kb;
    const killed = target.takeHit(strike, kb);
    sound.hit(strike.type, killed, strike.finisher || strike.heavy);
    this.addPower(POWER.perHit + (killed ? POWER.perKill : 0));
    if (killed) {
      this.kills++;
      if (this.rage) this.rageUntil = Math.min(this.rageStart + RAGE.maxDuration, this.rageUntil + RAGE.extendPerKill);
      this.score += target.type.score * mult;
      this.enemies = this.enemies.filter((e) => e !== target);
      this.time.delayedCall(order * 60, () => this.popup(target.x, hy - 120, '+' + target.type.score * mult, '#ffd166', 34));   // puntos: más chicos que los carteles (antes 46)
      this.onKill(target);
    } else if (target.type.boss) this.game.events.emit('boss', { hp: target.hp, max: target.maxHp });
    // el golpe común ya no lleva aro ni rayitas (pedido del usuario: el aro queda solo en el CRITICAL!, perfectHit)
    if (big) this.sparks(ex, ey, 0xffd166, strike.finisher ? 24 : 18);
    // Efectos de impacto (hoja de efectos): más grandes cuanto más fuerte el golpe
    if (strike.finisher || strike.power) {
      this.fx(ex, ey, 'explosion', { scale: 0.55, dur: 220, popFrom: 0.85, popMs: 35, grow: 1.1, ...burst });   // casi al instante y se va rápido
      // el óvalo rodea el brazo o la pierna: de canto, cruzado a la dirección del golpe (vertical si el golpe va derecho)
      this.fx(ex, ey, 'anillo_amarillo', { scale: 0.28, grow: 1.8, dur: 380, rot: aim + Math.PI / 2 });
      this.burst(ex, ey, 'particulas', 8, { scale: 0.24, dist: [90, 220], dur: 520 });
    } else if (big) {
      this.fx(ex, ey, 'explosion', { scale: 0.38, dur: 180, popFrom: 0.85, popMs: 30, grow: 1.1, ...burst });
    } else if (!(this.critHit && order === 0)) {
      this.sparkle(ex, ey, aim, target.side);   // piña o patada común (si fue CRITICAL!, ya salió la suya)
    }
  }

  // Destello común: la estrella grande en el punto del golpe y tres chicas que salen disparadas con la fuerza del
  // golpe (hacia adelante, en abanico) y caen. tint: para la guardia (celeste)
  // (ahora la estrella blanca dibujada, FX.flare, que gira, y más chispitas; cfg: FX.flare.hit o .critical)
  // (piña o patada da igual: solo cambia entre normal y CRITICAL!; pedido del usuario)
  sparkle(x, y, aim, side, tint, cfg = FX.flare.hit, spread = 0.9) {
    // gira desde que nace hasta que se va, siempre para adelante: horario si el golpe va a la derecha
    this.fx(x, y, cfg.key, { scale: cfg.scale, dur: cfg.dur, spin: true, rate: cfg.rate, dir: side, tint });
    this.shards(x, y, side, 'flare', cfg.sparks, { keys: ['flare_chispa'], angle: aim, spread,
      speed: cfg.speed, gravity: 1300, life: 0.5, scale: cfg.sparkScale, tint });
  }

  // Imagen de un efecto: un cuadro de la hoja de efectos ('fx') o una textura suelta (la estrella de Flare.js)
  fxImage(x, y, key) {
    if (this.textures.exists('fx') && this.textures.get('fx').has(key)) return this.add.image(x, y, 'fx', key);
    return this.textures.exists(key) ? this.add.image(x, y, key) : null;
  }

  // Punta del golpe en el mundo: el punto más adelantado (puño o pie) del cuadro actual de Duki.
  // Viene precalculada (duki_puntas.json, de tools/puntas.mjs): leer los píxeles acá obliga al navegador a
  // decodificar la página entera del atlas (~300 ms, el juego se trababa). Solo si falta un cuadro se lee y se guarda.
  // Cuadro del atlas en el que conecta el golpe (el segundo impacto del uno-dos, en el suyo)
  contactFrameOf(strike) {
    const anim = strike.key && this.anims.get(strike.key);
    const i = strike.second ? strike.contactFrame2 : strike.contactFrame;
    return anim?.frames[i]?.frame;
  }

  // fr: el cuadro del que se toma la punta (por defecto, el que muestra Duki), puesto donde está Duki ahora
  strikeTip(fr = this.player.sprite.frame) {
    const sp = this.player.sprite;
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

  // Tween de partículas (burst, shards: chispas, vidrios, esquirlas): en cámara lenta van lentas como el resto del
  // mundo (COMBO.slowmo; update les ajusta timeScale cada cuadro). Los efectos del golpe (fx: explosión, destello,
  // anillo) no: esos van a velocidad normal. Sin 'targets' es un contador (addCounter)
  particleTween(cfg) {
    const tw = cfg.targets ? this.tweens.add(cfg) : this.tweens.addCounter(cfg);
    tw.timeScale = this.now() < this.slowUntil ? COMBO.slowmo : 1;
    this.particleTweens.push(tw);
    return tw;
  }

  // Vidrios que revientan contra algo: salen rebotados para 'dir' (-1/1) en abanico, arriba y abajo, y caen con gravedad
  // opts.angle: dirección central (si no, horizontal según dir); opts.keys: qué cuadros usar (si no, prefijo_N)
  shards(x, y, dir, prefix, count, { scale = 0.45, tint, speed = [380, 760], spread = 1.35, gravity = 1700, life = 0.75, angle, keys: only } = {}) {
    const tex = this.textures.exists('fx') && this.textures.get('fx');
    if (!tex && !only) return;
    const re = new RegExp(`^${prefix}_\\d+$`);
    const keys = only ?? tex.getFrameNames().filter((n) => re.test(n));
    if (!keys.length) return;
    for (let i = 0; i < count; i++) {
      const a = (angle ?? (dir > 0 ? 0 : Math.PI)) + Phaser.Math.FloatBetween(-spread, spread) * (dir > 0 ? 1 : -1);
      const v = Phaser.Math.Between(speed[0], speed[1]), vx = Math.cos(a) * v, vy = Math.sin(a) * v - 120;
      const s = scale * FX.scale * Phaser.Math.FloatBetween(0.7, 1.2);
      let spin = Phaser.Math.FloatBetween(-14, 14);
      const im = this.fxImage(x, y, Phaser.Utils.Array.GetRandom(keys));
      if (!im) return;
      const img = this.fxObj(im).setDepth(12).setScale(s).setRotation(Math.random() * 6.3);
      if (tint) img.setTint(pickTint(tint));
      let px = x, py = y, pvx = vx, pvy = vy, last = 0;
      this.particleTween({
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
      const img = this.fxObj(this.add.image(x, y, 'fx', Phaser.Utils.Array.GetRandom(keys))).setDepth(depth).setScale(s)
        .setRotation(Math.random() * Math.PI * 2);
      if (tint) img.setTint(pickTint(tint));
      const tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d * (Math.sin(a) < 0 ? 1 + up : 1);
      this.particleTween({ targets: img, x: tx, duration: dur, ease: 'Cubic.out' });
      this.particleTween({ targets: img, y: ty, duration: dur * 0.55, ease: 'Cubic.out',
        onComplete: () => this.particleTween({ targets: img, y: ty + fall, duration: dur * 0.45, ease: 'Quad.in' }) });
      this.particleTween({ targets: img, rotation: img.rotation + Phaser.Math.FloatBetween(-6, 6), alpha: 0, scale: s * 0.6,
        duration: dur, ease: 'Quad.in', onComplete: () => img.destroy() });
    }
  }

  // Efecto suelto de la hoja de efectos: aparece chico, crece y se desvanece
  // opts: scale (tamaño final), grow (cuánto más crece al irse), dur (ms), tint, spin (gira al azar), flip, alpha
  // popFrom: tamaño con el que aparece (fracción del final); popMs: cuánto tarda en llegar al tamaño final
  // rate: vueltas por segundo parejas desde que nace hasta que se va (en vez de 'turn' al desvanecerse), en el sentido
  // 'dir' (1: horario, -1: antihorario)
  fx(x, y, key, { scale = 0.4, grow = 1.25, dur = 260, tint, spin = false, flip = false, alpha = 1, depth = 12, originY = 0.5, rot, popFrom = 0.4, popMs, fadeEase = 'Quad.in', turn, rate, dir = 1 } = {}) {
    const im = this.fxImage(x, y, key);
    if (!im) return null;
    scale *= FX.scale;
    const img = this.fxObj(im).setOrigin(0.5, originY).setDepth(depth).setAlpha(alpha).setScale(scale * popFrom).setFlipX(flip);
    if (rot != null) img.setRotation(rot);
    if (tint) img.setTint(pickTint(tint));
    if (spin) img.setRotation(Math.random() * Math.PI * 2);
    const inMs = popMs ?? dur * 0.3;
    if (rate) this.tweens.add({ targets: img, rotation: img.rotation + rate * Math.PI * 2 * dur / 1000 * dir, duration: dur });
    this.tweens.add({ targets: img, scale, duration: inMs, ease: 'Back.out' });
    this.tweens.add({
      targets: img, scale: scale * grow, alpha: 0, delay: inMs, duration: dur - inMs, ease: fadeEase,
      ...(rate ? {} : { rotation: img.rotation + (turn ?? (spin ? 0.6 : 0)) * (Math.random() < 0.5 ? -1 : 1) }),
      onComplete: () => img.destroy(),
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
    if (this.fanOn(side)) return;   // ni del lado donde está el de la selfie
    if (this.rage) return;          // ni en el modo diablo (pedido del usuario)
    // no entra encima de un zombie que viene entrando por ese lado (el del spam: ese lado o nada)
    if (this.edgeBusy(side)) return;
    // Con el jefe vivo no vienen: tocar hacia él mientras se burla lejos es errar, y el fan quedaba en el medio
    if (this.boss()) return;
    if (this.addFan(side, running)) this.fanReadyAt = this.now() + BYSTANDER.cooldown;
  }

  // Nunca dos fans iguales a la vez: cada dibujo (FAN_SPRITES) puede estar una sola vez en pantalla, contando al de
  // la selfie. Devuelve un dibujo libre, o undefined si no queda ninguno (sin arte: null, también de a uno).
  // Se alternan (pedido del usuario): si hay más de uno libre, nunca el mismo que el último fan de esa clase
  // (comunes y de la selfie por separado)
  fanLook(selfie = false) {
    const used = new Set(this.props.filter((p) => p.kind === 'bystander' && p.alive).map((p) => p.look));
    const looks = Object.keys(FAN_SPRITES).filter((k) => this.textures.exists(k));
    let free = (looks.length ? looks : [null]).filter((k) => !used.has(k));
    const last = this.lastFanLook?.[selfie ? 'selfie' : 'fan'];
    if (free.length > 1) free = free.filter((k) => k !== last);
    return free.length ? Phaser.Utils.Array.GetRandom(free) : undefined;
  }

  // Trae un fan con un dibujo que no esté en pantalla (null si no hay ninguno libre)
  addFan(side, running = false, selfie = false) {
    const look = this.fanLook(selfie);
    if (look === undefined) return null;
    this.lastFanLook = { ...this.lastFanLook, [selfie ? 'selfie' : 'fan']: look };
    const b = new Bystander(this, side, running, selfie, look);
    this.props.push(b);
    return b;
  }

  // --- Cosas nuevas: perfecto, botellas, fans, corazones, agarre, jefe, oleadas, desafíos ---

  perfectHit(target, at) {
    const mult = this.mult();
    this.score += PERFECT.score * mult;
    this.addPower(PERFECT.power);
    this.bump('perfects');
    sound.perfect();
    this.freezeUntil = this.now() + CAMERA.hitstop * 2.5;
    const head = this.overHead();
    this.popup(head.x, head.y, 'CRITICAL!', POPUP.play.color, POPUP.play.critical, true);
    // la estrella blanca grande en la punta del golpe (o sobre el enemigo si no hay punta), con chispitas para todos lados
    const x = at?.x ?? target.x - target.side * 40, y = at?.y ?? FLOOR_Y - 280 * target.type.scale;
    this.sparkle(x, y, target.side > 0 ? 0 : Math.PI, target.side, undefined, FX.flare.critical, Math.PI);
    this.ring(x, y, 0xffffff, FX.flare.critical.ring);   // el aro queda solo en el CRITICAL! (sin las rayitas)
  }

  onKill(target) {
    this.fanGrace(target.side, BYSTANDER.killGrace);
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
      // el jefe cierra la oleada: cuando no queda nadie (sus extras), endWave festeja
      this.bossDone = true;
      this.bossDim(false);
    }
    // A veces, si falta vida, aparece el fan de la selfie (da vida)
    const t = this.now(), side = this.selfieSide();
    if (this.lives < PLAYER.lives && t >= this.selfieReadyAt && Math.random() < SELFIE.chance
      && !this.props.some((p) => p.selfie && p.alive)
      && side !== null && this.addFan(side, false, true)) {
      this.selfieReadyAt = t + SELFIE.cooldown;
    }
  }

  // Terminó la oleada (entraron todos y no queda nadie): festejo completo con zoom a Duki (la pantalla está vacía:
  // nada lo corta) y cuando la cámara vuelve, el cartel y el color de la oleada nueva; enseguida empiezan a entrar.
  // Las oleadas BOSS.everyWaves (la 2, la 4...) las cierra el jefe: ver updateSpawner
  endWave() {
    this.wave++;
    this.waveSpawned = 0;
    this.bossDone = false;
    this.bossPending = false;
    for (const p of this.props) if (p.kind === 'bottle') p.shatter();
    const wave = this.wave;
    const fest = this.celebrate(true);
    const show = () => {
      if (this.wave !== wave || this.mode !== 'playing') return;
      this.setWaveTint(WAVE.tints[(wave - 2) % WAVE.tints.length]);
      sound.wave();
      this.game.events.emit('wave', wave);
    };
    // la espera es celebrateUntil (el spawner no corre antes); antes también se esperaba esto mismo con spawnTimer, que
    // recién empezaba a bajar después: la oleada nueva tardaba el doble en arrancar y parecía que había que tocar
    this.spawnTimer = 0;
    this.burstLeft = 0; this.nextBurst = null; this.burstReady = true;   // la primera tanda, sin otro respiro
    if (!fest) this.celebrateUntil = this.now() + WAVE.rest;
    // el cartel WAVE N entra apenas la cámara empieza a alejarse del festejo (y mientras tapa a Duki, él vuelve a
    // la guardia: festejoRelease), así el cambio de pose y el cartel aprovechan ese movimiento
    if (fest) this.time.delayedCall(Math.max(0, this.festBackAt - this.now()) * 1000, show); else show();
  }

  // ¿Esta oleada la cierra el jefe?
  bossWave() { return this.wave % BOSS.everyWaves === 0; }

  // Fondo oscurecido mientras entra el jefe (un negro dentro de la capa del fondo: los personajes no se oscurecen)
  bossDim(on) {
    if (on) {
      if (!this.bossShade) {
        this.bossShade = this.add.rectangle(W / 2, H / 2, W * 3, H * 3, 0x000000, 1).setScrollFactor(0).setDepth(4.4).setAlpha(0);
        this.bgLayer.add(this.bossShade);
      }
      this.bossDimmed = true;
      this.tweens.killTweensOf(this.bossShade);
      this.tweens.add({ targets: this.bossShade, alpha: BOSS.dim, duration: BOSS.dimIn * 1000, ease: 'Sine.out' });
    } else if (this.bossDimmed) {
      this.bossDimmed = false;
      this.tweens.killTweensOf(this.bossShade);
      this.tweens.add({ targets: this.bossShade, alpha: 0, duration: BOSS.dimOut * 1000, ease: 'Sine.inOut' });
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
    this.bgLayer.add(this.waveTint);   // entre la pared y la calle, dentro de la capa del fondo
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
    this.comboAt = this.now();
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.score += SCORE.hit * 5 * this.mult();
    this.bump('deflects');
    this.bump('combo', this.combo);
    this.sparks(b.x, b.root.y, 0xffd166, 10);
    this.fx(b.x, b.root.y, FX.flare.hit.key, { ...FX.flare.bottle, spin: true });
    // sin cartel ¡DEVUELTA! (pedido del usuario)
    this.emitHud();
  }

  bottleHitsPlayer(b) {
    sound.shatter();
    b.shatter();
    this.enemyStrikes(null, 'cara', b.side);
  }

  // La botella devuelta le pega al primero que encuentra en el camino (el más cercano de ese lado) o al tirador: así
  // el tirador aguanta varios tiros mientras tenga a alguien delante
  bottleHitsEnemy(b, e = b.from) {
    const at = { x: b.x, y: b.root.y };   // el efecto, donde revienta la botella
    sound.shatter();
    b.shatter();
    if (e.alive) {
      this.hitEnemy(e, { ...STRIKES.cross, damage: BOTTLE.damage, knockback: 0, at, bottle: true }, 0);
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
    // si era la última vida, el fan se queda congelado con cara de dolor (la cámara lenta termina justo en ese cuadro)
    if (this.mode === 'over') {
      const pain = b.pain();
      if (pain) this.setDeathPain(pain);
    }
  }

  // ¿Hay un fan (común o de la selfie) de ese lado? Nunca dos fans del mismo lado (pedido del usuario)
  fanOn(side) { return this.props.some((p) => p.kind === 'bystander' && p.alive && p.side === side); }

  // Lado por donde entra el fan de la selfie: el contrario al jefe (si está), si no al azar; nunca donde ya hay un fan
  // (null si no hay lado libre: no viene)
  selfieSide() {
    if (this.rage) return null;   // en el modo diablo no viene (pedido del usuario; el de la última vida espera)
    const boss = this.boss();
    const sides = boss?.alive ? [-boss.side] : Math.random() < 0.5 ? [-1, 1] : [1, -1];
    return sides.find((s) => !this.fanOn(s)) ?? null;
  }

  // Con la última vida viene seguro un fan de la selfie (SELFIE.lastLife), a los 'delay' s de quedar con 1 vida o de
  // que se fue el anterior. Si ya hay uno en camino (el del azar de onKill) no trae otro
  updateLastLifeFan() {
    const cfg = SELFIE.lastLife;
    if (!cfg?.enabled || this.lives !== 1) { this.lastLifeFanAt = null; return; }
    if (this.props.some((p) => p.selfie && p.alive)) { this.lastLifeFanAt = null; return; }
    const t = this.now();
    if (this.lastLifeFanAt === null) { this.lastLifeFanAt = t + cfg.delay; return; }
    if (t < this.lastLifeFanAt) return;
    const side = this.selfieSide();   // con fans de los dos lados espera a que se vaya uno
    if (side !== null && this.addFan(side, false, true)) {
      this.lastLifeFanAt = null;
      this.selfieReadyAt = t + SELFIE.cooldown;
    }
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
    const g = this.fxObj(this.add.graphics({ x, y })).setDepth(15).setScale(0);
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
    this.grab = { enemy, taps: 0, need: GRAB.taps, until: t + GRAB.time, tapAt: t };
    enemy.startGrab();
    sound.grab();
    this.cameras.main.shake(150, 0.008);
    this.announce('¡AGARRE!', 50);
    this.game.events.emit('grab', { taps: 0, need: GRAB.taps });
  }

  grabTap(side) {
    const g = this.grab;
    if (side === g.lastSide) { this.cameras.main.shake(40, 0.002); return; }   // mismo lado: no suma
    g.lastSide = side;
    g.taps = Math.floor(g.taps) + 1;
    g.tapAt = this.now();
    this.cameras.main.shake(60, 0.004);
    sound.swing('punch');
    this.game.events.emit('grab', { taps: g.taps, need: g.need });
    if (g.taps < g.need) return;
    // Zafó: lo empuja y le pega
    const e = g.enemy, t = this.now();
    this.endGrab(true);
    const esc = STRIKES[ACCIONES.escape];
    // el rodillazo se ve entero: los toques no hacen nada hasta que termina (escapeUntil) y no te pegan
    // (hasta el último cuadro: después del contacto sigue a recoverSpeed)
    this.escapeUntil = t + esc.contactTime + Math.max(0, (esc.frameCount ?? 0) - (esc.contactFrame ?? 0)) / (ANIM_FPS * esc.recoverSpeed);
    this.invulnUntil = Math.max(this.invulnUntil, this.escapeUntil + 0.3);
    // el rodillazo va siempre hacia el que te agarraba, aunque el último toque haya sido para el otro lado
    this.player.face(e.side);
    this.player.strike(esc, esc.contactTime);
    sound.escape();
    this.bump('escapes');
    this.announce('¡ZAFASTE!', 52);
    // el golpe (daño y empujón) cuando llega la rodilla
    if (e.alive) {
      e.locked = true;
      this.pending = { target: e, strike: { ...esc, damage: GRAB.throwDamage }, at: t + esc.contactTime, stepped: false, perfect: false };
    }
    this.emitHud();
  }

  // Festejo (jefe derrotado, oleada nueva): si no hay enemigos cerca, cuando termina el golpe (o el remate en
  // cámara lenta) Duki festeja completo y se queda en la pose final un momento. No se puede cortar: mientras dura
  // los toques y el poder no hacen nada, y no le pegan (festejoUntil).
  // Mientras festeja la cámara se acerca a Duki (festCam) y al terminar vuelve (WAVE.zoomOut).
  // Devuelve cuántos segundos pasan hasta que la cámara volvió (0 si no festeja), para que el cartel y los enemigos esperen.
  // force (fin de oleada): la pantalla está vacía, no hace falta revisar si algo le pegaría
  celebrate(force = false) {
    const F = ACCIONES.festejo, t = this.now();
    if (this.mode !== 'playing' || this.grab || !this.anims.exists('festejo')) return 0;
    const delay = Math.max(F.delay, this.finisherActive ? this.slowUntil - t + 0.2 : 0);
    const dur = this.anims.get('festejo').frames.length / ANIM_FPS / (F.speed ?? 1);
    if (!force && this.festejoBlocked(delay + dur + F.hold)) return 0;
    // la cámara del festejo queda reservada desde ya: si venía de un remate en cámara lenta, pasa directo al
    // encuadre del festejo (antes volvía a la normal en el medio y hacía un ida y vuelta)
    const cam = { until: t + delay + dur + F.hold };
    this.festCam = cam;
    this.time.delayedCall(delay * 1000, () => {
      const cancel = () => { if (this.festCam === cam) this.festCam = null; };
      if (this.mode !== 'playing' || this.grab) return cancel();
      if (!force && this.festejoBlocked(dur + F.hold)) return cancel();
      if (this.pending) this.flushPending();
      this.player.celebrate();
      // Duki se queda en la pose final hasta que golpea el cartel WAVE N (festejoRelease); esto es solo un tope
      this.festPose = true;
      this.festejoUntil = this.now() + dur + F.hold + WAVE.zoomOut + FIGHT_TEXT.inTime + 1.5;
      this.invulnUntil = Math.max(this.invulnUntil, this.festejoUntil + 0.3);
      cam.until = this.now() + dur + F.hold;
    });
    const total = delay + dur + F.hold + WAVE.zoomOut;
    this.festBackAt = t + delay + dur + F.hold;          // cuando la cámara empieza a volver (ahí entra el cartel WAVE N)
    this.celebrateUntil = t + total + WAVE.afterFest;   // ni el jefe ni las presentaciones entran antes
    return total;
  }

  // Golpeó el cartel WAVE N (lo avisa UIScene): Duki deja la pose congelada del festejo y vuelve a la guardia
  festejoRelease() {
    if (!this.festPose) return;
    this.festPose = false;
    const t = this.now();
    this.festejoUntil = Math.min(this.festejoUntil, t);
    this.invulnUntil = Math.min(this.invulnUntil, t + 0.3);
    if (this.mode === 'playing' && this.player.sprite.anims.currentAnim?.key === 'festejo') this.player.idle();
  }

  // ¿Algo le pegaría a Duki mientras festeja? Un enemigo que llega a donde pega antes de 'seconds' (a su velocidad
  // máxima: corriendo o embistiendo, con margen), una botella en el aire o un tirador al que le quedan botellas.
  // Los que están lejos y tardarían más siguen viniendo y llegan cuando terminó
  festejoBlocked(seconds) {
    if (this.props.some((p) => p.kind === 'bottle')) return true;
    return this.enemies.some((e) => {
      if (!e.alive) return false;
      if (e.bottles > 0) return true;
      if (e.dist() < ACCIONES.festejo.clearDist) return true;
      const contact = e.spr?.contactDist ?? e.type.contactDist ?? ENEMY.contactDist;
      const runs = !e.calm && e.approach && e.approach !== 'walk';   // los que vienen caminando no corren
      const v = Math.max(e.speed * (e.type.rush === false ? 1 : ENEMY.rushMul), runs ? e.runSpeed || 0 : 0, e.type.jumps ? 1500 : 0);
      return (e.dist() - contact) / v < seconds + 0.5;
    });
  }

  endGrab(escaped = false) {
    const e = this.grab.enemy;
    this.grab = null;
    this.game.events.emit('grab', escaped ? { done: true } : null);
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

  mult() { return SCORE.multiplier ? Math.min(SCORE.maxMult, 1 + Math.floor(this.combo / SCORE.comboStep)) : 1; }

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
    this.commitUntil = 0;   // le pegaron: se corta el movimiento largo y el toque guardado
    this.bufferedSide = null;
    this.oneTwo = null;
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
    // Todo se va frenando hasta quedar quieto (deathK) y recién ahí sale el cartel de GAME OVER. La cámara lenta
    // arranca en el golpe y termina justo cuando Duki llega a su cuadro de dolor (los cuadros los lleva deathPain)
    this.deathK0 = PLAYER.deathStart;
    this.deathPain = null;
    const pain = this.player.pain();
    if (pain) this.setDeathPain(pain);
    this.mode = 'over';
    this.deathAnimBase = this.player.sprite.anims.timeScale;
    this.tweenBase = this.tweens.timeScale;
    this.time.delayedCall(PLAYER.deathSlow * 1000, () => {
      if (this.mode === 'over') this.game.events.emit('mode', 'over', this.hud());
    });
  }

  // Velocidad del mundo al morir: deathK0 en el golpe y frena parejo hasta 0 en PLAYER.deathSlow s: k0 · (1 - p)
  deathK(t) {
    const p = (t - this.overAt) / PLAYER.deathSlow;
    return p >= 1 ? 0 : this.deathK0 * (1 - Math.max(0, p));
  }

  // El que muere (Duki, o el fan si le pegaste) va del cuadro 'from' al de dolor 'to' al ritmo del mundo: su cuadro
  // sale del avance acumulado de la curva, q = 1 - (1-p)², y llega al de dolor al 80% de la cámara lenta (los últimos
  // cuadros duran más, como todo lo demás). La velocidad inicial del mundo se ajusta a la de su animación, así arranca
  // la cámara lenta en el golpe con los dos al mismo ritmo
  setDeathPain({ anims, from, to, speed = anims.timeScale }) {
    anims.pause();
    this.deathPain = { anims, from, to };
    const q80 = 1 - 0.2 ** 2;
    this.deathK0 = Phaser.Math.Clamp(2 * Math.max(1, to - from) / (q80 * PLAYER.deathSlow * ANIM_FPS * speed), 0.05, 1);
  }

  updateDeathPain(t) {
    const d = this.deathPain;
    if (!d) return;
    const p = Phaser.Math.Clamp((t - this.overAt) / PLAYER.deathSlow, 0, 1);
    const q = (1 - (1 - p) ** 2) / (1 - 0.2 ** 2), i = d.from + Math.min(d.to - d.from, Math.floor((d.to - d.from) * q));
    const f = d.anims.currentAnim?.frames[i];
    if (f && d.anims.currentFrame !== f) d.anims.setCurrentFrame(f);
  }

  // --- Furia ---

  // Se activa sola cuando te acosan: muchos enemigos en pantalla o varios cerca de los dos lados
  updateRage(t) {
    // Amontonamiento (WAVE.swarm): apenas llegan de los dos lados, furia segura (sin cooldown ni contar cuántos quedan:
    // pedido del usuario, si mataba a los primeros a medida que llegaban no salía), recién cuando de los dos lados hay
    // alguno al alcance de los golpes de Duki (antes salía con ellos todavía lejos y había que esperarlos). Alcanza con
    // uno de cualquier lado (antes hacía falta uno de cada lado a la vez: si el jugador mataba a todos los de un lado
    // antes de que llegaran los del otro, nunca salía).
    // Es especial (la presentación del modo diablo): dura hasta que muere el último zombie de la oleada (rageSpecial);
    // si ya había una furia común, pasa a ser esta
    const swarmIn = this.enemies.some((e) => e.alive && e.swarm && e.dist() <= PLAYER.attackRange + WAVE.swarm.rageAt);
    if ((this.mode === 'playing' && !this.finisherActive || this.rage) && swarmIn) {
      for (const e of this.enemies) e.swarm = false;
      if (!this.rage) this.startRage(t);
      this.rageSpecial = true;
      return;
    }
    if (this.rage) {
      if (this.rageSpecial) {
        // la del amontonamiento: hasta que no quede ningún enemigo de la oleada (el jefe no cuenta: entra después)
        if (!this.enemies.some((e) => e.alive && !e.type.boss)) this.endRage(t);
        else if (t >= this.nextGhostAt) { this.player.ghost(); this.nextGhostAt = t + RAGE.ghostEvery; }
        return;
      }
      // sin nadie cerca a quien pegarle (o con uno solo), se termina
      if (this.enemies.filter((e) => e.alive && e.dist() < RAGE.emptyDist).length > RAGE.endWith) this.rageEmptySince = null;
      else this.rageEmptySince ??= t;
      if (t >= this.rageUntil || t - (this.rageEmptySince ?? t) >= RAGE.emptyTime) this.endRage(t);
      else if (t >= this.nextGhostAt) { this.player.ghost(); this.nextGhostAt = t + RAGE.ghostEvery; }
      return;
    }
    if (this.mode !== 'playing' || this.finisherActive) return;
    const alive = this.enemies.filter((e) => e.alive);
    // cerca: entre los primeros closeRows de su fila (desde donde frena cada uno, según su contactDist)
    const near = (e) => e.dist() < (e.spr?.contactDist ?? e.type.contactDist ?? ENEMY.contactDist) + (RAGE.closeRows - 0.5) * ENEMY.spacing;
    if (t < this.rageReadyAt) return;
    const close = (side) => alive.filter((e) => e.side === side && near(e)).length;
    const l = close(-1), r = close(1);
    if (l >= 1 && r >= 1 && l + r >= RAGE.closeTotal) {
      this.surroundedSince ??= t;
      if (t - this.surroundedSince >= RAGE.surroundTime) this.startRage(t);
    } else this.surroundedSince = null;
  }

  startRage(t) {
    this.rage = true;
    // en el modo diablo no hay fans: los que están se van corriendo (y no viene ninguno nuevo: spawnFan, selfieSide)
    for (const p of this.props) if (p.kind === 'bystander' && p.alive) p.scram();
    this.rageTintTo(1, RAGE.tintIn);
    this.bump('rages');
    this.surroundedSince = null;
    this.rageStart = t;
    this.rageUntil = t + RAGE.duration;
    this.rageEmptySince = null;
    this.nextGhostAt = t;
    sound.rage(true);
    this.game.events.emit('rage', true);
  }

  endRage(t) {
    this.rage = false;
    this.rageSpecial = false;
    this.rageTintTo(0, RAGE.tintOut);
    this.rageReadyAt = t + RAGE.cooldown;
    sound.rage(false);
    this.game.events.emit('rage', false);
  }

  // Modo diablo: el fondo pasa a rojo monocromo (como el modo de fusión "color"), detrás de todos los personajes y de
  // los carteles. En WebGL, un filtro de color (ColorMatrix) sobre la capa del fondo, que se mezcla de a poco (alpha)
  // y se saca al terminar (el filtro cuesta una pasada más por cuadro); en Canvas, un sólido con modo de fusión color.
  // Más dos franjas oscuras arriba y abajo (RAGE.bands), en px de pantalla (como los carteles), para que el rojo más
  // fuerte quede en el medio. 'alpha' es 1 (entra) o 0 (se va)
  rageTintTo(alpha, seconds) {
    if (this.renderer.type === Phaser.WEBGL) {
      if (!this.rageFx && alpha > 0) {
        const R = RAGE.red, G = RAGE.gb, o = RAGE.gbOffset * 255, l = [0.3, 0.59, 0.11];
        this.rageFx = this.bgLayer.postFX.addColorMatrix();
        this.rageFx.set([...l.map((k) => k * R), 0, 0, ...l.map((k) => k * G), 0, o, ...l.map((k) => k * G), 0, o, 0, 0, 0, 1, 0]);
        this.rageFx.alpha = 0;
      }
      if (this.rageFx) {
        const fx = this.rageFx;
        this.tweens.killTweensOf(fx);
        this.tweens.add({
          targets: fx, alpha, duration: seconds * 1000,
          onComplete: () => { if (alpha === 0 && this.rageFx === fx) { this.bgLayer.postFX.remove(fx); this.rageFx = null; } },
        });
      }
    } else {
      this.rageTint ??= this.add.rectangle(W / 2, H / 2, W * 3, H * 3, RAGE.tint)
        .setScrollFactor(0).setDepth(4.5).setBlendMode(Phaser.BlendModes.COLOR).setAlpha(0);
      this.tweens.killTweensOf(this.rageTint);
      this.tweens.add({ targets: this.rageTint, alpha, duration: seconds * 1000 });
    }
    if (!this.rageBands) {
      // degradé vertical: negro en el borde, transparente hacia el centro (textura de canvas: anda en WebGL y Canvas)
      const tex = this.textures.createCanvas('franja_diablo', 4, 256), ctx = tex.getContext();
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.5, 'rgba(0,0,0,0.7)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 256);
      tex.refresh();
      const bh = H * RAGE.bands.height, over = 200;   // se pasan del borde por la inclinación y el temblor
      const top = this.add.image(-over, -over, 'franja_diablo').setOrigin(0).setDisplaySize(W + over * 2, bh + over);
      const bottom = this.add.image(-over, H + over, 'franja_diablo').setOrigin(0).setFlipY(true)
        .setDisplaySize(W + over * 2, bh + over).setOrigin(0, 1);
      this.rageBands = this.add.container(0, 0, [top, bottom]).setScrollFactor(0).setDepth(4.6).setAlpha(0);
      this.fitTextLayers();
    }
    this.tweens.killTweensOf(this.rageBands);
    this.tweens.add({ targets: this.rageBands, alpha: alpha > 0 ? RAGE.bands.alpha : 0, duration: seconds * 1000 });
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

  // Lo de esta oleada en SPAWN (pasada la última de la lista, la última más 'grow' por cada oleada de más)
  waveCfg() {
    const L = SPAWN.waves, c = L[Math.min(this.wave, L.length) - 1], extra = Math.max(0, this.wave - L.length);
    if (!extra) return c;
    const add = (r, d) => r.map((v) => v + d * extra);
    return { ...c, speed: add(c.speed, SPAWN.grow.speed), attack: add(c.attack, SPAWN.grow.attack) };
  }

  // Cuánto va de la oleada (0 al empezar, 1 cuando entraron todos)
  waveProgress() { return Phaser.Math.Clamp(this.waveSpawned / WAVE.every, 0, 1); }

  // Cuántos enemigos puede haber vivos a la vez ahora (sube a lo largo de la oleada)
  aliveCap() {
    const [a, b] = this.waveCfg().alive;
    return Math.min(SPAWN.maxAlive, Math.round(Phaser.Math.Linear(a, b, this.waveProgress())));
  }

  // Velocidad y ritmo de los golpes de los que entran ahora (por oleada, de menos a más dentro de cada una)
  mods() {
    const c = this.waveCfg(), p = this.waveProgress();
    return {
      speedMul: Math.min(DIFFICULTY.speedMulMax, Phaser.Math.Linear(c.speed[0], c.speed[1], p)),
      attackMul: Math.max(DIFFICULTY.attackMulMin, Phaser.Math.Linear(c.attack[0], c.attack[1], p)),
    };
  }

  // ¿Ya entra este tipo? Desde su oleada (wave) y sus muertes mínimas (unlockKills)
  typeUnlocked(t) { return this.wave >= (t.wave ?? Infinity) && this.kills >= (t.unlockKills ?? 0); }

  // Al azar entre los desbloqueados; los especiales solo si ya se presentaron y no hay otro igual vivo
  pickType() {
    const alive = new Set(this.enemies.filter((e) => e.alive).map((e) => e.typeKey));
    const pool = Object.entries(ENEMY_TYPES).filter(([key, t]) => this.typeUnlocked(t)
      && (!t.intro || (this.introduced.has(key) && !alive.has(key))));
    const total = pool.reduce((s, [, t]) => s + t.weight, 0);
    let r = Math.random() * total;
    for (const [key, t] of pool) { r -= t.weight; if (r <= 0) return key; }
    return pool[0][0];
  }

  boss() { return this.enemies.find((e) => e.alive && e.type.boss); }

  // Enemigo extra del jefe (BOSS.minions, según qué jefe es): primero los básicos y, pasada la mitad, los mejorados.
  // Solo tipos ya presentados (los especiales tienen su presentación)
  bossMinionType(ratio) {
    const L = BOSS.minions[Math.min(this.bossCount, BOSS.minions.length - 1)];
    const q = 1 - ratio / BOSS.minionsBelow;   // 0 cuando empiezan los extras, 1 cuando el jefe está por caer
    const ok = (k) => ENEMY_TYPES[k] && (!ENEMY_TYPES[k].intro || this.introduced.has(k));
    const pool = (q < 0.5 ? L.start : L.end).filter(ok);
    return pool.length ? Phaser.Utils.Array.GetRandom(pool) : 'normal';
  }

  // pair: si es agarrador, si entra en pinza (sin decir: a veces, GRAB.pairChance)
  spawn(side, key = this.pickType(), pair, force = false) {
    if (!force && this.edgeBusy(side)) return false;
    const count = this.enemies.filter((e) => e.alive && e.side === side).length;
    if (count >= (this.boss() ? BOSS.maxPerSide : DIFFICULTY.maxAlivePerSide)) return false;
    const e = new Enemy(this, side, key, ENEMY_TYPES[key], this.mods());
    this.enemies.push(e);
    if (!e.type.boss) this.waveSpawned++;
    if (e.type.grab && (pair ?? Math.random() < GRAB.pairChance)) this.pincer(e);
    return e;
  }

  // ¿Hay alguien (enemigo vivo o fan que no es el de la selfie esperando) cerca del borde por donde se entra de ese
  // lado? Si entra otro ahí vienen pegados (SPAWN.sideGap)
  edgeBusy(side) {
    const edge = W / 2 + ENEMY.spawnOffset - SPAWN.sideGap;
    if (this.enemies.some((e) => e.alive && e.side === side && e.dist() > edge)) return true;
    return this.props.some((p) => p.kind === 'bystander' && p.alive && p.side === side && Math.abs(p.x - PLAYER_X) > edge);
  }

  // Agarrador en pinza: entra otro agarrador del lado contrario, ubicado para que lleguen casi a la vez.
  // El segundo llega un poco después: mientras peleás con uno, el otro te agarra.
  pincer(g) {
    const c = this.spawn(-g.side, GRAB.pincerType, false, true);
    if (!c) return;
    g.partner = c;
    const travel = (g.dist() - ENEMY.contactDist) * c.speed / g.speed + c.speed * GRAB.pincerDelay;
    c.root.x = PLAYER_X + c.side * (ENEMY.contactDist + travel);
  }

  spawnBoss() {
    this.bossPending = false;
    this.bossMinions = false;
    // entra del lado contrario a los fans que haya (el de la selfie esperando, uno que todavía se va)
    const fan = this.props.find((p) => p.kind === 'bystander' && p.alive);
    const side = fan ? -fan.side : Math.random() < 0.5 ? -1 : 1;
    const e = this.spawn(side, 'boss') || this.spawn(-side, 'boss') || this.spawn(side, 'boss', undefined, true);
    if (!e) { this.bossPending = true; return; }
    e.maxHp = e.hp = ENEMY_TYPES.boss.hp[0] + this.bossCount * BOSS.hpPerBoss;
    e.drawPips();
    sound.boss(false);
    this.game.events.emit('boss', { hp: e.hp, max: e.maxHp, intro: true });
    this.bossDim(true);
  }

  // Jefe vivo: pelea mano a mano y recién cuando pierde parte de la vida se suman enemigos, cada vez más seguido
  updateBossMinions(dt, boss) {
    const ratio = boss.hp / boss.maxHp;
    if (ratio > BOSS.minionsBelow) return;
    if (!this.bossMinions) { this.bossMinions = true; this.spawnTimer = 0.6; }
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    // con el tope de enemigos de la oleada (el jefe no cuenta)
    if (this.enemies.filter((e) => e.alive && !e.type.boss).length >= this.aliveCap()) return;
    this.spawn(this.spawnSide(), this.bossMinionType(ratio));
    this.spawnTimer = SPAWN.bossGap * BOSS.spawnSlow * (0.4 + ratio);
  }

  screenClear() {
    return !this.enemies.some((e) => e.alive) && !this.props.some((p) => p.kind === 'bottle');
  }

  updateSpawner(dt) {
    const rnd = () => (Math.random() < 0.5 ? -1 : 1);
    if (this.props.some((p) => p.busy)) return;
    // Cada oleada trae WAVE.every enemigos: cuando entraron todos no aparece nadie más, y al morir el último (pantalla
    // vacía) termina: festejo que nada puede cortar y, después, la oleada siguiente
    // (en las oleadas del jefe, cuando no queda nadie entra él solo después de un respiro corto, sin festejo; la
    // oleada termina cuando muere y no queda ninguno de sus extras)
    if (this.waveSpawned >= WAVE.every) {
      const boss = this.boss();
      if (boss) { this.updateBossMinions(dt, boss); return; }
      if (this.bossWave() && !this.bossDone) {
        if (!this.screenClear() || this.now() < this.celebrateUntil) return;
        if (!this.bossPending) { this.bossPending = true; this.bossAt = this.now() + BOSS.restBefore; return; }
        if (this.now() >= this.bossAt) this.spawnBoss();
        return;
      }
      if (!this.enemies.some((e) => e.alive) && this.now() >= this.celebrateUntil) this.endWave();
      return;
    }
    if (this.opening) { this.updateOpening(dt); return; }
    // Mientras Duki festeja (y el cartel de la oleada) no entra nadie, ni el jefe ni las presentaciones
    if (this.now() < this.celebrateUntil) return;
    // Presentación: mientras el tipo nuevo esté vivo no aparece nadie más
    if (this.presenting) {
      if (this.presenting.some((e) => e.alive)) return;
      this.presenting = null;
      this.spawnTimer = Math.min(this.spawnTimer, 1);
    }
    // Tipo especial nuevo (de a uno por oleada: ENEMY_TYPES[..].wave), pasado SPAWN.introAt de la oleada: espera la
    // pantalla vacía y entra solo
    // (el 1º de la oleada al 25%, el 2º al 60%: SPAWN.introAt; así se juega un rato con cada uno antes del siguiente)
    const key = SPAWN.introOrder.find((k) => !this.introduced.has(k) && this.typeUnlocked(ENEMY_TYPES[k]));
    const nth = SPAWN.introOrder.filter((k) => this.introduced.has(k) && ENEMY_TYPES[k].wave === this.wave).length;
    const fresh = key && this.waveProgress() >= SPAWN.introAt[Math.min(nth, SPAWN.introAt.length - 1)] && [key, ENEMY_TYPES[key]];
    if (fresh) {
      if (!this.screenClear()) return;
      this.introduced.add(fresh[0]);
      const e = this.spawn(this.spawnSide(), fresh[0], true);
      this.presenting = e ? [e, e.partner].filter(Boolean) : null;
      return;
    }
    // Amontonamiento (WAVE.swarm): pasado 'at' de la oleada, con la pantalla casi vacía, entran varios de cada lado a
    // la vez y te rodean (así sale el modo diablo). Mientras espera que se calme no entra nadie más
    const sw = WAVE.swarm;
    if (sw?.waves.includes(this.wave) && !this.swarmed.has(this.wave) && this.waveProgress() >= sw.at) {
      if (this.enemies.filter((e) => e.alive).length > sw.calm) return;
      this.swarmed.add(this.wave);
      // extra: no pasan por spawn (no cuentan para los 25 de la oleada ni para los topes de vivos por lado)
      const R = Phaser.Math;
      const group = [];
      for (const side of [-1, 1]) {
        let at = W / 2 + ENEMY.spawnOffset;
        for (let k = 0; k < sw.perSide; k++) {
          const e = new Enemy(this, side, 'normal', ENEMY_TYPES.normal, this.mods());
          this.enemies.push(e);
          e.approach = 'walk';   // todos caminando
          e.swarm = true;        // al llegar de los dos lados dispara la furia (updateRage; se borra al dispararla)
          e.crowd = { row: sw.row, jitter: k ? R.FloatBetween(-sw.rowJitter, sw.rowJitter) : 0 };   // fila apretada y despareja
          e.root.x = PLAYER_X + side * at;
          // los primeros amontonados, los de atrás más separados (sw.tight, sw.far)
          at += k + 1 >= (sw.tight ?? Infinity) ? R.FloatBetween(...sw.far)
            : Math.random() < sw.gapChance ? R.FloatBetween(...sw.gap) : R.FloatBetween(...sw.spread);
          group.push([e, k]);
        }
      }
      // los primeros de cada lado a la misma velocidad (cada uno sortea ±10%): si no, un lado llegaba antes que el otro
      // y no te rodeaban; los de atrás un poco más rápido o más lento, para que no avancen como un bloque
      const v = Math.min(...group.map(([e]) => e.speed));
      for (const [e, k] of group) e.speed = k ? v * (1 + R.FloatBetween(-sw.speedVar, sw.speedVar)) : v;
      // casi el cierre de la oleada: de los 25 quedan solo sw.after, que entran sueltos recién cuando terminó la furia
      // (dura hasta matar a todos los que están: rageSpecial); después, el jefe
      this.waveSpawned = Math.max(this.waveSpawned, WAVE.every - R.Between(...sw.after));
      this.burstLeft = 0; this.nextBurst = null; this.burstReady = false;
      this.spawnTimer = Phaser.Math.FloatBetween(...SPAWN.pause);
      return;
    }
    // mientras dura la furia del amontonamiento no entra nadie: los que faltan vienen después
    if (this.rageSpecial || this.enemies.some((e) => e.alive && e.crowd)) return;
    // Tandas con tope de enemigos vivos (SPAWN): la tanda siguiente espera a que haya lugar para ella entera y un
    // respiro (pause); los de una tanda entran con 'gap' s entre uno y otro
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    const alive = this.enemies.filter((e) => e.alive).length, cap = this.aliveCap();
    if (this.burstLeft <= 0) {
      // (después del amontonamiento, los que quedan vienen sueltos: de a uno)
      this.nextBurst ??= this.swarmed.has(this.wave) ? 1 : Phaser.Math.Between(...this.waveCfg().burst);
      if (alive + Math.min(this.nextBurst, cap) > cap) return;
      if (!this.burstReady) { this.burstReady = true; this.spawnTimer = Phaser.Math.FloatBetween(...SPAWN.pause); return; }
      this.burstLeft = Math.min(this.nextBurst, WAVE.every - this.waveSpawned);
      this.nextBurst = null;
      this.burstReady = false;
    }
    if (alive >= cap) return;
    const side = this.spawnSide();
    if (this.spawn(side) || this.spawn(-side)) this.burstLeft--;
    // De vez en cuando, un fan que cruza a sacarse una foto
    // (por un lado libre: no encima del que acaba de entrar)
    if (this.kills >= BYSTANDER.fromKills && this.now() >= this.fanReadyAt && Math.random() < BYSTANDER.chance) {
      const s = [rnd()].map((r) => (this.edgeBusy(r) ? -r : r))[0];
      if (!this.edgeBusy(s)) this.spawnFan(s, false);
    }
    this.spawnTimer = this.burstLeft > 0 ? Phaser.Math.FloatBetween(...SPAWN.gap) : 0;
  }

  // Arranque (OPENING): uno caminando, el segundo del otro lado cuando el primero va por la mitad, el tercero recién
  // cuando matás al primero (los tres caminan: ENEMY_TYPES.normal.firstWalkers) y el cuarto, ya con la aparición
  // normal, cuando el tercero va por la mitad (así ninguno que venga corriendo le gana a los que caminan)
  updateOpening(dt) {
    const o = this.opening, rnd = () => (Math.random() < 0.5 ? -1 : 1);
    const halfway = (e, from) => {
      const stop = e.spr?.contactDist ?? e.type.contactDist ?? ENEMY.contactDist;
      return !e.alive || e.dist() <= from - (from - stop) * OPENING.halfway;
    };
    if (o.step === 0) {
      if ((o.wait -= dt) > 0) return;
      o.first = this.spawn(rnd(), 'normal');
      if (!o.first) return;
      o.from = o.first.dist();
      o.step = 1;
    } else if (o.step === 1) {
      if (!halfway(o.first, o.from)) return;
      if (!this.spawn(-o.first.side, 'normal')) return;
      o.step = 2;
    } else if (o.step === 2) {
      if (this.kills < 1) return;
      const s3 = rnd();
      o.third = this.spawn(s3, 'normal') || this.spawn(-s3, 'normal');
      if (!o.third) return;
      o.from = o.third ? o.third.dist() : 0;
      o.step = 3;
    } else if (!o.third || halfway(o.third, o.from)) {
      this.opening = null;
      this.spawnTimer = 0;   // el cuarto entra ya, con la aparición normal
      this.burstReady = true;
    }
  }

  // --- Loop ---

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    const t = this.now();

    if (this.pending && t >= this.pending.at) this.resolveHit();
    // terminó el movimiento largo: sale el toque que quedó guardado
    if (this.bufferedSide != null && t >= this.commitUntil) {
      const side = this.bufferedSide;
      this.bufferedSide = null;
      if (this.mode === 'playing') this.onInput(side);
    }
    // uno-dos partido: si no llegó el segundo toque a tiempo, de la pausa entre las dos piñas vuelve a la guardia con
    // la vuelta del jab (STRIKES.uno_dos.release)
    if (this.oneTwo && t >= this.oneTwo.until) this.oneTwo = null;
    const pa = this.player.sprite.anims;
    if (!this.oneTwo && this.mode === 'playing' && pa.currentAnim?.key === STRIKES.uno_dos.key && pa.isPaused) this.player.release(STRIKES.uno_dos.release);
    // el jab llegó a la botella: rebota
    if (this.bottleHit && t >= this.bottleHit.at) {
      const b = this.bottleHit.bottle;
      this.bottleHit = null;
      if (b.alive && b.state === 'fly') this.deflectBottle(b);
    }
    // FLOW: desde que despega, la patada más lenta (hasta el impacto; después vuelve a POWER.speed)
    if (this.powerCam && !this.powerCam.slowKick && t >= this.powerCam.jumpAt && this.powerAt !== null) {
      this.powerCam.slowKick = true;
      if (this.player.sprite.anims.currentAnim?.key === STRIKES[ACCIONES.power].key) this.player.sprite.anims.timeScale = this.powerCam.kickSpeed;
    }
    if (this.powerAt !== null && t >= this.powerAt) this.powerBlast();
    if (this.mode === 'intro' && t - this.introStart >= CAMERA.introTime) this.setMode('playing');

    this.updatePowerHold(t);
    this.updateRage(t);
    // El combo se vence si pasa un rato sin pegar (el reloj no corre en cámara lenta ni con el FLOW; festejando sí:
    // entre oleadas el combo se pierde)
    if (t < this.slowUntil || this.powerCam || this.mode !== 'playing') this.comboAt = Math.max(this.comboAt, t);
    else if (this.combo > 0 && t - this.comboAt > SCORE.comboTimeout) { this.combo = 0; this.emitHud(); }
    // No zafaste a tiempo: te pega
    // Agarrado: si no alternás, la barra se va vaciando (GRAB.decay toques por segundo, después de GRAB.decayDelay s)
    if (this.grab && this.grab.taps > 0 && t - this.grab.tapAt > GRAB.decayDelay) {
      this.grab.taps = Math.max(0, this.grab.taps - GRAB.decay * dt);
      this.game.events.emit('grab', { taps: this.grab.taps, need: this.grab.need });
    }
    if (this.grab && t >= this.grab.until) {
      const e = this.grab.enemy;
      this.endGrab();
      this.enemyStrikes(e, 'cuerpo');
    }

    // Durante un remate el resto del mundo va en cámara lenta (y en furia, un poco más lento)
    const slow = t < this.slowUntil;
    const dying = this.mode === 'over' ? this.deathK(t) : 1;
    const worldDt = (slow ? dt * COMBO.slowmo : dt) * (this.rage ? RAGE.worldMul : 1) * dying;
    // las partículas siguen a la cámara lenta (las que ya terminaron se sacan de la lista)
    this.particleTweens = this.particleTweens.filter((tw) => !tw.isDestroyed() && !tw.isPendingRemove());
    for (const tw of this.particleTweens) tw.timeScale = slow ? COMBO.slowmo : 1;
    if (this.mode === 'over') {
      this.player.sprite.anims.timeScale = this.deathAnimBase * dying;
      this.tweens.timeScale = this.tweenBase * dying;
      this.updateDeathPain(t);
    }

    if (this.festPose && t >= this.festejoUntil) this.festejoRelease();   // por si el cartel no llegó
    if (this.mode === 'playing') { this.updateSpawner(worldDt); this.updateLastLifeFan(); }
    // El fondo vuelve a la normalidad cuando el jefe empieza a pelear (ataca, amaga o recibe un golpe), o si se termina
    if (this.bossDimmed) {
      const b = this.boss();
      if (this.mode !== 'playing' || !b || b.hp < b.maxHp || ['attack', 'feint', 'hurt', 'block', 'grab'].includes(b.state)) this.bossDim(false);
    }

    // Fila por lado: el más cercano pega, los demás esperan detrás
    const frozen = t < this.freezeUntil || dying === 0;
    for (const side of [-1, 1]) {
      const row = this.enemies.filter((e) => e.alive && e.side === side).sort((a, b) => a.dist() - b.dist());
      // El jefe no ocupa lugar en la fila: él siempre puede pegar y sus extras de ese lado hacen fila entre ellos y
      // pegan como siempre aunque él esté adelante (pedido del usuario: antes esperaban detrás de él toda la pelea)
      const queue = row.filter((e) => !e.type.boss);
      // Mientras te agarran, los demás no pegan
      // (mientras te agarran, festejás o perdiste, nadie arranca a pegar)
      row.forEach((e) => {
        const i = e.type.boss ? 0 : queue.indexOf(e);
        // Cada uno se acerca a su velocidad; solo hacen fila donde frenan. Antes el que caminaba detrás de otro que
        // avanzaba frenaba a ENEMY.spacing de él, y el que venía corriendo y lo alcanzaba pasaba a caminar: esperaban
        // a los que iban en camino y caminaban lento, trabados (sacados a pedido del usuario; pueden verse encimados)
        // (los del amontonamiento, WAVE.swarm, hacen una fila más apretada y despareja: e.crowd)
        const stop = ENEMY.contactDist + (e.crowd ? i * e.crowd.row + (i ? e.crowd.jitter : 0) : i * ENEMY.spacing);
        e.update(worldDt, stop, i === 0 && !this.grab && this.mode !== 'over' && t >= this.festejoUntil, frozen);
      });
    }
    for (const p of this.props) if (!frozen || p.painHold) p.update(worldDt);
    // lo que se les cae al salir volando (el palo del policía)
    this.debris = (this.debris ?? []).filter((d) => !d.gone);
    if (!frozen) for (const d of this.debris) d.update(worldDt);
    this.critters?.update(frozen ? 0 : worldDt, frozen || !dt ? 0 : worldDt / dt);
    // Las barritas de vida de los enemigos se esconden (fundido, como la interfaz) en cámara lenta (remate o poder)
    // y cuando todo se frena al perder
    const pipsOut = slow || !!this.powerCam || this.mode === 'over';
    const pipsStep = dt / (pipsOut ? POPUP.hudOut : POPUP.hudIn);
    for (const e of this.enemies) {
      const pa = e.pips.alpha;
      e.pips.setAlpha(pipsOut ? Math.max(0, pa - pipsStep) : Math.min(1, pa + pipsStep));
    }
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
    // festejo: se acerca a Duki mientras festeja (festOn) y vuelve en WAVE.zoomOut (festBack)
    const fc = this.festCam, festOn = !!fc && t < fc.until && !slowCam, festBack = !!fc && t < fc.until + WAVE.zoomOut;
    // Después del remate: se aleja un poco (pullBack.zoom) y vuelve, corrida hacia donde salen volando. No con el
    // festejo (tiene su cámara), el FLOW (ya se aleja) ni al perder
    const PB = CAMERA.pullBack;
    if (this.pullPending && (!this.pullPending.slow || !slowCam)) {
      if (PB?.enabled && !fc && !this.powerCam && this.mode === 'playing') this.pullCam = { start: t, side: this.pullPending.side };
      this.pullPending = null;
    }
    let pull = 0;
    if (this.pullCam) {
      const k = Math.max(0, t - this.pullCam.start), E = Phaser.Math.Easing;
      if (fc || this.powerCam || this.mode !== 'playing' || (slowCam && k > 0)) pull = 0, this.pullCam = null;
      else if (k < PB.in) pull = E.Cubic.Out(k / PB.in);
      else if (k < PB.in + PB.hold) pull = 1;
      else if (k < PB.in + PB.hold + PB.back) pull = 1 - E.Sine.InOut((k - PB.in - PB.hold) / PB.back);
      else this.pullCam = null;
    }
    this.pullK = pull;
    const shiftTarget = slowCam ? this.slowSide * CAMERA.slowShift : festOn ? 0 : this.camSide * CAMERA.shift;
    this.camX += (shiftTarget - this.camX) * (slowCam ? 1 - Math.pow(1 - 0.15, dt * 60) : lerp);

    this.camPunch = Math.max(0, this.camPunch - CAMERA.punchDecay * dt);
    this.camHurt = Math.max(0, this.camHurt - CAMERA.hurtDecay * dt);
    const comboZoom = Math.min(CAMERA.comboZoomMax, this.combo * CAMERA.comboZoomPer);
    const target = CAMERA.baseZoom + comboZoom
      + (this.mode === 'over' ? CAMERA.gameOverZoom : 0)
      + (slowCam ? this.slowZoom : 0)
      + (festOn ? CAMERA.festejoZoom : 0)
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
      const k = slowCam ? CAMERA.slowLerp : festBack ? CAMERA.festejoLerp : 0.97;   // al rematar el zoom entra más rápido
      this.baseZoom += (target - this.baseZoom) * (1 - Math.pow(k, dt * 60));
    }
    // FLOW: en la pausa antes del salto todo tiembla, poquito al principio y cada vez más (carga de ki); al saltar se
    // corta. Px al azar en cada cuadro, sumados al encuadre de abajo (el shake de Phaser casi no se notaba)
    let kiX = 0, kiY = 0;
    if (this.powerCam && t >= this.powerCam.shakeAt && t < this.powerCam.jumpAt) {
      const P = this.powerCam, [a0, a1] = POWER.chargeShake, p = (t - P.shakeAt) / Math.max(0.05, P.jumpAt - P.shakeAt);
      const amp = Phaser.Math.Linear(a0, a1, p) / this.baseZoom;
      kiX = (Math.random() * 2 - 1) * amp; kiY = (Math.random() * 2 - 1) * amp;
    }
    // viewZoom: zoom solo para mirar (la barra del panel de debug), encima del de siempre; no cambia nada del juego
    const zoom = Phaser.Math.Linear(this.baseZoom + this.camPunch + this.camHurt, PB?.zoom ?? 1, this.pullK) * (this.viewZoom ?? 1);

    cam.setZoom(zoom);
    // Inclinación dramática durante la cámara lenta
    // (el FLOW, nunca: ni en la carga ni en la patada; pedido del usuario)
    const tiltTarget = this.powerCam ? 0 : slowCam ? this.slowTilt : 0;
    this.camTilt = (this.camTilt || 0) + (tiltTarget - (this.camTilt || 0)) * (1 - Math.pow(slowCam ? 0.9 : 0.85, dt * 60));
    // Flotación: vaivén suave, como de cámara en mano (ondas lentas de distinta frecuencia, con el reloj real)
    const fl = CAMERA.float, ft = this.time.now / 1000 * fl.speed;
    const wave = (a, b, c) => (Math.sin(ft * a + c) + 0.6 * Math.sin(ft * b + c * 2.3)) / 1.6;
    cam.rotation = this.camTilt + Phaser.Math.DegToRad(fl.tilt * wave(0.31, 0.73, 2.1));
    this.camKick = (this.camKick || 0) * Math.pow(CAMERA.kickDecay, dt * 60);
    // sigue a Duki con un poco de retraso (TRAVEL): se adelanta un poco en pantalla con el golpe y la cámara lo alcanza
    // (en el modo diablo lo sigue más rápido: con los deslizamientos largos se quedaba atrás)
    const camLerp = this.rage && RAGE.dash?.enabled ? RAGE.dash.camLerp : TRAVEL.camLerp;
    this.camTrack = (this.camTrack ?? 0) + ((PLAYER_X - W / 2) - (this.camTrack ?? 0)) * (1 - Math.pow(1 - camLerp, dt * 60));
    const pullX = this.pullK ? this.pullCam.side * PB.shift * this.pullK : 0;
    cam.scrollX = this.camTrack + this.camX + fl.x * wave(0.43, 1.07, 0) - this.camKick + kiX + pullX;
    // Mantiene fija la altura del pecho al hacer zoom, así los pies no se van de cuadro. En cámara lenta
    // (más zoom y franjas de cine) centra a Duki en la pantalla para que entre entero entre las franjas.
    // En el festejo también, con Duki entero.
    const blendK = !slowCam && festBack ? CAMERA.festejoLerp : 0.85;
    // la altura de encuadre cambia suave (de la cámara lenta al festejo daba un tirón)
    // (en cámara lenta sube con Duki cuando salta, salvo en el FLOW, que tiene su encuadre)
    const lift = this.powerCam ? 0 : (this.player.lift ?? 0) * CAMERA.slowLiftFollow;
    const focusTarget = slowCam ? (this.slowFocus ?? CAMERA.slowFocusY) - lift : festOn ? CAMERA.festejoFocusY : this.camFocus;
    if (focusTarget != null) this.camFocus = this.camFocus == null ? focusTarget : this.camFocus + (focusTarget - this.camFocus) * (1 - Math.pow(blendK, dt * 60));
    this.slowBlend = (this.slowBlend || 0) + ((slowCam || festOn ? 1 : 0) - (this.slowBlend || 0)) * (1 - Math.pow(blendK, dt * 60));
    const normalY = (CAMERA.focusY - H / 2) * (1 - 1 / zoom);
    cam.scrollY = Phaser.Math.Linear(normalY, (this.camFocus ?? CAMERA.slowFocusY) - H / 2, this.slowBlend)
      + fl.y * wave(0.37, 0.91, 1.4) + kiY;
    this.fitTextLayers();
  }

  // --- Efectos ---

  // Aro fino que se agranda y se desvanece (en el golpe común se sacó; queda en el CRITICAL!, pesados y remates)
  ring(x, y, color, size = 1) {
    const k = FX.scale * size;
    const ring = this.fxObj(this.add.circle(x, y, 20 * k)).setStrokeStyle(2.5 * k, pickTint(color), 0.9).setDepth(12);
    this.tweens.add({ targets: ring, scale: 3, alpha: 0, duration: 220, onComplete: () => ring.destroy() });
  }

  sparks(x, y, color, count) {
    const k = FX.scale;   // mismo tamaño general que los efectos de la hoja
    this.ring(x, y, color);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, d = Phaser.Math.Between(60, 150) * k;
      const s = this.fxObj(this.add.rectangle(x, y, Phaser.Math.Between(10, 22) * k, 5 * k, pickTint(color))).setDepth(12).setRotation(a);
      this.tweens.add({
        targets: s, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, alpha: 0, scaleX: 0.2,
        duration: Phaser.Math.Between(200, 320), ease: 'Cubic.out', onComplete: () => s.destroy(),
      });
    }
  }

  // Cartel que sale al pegar (¡REMATE!, puntos...): los textos en blanco y los números en amarillo (POPUP en config.js;
  // el color que se pasa ya no se usa). Aparece con un saltito, sube despacio, se queda legible y recién al final se va
  // Cartel de la jugada (¡REMATE!, ¡PODER!...): lo muestra UIScene arriba al centro, fuera del zoom de la cámara
  announce(text, size, color, at) { this.game.events.emit('announce', text, size, color, at); }

  // arriba de la cabeza de Duki (en el mundo; sube con él si salta): ahí salen FINISH! y CRITICAL!
  overHead = () => ({ x: this.player.sprite.x, y: FLOOR_Y - POPUP.headY - (this.player.lift ?? 0) });

  popup(x, y, text, color, size, useColor = false) {   // color: solo con useColor (si no, blanco o amarillo)
    // en cámara lenta solo queda el cartel de la jugada (FINISH!...): los demás no salen
    if (this.now() < this.slowUntil || this.powerCam) return;
    const num = /^[+\-]?\d/.test(text);
    // si quedaría arriba de lo que muestra la cámara (zoom de la cámara lenta), se baja hasta que entre
    const view = this.cameras.main.worldView;
    if (view.height > 0) y = Math.max(y, view.y + size * 0.9);
    const tx = this.fxObj(this.add.text(x, y, text, textStyle(size, useColor ? color : num ? POPUP.number : POPUP.text, 8, { font: num ? 'chico' : 'cartel' }))).setOrigin(0.5).setDepth(15).setScale(0.6);
    this.tweens.add({ targets: tx, scale: 1, duration: 160, ease: 'Back.out' });
    this.tweens.add({ targets: tx, y: y - POPUP.rise, duration: POPUP.time * 1000, ease: 'Sine.out' });
    this.tweens.add({ targets: tx, alpha: 0, delay: (POPUP.time - POPUP.fade) * 1000, duration: POPUP.fade * 1000, onComplete: () => tx.destroy() });
  }

  hud() {
    return {
      lives: this.lives, maxLives: PLAYER.lives, score: this.score, best: this.best,
      combo: this.combo, mult: this.mult(), power: this.power, kills: this.kills, maxCombo: this.maxCombo,
      newBest: this.newBest, mode: this.mode, wave: this.wave,
      challengesDone: this.challengesDone, challengesTotal: CHALLENGES.perRun,
    };
  }

  emitHud() { this.game.events.emit('hud', this.hud()); }
}
