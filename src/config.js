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
export const ANIM_LOOP = { idle: 24, walk: 24 };   // animaciones en loop y su fps (la guardia nueva va a 24)

export const PLAYER = {
  scale: 1,
  lives: 3,
  invulnAfterHit: 0.8,   // segundos de invulnerabilidad después de recibir un golpe
  blinkTime: 0.4,        // segundos de parpadeo con transparencia al recibir un golpe (más corto que la invulnerabilidad)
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
  // Remates en cámara lenta solo a veces (si no, cortan mucho el ritmo). El resto sale a velocidad normal.
  slowChance: 0.3,       // probabilidad de cámara lenta en un remate...
  slowMinGap: 5,         // ...si pasaron al menos estos segundos desde la última
  slowMaxGap: 14,        // pasado este tiempo sin cámara lenta, el próximo remate la tiene seguro (el 1º de la partida también)
};

// Golpe pesado: cada 'every' golpes seguidos de la cadena sale un uppercut o una patada giratoria
// a velocidad normal aunque no mate (más daño y más empujón). La giratoria también barre.
export const HEAVY = {
  every: 4,
  contactTime: { punch: 0.12, kick: 0.15 },   // un poco más que los golpes comunes: son movimientos largos
  recoverSpeed: 1.6,
  damage: { punch: 2, kick: 3 },
};

// Golpes. contactFrame (frame de mayor extensión) y reach (px desde los pies hasta la punta)
// se miden solos desde el atlas al cargar (BootScene). Se pueden forzar poniéndolos acá.
//   contactTime: segundos desde el toque hasta el contacto. La animación se acelera para llegar
//                (no se saltean frames) y después del contacto sigue a recoverSpeed.
//   finisher: uppercut/giratoria. Como remate en cámara lenta (slow) se reproduce completo a 'speed';
//             si no, sale a velocidad normal con HEAVY.contactTime.
export const STRIKES = {
  jab:     { key: 'jab',     type: 'punch', contactTime: 0.07, recoverSpeed: 1.4, damage: 1, knockback: 40 },
  cross:   { key: 'cross',   type: 'punch', contactTime: 0.07, recoverSpeed: 1.4, damage: 1, knockback: 60 },
  kick1:   { key: 'kick1',   type: 'kick',  contactTime: 0.09, recoverSpeed: 1.6, damage: 2, knockback: 90 },
  kick2:   { key: 'kick2',   type: 'kick',  contactTime: 0.09, recoverSpeed: 1.6, damage: 2, knockback: 110 },
  upper1:  { key: 'upper1',  type: 'punch', finisher: true, speed: 1.3, damage: 99, knockback: 300 },
  kickfin: { key: 'kickfin', type: 'kick',  finisher: true, speed: 1.3, damage: 99, knockback: 380, sweep: true },
  // Animaciones nuevas (videos de Magnific): ver ACCIONES más abajo para cuándo sale cada una
  // uno-dos con paso: jab y directo en una animación, dos impactos (contactFrame y contactFrame2, medidos al cargar)
  uno_dos:        { key: 'uno_dos',        type: 'punch', contactTime: 0.08, recoverSpeed: 1.3, damage: 1, knockback: 30, hits: 2, knockback2: 80 },
  pina_baja:      { key: 'pina_baja',      type: 'punch', contactTime: 0.1,  recoverSpeed: 1.5, damage: 1, knockback: 70, step: 210 },   // se tira adelante: paso largo (al de la guardia lo empujan sus bloqueos)
  frontal_arriba: { key: 'frontal_arriba', type: 'kick',  contactTime: 0.16, recoverSpeed: 1.1, damage: 2, knockback: 100 },   // más lenta: que se vea la patada (el saltarín queda enganchado en el aire mientras)
  volado:         { key: 'volado',         type: 'punch', finisher: true, speed: 1.3, damage: 99, knockback: 300 },
  backfist:       { key: 'backfist',       type: 'punch', finisher: true, speed: 1.3, damage: 99, knockback: 300, step: 120 },   // gira y se mete: paso más largo (pega corto)
  patada_alta:    { key: 'patada_alta',    type: 'kick',  finisher: true, speed: 1.3, damage: 99, knockback: 340 },
  lateral_larga:  { key: 'lateral_larga',  type: 'kick',  finisher: true, speed: 1.3, damage: 99, knockback: 340 },
  voladora:       { key: 'voladora',       type: 'kick',  finisher: true, speed: 1.3, damage: 99, knockback: 420, heavyRecover: 0.8 },   // la caída del salto, más lenta
  // el impacto en lo más alto del giro (cuadro 18), no cuando cae con la pierna más estirada (26, lo que mediría solo)
  giratoria_aire: { key: 'giratoria_aire', type: 'kick',  finisher: true, speed: 1.3, damage: 99, knockback: 380, sweep: true, contactFrame: 18 },
  rodillazo:      { key: 'rodillazo',      type: 'kick',  contactTime: 0.1,  recoverSpeed: 1.4, damage: 2, knockback: 120 },
};
export const CHAINS = {
  punch: ['jab', 'cross'],
  kick: ['kick1', 'kick2'],
};
export const FINISHERS = {      // golpe pesado (cada HEAVY.every) y remate: uno al azar entre los que llegan al enemigo
  punch: ['upper1', 'volado', 'backfist'],
  kick: ['kickfin', 'patada_alta', 'lateral_larga', 'voladora'],
};

