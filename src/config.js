// Todos los números de gameplay en un solo lugar, para ajustar jugando.

export const H = 1080;
// El ancho se adapta a la proporción de la pantalla: 1920 en 16:9 y más ancho en celulares,
// así el juego ocupa todo el ancho (sin franjas negras) y las dos mitades para tocar llegan al borde.
export function calcWidth() {
  let aspect = typeof window !== 'undefined' ? window.innerWidth / window.innerHeight : 16 / 9;
  if (!Number.isFinite(aspect)) aspect = 16 / 9;   // ventana de 0x0 (pestaña oculta): si no, W sale NaN
  return Math.round(H * Math.min(2.4, Math.max(16 / 9, aspect)));
}
export const W = calcWidth();
export const FLOOR_Y = 900;          // línea donde apoyan los pies
// Dónde está Duki en el mundo: arranca en el centro y con TRAVEL avanza con cada golpe (setPlayerX). Es un "let"
// exportado: los módulos que lo importan leen siempre el valor actual (todas las distancias se miden desde acá)
export let PLAYER_X = W / 2;
export function setPlayerX(x) { PLAYER_X = x; }

// Avance con cada golpe (prueba): Duki se corre hacia el lado del golpe y se queda ahí (no vuelve al centro); la cámara
// lo sigue con un poco de retraso y el fondo se mueve con su parallax. Para que no se vaya lejos, pasado 'soft' px del
// centro del escenario los golpes hacia afuera avanzan cada vez menos (nada en 'limit') y los enemigos aparecen más del
// lado que lo trae de vuelta ('bias': a 'limit', 0.5 + bias/2 de probabilidad del lado del centro)
export const TRAVEL = {
  enabled: true,
  // (v0.24: 30/60/50/90/15 con soft 100: casi no se movía del centro; v0.24.1: 45/75/130/20)
  // px que avanza cada golpe (pesado y remate: heavy; al aire, whiff). Lo que no puede avanzar antes del golpe (el
  // enemigo está pegado) lo avanza después del contacto, siguiendo al enemigo hasta donde lo empujó (follow)
  punch: 60, kick: 100, heavy: 160, whiff: 0,   // al aire no avanza: solo si conecta (pedido del usuario)
  soft: 220,
  limit: 600,
  bias: 0.7,
  followTime: 0.2,       // s del avance después del contacto (follow)
  camLerp: 0.05,         // cuánto se acerca la cámara a Duki por cuadro (a 60 fps): menos, más retraso
  moveTime: 0.12,        // s mínimos del deslizamiento cuando no hay paso (se ve el avance)
};

// Fondo: capas del PSD del usuario (tools/psd.mjs + tools/fondo.mjs → public/assets/fondos/<nombre>/)
export const BACKGROUND = {
  name: 'bg_01',
  rangeMarks: false,  // la zona de alcance en el piso (franja clara y corchetes en los bordes): apagada a pedido del usuario
  scale: 0.52,        // tamaño del arte en el juego (bg_01 es de 4000x2400, bg_01c.psd): la pared (283 px) mide en pantalla
  //                     lo mismo que la del primer fondo (182 px a 0.8). Más ancho que el anterior (3344): casi no hace falta espejar
  // el cielo va aparte, más abajo para que se vea la luna (está arriba a la izquierda del dibujo, casi en el borde):
  // 'top' es la altura del borde de arriba del cielo en el juego. Alrededor se completa espejado sin repetir la
  // luna (ver drawSky en Background.js): mirrorUp px del PSD para arriba (sobre las columnas 'moon' de la luna,
  // solo de a moonTop px, que no la tocan) y a la izquierda la franja de mirrorLeft px de antes de la luna.
  sky: { layer: 'cielo', scale: 0.52, top: 40, mirrorUp: 400, mirrorLeft: 480, moon: [720, 980], moonTop: 60 },
  groundLine: 1602,   // altura en el PSD donde termina la pared y empieza el piso...
  groundY: 770,       // ...y donde cae en el juego (los pies están en FLOOR_Y)
  // parallax de cada capa (scrollFactor: 0 = quieta, 1 = se mueve con la cámara) y su profundidad de dibujo
  layers: {
    cielo: [0.05, 0], ciudad_atras: [0.2, 1], ciudad_adelante: [0.4, 2], luz_2: [0.4, 2.1], luz_1: [0.4, 2.2],
    obelisco: [0.4, 2.3], arboles: [0.6, 2.5], pared: [0.8, 3], piso: [1, 4],   // el piso va inclinado: ver 'floor'
  },
  // las que empiezan así (las luces de las antenas, antena_ad_NN, una capa cada una) toman el parallax de esa capa
  layersByPrefix: { antena_: [0.4, 2.05] },
  // una sola copia, sin las espejadas de los costados (se repetirían): el obelisco y las luces de las antenas
  single: ['obelisco', 'antena_'],
  // las luces de las antenas parpadean como balizas: prendidas 'on' s y apagadas 'off' s, seco (sin fundido), cada una
  // a su ritmo (al azar entre los dos valores); 'slow' multiplica los dos tiempos de cada una, así unas van bastante
  // más lentas que otras; enabled: false las deja fijas
  blink: { prefix: 'antena_', enabled: true, on: [1.8, 3], off: [0.7, 1.4], slow: [0.7, 3] },
  // el piso se inclina en perspectiva (va en franjas de 'strip' px del PSD): donde empieza la pared se mueve
  // como ella (topSf), a la altura de los pies como los personajes (1) y más abajo, más rápido
  // under: color de un fondo enorme debajo del piso (el de su parte de abajo): con la cámara alejada o inclinada no
  // se ve el color de la cámara (el verde del cielo) más allá del dibujo
  floor: { layer: 'piso', topSf: 0.8, strip: 4, under: 0x00030e },
  // reflectores: giran lento y al azar desde la punta fina (pivot, px del PSD), cada uno por su cuenta
  // hasta 'amp' grados para cada lado del dibujo, tardando entre time[0] y time[1] s en cada vaivén
  // (las luces son las del fondo anterior, agrandadas y puestas sobre el techo del edificio de al lado del obelisco;
  // con bg_01c, corridas +330, +47 px: material/_trabajo/fondo_bg_01c.mjs)
  // blend/alpha: el haz se suma a lo de atrás (modo de fusión ADD, como luz: más brillante en el centro y el cielo se
  // ve a través) con algo de transparencia. En WebGL no cuesta nada extra
  sway: { layers: { luz_1: [2770, 722], luz_2: [2779, 717] }, amp: 14, time: [2.5, 5.5], blend: 'ADD', alpha: 0.55 },
};

// Neblina de polvo que aparece cada tanto (material/Fondos/polvo_loop_4800x1960.png: empalma de un lado con el otro; en el juego
// public/assets/fondos/polvo.webp, a la mitad y pasado a blanco grisáceo). Va sobre el piso y detrás de los personajes
// (dentro del fondo: en el modo diablo también se tiñe). Cada every s (al azar) aparece con un fundido de fade s, pasa
// de un lado al otro a speed px/s, se queda time s y se va con otro fundido igual. bottom: dónde cae el borde de abajo del dibujo en el mundo
export const DUST = {
  enabled: true, file: 'assets/fondos/polvo.webp', scale: 1.1, bottom: 1110, alpha: 0.4,
  depth: 11.5,   // delante de los personajes (pedido del usuario; antes 4,3, detrás) y detrás de los efectos de los golpes
  // como una neblina que aparece cada tanto en la pelea: lenta, con aparición y desaparición muy lentas, y se queda
  // un buen rato (pedido del usuario: primero eran ráfagas de unos segundos)
  first: [10, 20], every: [25, 50], time: [15, 30], speed: [60, 110], fade: 4,
  trial: [], trialGap: 3,   // prueba: las primeras ráfagas a estas velocidades (x la normal), para comparar
  hide: 0.5,                // al disparar el FLOW se va en estos s (la próxima, con la espera de siempre)
  // el dibujo es denso a los lados y tiene un hueco en el medio (columnas ~1200-1850 de polvo.webp, la menos densa
  // ~1650): cada neblina arranca con el hueco sobre Duki en el momento gapAt del fundido de entrada (1 = cuando ya
  // apareció del todo) y después corre como siempre (pedido del usuario). null: posición al azar, como antes
  gapX: 1650, gapAt: 1,
};

