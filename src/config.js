// Todos los números de gameplay en un solo lugar, para ajustar jugando.

export const H = 1080;
// El ancho se adapta a la proporción de la pantalla: 1920 en 16:9 y más ancho en celulares,
// así el juego ocupa todo el ancho (sin franjas negras) y las dos mitades para tocar llegan al borde.
export function calcWidth() {
  const aspect = typeof window !== 'undefined' ? window.innerWidth / window.innerHeight : 16 / 9;
  return Math.round(H * Math.min(2.4, Math.max(16 / 9, aspect)));
}
export const W = calcWidth();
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
  invulnAfterHit: 0.8,   // segundos de invulnerabilidad (y parpadeo) después de recibir un golpe
  blinkPeriod: 0.09,     // duración de cada parpadeo (prendido + apagado)
  // attackRange (alcance máximo, px desde el centro) se calcula al cargar: patada más larga + paso + medio enemigo.
};

// Qué golpe sale:
//   - Distancia: si el frente del enemigo está a menos de punchFront -> puños; si no -> patadas.
//   - Alternancia: cada tipo alterna sus variantes siempre (jab, cross, jab... / frontal, circular...).
//   - Timing: toques separados por menos de chainWindow arman la cadena; si se espera más, se corta.
//   - Remate: si el golpe va a matar y es el golpe nº finisherFrom (o más) de la cadena,
//     sale uppercut (puño) o patada giratoria, completos y con el resto del mundo en cámara lenta.
export const COMBO = {
  punchFront: 260,
  chainWindow: 0.7,
  finisherFrom: 3,
  slowmo: 0.2,           // velocidad del resto del mundo durante un remate
  overlap: 20,           // cuánto "entra" el puño o el pie en el enemigo
  maxStep: 60,           // paso máximo de Duki para alcanzar a un enemigo lejano
  stepSpeed: 1700,       // px/s del paso
  enemySlack: 30,        // lo que el enemigo puede acercarse solo para que el golpe calce justo
  maxPushBack: 60,       // si está demasiado cerca para ese golpe, se lo corre hacia atrás hasta esto
  sweepExtra: 220,       // la patada giratoria también vuela a los que estén hasta esta distancia detrás del primero
};

// Golpes. contactFrame (frame de mayor extensión) y reach (px desde los pies hasta la punta)
// se miden solos desde el atlas al cargar (BootScene). Se pueden forzar poniéndolos acá.
//   contactTime: segundos desde el toque hasta el contacto. La animación se acelera para llegar
//                (no se saltean frames) y después del contacto sigue a recoverSpeed.
//   finisher: se reproduce completo a 'speed' mientras el mundo va en cámara lenta.
export const STRIKES = {
  jab:     { key: 'jab',     type: 'punch', contactTime: 0.07, recoverSpeed: 1.4, damage: 1, knockback: 40 },
  cross:   { key: 'cross',   type: 'punch', contactTime: 0.07, recoverSpeed: 1.4, damage: 1, knockback: 60 },
  kick1:   { key: 'kick1',   type: 'kick',  contactTime: 0.09, recoverSpeed: 1.6, damage: 2, knockback: 90 },
  kick2:   { key: 'kick2',   type: 'kick',  contactTime: 0.09, recoverSpeed: 1.6, damage: 2, knockback: 110 },
  upper1:  { key: 'upper1',  type: 'punch', finisher: true, speed: 1.3, damage: 99, knockback: 300 },
  upper2:  { key: 'upper2',  type: 'punch', finisher: true, speed: 1.3, damage: 99, knockback: 300 },
  kickfin: { key: 'kickfin', type: 'kick',  finisher: true, speed: 1.3, damage: 99, knockback: 380, sweep: true },
};
export const CHAINS = {
  punch: ['jab', 'cross'],
  kick: ['kick1', 'kick2'],
};
export const FINISHERS = {
  punch: ['upper1', 'upper2'],   // al azar
  kick: ['kickfin'],
};

// Barra de poder: se carga pegando y se dispara tocando izquierda y derecha a la vez
// (en PC también con Espacio o flecha arriba). Vuela a todos los enemigos en pantalla.
export const POWER = {
  perHit: 0.035,         // carga por golpe que conecta (~28 golpes = llena)
  perKill: 0.02,         // extra por enemigo derrotado
  simulWindow: 0.14,     // segundos entre un lado y el otro para contar como "a la vez"
  speed: 1.3,            // velocidad de la animación (patada giratoria completa en cámara lenta)
};