// Cuándo salen las acciones especiales (animaciones nuevas)
// Efectos de la hoja de efectos (tools/fx.mjs): tamaño general de todos
export const FX = {
  scale: 0.72,
};

export const ACCIONES = {
  turnClearDist: 700,     // tocar el otro lado sin enemigos (ni botellas ni fans) a menos de esto: solo se da vuelta
  longPunch: 70,          // enemigo hasta esto más lejos que punchFront: uno-dos con paso (en vez de patada)
  guardBreak: 'pina_baja',     // el golpe que termina de romper la guardia (pega por debajo del brazo)
  antiJump: 'frontal_arriba',  // contra el saltarín en el piso
  // interceptar al saltarín de frente en el aire: Duki salta y lo patea (golpe común, no remate)
  // Duki salta en el lugar; el saltarín no se congela: sigue su salto y la patada se acelera o se demora para que
  // el pie llegue justo cuando pasa a meetDist del centro (entre minWindup y maxWindup s; si tocás temprano, Duki
  // se queda agachado un poco más antes de saltar)
  antiAir: { key: 'voladora', meetDist: 260, minWindup: 0.07, maxWindup: 0.55,
    strike: { finisher: false, contactTime: 0.16, recoverSpeed: 0.8, damage: 2, knockback: 200, step: 0 } },   // la caída, más lenta
  power: 'giratoria_aire',     // el PODER
  escape: 'rodillazo',    // al zafar del agarre
  // festeja (jefe derrotado, oleada nueva) si no hay enemigos más cerca que clearDist: empieza 'delay' s después del
  // golpe (o cuando termina la cámara lenta), se ve completo y se queda 'hold' s en la pose final; después el cartel
  festejo: { clearDist: 700, delay: 0.45, hold: 0.8 },
  // golpe recibido: animación según dónde le pegan (la botella, a la cara; el agarrador al no zafar, al cuerpo;
  // un enemigo, al azar). Un toque la corta.
  hurt: { cara: 'golpe_cara', cuerpo: 'golpe_cuerpo' },
  hurtSpeed: 1.2,
  // remate de piña: uppercut a los más altos que Duki (escala >= tallScale: agarrador, duro, bruto, jefe), puño giratorio al resto
  punchByHeight: { tallScale: 1.1, tall: 'upper1', normal: 'backfist' },
};

// Barra de poder: se carga pegando y se dispara tocando izquierda y derecha a la vez
// (en PC también con Espacio o flecha arriba). Vuela a todos los enemigos en pantalla.
export const POWER = {
  perHit: 0.018,         // carga por golpe que conecta (~55 golpes = llena)
  perKill: 0.012,        // extra por enemigo derrotado
  holdTime: 0.3,         // hay que mantener apretados los dos lados a la vez este tiempo (así no sale solo por tocar rápido)
  speed: 1.3,            // velocidad de la animación (patada giratoria completa en cámara lenta)
};