// Animalitos del fondo (src/entities/Critters.js; arte: node tools/extras.mjs, de material/Extras). Posiciones en px del
// PSD del fondo; tiempos en s; velocidades en px del mundo por s. scale: el arte se exporta al doble (tools/nombres/extras.json).
// tint: los oscurece (multiplica el color; también la línea de luz verde del borde, que era muy fuerte: pedido del usuario)
export const CRITTERS = {
  // la rata cruza la pantalla de punta a punta por uno de los 'paths' al azar (y: donde apoya, en el PSD; depth: dentro
  // del fondo): por el borde de arriba de la pared o por el borde de la calle, al pie de la pared (delante del piso);
  // cada
  // 'every' s una; con stopChance frena en algún lugar entre stopAt (fracción de lo que se ve), se para en dos patas,
  // mira y sigue. animSpeed: a esta velocidad las patas van a la velocidad del video
  rat: {
    enabled: true, paths: [{ y: 1323, depth: 3.05 }, { y: 1614, depth: 4.2 }], sf: 0.8, scale: 0.5, origin: [0.75, 0.8], tint: 0x5a5a5a,
    // every: cada cuánto cruza (s; antes 8-18, el usuario la quiere más espaciada)
    first: [5, 10], every: [16, 32], speed: [340, 440], animSpeed: 380, stopChance: 0.5, stopAt: [0.2, 0.8],
    standSpeed: 1, margin: 120,
  },
  // el murciélago revolotea alrededor de un farol (lamps: x de los faroles de la capa de los árboles que usa, lampY su luz),
  // 'above' px por encima de la luz, en un ocho irregular de orbit [ancho, alto]; a los 'stay' s baja y se esconde
  // detrás de la pared (wallTop: el borde de arriba de la pared en el PSD; hideBelow px más abajo ya no se ve), y
  // 'hidden' s después sube en otro farol de los que se ven (o con restChance descansa 'rest' s).
  // flap: velocidad del aleteo (el video es lento); pull/damp: cuánto lo tira el punto al que va y cuánto frena; bob:
  // lo que sube y baja con cada aleteo; tilt: cuánto se inclina según hacia dónde va
  bat: {
    // scale 0,32: más chico que el arte exportado (0,5 era el tamaño del principio; pedido del usuario). Más rápido y
    // errático que al principio (speed 260, pull 9, flap 2,5, sin quiebres): cada 'dart' s el punto al que va salta
    // hasta dartSize px para un lado al azar
    // lamps: de a pares por lado (los dos de la izquierda y los dos de la derecha); sin los dos del medio (1607, 2302:
    // detrás de Duki; pedido del usuario). Al terminar de revolotear, a veces (hopChance) vuela al otro farol de su par
    // (si se ve) en vez de esconderse, con una curva hacia arriba (hopArc px). far: cada vez que sube sale de un tamaño
    // al azar entre far y 1 veces scale (más chico = más lejos: también se mueve menos y más lento, en proporción)
    enabled: true, lamps: [[321, 722], [2671, 3474]], hopChance: 0.4, hopArc: 70, far: 0.6,
    lampY: 1189, wallTop: 1321, sf: 0.6, depth: 2.6, scale: 0.32, tint: 0x5a5a5a,
    // apariciones más espaciadas (pedido del usuario; antes hidden 1,5-4, rest 6-14 y restChance 0,3)
    first: [3, 6], stay: [3, 7], hidden: [4, 9], rest: [12, 24], restChance: 0.45,
    // bob: al bajar las alas sube y con las alas abiertas baja (px/s, según el cuadro del aleteo: lo de más abajo del
    // dibujo en cada cuadro); flap: velocidad del aleteo (antes 4,5); diveSpeed: al bajar a esconderse va más lento
    // (antes a 'speed': a veces se iba de golpe)
    above: 20, orbit: [55, 25], orbitSpeed: 2.6, speed: 480, diveSpeed: 150, pull: 22, damp: 6, bob: 110, tilt: 0.05, flap: 5.5,
    dart: [0.12, 0.35], dartSize: [55, 35], hideBelow: 35,
  },
};

// Textos: Bangers (va incluida en el juego, BootScene la carga antes de crear cualquier texto)
export const FONT = 'Bangers, "Arial Black", Impact, sans-serif';
// Fuentes por tipo de texto (textStyle(..., { font: 'cartel' })): scale corrige el tamaño para que ocupen parecido a
// Bangers (Teko es más baja; Sedgwick, más ancha). Kanit es 1,5 veces más ancha que Bangers: va a tamaño completo
// (el usuario quiere FIGHT! y WAVE bien grandes; con Bungee, achicada para que entrara, se veía chiquita y espaciada)
// - cartel (Kanit Black Italic): los carteles grandes (FIGHT!, WAVE, ¡JEFE!, ¡MODO DIABLO!, GAME OVER, FINISH!, el título)
// - chico (Teko): textos chicos y números (puntaje, récord, combo, puntos, barra FLOW, versión)
// - calle (Sedgwick Ave Display, graffiti): lo que te dice qué hacer en la pelea (¡Movete rápido!, ¡Mantené apretados...!); nunca números
export const FONTS = {
  cartel: { family: 'Kanit, Bangers, sans-serif', scale: 1 },
  chico: { family: 'Teko, Bangers, sans-serif', scale: 1.15 },
  calle: { family: '"Sedgwick Ave Display", Bangers, sans-serif', scale: 1 },
};
export const TEXT_STROKE = false;    // borde oscuro alrededor de las letras
export const TEXT_SCALE = 1.3;
// color del título, FIGHT! y GAME OVER (y de la raya debajo del título)
export const TITLE_COLOR = 0xff2a2a;
// Cartel FIGHT! al empezar: entra desde muy grande acelerando y pasa detrás de Duki enseguida (backAt: fracción de
// la entrada), golpea seco (temblor y el sonido), se queda 'hold' s y vuelve hacia la cámara rápido, pasando
// delante de Duki apenas arranca (frontAt) y desvaneciéndose al final. Tiempos en s
// ¡MODO DIABLO!: del tamaño de FIGHT!, cruza la pantalla de izquierda a derecha sin frenar nunca: rápido, muy lento
// en el medio (para que se lea) y rápido otra vez. slow: parte de la velocidad pareja que le queda en el medio;
// curve: cuánto se estira el tramo lento (3 = cúbica)
export const RAGE_TEXT = { size: 290, text: 'MODO DIABLO', color: '#ff5a36', time: 2.2, slow: 0.06, curve: 5, y: -60 };

export const FIGHT_TEXT = { from: 7, inTime: 0.3, backAt: 0.3, shake: [150, 0.008], hold: 0.55, to: 6, outTime: 0.26, frontAt: 0.12,
  // WAVE N después del festejo: el cartel, ya opaco y todavía enorme delante de Duki, lo tapa entero; ahí pasa de la
  // pose del festejo a la guardia (coverAt, avance de la entrada) y recién después se va detrás de él (coverBackAt).
  // Antes cambiaba en el mismo momento en que el cartel pasaba detrás y el cambio se veía
  coverAt: 0.5, coverBackAt: 0.72 };       // agranda todos los textos (Bangers es angosta: al mismo tamaño se ve más chica)

// Pivote en los pies (viene en meta.pivot del atlas; esto es por si falta)
export const PIVOT_FALLBACK = { x: 0.3082, y: 0.9836 };

// Cantidad de frames: sale de public/assets/duki.json (meta.counts). Acá solo fps y loop.
export const ANIM_FPS = 24;
export const ANIM_LOOP = { idle: 28, walk: 24 };   // animaciones en loop y su fps (la guardia, un poco acelerada: el video va a 24)