export const ENEMY = {
  spawnOffset: 260,      // px fuera de pantalla donde aparecen
  contactDist: 190,      // distancia al centro desde la que pegan
  spacing: 100,          // separación entre enemigos que hacen fila del mismo lado
  recoilDist: 90,        // cuánto retroceden después de pegar
  recoverTime: 0.22,     // pausa después de pegar antes de volver a avanzar
  hurtTime: 0.16,        // aturdimiento al recibir un golpe
  rushDist: 560,         // desde esta distancia al centro, embisten (corren el último tramo)
  rushMul: 1.9,          // multiplicador de velocidad en la embestida
  halfWidth: 48,         // medio ancho del cuerpo (a escala 1): el frente es distancia - halfWidth
};

// hp: [mín, máx]. attackTime: lo que dura su golpe desde que arranca hasta que conecta.
// unlockKills: a partir de cuántas muertes empiezan a aparecer.
export const ENEMY_TYPES = {
  normal: { hp: [2, 3], speed: 300, attackTime: 0.42, color: 0xd1495b, scale: 1.0,  score: 100, unlockKills: 0,  weight: 6 },
  runner: { hp: [2, 2], speed: 580, attackTime: 0.32, color: 0xf6ae2d, scale: 0.92, score: 150, unlockKills: 4,  weight: 3 },
  tough:  { hp: [5, 6], speed: 230, attackTime: 0.46, color: 0x8e6bd1, scale: 1.12, score: 300, unlockKills: 10, weight: 2 },
  brute:  { hp: [8, 9], speed: 200, attackTime: 0.5,  color: 0x2e86ab, scale: 1.25, score: 500, unlockKills: 22, weight: 1.5 },
};

// La dificultad sube con la cantidad de enemigos derrotados.
export const DIFFICULTY = {
  spawnIntervalStart: 1.3,   // segundos entre apariciones al empezar
  spawnIntervalMin: 0.38,
  spawnDecay: 0.965,         // el intervalo se multiplica por esto en cada muerte
  speedMulPerKill: 0.012,
  speedMulMax: 1.8,
  attackMulPerKill: 0.007,   // los golpes enemigos se hacen más rápidos
  attackMulMin: 0.55,
  maxAlivePerSide: 5,
  doubleSpawnFromKills: 10,  // desde acá a veces entran de los dos lados a la vez
  doubleSpawnChance: 0.35,
  hurtPushBack: 90,          // cuánto se alejan los enemigos cercanos cuando te pegan (respiro)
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
  baseZoom: 1.12,     // zoom normal de juego
  introZoom: 1.75,    // zoom en la pantalla de inicio; al empezar la cámara se aleja hasta baseZoom
  introTime: 1.3,     // segundos que tarda en alejarse
  focusY: 700,        // altura que queda fija al hacer zoom (pecho del personaje)
  punchZoom: 0.035,   // zoom de impacto
  punchDecay: 0.35,   // por segundo
  hurtZoom: 0.12,
  hurtShake: 0.024,   // intensidad del temblor al recibir un golpe
  hurtDecay: 0.25,
  comboZoomPer: 0.0025,
  comboZoomMax: 0.08,
  gameOverZoom: 0.1,
  // Cámara lenta (remate o poder): zoom extra según cuántos enemigos hay en pantalla
  // (más enemigos -> más cerca), con algo de azar para que no sea siempre igual, e inclinación.
  slowZoomMin: 0.16,      // con 1 enemigo
  slowZoomMax: 0.4,       // con slowZoomCrowd o más
  slowZoomCrowd: 6,
  slowZoomRandom: 0.06,   // ± azar
  slowTiltMin: 2,         // grados
  slowTiltMax: 7,
  slowShift: 150,         // la cámara se corre hacia el lado del golpe
  slowLerp: 0.85,
  // Poder: se acerca durante la patada lenta, al impacto se aleja más que lo normal y vuelve
  powerZoomIn: 0.38,      // extra sobre baseZoom mientras carga
  powerZoomOut: 0.86,     // zoom (absoluto) al alejarse en el impacto
  powerOutTime: 0.35,
  powerHold: 0.6,
  powerBackTime: 0.9,         // qué tan rápido entra (más bajo = más rápido)
  hitstop: 0.055,     // congelado de enemigos al conectar
};