// Furia: cuando te acosan muchos enemigos, Duki se acelera unos segundos y deja una estela de fantasmas.
export const RAGE = {
  // Se activa cuando te rodean de cerca: closeTotal enemigos pegados (de los dos lados, al menos uno
  // de cada uno) durante surroundTime segundos seguidos. Enemigos entrando a pantalla no cuentan.
  closeDist: 340,        // "pegado": a menos de esta distancia del centro (fila: 190, 290, ...)
  closeTotal: 4,
  surroundTime: 0.4,
  duration: 4,           // segundos
  extendPerKill: 0.25,   // cada muerte durante la furia la estira
  maxDuration: 6,
  cooldown: 12,          // segundos desde que termina hasta que se puede volver a activar
  speed: 1.5,            // los golpes de Duki llegan antes y recupera más rápido
  worldMul: 0.75,        // el resto del mundo un poco más lento: el contraste da la sensación de velocidad
  zoom: 0.04,
  ghostEvery: 0.035,     // cada cuánto queda un fantasma
  ghostLife: 0.24,       // lo que tarda en desvanecerse
  ghostAlpha: 0.55,
  ghostTint: 0xff4a3a,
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
  // Los golpes pesados, remates y el poder rompen la guardia de una y pegan igual.
  // Guardia (tipo con guardHits): hay que pegarle guardHits golpes seguidos para romperla; cada golpe
  // bloqueado lo deja "en guardia" counterWindow segundos: si en ese tiempo no le volvés a pegar,
  // o pegás para el otro lado, contraataca rápido (counterTime). Rota, queda abierta guardOpen segundos.
  guardOpen: 1.2,
  guardKnock: 20,
  counterWindow: 0.6,
  counterTime: 0.36,
  // Amague (tipo con feints): frena justo afuera del alcance y hace como que pega; si tocás, pegás al aire
  feintMargin: 60,       // px más allá del alcance de Duki donde frena a amagar
  feintTime: 0.34,
  feintBack: 50,         // al terminar el amague da un saltito atrás
  // Tirador (bottles): se queda cerca del borde por donde entró (a throwEdge px del borde visible, ver
  // throwDist() en Enemy.js) y tira botellas cada throwEvery s; cuando se le acaban, entra a pegar
  throwEdge: 110,
  throwEvery: 1.7,
  throwWind: 0.3,        // lo que tarda el movimiento de tirar
  // Saltarín (jumps): a jumpDist salta por encima de Duki y cae del otro lado
  jumpDist: 420,
  jumpTime: 0.7,
  jumpHeight: 420,
  interceptFrom: 0,   // de frente en el aire se lo puede interceptar (patada hacia arriba) en este tramo del salto
  interceptTo: 0.18,    // (fracción del salto; más tarde ya está casi encima: la patada no lo alcanzaría de frente)
};

// Anti-spam: errar seguido hace trastabillar a Duki (un error suelto no se castiga)
export const SPAM = {
  whiffs: 3,             // golpes al aire...
  window: 0.8,           // ...dentro de este tiempo (errar de vez en cuando no se castiga; spamear sin parar sí)
  fromKills: 10,         // antes de esta cantidad de muertes el spam no trae fans (el principio es para aprender)
  stumble: false,        // trastabillar (desactivado por ahora: alcanza con los fans)
  stumbleTime: 0.5,      // segundos sin poder pegar
};

// Golpe perfecto: pegarle justo cuando arranca su ataque
export const PERFECT = {
  window: 0.1,           // segundos desde que el enemigo empezó a pegar
  score: 50,
  power: 0.03,
};

// Agarrador (grab): si su golpe conecta te agarra; hay que tocar 'taps' veces (cualquier lado) en 'time' s
export const GRAB = {
  taps: 7,
  time: 1.6,
  throwDamage: 1,
  pincerType: 'grabber', // el compañero de la pinza: otro agarrador del lado contrario
  pairChance: 0.3,       // la presentación siempre es en pareja; después, solo a veces
  pincerDelay: 0.35,     // llega este tiempo después que el primero (mientras peleás con uno, el otro te agarra)
};

// Botellas del tirador: tocás su lado cuando viene y la devolvés (le pega a él)
export const BOTTLE = {
  speed: 720,            // casi en línea recta hacia Duki, girando hacia adelante
  backSpeed: 1000,       // devuelta: un poco más rápido, derecha y con un solo giro completo hasta el tirador
  drop: 70,              // cuánto baja en todo el viaje (de la mano del tirador al pecho de Duki)
  spin: 16,              // rad/s de ida
  throwFrom: 120,        // sale de la mano, esto por delante del tirador
  deflectRange: 215,     // se devuelve de jab, solo cuando llega al alcance del puño (~0,19 s): antes es golpe al aire, después te pega
  hitDist: 80,           // a esta distancia te pega
  size: 88,              // alto de la botella en pantalla (px)
  damage: 3,
};