export const PLAYER = {
  scale: 1,
  lives: 3,
  invulnAfterHit: 0.8,   // segundos de invulnerabilidad después de recibir un golpe
  // al perder la última vida todo se va frenando (de velocidad normal a quieto, curva suave) en estos segundos;
  // recién ahí sale el cartel de GAME OVER
  deathSlow: 1.6,
  // la cámara lenta arranca de golpe en el último golpe a esta velocidad (si no hay cuadro de dolor que sincronizar)
  // y frena hasta 0; con golpe recibido, la velocidad inicial se calcula para que Duki llegue a su cuadro de dolor
  // justo cuando todo queda quieto
  deathStart: 0.4,
  blink: false,          // parpadeo con transparencia durante la invulnerabilidad (apagado a pedido del usuario)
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
  kickBeyond: 100,
  // movimientos largos (commit en STRIKES: patada voladora, giratoria, patada alta, lateral larga, uppercut, volado)
  // no se cortan con el toque siguiente: el toque queda guardado (solo uno, el último) y sale cuando el movimiento
  // completó esta parte de su recuperación (después del contacto). commitBuffer: false (pedido del usuario): no se
  // guarda, el toque durante el movimiento largo no hace nada
  commitBuffer: false,
  commitTail: 0.75,      // la patada común puede empujar hasta esto más allá del alcance (después vuelve caminando)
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
  // ...pero nunca más rápido que maxSpeed veces el video (el uppercut iba 5x y el volado 8x: casi no se veían)
  maxSpeed: 2.4,
  recoverSpeed: 1.3,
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
  kick1:   { key: 'kick1',   type: 'kick',  contactTime: 0.09, recoverSpeed: 1.6, damage: 1, knockback: 160 },   // las patadas comunes pegan como la piña: la diferencia es el empujón
  kick2:   { key: 'kick2',   type: 'kick',  contactTime: 0.09, recoverSpeed: 1.6, damage: 1, knockback: 200 },
  upper1:  { key: 'upper1',  type: 'punch', finisher: true, commit: true, speed: 1.3, damage: 99, knockback: 300 },
  // uppercut parado (Duki_uppercut_magenta): otra variante del uppercut contra los altos. El impacto en el cuadro de la
  // estela (16): medido solo daría el 14, con el puño adelante antes de subir
  uppercut2: { key: 'uppercut2', type: 'punch', finisher: true, commit: true, speed: 1.3, damage: 99, knockback: 300, contactFrame: 16 },
  kickfin: { key: 'kickfin', type: 'kick',  finisher: true, commit: true, speed: 1.3, damage: 99, knockback: 380, sweep: true },
  // Animaciones nuevas (videos de Magnific): ver ACCIONES más abajo para cuándo sale cada una
  // uno-dos con paso: jab y directo en una animación, dos impactos (contactFrame y contactFrame2, medidos al cargar)
  // uno-dos: un toque, un golpe (split): el primer toque tira el jab y Duki se queda en el cuadro holdFrame (entre las
  // dos piñas) holdWait s; si tocás de nuevo hacia el mismo enemigo sale el directo desde ahí (el segundo impacto), si no
  // vuelve a la guardia con la vuelta del jab (release: esa animación desde ese cuadro, con el brazo todavía estirado).
  // Antes un toque tiraba las dos piñas y se sentía raro. Espera en el 8 (el brazo del jab estirado, la postura normal):
  // en el 9 ya se inclina y da el paso del directo, y quedarse 0,4 s ahí era una pose rara (pedido del usuario)
  uno_dos:        { key: 'uno_dos',        type: 'punch', contactTime: 0.08, recoverSpeed: 1.3, damage: 1, knockback: 30, hits: 2, knockback2: 80,
                    split: true, holdFrame: 8, holdWait: 0.25, release: { key: 'jab', from: 6, speed: 1.3 } },
  pina_baja:      { key: 'pina_baja',      type: 'punch', contactTime: 0.1,  recoverSpeed: 1.5, damage: 1, knockback: 70, step: 210 },   // se tira adelante: paso largo (al de la guardia lo empujan sus bloqueos)
  frontal_arriba: { key: 'frontal_arriba', type: 'kick',  contactTime: 0.16, recoverSpeed: 1.1, damage: 2, knockback: 100 },   // más lenta: que se vea la patada (el saltarín queda enganchado en el aire mientras)
  volado:         { key: 'volado',         type: 'punch', finisher: true, commit: true, speed: 1.3, damage: 99, knockback: 300 },
  backfist:       { key: 'backfist',       type: 'punch', finisher: true, speed: 1.3, damage: 99, knockback: 300, step: 120, maxSpeed: 1.5 },   // gira y se mete: paso más largo (pega corto). Saca el codazo: a 2,4x se sentía muy rápido
  patada_alta:    { key: 'patada_alta',    type: 'kick',  finisher: true, commit: true, speed: 1.3, damage: 99, knockback: 340 },
  lateral_larga:  { key: 'lateral_larga',  type: 'kick',  finisher: true, commit: true, speed: 1.3, damage: 99, knockback: 340 },
  // minWindup: nunca llega al contacto en menos de esto (s), ni de remate rápido, ni contra el saltarín, ni en el
  // modo diablo: acelerada se veía mal (el salto natural tarda 0,54 s hasta el pie; así va como mucho a 1,55x)
  voladora:       { key: 'voladora',       type: 'kick',  finisher: true, commit: true, speed: 1.3, damage: 99, knockback: 420, heavyRecover: 0.8, minWindup: 0.35 },   // la caída del salto, más lenta
  // el impacto en lo más alto del giro (cuadro 18), no cuando cae con la pierna más estirada (26, lo que mediría solo)
  giratoria_aire: { key: 'giratoria_aire', type: 'kick',  finisher: true, speed: 1.3, damage: 99, knockback: 380, sweep: true, contactFrame: 18 },
  // FLOW: la carga (boom: se agacha, junta fuerza y se levanta) y la giratoria en el aire, en una sola animación que
  // arma BootScene; el impacto, en el de la giratoria (BootScene pone contactFrame = cuadros de boom + 18)
  flow:           { key: 'flow',           type: 'kick',  finisher: true, speed: 1.3, damage: 99, knockback: 380, sweep: true },
  // rodillazo al zafar del agarre: a velocidad que se vea (antes llegaba en 0,1 s, 6 veces acelerado) y mientras dura
  // (hasta el último cuadro) los toques no hacen nada, así no lo corta el machaque de zafar
  rodillazo:      { key: 'rodillazo',      type: 'kick',  contactTime: 0.28, recoverSpeed: 1.2, damage: 2, knockback: 220 },
};
export const CHAINS = {
  // piñas: jab, directo y el uno-dos (dos toques: el uno y el dos) en rueda (pedido del usuario)
  punch: ['jab', 'cross', 'uno_dos'],
  kick: ['kick1', 'kick2'],
};
export const FINISHERS = {      // golpe pesado (cada HEAVY.every) y remate: uno al azar entre los que llegan al enemigo
  punch: ['upper1', 'uppercut2', 'volado', 'backfist'],
  kick: ['kickfin', 'patada_alta', 'lateral_larga', 'voladora'],
};

// Cuándo salen las acciones especiales (animaciones nuevas)
// Efectos de la hoja de efectos (tools/fx.mjs): tamaño general de todos
export const FX = {
  scale: 0.72,
  // golpe contra la guardia del policía (destello y chispas) y la guardia cuando se rompe (destello, chispas y
  // pedazos): cada partícula toma uno de estos colores al azar (antes celeste). breakScale: tamaño de los pedazos
  guardBlock: [0xa79d97],             // #81736a aclarado (pedido del usuario)
  guardBreak: [0xa79d97, 0x928688],   // #81736a y #635255 aclarados
  breakScale: 0.3,
  // Destello del golpe (systems/Flare.js, dibujado en el juego: estrella blanca que gira; pedido del usuario, en vez
  // del destello de la hoja de efectos). hit: golpe común y contra la guardia; critical: golpe perfecto (más grande,
  // gira más y tira chispitas para todos lados). scale es sobre la textura de 256 px (y FX.scale)
  flare: {
    // rate: vueltas por segundo, parejas desde que nace hasta que se va, siempre para adelante (hacia donde pega
    // Duki); la del golpe común más lenta que la del CRITICAL! (en prueba)
    // Piña o patada da igual: solo normal y CRITICAL! (pedido del usuario; antes la de patada era más chica y giraba
    // al revés). dur: lo que dura en pantalla (ms); las chispitas viven 0,5 s
    // las dos duran y giran lo mismo (pedido del usuario)
    hit: { key: 'flare_hit', scale: 0.4, dur: 220, rate: 1.1, sparks: 5, sparkScale: 0.35, speed: [320, 720] },
    critical: { key: 'flare', scale: 0.9, dur: 220, rate: 1.1, sparks: 20, sparkScale: 0.35, speed: [380, 900], ring: 1.3 },
    bottle: { scale: 0.5, dur: 320, turn: Math.PI / 2 },   // botella devuelta
  },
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
  power: 'flow',               // el PODER (FLOW): la carga y la giratoria en el aire (ver STRIKES.flow)
  escape: 'rodillazo',    // al zafar del agarre
  // festeja (jefe derrotado, oleada nueva) si no hay enemigos más cerca que clearDist: empieza 'delay' s después del
  // golpe (o cuando termina la cámara lenta), se ve completo y se queda 'hold' s en la pose final; después el cartel
  festejo: { clearDist: 700, delay: 0.45, hold: 0.8, speed: 1.25 },   // speed: la animación, un poco acelerada
  // golpe recibido: animación según dónde le pegan (la botella, a la cara; el agarrador al no zafar, al cuerpo;
  // un enemigo, al azar). Un toque la corta.
  hurt: { cara: 'golpe_cara', cuerpo: 'golpe_cuerpo' },
  hurtSpeed: 1.2,
  // al perder la última vida Duki se queda congelado en este cuadro del golpe recibido (cara de dolor)
  hurtPain: { golpe_cara: 5, golpe_cuerpo: 6 },
  // remate de piña (uno al azar de la lista): a los más altos que Duki (escala >= tallScale: agarrador, duro, bruto,
  // jefe) el uppercut agachado o el parado; al resto, el puño giratorio o el uppercut parado (va con cualquiera)
  punchByHeight: { tallScale: 1.1, tall: ['upper1', 'uppercut2'], normal: ['backfist', 'uppercut2'] },
};

// Barra de poder: se carga pegando y se dispara tocando izquierda y derecha a la vez
// (en PC también con Espacio o flecha arriba). Vuela a todos los enemigos en pantalla.
export const POWER = {
  perHit: 0.018,         // carga por golpe que conecta (~55 golpes = llena)
  perKill: 0.012,        // extra por enemigo derrotado
  holdTime: 0.3,         // hay que mantener apretados los dos lados a la vez este tiempo (así no sale solo por tocar rápido)
  bossDamage: 0.4,       // al jefe no lo mata de una: le saca esta parte de su vida máxima (si le queda menos, sí lo mata)
  speed: 1.3,            // velocidad de la animación (la carga y la caída después del impacto)
  kickSpeed: 0.8,        // la patada, desde que despega hasta el impacto: más lenta (el video va a 24 cuadros por segundo:
  //                        más lenta que ~0,6 se vería a saltos)
  // la animación del FLOW (BootScene la arma): la carga hasta el cuadro boomTo (abierto juntando fuerza; elegido por
  // el usuario), quieto ahí holdFrames cuadros más (un momentito antes de saltar), y la giratoria desde kickFrom
  // (agachado antes de saltar; sin la preparación desde la guardia, que quedaba rara). jumpFrame: cuadro de la
  // giratoria en que despega (ahí la cámara empieza a alejarse). La cámara se acerca al ritmo de la carga y llega
  // al máximo en boomTo
  boomTo: 26, holdFrames: 18, kickFrom: 8, jumpFrame: 8,   // del 26 directo al 8 (ya despegando): pedido del usuario
  // temblor del impacto: arranca en 'intensity' y se va apagando en 'steps' pasos; dura 'time' s, menos de lo que tarda
  // Duki en caer al piso (pedido del usuario: antes temblaba parejo 0,45 s y seguía con Duki ya en el suelo)
  // en la pausa antes del salto (holdFrames) todo tiembla de chargeShake[0] a [1] px de pantalla, cada vez más, y se
  // corta al saltar (con el shake de Phaser y una pausa de 0,28 s no se sentía)
  chargeShake: [3, 16],
  shakeFrom: 24,          // el temblor arranca en este cuadro de la carga (cuando abre la boca), un par antes de la pausa
  shake: { intensity: 0.02, time: 0.22, steps: 4 },   // (cae en el cuadro 27 de la giratoria: ~0,29 s después del impacto)
};

