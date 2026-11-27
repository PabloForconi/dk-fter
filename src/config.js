// Todos los números de gameplay en un solo lugar, para ajustar jugando.

export const W = 1920;
export const H = 1080;
export const FLOOR_Y = 900;          // línea donde apoyan los pies
export const HORIZON_Y = 760;        // donde termina la calle y empiezan los edificios
export const PLAYER_X = W / 2;

// Pivote en los pies (viene en meta.pivot del atlas; esto es por si falta)
export const PIVOT_FALLBACK = { x: 0.3082, y: 0.9836 };

// Cantidad de frames: sale de public/assets/duki.json (meta.counts). Acá solo fps y loop.
export const ANIM_FPS = 24;
export const ANIM_LOOP = { idle: 12, walk: 24 };   // animaciones en loop y su fps

export const PLAYER = {
  scale: 1,
  lives: 3,
  attackRange: 370,      // px desde el centro: un enemigo más cerca que esto se puede golpear
  stepRange: 520,        // si está más lejos que attackRange pero dentro de esto, Duki da un paso y pega
  whiffRecovery: 0.38,   // segundos sin poder atacar después de pegarle al aire
  invulnAfterHit: 1.0,   // segundos de invulnerabilidad después de recibir un golpe
  walkSpeed: 220,        // px/s en la entrada caminando (igual que el prototipo2 para que no patinen los pies)
  introFrom: 430,        // px a la izquierda del centro donde arranca la entrada
};

// Qué golpe sale:
//   - Distancia: enemigo a menos de punchReach -> puños; más lejos (o con paso) -> patadas.
//   - Timing: si el toque llega antes de chainWindow desde el anterior, la cadena sigue
//     y alterna la variante (jab/cross, frontal/circular). Si no, vuelve a la primera.
//   - Remate: si el golpe va a matar y es el golpe nº finisherFrom (o más) de la cadena,
//     sale uppercut (puño) o patada giratoria con cámara lenta.
export const COMBO = {
  punchReach: 255,
  chainWindow: 0.7,
  finisherFrom: 3,
  slowmo: 0.2,           // velocidad del resto del mundo durante un remate
  slowmoTail: 0.25,      // segundos que dura la cámara lenta después del impacto del remate
};

// startFrame: desde dónde arranca la animación (se saltea parte de la preparación).
// contactFrame: frame donde el golpe llega más lejos; ahí se aplica el impacto.
// Tiempo hasta el impacto = (contactFrame - startFrame) / (24 * speed).
export const STRIKES = {
  jab:     { key: 'jab',     type: 'punch', startFrame: 1,  contactFrame: 4,  speed: 1.3, damage: 1, knockback: 40 },
  cross:   { key: 'cross',   type: 'punch', startFrame: 1,  contactFrame: 4,  speed: 1.3, damage: 1, knockback: 60 },
  kick1:   { key: 'kick1',   type: 'kick',  startFrame: 6,  contactFrame: 10, speed: 1.6, damage: 2, knockback: 90 },
  kick2:   { key: 'kick2',   type: 'kick',  startFrame: 9,  contactFrame: 15, speed: 1.8, damage: 2, knockback: 110 },
  upper1:  { key: 'upper1',  type: 'punch', startFrame: 8,  contactFrame: 16, speed: 1.1, damage: 99, knockback: 300, finisher: true },
  upper2:  { key: 'upper2',  type: 'punch', startFrame: 6,  contactFrame: 13, speed: 1.1, damage: 99, knockback: 300, finisher: true },
  kickfin: { key: 'kickfin', type: 'kick',  startFrame: 14, contactFrame: 26, speed: 1.3, damage: 99, knockback: 380, finisher: true },
};
export const CHAINS = {
  punch: ['jab', 'cross'],
  kick: ['kick1', 'kick2'],
};
export const FINISHERS = {
  punch: ['upper1', 'upper2'],   // al azar
  kick: ['kickfin'],
};

export const ENEMY = {
  spawnOffset: 260,      // px fuera de pantalla donde aparecen
  contactDist: 190,      // distancia al centro desde la que pegan
  spacing: 100,          // separación entre enemigos que hacen fila del mismo lado
  recoilDist: 90,        // cuánto retroceden después de pegar
  recoverTime: 0.35,     // pausa después de pegar antes de volver a avanzar
  hurtTime: 0.22,        // aturdimiento al recibir un golpe
};

// hp: [mín, máx]. attackTime: lo que dura su golpe desde que arranca hasta que conecta.
// unlockKills: a partir de cuántas muertes empiezan a aparecer.
export const ENEMY_TYPES = {
  normal: { hp: [2, 3], speed: 240, attackTime: 0.5,  color: 0xd1495b, scale: 1.0,  score: 100, unlockKills: 0,  weight: 6 },
  runner: { hp: [2, 2], speed: 480, attackTime: 0.38, color: 0xf6ae2d, scale: 0.92, score: 150, unlockKills: 8,  weight: 3 },
  tough:  { hp: [5, 6], speed: 190, attackTime: 0.55, color: 0x8e6bd1, scale: 1.12, score: 300, unlockKills: 20, weight: 2 },
  brute:  { hp: [8, 9], speed: 160, attackTime: 0.6,  color: 0x2e86ab, scale: 1.25, score: 500, unlockKills: 40, weight: 1 },
};

// La dificultad sube con la cantidad de enemigos derrotados.
export const DIFFICULTY = {
  spawnIntervalStart: 2.0,   // segundos entre apariciones al empezar
  spawnIntervalMin: 0.55,
  spawnDecay: 0.975,         // el intervalo se multiplica por esto en cada muerte
  speedMulPerKill: 0.008,
  speedMulMax: 1.6,
  attackMulPerKill: 0.005,   // los golpes enemigos se hacen más rápidos
  attackMulMin: 0.65,
  maxAlivePerSide: 4,
  doubleSpawnFromKills: 25,  // desde acá a veces entran de los dos lados a la vez
  doubleSpawnChance: 0.25,
};

export const SCORE = {
  hit: 10,
  comboStep: 10,     // cada 10 golpes de combo sube el multiplicador
  maxMult: 8,
  bestKey: 'dkfter.best',
};

export const CAMERA = {
  shift: 70,          // cuánto se corre la cámara hacia el lado del ataque (genera el parallax)
  shiftLerp: 0.07,
  idleReturn: 1.2,    // segundos sin tocar para volver al centro
  focusY: 700,        // altura que queda fija al hacer zoom (pecho del personaje)
  punchZoom: 0.035,   // zoom de impacto
  punchDecay: 0.35,   // por segundo
  hurtZoom: 0.12,
  hurtDecay: 0.25,
  comboZoomPer: 0.0025,
  comboZoomMax: 0.1,
  gameOverZoom: 0.12,
  finisherZoom: 0.14, // acercamiento durante un remate
  hitstop: 0.055,     // congelado de enemigos al conectar
};