// Fans que cruzan a sacarse una foto: no hay que pegarles (castiga tocar a ciegas)
export const BYSTANDER = {
  fromKills: 5,
  chance: 0.04,          // probabilidad normal en cada aparición (como mucho uno cada 'cooldown' s)
  cooldown: 20,
  // Sobre todo aparece cuando hacés spam (ver SPAM): entra uno corriendo del lado que tocabas
  runInSpeed: 900,
  spamStopDist: [240, 320],
  speed: 200,
  fleeSpeed: 750,
  spawnOffset: 200,
  stopDist: [280, 400],
  poseTime: [1.6, 2.6],
  powerLoss: 0.25,
  scoreLoss: 300,
  lifeLoss: true,        // pegarle a un fan saca una vida (al de la selfie no: solo te quedás sin la foto)
  killGrace: 0.3,        // s después de matar de un lado en que un toque ahí no le pega al fan (sale al aire)
  hitSlack: 20,          // al fan le pega si está a menos que el alcance de la patada + su medio cuerpo + esto (sin paso)
};

// Fan de la selfie (da vida): a veces, si te falta vida, entra un fan que se queda lejos sacándote fotos
// mientras peleás. Cuando no queda ningún enemigo cerca, viene corriendo, se saca una selfie con Duki
// (+1 vida) y se va corriendo. Si le pegás antes, se va sin foto.
export const SELFIE = {
  chance: 0.05,          // por enemigo derrotado, si te falta vida
  cooldown: 25,          // segundos mínimos entre uno y otro
  edge: 150,             // espera a esta distancia del borde visible por donde entró
  walkSpeed: 320,
  flashEvery: 0.55,      // fotos de lejos
  clearDist: 560,        // se acerca cuando no hay ningún enemigo más cerca que esto
  minWait: 1.2,          // espera al menos esto antes de acercarse
  maxWait: 16,           // si nunca te sacás de encima a los enemigos, se va sin foto
  rushSpeed: 1100,
  selfieDist: 175,       // dónde se para al lado de Duki
  selfieTime: 0.9,       // la foto sale a la mitad
};

// Jefe cada 'every' muertes (más vida cada vez). Mientras está, aparecen menos enemigos.
export const BOSS = {
  every: 50,
  hpPerBoss: 10,
  // Entra solo (con la pantalla vacía) y pelea mano a mano hasta perder parte de la vida; recién ahí
  // se suman enemigos de a uno, cada vez más seguido a medida que pierde vida
  minionsBelow: 0.67,
  spawnSlow: 2,          // el intervalo de aparición se multiplica por esto
  maxPerSide: 2,
  kbMul: 0.4,            // empujón reducido
  armorHits: 3,          // mientras pega, recién lo interrumpe este número de golpes comunes (los pesados, siempre)
};

// Oleadas: cada 'every' muertes cartel y cambio de color del fondo (hora del día)
export const WAVE = {
  every: 25,
  rest: 2.5,             // segundos de respiro sin apariciones al empezar cada oleada (y al derrotar al jefe)
  tints: [[0xff7a3a, 0.2], [0xff2f6d, 0.18], [0x3affc8, 0.14], [0x3a6bff, 0.22], [0xffd166, 0.16]],
};

// Desafíos: 'perRun' al azar por partida; cada uno da 'bonus' puntos
// Desactivados: el juego se aprende jugando, sin textos que expliquen
export const CHALLENGES = {
  enabled: false,
  perRun: 3,
  bonus: 1000,
  totalKey: 'dkfter.challenges',
  list: [
    { stat: 'streak',    goal: 15, text: 'MATÁ 15 SIN QUE TE PEGUEN' },
    { stat: 'finishers', goal: 5,  text: 'HACÉ 5 REMATES' },
    { stat: 'guards',    goal: 3,  text: 'ROMPÉ 3 GUARDIAS' },
    { stat: 'perfects',  goal: 5,  text: 'METÉ 5 PERFECTOS' },
    { stat: 'deflects',  goal: 2,  text: 'DEVOLVÉ 2 BOTELLAS' },
    { stat: 'combo',     goal: 40, text: 'COMBO DE 40' },
    { stat: 'powers',    goal: 2,  text: 'USÁ EL PODER 2 VECES' },
    { stat: 'escapes',   goal: 1,  text: 'ZAFÁ DE UN AGARRE' },
    { stat: 'rages',     goal: 2,  text: 'ENTRÁ EN FURIA 2 VECES' },
    { stat: 'bosses',    goal: 1,  text: 'DERROTÁ A UN JEFE' },
    { stat: 'kills',     goal: 80, text: 'DERROTÁ 80 ENEMIGOS' },
  ],
};