// Furia: cuando te acosan muchos enemigos, Duki se acelera unos segundos y deja una estela de fantasmas.
export const RAGE = {
  // Se activa cuando te rodean: closeTotal enemigos en fila cerca (de los dos lados, al menos uno de cada uno)
  // durante surroundTime segundos seguidos. "Cerca" se mide desde donde frena cada uno (su contactDist: el zombie
  // alto 270, el urbano 215, los demás 190): cuenta si está a menos de eso + closeExtra, o sea los primeros
  // closeRows de cada fila (separados ENEMY.spacing). Antes era una distancia fija (340) y con los zombies con
  // dibujo, que frenan más lejos, contaba solo el primero de cada lado y casi nunca se activaba.
  closeRows: 4,
  closeTotal: 5,
  surroundTime: 0.4,
  duration: 4,           // segundos
  extendPerKill: 0.25,   // cada muerte durante la furia la estira
  maxDuration: 6,
  // con endWith enemigos o menos a menos de emptyDist durante emptyTime s, se termina (no queda furioso sin nadie,
  // o casi nadie, a quien pegarle)
  endWith: 1,
  emptyDist: 900,
  emptyTime: 0.5,
  cooldown: 12,          // segundos desde que termina hasta que se puede volver a activar
  speed: 1.5,            // los golpes de Duki llegan antes y recupera más rápido
  // Deslizamiento (pedido del usuario; reemplaza al avance triple): tocar un lado va al enemigo más cercano de ese lado
  // que se vea en pantalla o esté hasta 'beyond' px más allá del borde (antes, solo hasta 60 px antes del borde: después
  // de deslizarse para un lado, los del otro quedaban afuera y el toque salía al aire), aunque esté lejos del alcance
  // de siempre: Duki se desliza
  // lo necesario para conectar a 'speed' px/s y le pega, sin el tope de TRAVEL; llega con el frente del enemigo a
  // punchAt (piña) o kickAt (patada), una y una (kickAt pasa punchFront + longPunch: si no, sale el uno-dos). Mientras
  // va no le pegan; nunca le pega a un fan. La cámara lo sigue más rápido (camLerp, en vez de TRAVEL.camLerp).
  // Al terminar la furia se queda donde quedó
  dash: { enabled: true, speed: 4200, punchAt: 200, kickAt: 345, beyond: 400, camLerp: 0.16 },
  worldMul: 0.75,        // el resto del mundo un poco más lento: el contraste da la sensación de velocidad
  zoom: 0.04,
  ghostEvery: 0.035,     // cada cuánto queda un fantasma
  ghostLife: 0.24,       // lo que tarda en desvanecerse
  ghostAlpha: 0.55,
  ghostTint: 0xff4a3a,
  // el fondo se pone rojo monocromo, como el modo de fusión "color" (conserva las luces y sombras del dibujo; el usuario
  // lo eligió entre multiply, screen, color y overlay). Solo el fondo: Duki, los enemigos y su estela no se tiñen.
  // En WebGL es un filtro de color sobre la capa del fondo: rojo = red * brillo, verde y azul = gb * brillo + gbOffset
  // (lo claro tira a rosado/blanco, lo oscuro queda rojo oscuro). En Canvas, un sólido 'tint' con modo de fusión color.
  red: 2.7,
  gb: 1.1,
  gbOffset: -0.3,
  tint: 0xff1a1a,
  tintIn: 0.25,          // segundos que tarda en ponerse rojo
  tintOut: 0.5,          // ...y en volver
  // franjas oscuras arriba y abajo (de oscuro en el borde a transparente hacia el centro): el rojo más fuerte queda
  // en el medio. Alto de cada una (fracción de la pantalla) y opacidad en el borde
  bands: { height: 0.45, alpha: 0.95 },
};

export const ENEMY = {
  spawnOffset: 260,      // px fuera de pantalla donde aparecen
  contactDist: 190,      // distancia al centro desde la que pegan
  spacing: 170,          // separación entre enemigos que hacen fila del mismo lado (a 100 se veían encimados)
  // al morir salen despedidos base + knockback * perKnock px (antes 520 + 2x: volaban muy lejos); con la botella, 'bottle'
  deathFly: { base: 360, perKnock: 1.4, bottle: 140 },   // (v0.24.1: 260 + 1,1x, quedó corto)
  // vuelo al morir por dibujo, para la muerte normal (golpes comunes, botella) y la fuerte (remate, pesado o poder):
  // distancia, altura (lo que sube además de la animación) y tiempo en el aire, x estos números. Se ajusta en pantalla
  // con ?debug (el cuadro VUELO de la derecha); lo que quede bien se pasa acá
  flyMul: {
    zombie1: { normal: { dist: 0.75, alt: 0.7, time: 1 }, fuerte: { dist: 0.85, alt: 1, time: 1 } },   // del usuario
    zombie2: { normal: { dist: 0.9, alt: 0.6, time: 1 }, fuerte: { dist: 0.75, alt: 1, time: 1 } },   // del usuario
    policia: { normal: { dist: 0.5, alt: 1, time: 1 }, fuerte: { dist: 0.75, alt: 1, time: 1 } },   // del usuario
  },
  // al salir volando se desvanecen (true) o se ven enteros hasta el final (false: pedido del usuario, para ver la
  // animación y decidir cómo caen); sin desvanecer quedan deathLinger s donde terminaron y se van en deathOut s
  deathFade: false, deathLinger: 1.2, deathOut: 0.2,
  // los que tienen dibujo empiezan a desvanecerse deathFadeFrames cuadros antes del último de la caída (fly.landFrame,
  // donde se quedan tirados) y en ese cuadro ya no se ven (pedido del usuario). null: como dice deathFade
  deathFadeFrames: 5,
  // lo que se le cae al salir volando (el palo del policía, ENEMY_SPRITES[..].drop; entities/Debris.js): sale para
  // atrás (back px/s, con el poder powerBack) y para arriba (up) girando (spin °/s), cae con gravity, rebota en el piso
  // perdiendo bounce de la velocidad (y friction de la de costado) hasta que va a menos de restSpeed y queda tirado
  // (frena con slide). Se va a los fadeStay s de quedar tirado (deathLinger s sin deathFade ni deathFadeFrames)
  drop: { back: [180, 380], powerBack: [600, 1000], up: [650, 950], spin: [500, 950], gravity: 2600, bounce: 0.35,
    friction: 0.6, restSpeed: 140, slide: 5, depth: 11.1, fadeStay: 0.4 },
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
  counterReach: 40,      // más lejos que su alcance + esto, el contraataque primero se acerca (embistiendo) y pega al llegar
  missSlack: 100,        // si al terminar su golpe Duki está más lejos que su alcance + esto, sale al aire (no saca vida)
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
  taps: 7,               // toques alternados (izq, der, izq...) para zafar: uno del mismo lado que el anterior no suma
  time: 1.6,
  decay: 4,              // si no alternás, la barra baja estos toques por segundo...
  decayDelay: 0.25,      // ...desde este tiempo después del último toque que sumó
  throwDamage: 1,
  pincerType: 'grabber', // el compañero de la pinza: otro agarrador del lado contrario
  pairChance: 0.3,       // la presentación siempre es en pareja; después, solo a veces
  pincerDelay: 0.35,     // llega este tiempo después que el primero (mientras peleás con uno, el otro te agarra)
};

// Botellas del tirador: tocás su lado cuando viene y la devolvés (le pega a él)
export const BOTTLE = {
  // Como algo que se lanza, sale con más fuerza de la que llega: la velocidad va de [salida, llegada] según el tramo
  // recorrido, y el giro se frena con ella (spin es el de la salida, en rad/s)
  speed: [900, 560],     // casi en línea recta hacia Duki, girando hacia adelante
  spin: 22,              // rad/s al salir
  // devuelta: más rápido, derecha y con medio giro nomás hasta el tirador (backTurns). Bajada un 20% a pedido del
  // usuario (antes [1600, 1100])
  backSpeed: [1280, 880],
  backTurns: 0.5,
  drop: 35,              // cuánto baja en todo el viaje (de la mano del tirador hasta la altura del puño de Duki)
  throwFrom: 120,        // sale de la mano, esto por delante del tirador
  // se devuelve de jab, desde que está a deflectRange (antes es golpe al aire) hasta que te pega. El rebote es en el
  // cuadro de contacto del jab y en la punta del puño: al tocar, el jab se ajusta (entre deflectWindup s) para que se
  // crucen; si tocás tarde (ya pasó la punta), la botella se queda donde está hasta que llega el puño
  deflectRange: 255,
  deflectWindup: [0.03, 0.09],
  hitDist: 80,           // a esta distancia te pega
  size: 88,              // alto de la botella en pantalla (px)
  damage: 3,
};

