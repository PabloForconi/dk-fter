// Todos los números de gameplay en un solo lugar, para ajustar jugando.

export const W = 1920;
export const H = 1080;
export const FLOOR_Y = 900;          // línea donde apoyan los pies
export const HORIZON_Y = 760;        // donde termina la calle y empiezan los edificios
export const PLAYER_X = W / 2;

// Pivote en los pies (viene en meta.pivot del atlas; esto es por si falta)
export const PIVOT_FALLBACK = { x: 0.3032, y: 0.9929 };

export const ANIMS = {
  idle: { count: 48, fps: 12, loop: true },
  jab:  { count: 13, fps: 24 },
  kick: { count: 31, fps: 24 },
};

export const PLAYER = {
  scale: 1,
  lives: 3,
  attackRange: 360,      // px desde el centro: un enemigo más cerca que esto se puede golpear
  lunge: 26,             // pequeño avance visual al pegar
  whiffRecovery: 0.38,   // segundos sin poder atacar después de pegarle al aire
  invulnAfterHit: 1.0,   // segundos de invulnerabilidad después de recibir un golpe
};

// El golpe depende del tiempo desde el toque anterior que conectó:
//   menos de fastWindow           -> piña (tocar rápido encadena piñas)
//   entre fastWindow y resetAfter -> patada (la pausa justa)
//   más de resetAfter             -> la cadena se reinicia y vuelve a piña
export const COMBO = {
  fastWindow: 0.26,
  resetAfter: 0.75,
};

export const STRIKES = {
  jab:  { key: 'jab',  anim: 'jab',  speed: 1.4, damage: 1, knockback: 45,  label: 'PIÑA' },
  kick: { key: 'kick', anim: 'kick', speed: 1.9, damage: 2, knockback: 120, label: 'PATADA' },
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
  hitstop: 0.055,     // congelado de enemigos al conectar
};