// hp: [mín, máx]. attackTime: lo que dura su golpe desde que arranca hasta que conecta.
// unlockKills: a partir de cuántas muertes empiezan a aparecer.
// feints: [mín, máx] amagues antes de pegar. guard: se cubre (ver ENEMY.guardOpen).
// intro: tipo especial. La primera vez en la partida entra solo (se espera a que se vacíe la pantalla y no
// aparece nadie más hasta derrotarlo): se aprende jugándolo, sin textos. Después nunca hay dos del mismo a la vez.
export const ENEMY_TYPES = {
  normal: { hp: [2, 3], speed: 300, attackTime: 0.42, color: 0xd1495b, scale: 1.0,  score: 100, unlockKills: 0,  weight: 6 },
  runner: { hp: [2, 2], speed: 580, attackTime: 0.32, color: 0xf6ae2d, scale: 0.92, score: 150, unlockKills: 5,  weight: 3 },
  feint:  { hp: [2, 3], speed: 340, attackTime: 0.36, color: 0xe86fd0, scale: 0.96, score: 200, unlockKills: 8,  weight: 2, intro: true, feints: [1, 2] },
  guard:  { hp: [3, 4], speed: 260, attackTime: 0.44, color: 0x3fa34d, scale: 1.05, score: 250, unlockKills: 14, weight: 2, intro: true, guard: true, guardHits: [2, 3] },
  thrower: { hp: [2, 2], speed: 300, attackTime: 0.42, color: 0xb5651d, scale: 0.98, score: 200, unlockKills: 20, weight: 1.5, intro: true, bottles: [2, 3] },
  jumper:  { hp: [2, 2], speed: 420, attackTime: 0.36, color: 0x29e7cd, scale: 0.9,  score: 200, unlockKills: 28, weight: 1.5, intro: true, jumps: true },
  // El agarrador entra en pinza con otro agarrador del lado contrario. Mientras camina los golpes comunes no lo
  // frenan (walkArmor) y su golpe aguanta uno común (armorHits): mientras peleás con uno, el otro te agarra
  grabber: { hp: [4, 5], speed: 280, attackTime: 0.5,  color: 0x7d8597, scale: 1.15, score: 300, unlockKills: 36, weight: 1.3, intro: true, grab: true, armor: true, armorHits: 2, walkArmor: true },
  tough:  { hp: [5, 6], speed: 230, attackTime: 0.46, color: 0x8e6bd1, scale: 1.12, score: 300, unlockKills: 42, weight: 2 },
  brute:  { hp: [8, 9], speed: 200, attackTime: 0.5,  color: 0x2e86ab, scale: 1.25, score: 500, unlockKills: 55, weight: 1.5 },
  // El jefe no sale al azar (unlockKills Infinity): aparece cada BOSS.every muertes
  boss:    { hp: [40, 40], speed: 170, attackTime: 0.5, color: 0xb3001b, scale: 1.45, score: 3000, unlockKills: Infinity, weight: 0,
             guard: true, guardHits: [3, 3], guardOpen: 0.8, feints: [1, 2], armor: true, boss: true },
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
  hurtShake: 0.015,   // intensidad del temblor al recibir un golpe
  hurtShakeTime: 0.28, // duración del temblor (s)
  hurtDecay: 0.25,
  comboZoomPer: 0.0025,
  comboZoomMax: 0.08,
  gameOverZoom: 0.1,
  // Cámara lenta (remate o poder): zoom extra al azar entre slowZoomMin y slowZoomMax (cada vez distinto:
  // al menos slowZoomMinDiff del anterior), un poco más cerca con más enemigos, e inclinación.
  slowZoomMin: 0.35,      // plano entero
  slowZoomMax: 0.95,      // plano cerrado (de la cabeza a la cintura)
  slowZoomMinDiff: 0.18,
  slowZoomCrowd: 6,       // con tantos enemigos o más, slowZoomCrowdBonus extra
  slowZoomCrowdBonus: 0.1,
  slowFullBody: 0.45,     // hasta este zoom extra Duki entra entero entre las franjas; más cerca, se encuadra la cara
  slowTiltMin: 2,         // grados
  slowTiltMax: 7,
  slowShift: 150,         // la cámara se corre hacia el lado del golpe
  slowFocusY: 690,        // en cámara lenta esta altura (centro de Duki) queda en el medio de la pantalla, entre las franjas
  slowFocusCloseY: 600,   // ...y en el plano más cerrado, esta (pecho y cara)
  slowLerp: 0.85,
  // Poder: se acerca durante la patada lenta, al impacto se aleja más que lo normal y vuelve
  powerZoomIn: 0.38,      // extra sobre baseZoom mientras carga
  powerZoomOut: 0.86,     // zoom (absoluto) al alejarse en el impacto
  powerOutTime: 0.35,
  powerHold: 0.6,
  powerBackTime: 0.9,         // qué tan rápido entra (más bajo = más rápido)
  hitstop: 0.055,     // congelado de enemigos al conectar
};