// Fans que cruzan a sacarse una foto: no hay que pegarles (castiga tocar a ciegas)
// Sombras en el piso (systems/Shadow.js): [ancho, alto, opacidad], centradas entre los pies (medido de los cuadros:
// Duki en guardia pisa de -127 a +126 px del pivote, el fan de -49 a +40, los zombies, según la animación: spr.feet)
export const SHADOWS = {
  soft: false,              // difuminado en el borde (apagado mientras se miden; al final se prende)
  duki: [274, 26, 0.75],
  dukiExtra: 21,            // la sombra de Duki: ancho de lo que toca el piso + esto (en guardia: 253 + 21 = 274)
  dukiMin: 160,             // nunca más angosta (parado en un pie)
  dukiFollow: 14,           // va hacia los pies del cuadro a este ritmo (1/s)
  dukiAirHeight: 450,       // en el aire se achica y aclara: a esta altura llegaría a nada...
  dukiAirMin: 0.35,         // ...pero no baja de esta proporción
  fan: [116, 26, 0.7],
  fanX: -3,                 // centro de la sombra del fan (px desde el pivote, hacia donde mira)
  y: -7,                    // centro de las sombras: un poco arriba de la línea del piso (medido por el usuario)
  enemy: [190, 36, 0.65],   // por type.scale (los zombies con arte traen su ancho y alto en ENEMY_SPRITES: shadow)
  // los enemigos con arte al salir volando (Enemy.flyShadow): la sombra se ensancha 'grow' x lo que el cuerpo ocupa de
  // más que parado (acostado mide mucho más) y a la vez se afina: alto x (ancho parado / ancho)^thin, nunca menos de
  // minH px (pedido del usuario: ensanchada y del mismo alto quedaba enorme). Va al centro del cuerpo a 'follow' (1/s)
  // y en el aire se achica y aclara (a airHeight px llegaría a nada, nunca menos de airMin)
  fly: { grow: 0.8, thin: 0.6, minH: 14, follow: 10, airHeight: 450, airMin: 0.35 },
  follow: 8,                // los zombies con arte: la sombra va hacia los pies de la animación (spr.feet) a este ritmo (1/s)
};

// Carteles que salen al pegar (GameScene.popup): textos en blanco, números (puntos) en amarillo saturado. Duran
// 'time' s subiendo 'rise' px, y se desvanecen recién en los últimos 'fade' s (antes se iban en 0,7 s y no se leían)
// Los de la jugada (¡REMATE!, ¡PODER!, ¡AGARRE!...) van en la pantalla (UIScene), arriba al centro a announceY del alto:
// en el juego, el zoom de la cámara lenta los cortaba
export const POPUP = { text: '#ffffff', number: '#ffd400', time: 1.4, fade: 0.45, rise: 90, announceY: 0.3,
  // CRITICAL! y FINISH!: apenas más grandes que los puntos y en rojo (pedido del usuario; antes 48 y 64, en blanco).
  // FINISH! va en px de pantalla y CRITICAL! en el mundo (con el zoom de la cámara): por eso tamaños distintos
  play: { color: '#ff2a2a', critical: 32, finish: 37 },
  // los dos salen arriba de la cabeza de Duki (centro del texto a headY px del piso; FINISH! la sigue aunque la cámara
  // se mueva; antes FINISH! iba arriba al centro de la pantalla y en los planos cerrados le quedaba en la cara)
  headY: 470,
  // COMBO xN: al cortarse el combo, el último número se queda comboHold s y se desvanece en comboFade s (antes
  // desaparecía de golpe y no se llegaba a leer)
  comboHold: 0.5, comboFade: 0.9,
  hudOut: 0.15, hudIn: 0.45 };   // en cámara lenta la interfaz se esconde en hudOut s y vuelve en hudIn s

export const BYSTANDER = {
  texts: false,          // "¡EY!" sobre el fan y "¡ERA UN FAN!" al pegarle (sacados por ahora, a pedido del usuario)
  fromKills: 5,
  chance: 0.04,          // probabilidad normal en cada aparición (como mucho uno cada 'cooldown' s)
  cooldown: 20,
  // Sobre todo aparece cuando hacés spam (ver SPAM): entra uno corriendo del lado que tocabas
  runInSpeed: 900,
  spamStopDist: [240, 320],
  speed: 200,
  leaveSpeed: 330,       // al irse caminando después de sacarte fotos (más rápido que al entrar)
  fleeSpeed: 750,
  spawnOffset: 200,
  stopDist: [280, 400],
  poseTime: [1.6, 2.6],
  powerLoss: 0.25,
  scoreLoss: 300,
  lifeLoss: true,        // pegarle a un fan saca una vida (al de la selfie no: solo te quedás sin la foto)
  hitGrace: 0.6,         // s después de pegarle (o tirarle un golpe) a un enemigo de un lado en que un toque ahí no le pega al fan (sale al aire)
  killGrace: 1.2,        // lo mismo después de matar a uno de ese lado (más largo: se sigue tocando por inercia)
                         // (los dos cuentan desde que Duki puede volver a pegar: fin del remate lento o del movimiento largo)
  safeDist: 700,         // con un enemigo vivo de ese lado a menos de esto, el fan no recibe golpes: el toque sale al aire
                         // (se veían encimados y no se sabía si el zombie estaba al alcance; la gente tenía miedo de pegar)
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
  selfieTime: 1.4,       // la foto sale a la mitad (con arte, la animación de la selfie dura esto)
  // Con la última vida viene uno seguro (pedido del usuario): 'delay' s después de quedar con 1 vida, o después de
  // que se fue el anterior sin foto (le pegaste o se cansó de esperar). Sin azar ni 'cooldown'
  lastLife: { enabled: true, delay: 3 },
};

// Jefe cada 'every' muertes (más vida cada vez). Mientras está, aparecen menos enemigos.
export const BOSS = {
  everyWaves: 2,         // cierra cada tantas oleadas (la 2, la 4...): después del último enemigo entra solo
  restBefore: 1.4,       // respiro (s) entre el último enemigo de la oleada y la entrada del jefe (sin festejo)
  // al entrar, el fondo se oscurece (alpha de un negro sobre el fondo) y vuelve a la normalidad cuando empieza a pelear
  // (su primer ataque, amague o golpe recibido)
  dim: 0.5, dimIn: 0.5, dimOut: 0.6,
  hpPerBoss: 10,
  // Entra solo (con la pantalla vacía) y pelea mano a mano hasta perder parte de la vida; recién ahí
  // se suman enemigos de a uno, cada vez más seguido a medida que pierde vida
  minionsBelow: 0.85,    // (antes 0,67: llegaban tarde)
  spawnSlow: 1.6,        // el intervalo de aparición se multiplica por esto (antes 2)
  maxPerSide: 2,
  kbMul: 0.4,            // empujón reducido
  armorHits: 3,          // mientras pega, recién lo interrumpe este número de golpes comunes (los pesados, siempre)
  // si lo alejás a golpes (a más de tauntDist), se queda un rato allá "riéndose" (tauntTime s) antes de volver
  tauntDist: 400,
  tauntTime: [1.2, 2.2],
  tauntCooldown: 4,
  // enemigos extra mientras pelea, según qué jefe es (el 1º, el 2º, del 3º en adelante): primero los de 'start' y,
  // cuando al jefe le queda la mitad de su vida desde que empezaron, los de 'end' (más difíciles)
  minions: [
    { start: ['normal'], end: ['normal', 'runner', 'feint'] },
    { start: ['normal', 'runner'], end: ['runner', 'feint', 'guard', 'thrower'] },
    { start: ['runner', 'feint', 'guard'], end: ['guard', 'thrower', 'jumper', 'tough', 'brute'] },
  ],
};

// Oleadas: cada una trae 'every' enemigos (el jefe no cuenta); al morir el último termina con el festejo, el cartel y
// cambio de color del fondo (hora del día)
export const WAVE = {
  every: 25,
  rest: 2.5,             // segundos de respiro sin apariciones al empezar cada oleada (y al derrotar al jefe)
  // con festejo: zoom a Duki mientras festeja; al terminar la cámara vuelve (zoomOut s), recién ahí sale el cartel
  // de la oleada y afterFest s después empiezan a entrar los enemigos
  zoomOut: 0.7,
  afterFest: 0.4,
  tints: [[0xff7a3a, 0.2], [0xff2f6d, 0.18], [0x3affc8, 0.14], [0x3a6bff, 0.22], [0xffd166, 0.16]],
  // Amontonamiento (pedido del usuario, para que el modo diablo salga jugando): en estas oleadas, pasado 'at' de la
  // oleada, se espera a que queden como mucho 'calm' enemigos vivos y entran perSide zombies comunes de cada lado a
  // la vez, caminando en fila (separados 'spread' px) y todos a la misma velocidad (llegan juntos de los dos lados).
  // La furia sale segura (sin cooldown ni contar) cuando el primero de cada lado ya está al alcance de los golpes de
  // Duki (PLAYER.attackRange, ~457 px) + rageAt px (pedido del usuario: antes salía a contactDist + 250, unos 520 px,
  // y con la furia prendida había que esperar a que llegaran para tener a quién pegarle).
  // Es un montón (pedido del usuario, para que agobie): perSide de cada lado, extra (no cuentan para los 25 de la
  // oleada ni para los topes de vivos), amontonados sin quedar prolijos: entre uno y otro 'spread' px al azar y, cada
  // tanto (gapChance), un hueco más grande ('gap'); los de atrás caminan un poco más rápido o más lento (speedVar) y
  // al frenar hacen fila más apretados que la común ('row' px entre uno y otro, ± 'rowJitter')
  // Los primeros 'tight' de cada lado vienen amontonados (spread y gap) y los de atrás más separados ('far', px entre
  // uno y otro), así en la furia Duki se desliza más para ir a buscarlos (pedido del usuario)
  swarm: { waves: [2], at: 0.75, calm: 1, perSide: 7, spread: [60, 115], gapChance: 0.25, gap: [180, 260],
    tight: 3, far: [230, 420],
    speedVar: 0.08, row: 115, rowJitter: 35, rageAt: 0,
    // después del modo diablo todavía vienen estos (al azar entre los dos) de los 25, sueltos, y recién después el jefe
    // (pedido del usuario: que la furia no quede pegada al jefe)
    after: [2, 3] },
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
    { stat: 'powers',    goal: 2,  text: 'USÁ EL FLOW 2 VECES' },
    { stat: 'escapes',   goal: 1,  text: 'ZAFÁ DE UN AGARRE' },
    { stat: 'rages',     goal: 2,  text: 'ENTRÁ EN MODO DIABLO 2 VECES' },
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
  // sprite: arte de ENEMY_SPRITES (los demás son siluetas placeholder); con una lista, cada uno sortea su dibujo.
  // contactDist: desde dónde pega (por defecto ENEMY.contactDist; cada dibujo puede traer el suyo): el zombie alto
  // da un paso largo con el zarpazo y desde más cerca atravesaría a Duki.
  // rush: false = el último tramo no lo corre (sigue caminando). El zombie va a 170 (antes 300): su caminata
  // sincronizada con la traslación a 300 movía las piernas casi 5 veces más rápido que el video.
  // approach: cómo se acerca cada uno (se sortea al aparecer, con estos pesos): walk camina hasta pegar, run
  // corre desde que entra, walkRun entra caminando y desde runFrom px del centro corre (a runSpeed). Una vez que
  // pegó o le pegaron, vuelve a acercarse solo caminando (corriendo levanta los brazos y quedaba mal)
  normal: { hp: [2, 3], speed: 170, attackTime: 0.42, color: 0xd1495b, scale: 1.0,  score: 100, unlockKills: 0, wave: 1,  weight: 6, sprite: ['zombie1', 'zombie2'], contactDist: 270, rush: false,
            approach: { walk: 0.5, run: 0.25, walkRun: 0.25 }, runSpeed: 750, runFrom: 800,
            // los primeros 2 o 3 de la partida vienen caminando (para aprender); después salen de una bolsa
            // (approachBag): cada tres, uno de cada forma en orden mezclado, así la variedad aparece enseguida
            firstWalkers: [3, 3], approachBag: ['walk', 'run', 'walkRun'] },
  runner: { hp: [2, 2], speed: 580, attackTime: 0.32, color: 0xf6ae2d, scale: 0.92, score: 150, unlockKills: 5, wave: 1,  weight: 3 },
  feint:  { hp: [2, 3], speed: 340, attackTime: 0.36, color: 0xe86fd0, scale: 0.96, score: 200, unlockKills: 8, wave: 2,  weight: 2, intro: true, feints: [1, 2] },
  guard:  { hp: [3, 4], speed: 375, attackTime: 0.44, color: 0x3fa34d, scale: 1.05, score: 250, unlockKills: 14, wave: 2, weight: 2, intro: true, guard: true, guardHits: [2, 3],
            sprite: ['policia'], rush: false },   // sin embestida: no tiene video de correr y al final trotaba a 1,9x
  thrower: { hp: [2, 2], speed: 300, attackTime: 0.42, color: 0xb5651d, scale: 0.98, score: 200, unlockKills: 20, wave: 3, weight: 1.5, intro: true, bottles: [2, 3] },
  jumper:  { hp: [2, 2], speed: 420, attackTime: 0.36, color: 0x29e7cd, scale: 0.9,  score: 200, unlockKills: 28, wave: 3, weight: 1.5, intro: true, jumps: true },
  // El agarrador entra en pinza con otro agarrador del lado contrario. Mientras camina los golpes comunes no lo
  // frenan (walkArmor) y su golpe aguanta uno común (armorHits): mientras peleás con uno, el otro te agarra
  grabber: { hp: [4, 5], speed: 280, attackTime: 0.5,  color: 0x7d8597, scale: 1.15, score: 300, unlockKills: 36, wave: 4, weight: 1.3, intro: true, grab: true, armor: true, armorHits: 2, walkArmor: true },
  tough:  { hp: [5, 6], speed: 230, attackTime: 0.46, color: 0x8e6bd1, scale: 1.12, score: 300, unlockKills: 42, wave: 5, weight: 2 },
  brute:  { hp: [8, 9], speed: 200, attackTime: 0.5,  color: 0x2e86ab, scale: 1.25, score: 500, unlockKills: 55, wave: 6, weight: 1.5 },
  // El jefe no sale al azar (unlockKills Infinity): aparece al empezar cada BOSS.everyWaves oleadas
  boss:    { hp: [40, 40], speed: 170, attackTime: 0.5, color: 0xb3001b, scale: 1.45, score: 3000, unlockKills: Infinity, weight: 0,
             guard: true, guardHits: [3, 3], guardOpen: 0.8, feints: [1, 2], armor: true, boss: true },
};

// Enemigos con arte: atlas armado con `node tools/build-atlas.mjs --sin-base --recortes material/_trabajo/zombie1/acciones
// --nombre zombie1` (cuadros de los videos de material/Zombies/alto, mirando a la derecha y con el mismo pivote que Duki) y qué animación
// va en cada estado. Las animaciones avanzan con el tiempo del juego (cámara lenta, congelado al recibir un golpe).
export const ENEMY_SPRITES = {
  zombie1: {
    anims: { idle: 'zombie1_espera', walk: 'zombie1_camina', run: 'zombie1_corre', attack: 'zombie1_ataque', hurt: 'zombie1_golpe', fly: 'zombie1_vuela' },
    loops: ['zombie1_espera', 'zombie1_camina', 'zombie1_corre'],
    hitFrame: 9,        // cuadro del zarpazo en el que pega (la garra llega a 340 px de los pies)
    contactDist: 270,   // desde dónde pega (la garra pasa unos 70 px el centro de Duki)
    // Caminando avanza cuadro a cuadro lo que se corre el pie apoyado en el video (camina en el lugar), así el pie
    // queda clavado en el piso: walkSteps[i] son los px que avanza al pasar del cuadro i al siguiente (el video
    // repite cada pose 2 cuadros: 0, 6, 0, 6...). La animación se acelera según la velocidad del enemigo.
    walkSteps: [0, -1, 0, 5, 0, 1, 0, 6, 0, 5, 0, 5, 0, 4, 0, 5, 0, 6, 0, 7, 0, 5, 0, 6, 0, 6, 0, 6, 0, 6, 0, 6, 0, 7,
      0, 6, 0, 6, 0, 6, 0, 6, 0, 6, 0, 6, 0, 6, 1],
    runSpeed: 1450,     // corriendo casi siempre está en el aire: avanza parejo, y a 1x el video va a unos 1450 px/s
    // Corrimiento (px) de cada animación respecto de la espera (cada video se encuadró por su cuenta), alineando
    // la silueta entera: así arrancar a caminar, pasar a correr o salir volando no salta. Por los pies no sirve: la
    // caminata va inclinada, con el torso adelante, y al atacar el cuerpo saltaba 60 px para atrás
    offsets: { walk: -24, run: -48, fly: -12 },
    // centro de lo que toca el piso en cada animación (px desde el pivote, promedio; ahí va la sombra). Caminando y
    // corriendo pisa más atrás que en la espera: con la sombra fija se adelantaba. Corriendo casi siempre está en el
    // aire: ahí es el centro de las piernas (lo de más abajo del cuerpo), no lo poco que toca el piso
    feet: { idle: -19, walk: -22, run: -61, attack: 6, hurt: -83, fly: -19 },
    shadow: [175, 26],  // ancho y alto de la sombra (medidos por el usuario sobre la espera)
    // Empalmes: al pasar a 'attack' o 'idle' desde 'walk' o 'run', la nueva animación aparece donde coincide su
    // silueta con el cuadro en curso (blend[nueva][anterior][cuadro] px, sobre el corrimiento de la anterior):
    // se corre la posición del enemigo esos px (en pantalla no se mueve; deslizar el dibujo patinaba)
    // Desde la caminata el zarpazo se alinea por las botas (no por la silueta: los pies cambiaban de lugar) y
    // arranca solo en los cuadros del paso cuyas botas coinciden con las suyas (attackFrames: 24-45, 84-89% contra
    // 47-80% en el resto) y si con los pies clavados queda entre contactDist - attackLate y contactDist + attackEarly
    // (cada vuelta de la caminata avanza 134 px: casi siempre hay uno). El primero de la fila se acerca hasta
    // contactDist - attackLate y, si llega ahí sin pasar por un cuadro bueno, ataca igual. Desde la carrera (casi
    // siempre en el aire), por la silueta.
    attackFrames: [24, 45],
    attackEarly: 60,
    attackLate: 50,
    blend: {
      attack: {
        walk: [-36, -34, -48, -48, -40, -40, 12, 10, 6, 6, 2, 0, -4, -4, -8, -8, -14, -14, -24, -24, -42, -42, -24, -24, 30, 30,
          26, 26, 20, 20, 14, 14, 8, 8, 2, 0, -6, -6, -10, -10, -16, -16, -22, -22, -28, -28, -32, -32, -36],
        run: [36, 40, 16, 32, 36, 40, 36, 36, 40, 12, 8, 36, 40, 32, 8, 36, 40, 28, 28, 16, 36, 40, 36, 12],
      },
      idle: {
        walk: [24, 24, 24, 24, 28, 28, 20, 20, 20, 20, 20, 20, 16, 16, 16, 16, 28, 28, 32, 32, 32, 32, 32, 32, 32, 32, 32, 32,
          32, 32, 28, 28, 20, 20, 20, 20, 8, 8, 4, 4, 4, 4, 32, 32, 28, 28, 28, 28, 24],
      },
    },
    hurtSpeed: 1.3,     // recibir golpe, un poco acelerado (a 2 se sentía muy rápido); mientras se ve no camina
    // Salida de recibir golpe (node tools/calibrar.mjs, hurtExit): al terminar, la caminata arranca en el cuadro
    // walk[0] corrida walk[1] px (y la espera, idle px), donde su silueta coincide con el último cuadro del golpe; se
    // corre una vez la posición, como en blend. Antes la caminata arrancaba en el 0 y el dibujo saltaba (pedido del
    // usuario). Coinciden 0,79 / 0,70 (un paso de la caminata: 0,78-0,93; antes 0,46)
    hurtExit: { hurt: { walk: [28, -20], idle: 4 } },
    // Al morir: en el video sale volando y nunca cae (desde el cuadro 10 queda acostado 140-185 px sobre el piso).
    // En el juego la caída termina en landFrame, con el cuerpo bajado 'ground' px para que quede tirado en el
    // piso; ahí la animación se queda quieta y se desvanece
    // como el urbano: al caer se va acostando hasta landAngle (en el cuadro 19 queda medio sentado, con la cabeza alta),
    // girando alrededor del centro del dibujo y bajando landDrop px del cuadro para que siga apoyado
    fly: { landFrame: 19, ground: 145, landAngle: -30, landCenter: [410, 984], landDrop: 45 },
  },
  // Zombie urbano (material/Zombies/urbano_01, tools/nombres/zombie2.json). Más bajo que el alto (escala 0.675 del
  // video) y con un zarpazo más corto (llega a 251 px): pega desde más cerca. Valores de `node tools/calibrar.mjs
  // --acciones material/_trabajo/zombie2/acciones --nombre zombie2` (mismo significado que en zombie1)
  zombie2: {
    anims: { idle: 'zombie2_espera', walk: 'zombie2_camina', run: 'zombie2_corre', attack: 'zombie2_ataque', hurt: 'zombie2_golpe', fly: 'zombie2_vuela' },
    loops: ['zombie2_espera', 'zombie2_camina', 'zombie2_corre'],
    hitFrame: 13,
    contactDist: 215,   // a menos, el cuerpo se le metía adelante a Duki y la garra le pasaba la cara
    // pasos medidos a mano siguiendo el pie a resolución completa (la calibración automática, a media resolución,
    // daba saltos): 0-2 pivotea en la punta (no avanza), 3-10 va con los dos pies en el aire / arrastrando (ningún
    // pie apoyado: avanza parejo; con 0 frenaba en seco y caminaba a los tirones), 11-31 el pie apoyado se corre ~5 px
    // walkSteps[i] = lo que se corre el pie apoyado del cuadro i al i+1 (node tools/pasos.mjs): [22] es 12 porque ahí
    // falta un cuadro del video (se sacó por repetido) y [31], [0], [1] son el pie de atrás todavía apoyado (patinaban)
    walkSteps: [2, 2, 0, 3, 4, 5, 5, 5, 5, 5, 3, 2, 5, 5, 4, 5, 5, 5, 4, 6, 5, 6, 12, 6, 6, 6, 5, 6, 6, 4, 4, 6],
    runSpeed: 1000,
    offsets: { walk: -12, run: -22, fly: -8 },
    // recibir golpe: en los dos primeros cuadros la cabeza ya está muy atrás y en el tercero vuelve adelante (el
    // video arranca después del impacto): arranca en el tercero, así la cabeza va para atrás una sola vez
    hurtFrom: 2,
    feet: { idle: -14, walk: -25, run: -33, attack: -14, hurt: -88, fly: -14 },
    shadow: [143, 26],
    attackFrames: [16, 24],
    attackEarly: 45,
    attackLate: 30,
    blend: {
      attack: {
        walk: [-62, -60, -60, -58, -10, -14, -16, -20, -8, -6, 0, 8, 8, 4, 0, -4, -10, -14, -18, -22, -26, -26, -30, -18, -20,
          -26, -38, -42, -50, -54, -58, -62],
        run: [6, 34, 12, 8, 6, 44, 22, 12, 10, 36, 12, 8, 46, 46, 18, 12, 36, 16, 10, 4, 48, 46, 14],
      },
      idle: {
        walk: [16, 16, 14, 14, 10, 8, 6, 8, 8, 8, 10, 10, 12, 14, 16, 16, 14, 12, 12, 10, 8, 6, 6, 4, 4, 10, 14, 16, 16, 18, 20, 18],
      },
    },
    hurtSpeed: 1.3,
    // salida de recibir golpe (ver zombie1): en su video retrocede ~80 px y no vuelve, así que queda ~70 px más atrás
    // (donde ya se lo ve); coinciden 0,84 / 0,63 (antes 0,14: el dibujo saltaba 80 px para adelante)
    hurtExit: { hurt: { walk: [29, -84], idle: -64 } },
    // landAngle: al caer se va acostando hasta quedar con esta inclinación (grados; en el cuadro landFrame del video
    // queda torcido, con la cabeza alta y los pies abajo: pedido del usuario), girando alrededor de landCenter (px del
    // cuadro: el centro del dibujo) y bajando landDrop px del cuadro (rotado, lo más bajo del dibujo sube 50 px)
    fly: { landFrame: 13, ground: 107, landAngle: -22, landCenter: [385, 1036], landDrop: 50 },
  },

  // Zombie policía (material/Zombies/policia, tools/nombres/policia.json): el arte del que se cubre (guard). Escala
  // 0,70 del video (elegida por el usuario entre 0,66 y 0,80: con el casco, unos 427 px; Duki 404), centrado por los pies
  // (--pies: el bastón corría el pivote 80 px adelante). Valores de `node tools/calibrar.mjs --acciones
  // material/_trabajo/policia/acciones --nombre policia`, salvo los pasos. No hay video de espera ni de correr: la
  // espera son los primeros cuadros del video de cubrirse, de ida y vuelta, y siempre camina (al embestir, la
  // caminata más rápida). Dos golpes recibidos: hurt, en la cabeza (se agarra la cara y vuelve a la guardia), y
  // hurtLow, en los genitales (se dobla), cuando la piña baja le rompe la guardia. block: no hay video de cubrirse;
  // son los primeros cuadros del golpe en la cabeza (levanta los brazos a la cara) y se queda en el último mientras
  // espera para contraatacar
  policia: {
    anims: { idle: 'policia_espera', walk: 'policia_camina', run: 'policia_camina', attack: 'policia_ataque',
      hurt: 'policia_cabeza', hurtLow: 'policia_golpe', fly: 'policia_vuela', block: 'policia_bloquea' },
    loops: ['policia_espera', 'policia_camina'],
    hitFrame: 18,       // el bastonazo llega a 393 px de los pies
    contactDist: 315,
    // trota: casi siempre está en el aire, y con un pie apoyado ese pie se corre ~19 px por cuadro (node
    // tools/pasos.mjs; la calibración automática daba menos y patinaba): avanza parejo
    walkSteps: Array(54).fill(19),
    walk1x: true,       // camina a la velocidad del video (~480 px/s; antes 375 x la oleada: la animación iba a 0,8-0,9x)
    runSpeed: 456,      // (no corre: la caminata a 1x, 19 px por cuadro)
    offsets: { walk: -12, run: -12, fly: -14 },
    // medido de los cuadros (centro de lo que pisa en los 25 px de abajo): parado, cubriéndose y doblado las botas
    // quedan ~38 px adelante del pivote (antes 0: la sombra quedaba atrás y se notaba al inclinarse)
    feet: { idle: 38, walk: -6, run: -6, attack: 25, hurt: 38, hurtLow: 37, fly: 0, block: 38 },
    shadow: [169, 26],
    attackFrames: [31, 39],
    attackEarly: 55,
    attackLate: 45,
    blend: {
      attack: {
        walk: [-78, -78, 98, 82, 60, -20, 20, 2, -12, -26, -42, -56, -70, -82, -90, 108, 46, 28, 10, 46, -24, -2, -10, -86,
          -102, -110, -120, -88, -78, 98, 84, 64, -20, 22, 4, -12, -28, -40, -52, -64, -78, -90, 108, 46, 28, 10, -10, -24, 2,
          -10, -86, -102, -110, -120],
      },
      idle: {
        walk: [-10, -8, 14, 14, 12, 40, 26, 24, 24, 16, 12, -2, -10, -14, -14, 12, 24, 24, 24, 32, 30, 28, 22, 22, 14, -16, -10,
          -10, -8, 14, 14, 12, 38, 28, 24, 26, 16, 12, -2, -8, -14, -14, 10, 22, 26, 24, 30, 32, 28, 22, 20, 14, -16, -8],
      },
    },
    hurtSpeed: 1.3,
    // salida de recibir golpe (ver zombie1): los dos golpes terminan en la espera (0,95); la caminata, 0,6 (trota en el aire)
    hurtExit: { hurt: { walk: [34, -22], idle: 0 }, hurtLow: { walk: [34, -24], idle: 0 } },
    blockSpeed: 1.6,    // se cubre rápido (10 cuadros: ~0,26 s)
    // el 18 tiene una pierna colgando: cae en el 33 (ya acostado) y se lo va rotando hasta apoyar la espalda, piernas arriba
    fly: { landFrame: 33, ground: 170, landAngle: -16, landCenter: [409, 976], landDrop: 13 },
    // el palo: desde el cuadro 16 de salir volando ya no está en la mano (tools/palo.mjs lo saca de los cuadros y
    // recorta el sprite policia_palo del cuadro 27, donde se ve entero) y el juego lo tira aparte (entities/Debris.js)
    // desde donde estaba: center (px del cuadro) y angle (grados, a lo largo del palo), medidos por tools/palo.mjs
    drop: { key: 'policia_palo', file: 'assets/policia_palo.webp', frame: 16, center: [481, 823], angle: -102 },
  },
};

// Fans con arte (material/Fans/fan_01, tools/nombres/fan1.json; escala 0.6 del video: un poco más bajo que Duki).
// Miran a la derecha como Duki (el contenedor los espeja según el lado). En el video camina y corre en el lugar
// marcando el paso (el pie apoyado no se corre), así que avanza parejo: walkSpeed/runSpeed son los px/s que
// corresponden a la animación a 1x (más rápido, la animación se acelera), con el dibujo a scale 1.
export const FAN_SPRITES = {
  fan1: {
    anims: { idle: 'fan1_espera', walk: 'fan1_camina', run: 'fan1_corre', raise: 'fan1_fotos', photos: 'fan1_fotosloop',
      hurt: 'fan1_golpe', selfie: 'fan1_selfie' },
    loops: ['fan1_espera', 'fan1_camina', 'fan1_corre', 'fan1_fotosloop'],
    walkSpeed: 270,
    runSpeed: 650,
    painFrame: 4,       // si pegarle te saca la última vida, se queda en este cuadro del golpe (cara de dolor)
    // sombra según la animación: [ancho, alto, centro (px desde el pivote, hacia donde mira)]; las demás usan
    // SHADOWS.fan / fanX. Caminando y corriendo abre los pies: más ancha (medida por el usuario) y un poco atrás
    shadows: { walk: [134, 26, -14], run: [134, 26, -8], selfie: [140, 26, -14] },   // en la selfie abre las piernas
  },
  // Fan mujer 2 (material/Fans/fan_mujer_02, tools/nombres/fan2.json; escala 0,64 del video: a 0,57, la altura del
  // fan 1, la cabeza quedaba chica al lado de la de Duki). No hay video de espera: son los primeros cuadros de la
  // selfie, de ida y vuelta. (spr.scale agranda o achica el dibujo en el juego, pero se ve mejor recortado al tamaño)
  fan2: {
    anims: { idle: 'fan2_espera', walk: 'fan2_camina', run: 'fan2_corre', raise: 'fan2_fotos', photos: 'fan2_fotosloop',
      hurt: 'fan2_golpe', selfie: 'fan2_selfie' },
    loops: ['fan2_espera', 'fan2_camina', 'fan2_corre', 'fan2_fotosloop'],
    walkMul: 1.5,       // camina más rápido que el fan 1 (al entrar y al irse): a la velocidad común iba en cámara lenta
    walkSpeed: 309,     // (node tools/calibrar.mjs: 567 px por vuelta de 44 cuadros)
    runSpeed: 900,
    painFrame: 2,
    shadows: { walk: [146, 26, -6], run: [146, 26, 0], selfie: [168, 26, -10] },
  },
};

// La dificultad sube con la cantidad de enemigos derrotados.
// Arranque de la partida (para aprender sin que se amontonen): entra un zombie caminando; cuando va por la mitad
// del camino (halfway, fracción del recorrido hasta donde pega), entra otro caminando del otro lado; recién cuando
// matás al primero entra el tercero, también caminando. Desde el cuarto sigue la aparición normal
export const OPENING = { enabled: true, halfway: 0.5, firstDelay: 0.8 };

export const DIFFICULTY = {
  speedMulMax: 1.8,          // topes de la dificultad (ver SPAWN: sube por oleada)
  attackMulMin: 0.55,
  maxAlivePerSide: 4,
  hurtPushBack: 90,          // cuánto se alejan los enemigos cercanos cuando te pegan (respiro)
};
// Aparición por oleada (antes un reloj que se aceleraba con las muertes totales: en la oleada 2 ya entraba uno cada
// 0,38 s y había hasta 10 en pantalla). Cada oleada define cuántos enemigos puede haber vivos a la vez
// (alive: [al empezar, al terminar]: sube a lo largo de la oleada) y entran en tandas (burst: [mín, máx] por tanda),
// con 'gap' s entre los de una misma tanda. La tanda siguiente espera a que haya lugar para ella entera y un respiro de
// 'pause' s. La velocidad de los enemigos (speed) y el ritmo de sus golpes (attack: menos es más rápido) también van de
// [al empezar, al terminar] cada oleada. Pasada la última de la lista, cada oleada suma 'grow' a la última
// (topes: DIFFICULTY.speedMulMax / attackMulMin, y maxAlive). Los tipos especiales se suman de a uno por oleada
// (ENEMY_TYPES[..].wave, hasta dos por oleada): cada uno se presenta cuando entró su 'introAt' de la oleada
export const SPAWN = {
  waves: [
    { alive: [2, 3], burst: [1, 2], speed: [1.0, 1.06], attack: [1.0, 0.96] },
    { alive: [3, 4], burst: [1, 2], speed: [1.06, 1.14], attack: [0.96, 0.9] },
    { alive: [3, 4], burst: [2, 3], speed: [1.12, 1.2], attack: [0.92, 0.86] },
    { alive: [4, 5], burst: [2, 3], speed: [1.18, 1.27], attack: [0.88, 0.82] },
    { alive: [4, 5], burst: [2, 3], speed: [1.24, 1.33], attack: [0.84, 0.78] },
    { alive: [5, 6], burst: [2, 4], speed: [1.3, 1.4], attack: [0.8, 0.74] },
  ],
  grow: { speed: 0.05, attack: -0.03 },
  maxAlive: 7,
  gap: [0.35, 0.8],
  pause: [0.8, 1.6],
  introAt: [0.25, 0.6],  // cuánto de la oleada tiene que haber entrado para presentar al 1º y al 2º tipo nuevo de esa oleada
  introOrder: ['guard', 'feint', 'thrower', 'jumper', 'grabber'],   // orden de las presentaciones (todos los que tienen intro)
  bossGap: 0.6,          // s entre los extras del jefe (por BOSS.spawnSlow y su vida), con el tope de la oleada
  // nadie entra por un lado si ahí hay un enemigo o un fan a menos de esto del borde por donde entraría (venían
  // pegados, o un fan encima de un zombie): prueba el otro lado y, si los dos están ocupados, espera
  sideGap: 420,
};

export const SCORE = {
  hit: 10,
  // Multiplicador de puntos por combo: apagado y sin mostrarse (pedido del usuario, hasta pensarlo bien). Con
  // multiplier: true, cada comboStep golpes de combo sube 1 (hasta maxMult) y se muestra debajo del combo
  multiplier: false,
  comboStep: 10,
  maxMult: 8,
  comboTimeout: 3,   // el combo se corta si pasan estos segundos sin conectar un golpe (también al errar o recibir uno)
  bestKey: 'dkfter.best',
};

export const CAMERA = {
  // Flotación: vaivén suave y continuo de toda la cámara, como en mano (px de costado y de arriba abajo, grados de
  // inclinación; speed acelera o frena las ondas). x/y/tilt en 0 la apaga
  float: { x: 12, y: 8, tilt: 0.6, speed: 1.9 },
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
  // Festejo (oleada ganada, jefe derrotado): la cámara se acerca a Duki y lo centra mientras festeja
  festejoZoom: 0.38,     // (0,5 dejaba poco cielo y poco piso: el usuario lo quiere un poco más abierto y más arriba)
  festejoFocusY: 655,   // (690, después 675: el usuario la quería un poco más arriba)
  festejoLerp: 0.93,     // qué tan rápido entra y sale (más bajo = más rápido)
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
  slowLiftFollow: 0.8,    // en cámara lenta el encuadre sube con Duki cuando salta (patada voladora: ~236 px), esta parte
  slowLerp: 0.85,
  // Poder: se acerca durante la patada lenta, al impacto se aleja más que lo normal y vuelve
  // Después de un remate que mata (en cámara lenta, cuando termina; a velocidad normal, enseguida) la cámara se tira
  // un poco para atrás para verlos volar y vuelve: llega a 'zoom' (absoluto; el FLOW llega a 0,86 sin que se vea el
  // borde del fondo) en 'in' s, se queda 'hold' s y vuelve en 'back' s, corrida 'shift' px hacia donde salen volando
  pullBack: { enabled: true, zoom: 0.95, in: 0.4, hold: 0.45, back: 0.9, shift: 110 },
  powerZoomIn: 0.38,      // extra sobre baseZoom mientras carga
  powerZoomOut: 0.86,     // zoom (absoluto) al alejarse en el impacto
  powerOutTime: 0.35,
  powerHold: 0.6,
  powerBackTime: 0.9,         // qué tan rápido entra (más bajo = más rápido)
  hitstop: 0.055,     // congelado de enemigos al conectar
  // empujoncito de la cámara en la dirección del golpe (px; más en patadas, pesados y remates) y cuánto queda por cuadro
  kick: 9,
  kickDecay: 0.8,
};
