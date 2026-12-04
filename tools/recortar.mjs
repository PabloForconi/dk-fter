// Saca el fondo liso (y la sombra del piso) de un video de animación y lo exporta como cuadros PNG
// con el mismo tamaño y pivote que el atlas actual (477x428, pies en el pivote), listos para `npm run atlas`.
//
// Uso: npm run recortar -- <video> <nombre> [opciones]
//   --desde N / --hasta N   cuadros a usar (a 24 fps; --hasta incluido). Por defecto, todo el video.
//   --cuadros 3,4,6,6,9     lista exacta de cuadros del video (pueden repetirse)
//   --accion NOMBRE         usa el video, el nombre y los cuadros de tools/nombres/duki.json
//                           (npm run recortar -- --accion jab); --nombre OTRO le cambia el nombre de salida
//   --nombres ARCHIVO       otra lista para --accion (los zombies: tools/nombres/zombie1.json, con 'video' y 'opciones')
//   --ref N                 cuadro donde se mide el tamaño del personaje (por defecto --desde)
//   --alto PX               alto del personaje en ese cuadro, en el atlas (por defecto 405, como el idle)
//   --escala X              escala fija (ignora --alto); útil para que varias tomas queden iguales
//   --lienzo K              tamaño del cuadro respecto del atlas viejo (477x428); por defecto 1.5, para que
//                           entren pasos y saltos (los cuadros se recortan al empaquetar, no ocupa más)
//   --out CARPETA           por defecto material/_trabajo/duki
//   --previa ARCHIVO.webp   guarda una vista previa animada (con el número de cada cuadro)
//   --sinpng                no guarda los cuadros (solo la vista previa)
//   --espejar               da vuelta el video (los enemigos de Magnific miran a la izquierda; en el atlas todo mira
//                           a la derecha, como Duki, y el juego los espeja según el lado)
//   --estela                deja blanca y semitransparente la estela dibujada (como "estela": true en nombres.json)
//   --suela                 no borra como sombra la suela oscura de las botas (ver SOLE_K)
//   --suela-k K / --suela-h PX   hasta qué brillo (fracción del fondo) y cuántos px debajo de lo sólido es suela
//   --sombra-alto PX        la sombra del piso se busca solo hasta esta altura sobre el pie más bajo (por defecto 40)
//   --mate                  el borde (la mezcla del dibujo con el fondo, que quedaba como una línea gris) toma el color
//                           de un poco más adentro y la transparencia de cuánto fondo tiene; come 1 px en vez de ERODE
//   --vidrio                el fondo que se ve a través de un vidrio (el visor del casco del policía) queda como vidrio:
//                           blanco semitransparente parejo (si no, parte salía vacía y parte gris sólido)
//   --sombra-tol N          cuánto puede diferir del fondo oscurecido para ser sombra (por defecto 13; menos protege
//                           suelas oscuras de otro tono, como las del policía)
//   --pies                  centra el personaje por los pies (lo que toca el piso en el cuadro --ref) y no por todo
//                           el cuerpo: para los que llevan algo adelante (el bastón del policía corría el pivote
//                           80 px delante de los pies)
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ffmpeg from 'ffmpeg-static';
import sharp from 'sharp';
import { NOMBRES_DUKI, CUADROS_DUKI, buscarVideo, claveVideo, conCutout, sinCutout, esCutout } from './rutas.mjs';

// ---- tamaño del atlas viejo (material/_viejo/prototipo2) ----
// El cuadro puede ser más grande (--lienzo) mientras el pivote quede en la misma proporción:
// el juego usa el pivote como fracción del cuadro, así que los pies quedan en el mismo lugar.
const PIVOT = { x: 0.3082, y: 0.9836 };

// ---- umbrales del recorte (distancia de color al fondo, 0-441) ----
const T_IN = 16;        // menos que esto: fondo seguro
const HUE_W = 2;        // cuánto pesa la diferencia de tono en la distancia al fondo
const T_OUT = 44;       // más que esto: personaje seguro (en el medio, borde semitransparente)
const SHADOW_K = [0.35, 1.03]; // la sombra es el mismo color del fondo, más oscuro (factor de brillo)
let SHADOW_RES = 13;    // tolerancia de "mismo color" para la sombra (--sombra-tol: el policía, 7; su suela marrón oscura
                        // queda a 11,6 del fondo oscurecido y se borraba como sombra)
let SHADOW_ABOVE = 40; // la sombra se busca desde esta altura por encima de la suela (px del video; --sombra-alto)
// --suela: la suela de goma oscura (botas del zombie) tiene el tono del fondo oscurecido y se borraba a medias como
// sombra (quedaban "dientes" negros). Lo muy oscuro (menos de SOLE_K del brillo del fondo; la sombra de verdad anda
// por 0,5) hasta SOLE_H px debajo del personaje sólido es suela.
// (--suela-k / --suela-h los cambian: la suela del policía es marrón oscuro, al 47% del brillo del fondo, y más alta)
let SOLE_K = 0.42;
let SOLE_H = 16;
const HOLE_MIN = 120;   // huecos de fondo encerrados (entre brazo y cuerpo) de al menos estos px
const HOLE_SAT = 16;    // hueco: gris casi sin color (máx-mín de RGB)...
const HOLE_LUM = 24;    // ...y con un brillo parecido al del fondo
const ESTELA_K = 1.2;
const ESTELA_D = 16;     // la estela está a menos de esto (px) del fondo; la remera, más adentro
const ESTELA_MAX = 232;  // brillo máximo de la estela (lo más claro es la remera)    // cuánto se nota la estela (multiplica su transparencia calculada)
const HOLE_WHITE = 0.2; // si más que esto de su contorno es blanco, no es un hueco: es la sombra de la remera
const ERODE = 2;        // px del video que se le comen al contorno (la línea gris del borde)
const HAZE = 4;         // lo semitransparente a más de esto (px) del cuerpo se borra
const SPECK_MAX = 400;  // manchitas sueltas de menos que esto se borran

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const flag = (k) => args.includes('--' + k);
const valued = new Set(['desde', 'hasta', 'ref', 'alto', 'escala', 'out', 'lienzo', 'previa', 'cuadros', 'accion', 'nombre', 'nombres', 'suela-k', 'suela-h', 'sombra-alto', 'sombra-tol', 'video-original']);
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && valued.has(args[i - 1].slice(2))));
let [video, name] = pos;
// --accion NOMBRE: toma video, nombre y cuadros de tools/nombres/duki.json (lo que eligió tools/acciones.mjs)
let list = opt('cuadros') ? opt('cuadros').split(',').map(Number) : null;
// --nombres ARCHIVO: otra lista de videos (por defecto la de Duki); los videos se buscan en material/, en cualquier
// subcarpeta (por 'video' de cada entrada o por su clave), y las 'opciones' de la entrada se agregan a las de la línea de comandos
const NOMBRES = opt('nombres', NOMBRES_DUKI);
let ACCION = null;
if (opt('accion')) {
  const v = JSON.parse(fs.readFileSync(NOMBRES, 'utf8')).videos.find((v) => v.accion === opt('accion'));
  if (!v) throw new Error('No hay ninguna acción "' + opt('accion') + '" en ' + NOMBRES);
  // si está el mismo video ya sin fondo (_cutout), ese (--video-original fuerza otro: ver --alfa más abajo)
  video = opt('video-original') ?? conCutout(buscarVideo((f) => (v.video ? f === v.video || claveVideo(f) === claveVideo(v.video) && !/_cutout\./.test(f) : f.startsWith('magnific_') && claveVideo(f) === v.clave && !/_cutout\./.test(f))));
  if (!video) throw new Error('No encontré el video de ' + v.clave + ' en material/');
  name = opt('nombre', v.accion);
  list = v.cuadros || Array.from({ length: v.hasta - v.desde + 1 }, (_, i) => v.desde + i);
  args.push(...(v.opciones ?? []));
  ACCION = v;
}
// Efectos dibujados en el video (en tools/nombres/duki.json): "estela": true los deja blancos y semitransparentes;
// "efecto": "quitar" los borra (queda solo el personaje: la parte más grande, sin lo claro pegado al fondo)
const ENTRY = ACCION ?? (() => {
  try {
    const clave = claveVideo(video || '');
    return JSON.parse(fs.readFileSync(NOMBRES_DUKI, 'utf8')).videos.find((v) => v.clave === clave) || {};
  } catch { return {}; }
})();
const QUITAR = flag('quitar-efecto') || ENTRY.efecto === 'quitar';
const VIDRIO = flag('vidrio');
const MATE = flag('mate');
// --mate: ancho (px del video) del borde que se separa del fondo, y qué tan distinto del fondo tiene que ser el color de
// adentro para calcularlo (si se parece al fondo no se puede saber cuánto es de cada uno)
const MATE_B = 3, MATE_MIN = 30;
// ...y lo que se parece al fondo (tono y brillo) a menos de MATE_NEAR px de lo transparente también se separa
const MATE_TONE = 24, MATE_LUM = 26, MATE_NEAR = 16, MATE_HOLE_MIN = 30;
// vidrio: el fondo aclarado hacia GLASS_C (sin otro tono) en una zona de al menos GLASS_MIN px; queda de ese color
// con la transparencia de cuánto aclara (entre GLASS_A), y el fondo puro de adentro de la zona, con la mínima
const GLASS_C = [235, 240, 248], GLASS_T = [0.05, 0.8], GLASS_RES = 14, GLASS_MIN = 100, GLASS_A = [0.45, 0.8], GLASS_RIM = 0.6, GLASS_RIM_N = 10, HOLE_RIM = 0.035, GLASS_FILL_A = 200;
const SUELA = flag('suela');
if (opt('suela-k')) SOLE_K = +opt('suela-k');
if (opt('suela-h')) SOLE_H = +opt('suela-h');
if (opt('sombra-alto')) SHADOW_ABOVE = +opt('sombra-alto');
if (opt('sombra-tol')) SHADOW_RES = +opt('sombra-tol');
const ESTELA = flag('estela') || !!ENTRY.estela || QUITAR;
if (!video || !name) { console.log('Uso: npm run recortar -- <video> <nombre> [--desde N] [--hasta N] [--alto PX]   o   npm run recortar -- --accion jab'); process.exit(1); }

const probe = (() => { try { execFileSync(ffmpeg, ['-hide_banner', '-i', video], { stdio: 'pipe' }); } catch (e) { return String(e.stderr); } })();
const m = /Video:.*?(\d{2,5})x(\d{2,5})/.exec(probe);
if (!m) throw new Error('No pude leer el video: ' + video);
const VW = +m[1], VH = +m[2], N = VW * VH;
const LIENZO = +opt('lienzo', 1.5);
const SRC_W = Math.round(477 * LIENZO), SRC_H = Math.round(428 * LIENZO);
const from = list ? Math.min(...list) : +opt('desde', 0), to = list ? Math.max(...list) : +opt('hasta', 1e9);
const ref = +opt('ref', list ? list[0] : from);
const outDir = path.join(opt('out', CUADROS_DUKI), name);

// --alfa: el video ya viene sin fondo (ProRes 4444 con transparencia, los _cutout de Magnific): se usa su alfa tal
// cual, sin placa de fondo ni sombra. Con un _cutout es automático
const ALFA = flag('alfa') || esCutout(video);
// Con un _cutout cuyo original con fondo sigue en material/ (Old/), la escala y la posición (pies en el pivote) se
// calculan con el original y el recorte de siempre: así queda exactamente donde estaba el recorte viejo y no hay
// que recalibrar nada (el alfa del video tiene unos px más de borde y movía la escala y el centro)
let COLOCAR = null, MASKS = null;
const MASK_GROW = 3;   // px del video que se agranda el recorte viejo al usarlo de tope
// (con --alfa explícito no: el policía y la fan 2 se recortaron y calibraron así)
if (ALFA && !flag('alfa') && !opt('video-original')) {
  const orig = sinCutout(video);
  if (orig) {
    const childArgs = ACCION ? [...process.argv.slice(2)] : process.argv.slice(2).map((a) => (a === video ? orig : a));
    // ...y el recorte viejo de cada cuadro (su alfa) se usa de tope, un poco agrandado: el alfa de Magnific trae la
    // sombra del piso pegada a los pies (casi opaca) y los efectos dibujados (humo, proyectiles); el recorte viejo ya
    // los sacaba. Del _cutout queda el borde limpio, sin la línea gris
    MASKS = path.join('material/_trabajo/_tmp_mascaras', String(process.pid));
    childArgs.push('--video-original', orig, '--solo-colocar', '--mascaras', MASKS);
    const outp = execFileSync(process.execPath, [fileURLToPath(import.meta.url), ...childArgs], { encoding: 'utf8', maxBuffer: 1 << 26 });
    COLOCAR = JSON.parse(/COLOCAR (.*)/.exec(outp)[1]);
    console.log('colocado como el original ' + path.basename(orig) + ': escala ' + COLOCAR.scale.toFixed(3));
  }
}

// Lee los cuadros del video de a uno (RGB, o RGBA con --alfa) y llama a fn(rgb, índice)
function frames(fn) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ['-v', 'error', '-i', video, ...(flag('espejar') ? ['-vf', 'hflip'] : []), '-f', 'rawvideo', '-pix_fmt', ALFA ? 'rgba' : 'rgb24', '-']);
    const size = N * (ALFA ? 4 : 3); let buf = Buffer.alloc(size), fill = 0, idx = 0, chain = Promise.resolve();
    p.stdout.on('data', (chunk) => {
      let o = 0;
      while (o < chunk.length) {
        const n = Math.min(size - fill, chunk.length - o);
        chunk.copy(buf, fill, o, o + n); fill += n; o += n;
        if (fill === size) { const f = buf, i = idx++; chain = chain.then(() => fn(f, i)); buf = Buffer.alloc(size); fill = 0; }
      }
    });
    p.on('error', reject);
    p.on('close', () => chain.then(() => resolve(idx), reject));
  });
}

// ---- 1) Placa de fondo: promedio de los píxeles que parecen fondo en todos los cuadros ----
function borderColor(f) {
  const s = [];
  for (let x = 0; x < VW; x += 4) s.push(x, (VH - 1) * VW + x);
  for (let y = 0; y < VH; y += 4) s.push(y * VW, y * VW + VW - 1);
  const med = (c) => s.map((p) => f[p * 3 + c]).sort((a, b) => a - b)[s.length >> 1];
  return [med(0), med(1), med(2)];
}

let bg0 = null;
const sum = new Float64Array(N * 3), cnt = new Float64Array(N);
if (!ALFA) await frames((f, i) => {
  // la placa se arma con todo el video (no solo el tramo elegido), así sale igual elijas el tramo que elijas
  if (!bg0) bg0 = borderColor(f);
  for (let p = 0; p < N; p++) {
    const r = f[p * 3], g = f[p * 3 + 1], b = f[p * 3 + 2];
    if (Math.hypot(r - bg0[0], g - bg0[1], b - bg0[2]) + HUE_W * Math.hypot((r - g) - (bg0[0] - bg0[1]), (b - g) - (bg0[2] - bg0[1])) < 30) { sum[p * 3] += r; sum[p * 3 + 1] += g; sum[p * 3 + 2] += b; cnt[p]++; }
  }
});
// Desenfoque normalizado (rellena donde nunca se vio fondo, por ejemplo bajo los pies quietos)
function boxBlur(src, w, h, ch, r) {
  const out = new Float64Array(src.length), tmp = new Float64Array(src.length);
  for (let c = 0; c < ch; c++) {
    for (let y = 0; y < h; y++) { let a = 0; for (let x = -r; x <= r; x++) a += src[(y * w + Math.min(w - 1, Math.max(0, x))) * ch + c];
      for (let x = 0; x < w; x++) { tmp[(y * w + x) * ch + c] = a; a += src[(y * w + Math.min(w - 1, x + r + 1)) * ch + c] - src[(y * w + Math.max(0, x - r)) * ch + c]; } }
    for (let x = 0; x < w; x++) { let a = 0; for (let y = -r; y <= r; y++) a += tmp[(Math.min(h - 1, Math.max(0, y)) * w + x) * ch + c];
      for (let y = 0; y < h; y++) { out[(y * w + x) * ch + c] = a; a += tmp[(Math.min(h - 1, y + r + 1) * w + x) * ch + c] - tmp[(Math.max(0, y - r) * w + x) * ch + c]; } }
  }
  return out;
}
const plate = new Float64Array(N * 3);
if (!ALFA) {
  let s = sum, c = cnt;
  const done = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (cnt[p] > 0) { for (let k = 0; k < 3; k++) plate[p * 3 + k] = sum[p * 3 + k] / cnt[p]; done[p] = 1; }
  // suavizado leve de lo visto + relleno progresivo de lo no visto
  for (const r of [3, 12, 40, 120, 400]) {
    const bs = boxBlur(s, VW, VH, 3, r), bc = boxBlur(c, VW, VH, 1, r);
    let left = 0;
    for (let p = 0; p < N; p++) {
      if (r === 3 && cnt[p] > 0 && bc[p] > 0) for (let k = 0; k < 3; k++) plate[p * 3 + k] = bs[p * 3 + k] / bc[p];
      if (!done[p] && bc[p] > 0) { for (let k = 0; k < 3; k++) plate[p * 3 + k] = bs[p * 3 + k] / bc[p]; done[p] = 1; }
      if (!done[p]) left++;
    }
    if (!left) break;
  }
}

// Cuánto color tiene un posible hueco: sin --mate, respecto del gris (máx - mín de RGB); con --mate, respecto del tono
// del fondo
const holeTone = (r, g, b, pr, pg, pb) => MATE ? Math.hypot((r - g) - (pr - pg), (b - g) - (pb - pg)) : Math.max(r, g, b) - Math.min(r, g, b);

// --alfa: el alfa del video tal cual, sin lo casi transparente, y sin las piezas sueltas que son efectos dibujados
// (proyectiles y estelas: claras o casi transparentes). La pieza más grande es el personaje; las otras oscuras y
// opacas se quedan (el bastón que se le cae al policía al salir volando)
const ALFA_FX_LUM = 130, ALFA_FX_A = 100;
function cutAlfa(f) {
  const o = Buffer.from(f);
  for (let p = 0; p < N; p++) if (o[p * 4 + 3] < 8) o[p * 4 + 3] = 0;
  const lab = new Int32Array(N).fill(-1), comps = [];
  for (let q = 0; q < N; q++) if (o[q * 4 + 3] && lab[q] < 0) {
    const px = [q]; lab[q] = comps.length; let sa = 0, sl = 0;
    for (let k = 0; k < px.length; k++) {
      const r = px[k], x = r % VW;
      sa += o[r * 4 + 3]; sl += (o[r * 4] + o[r * 4 + 1] + o[r * 4 + 2]) / 3;
      if (x > 0 && o[(r - 1) * 4 + 3] && lab[r - 1] < 0) { lab[r - 1] = comps.length; px.push(r - 1); }
      if (x < VW - 1 && o[(r + 1) * 4 + 3] && lab[r + 1] < 0) { lab[r + 1] = comps.length; px.push(r + 1); }
      if (r >= VW && o[(r - VW) * 4 + 3] && lab[r - VW] < 0) { lab[r - VW] = comps.length; px.push(r - VW); }
      if (r < N - VW && o[(r + VW) * 4 + 3] && lab[r + VW] < 0) { lab[r + VW] = comps.length; px.push(r + VW); }
    }
    comps.push({ px, a: sa / px.length, l: sl / px.length });
  }
  const main = comps.reduce((m, c) => (!m || c.px.length > m.px.length ? c : m), null);
  for (const c of comps) if (c !== main && (c.px.length < 30 || c.l > ALFA_FX_LUM || c.a < ALFA_FX_A)) for (const p of c.px) o[p * 4 + 3] = 0;
  return o;
}

// ---- 2) Recorte de cada cuadro ----
function cut(f) {
  if (ALFA) return cutAlfa(f);
  const a = new Uint8Array(N).fill(255);
  const dist = new Float32Array(N), shadow = new Uint8Array(N), gray = new Uint8Array(N), hole = new Uint8Array(N);
  const bright = new Float32Array(N);
  for (let p = 0; p < N; p++) {
    const r = f[p * 3], g = f[p * 3 + 1], b = f[p * 3 + 2];
    const pr = plate[p * 3], pg = plate[p * 3 + 1], pb = plate[p * 3 + 2];
    // distancia de color + diferencia de tono reforzada: la sombra de la remera es casi del mismo brillo
    // que el fondo, pero violácea (el fondo es gris azulado)
    dist[p] = Math.hypot(r - pr, g - pg, b - pb) + HUE_W * Math.hypot((r - g) - (pr - pg), (b - g) - (pb - pg));
    const k = (r * pr + g * pg + b * pb) / (pr * pr + pg * pg + pb * pb);
    bright[p] = k;
    if (k > SHADOW_K[0] && k < SHADOW_K[1] && Math.hypot(r - k * pr, g - k * pg, b - k * pb) < SHADOW_RES) shadow[p] = 1;
    // gris neutro del brillo del fondo: en los huecos cerrados (entre brazos) el video pinta el fondo un poco más cálido
    // (con --mate el tono se compara con el del fondo: el de la fan 2 es lavanda y nunca daba "gris sin color")
    if (holeTone(r, g, b, pr, pg, pb) < HOLE_SAT && Math.abs((r + g + b) - (pr + pg + pb)) / 3 < HOLE_LUM) gray[p] = 1;
  }
  // La sombra solo está en el piso: debajo de la parte de abajo de los pies (si no, se come bordes oscuros del pantalón)
  let feet = 0;
  for (let y = VH - 1; y >= 0 && !feet; y--) {
    let c = 0; for (let x = 0; x < VW; x++) { const p = y * VW + x; if (dist[p] > T_OUT && !shadow[p]) c++; }
    if (c >= 6) feet = y;
  }
  const shadowTop = (feet - SHADOW_ABOVE) * VW;
  for (let p = 0; p < shadowTop; p++) shadow[p] = 0;
  if (SUELA) {
    // suela oscura: muy oscuro y hasta SOLE_H px debajo de algo sólido del personaje (por columna)
    for (let x = 0; x < VW; x++) {
      let solid = -1e9;
      for (let y = Math.max(0, feet - SHADOW_ABOVE); y < VH; y++) {
        const p = y * VW + x;
        if (dist[p] > T_OUT && !shadow[p]) solid = y;
        else if (shadow[p] && bright[p] < SOLE_K && y - solid <= SOLE_H) { shadow[p] = 0; dist[p] = Math.max(dist[p], T_OUT + 1); }
      }
    }
  }
  const isBg = (p) => dist[p] < T_OUT || shadow[p];
  // relleno desde los bordes
  const seen = new Uint8Array(N), st = [];
  const flood = () => {
    while (st.length) {
      const p = st.pop(); if (seen[p] || !isBg(p)) continue; seen[p] = 1;
      const x = p % VW;
      if (x > 0) st.push(p - 1); if (x < VW - 1) st.push(p + 1); if (p >= VW) st.push(p - VW); if (p < N - VW) st.push(p + VW);
    }
  };
  for (let x = 0; x < VW; x++) st.push(x, N - VW + x);
  for (let y = 0; y < VH; y++) st.push(y * VW, y * VW + VW - 1);
  flood();
  // huecos encerrados: zonas grandes de fondo seguro que no tocan el borde
  const lab = new Int32Array(N);
  // Qué parte de lo que rodea a una zona es blanco (remera): se mira a unos px del borde de la zona, afuera
  const whiteAround = (comp, id) => {
    let w = 0, n = 0;
    for (const c of comp) {
      const x = c % VW, y = (c / VW) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= VW || ny >= VH || lab[ny * VW + nx] === id) continue;
        // es borde: tomar el píxel a 4 px hacia afuera
        const sx = x + dx * 4, sy = y + dy * 4;
        if (sx < 0 || sy < 0 || sx >= VW || sy >= VH) continue;
        const s = sy * VW + sx; if (lab[s] === id || dist[s] < T_OUT) continue;
        const r = f[s * 3], g = f[s * 3 + 1], b = f[s * 3 + 2];
        n++; if (Math.min(r, g, b) > 170 && Math.max(r, g, b) - Math.min(r, g, b) < 50) w++;
      }
    }
    return n ? w / n : 0;
  };
  // Qué parte de lo que lo rodea es el borde blanco azulado de un vidrio (--vidrio): el fondo aclarado hacia GLASS_C
  // casi del todo (los cordones crema no cuentan: tiran a cálido)
  const rimAround = (comp, id) => {
    let w = 0, n = 0;
    for (const c of comp) {
      const x = c % VW, y = (c / VW) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= VW || ny >= VH || lab[ny * VW + nx] === id) continue;
        const sx = x + dx * 4, sy = y + dy * 4;
        if (sx < 0 || sy < 0 || sx >= VW || sy >= VH) continue;
        const s = sy * VW + sx; if (lab[s] === id || dist[s] < T_OUT) continue;
        n++; if (glassT(f, s) > GLASS_RIM) w++;
      }
    }
    return n ? w / n : 0;
  };
  for (let p = 0, id = 1; p < N; p++) {
    const seed = (q) => dist[q] < T_IN * 0.8 || gray[q];
    if (seen[p] || lab[p] || !seed(p)) continue;
    const comp = [], q = [p]; lab[p] = id;
    while (q.length) { const c = q.pop(); comp.push(c); const x = c % VW;
      for (const n of [x > 0 ? c - 1 : -1, x < VW - 1 ? c + 1 : -1, c - VW, c + VW]) if (n >= 0 && n < N && !lab[n] && !seen[n] && seed(n)) { lab[n] = id; q.push(n); } }
    id++;
    if (comp.length < (MATE ? MATE_HOLE_MIN : HOLE_MIN)) continue;   // (con --mate, también los espacios finitos entre mechones)
    // La sombra gris de la remera blanca se parece al fondo: un hueco de verdad no está rodeado de blanco
    const white = whiteAround(comp, id - 1);
    const rim = VIDRIO ? rimAround(comp, id - 1) : 0;
    if (process.env.DEBUG_HUECOS) { let sx = 0, sy = 0; for (const c of comp) { sx += c % VW; sy += (c / VW) | 0; } console.log('hueco', curFrame, comp.length, Math.round(sx / comp.length), Math.round(sy / comp.length), white.toFixed(2), rim.toFixed(2)); }
    // si casi todo el hueco es exactamente el fondo (no un gris parecido), es fondo aunque lo rodee blanco (la estela)
    const exact = comp.reduce((s, q) => s + (dist[q] < T_IN * 0.8 ? 1 : 0), 0) / comp.length;
    if (white > HOLE_WHITE && exact < 0.6) continue;
    // --vidrio: rodeado en parte del borde blanco azulado del visor, es el vidrio delante del casco (un gris violáceo con
    // el brillo del fondo), no un hueco (los de entre brazos, cuerpo y piernas no llegan a HOLE_RIM)
    if (rim >= HOLE_RIM) continue;
    for (const q of comp) hole[q] = 1;
    st.push(...comp); flood();
  }
  // el borde de los huecos (mezcla de gris y personaje) se come 2 px más, si sigue siendo grisáceo
  for (let it = 0; it < 2; it++) {
    const grow = [];
    for (let p = 0; p < N; p++) {
      if (hole[p]) continue;
      const x = p % VW;
      if (!((x > 0 && hole[p - 1]) || (x < VW - 1 && hole[p + 1]) || (p >= VW && hole[p - VW]) || (p < N - VW && hole[p + VW]))) continue;
      const r = f[p * 3], g = f[p * 3 + 1], b = f[p * 3 + 2];
      if (holeTone(r, g, b, plate[p * 3], plate[p * 3 + 1], plate[p * 3 + 2]) < HOLE_SAT * 1.8 && Math.abs((r + g + b) - (plate[p * 3] + plate[p * 3 + 1] + plate[p * 3 + 2])) / 3 < HOLE_LUM * 1.6) grow.push(p);
    }
    for (const p of grow) { hole[p] = 1; seen[p] = 1; }
  }
  for (let p = 0; p < N; p++) {
    if (!seen[p]) continue;
    a[p] = shadow[p] || hole[p] ? 0 : dist[p] <= T_IN ? 0 : Math.min(255, Math.round(255 * (dist[p] - T_IN) / (T_OUT - T_IN)));
  }
  // manchitas sueltas
  const lab2 = new Uint8Array(N), comps = [];
  for (let p = 0; p < N; p++) {
    if (a[p] < 128 || lab2[p]) continue;
    const comp = [], q = [p]; lab2[p] = 1;
    while (q.length) { const c = q.pop(); comp.push(c); const x = c % VW;
      for (const n of [x > 0 ? c - 1 : -1, x < VW - 1 ? c + 1 : -1, c - VW, c + VW]) if (n >= 0 && n < N && !lab2[n] && a[n] >= 128) { lab2[n] = 1; q.push(n); } }
    if (comp.length < SPECK_MAX) for (const c of comp) a[c] = 0;
    else comps.push(comp);
  }
  // Sin efectos: solo queda la parte más grande (el personaje)
  if (QUITAR && comps.length > 1) {
    comps.sort((x, y) => y.length - x.length);
    for (const comp of comps.slice(1)) for (const c of comp) a[c] = 0;
  }
  // Neblina: píxeles casi transparentes sueltos lejos del cuerpo (ruido del fondo). No se ven, pero agrandan
  // el cuadro y el juego los contaría como alcance del golpe. Queda solo lo que está a HAZE px del cuerpo.
  {
    const body = new Uint8Array(N);
    for (let p = 0; p < N; p++) if (a[p] >= 128) body[p] = 1;
    const s = new Int32Array((VW + 1) * (VH + 1));
    for (let y = 0; y < VH; y++) { let row = 0; for (let x = 0; x < VW; x++) { row += body[y * VW + x]; s[(y + 1) * (VW + 1) + x + 1] = s[y * (VW + 1) + x + 1] + row; } }
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const p = y * VW + x; if (!a[p] || body[p]) continue;
      const x0 = Math.max(0, x - HAZE), y0 = Math.max(0, y - HAZE), x1 = Math.min(VW - 1, x + HAZE), y1 = Math.min(VH - 1, y + HAZE);
      if (s[(y1 + 1) * (VW + 1) + x1 + 1] - s[y0 * (VW + 1) + x1 + 1] - s[(y1 + 1) * (VW + 1) + x0] + s[y0 * (VW + 1) + x0] === 0) a[p] = 0;
    }
  }
  // Contorno: el borde del personaje mezcla su color con el gris del fondo y queda una línea gris; se come ERODE px
  for (let it = 0; it < (MATE ? 1 : ERODE); it++) {
    const edge = [];
    for (let p = 0; p < N; p++) {
      if (!a[p]) continue;
      const x = p % VW;
      if ((x > 0 && !a[p - 1]) || (x < VW - 1 && !a[p + 1]) || (p >= VW && !a[p - VW]) || (p < N - VW && !a[p + VW])) edge.push(p);
    }
    for (const p of edge) a[p] = 0;
  }
  // Estela (efecto blanco semitransparente del video): lo claro y sin color pegado al fondo pasa a blanco
  // semitransparente, en vez de quedar gris opaco (es blanco mezclado con el fondo gris)
  if (ESTELA) {
    const veil = new Uint8Array(N), q = [];
    const like = (p) => {
      const r = f[p * 3], g = f[p * 3 + 1], b = f[p * 3 + 2], pr = plate[p * 3], pg = plate[p * 3 + 1], pb = plate[p * 3 + 2];
      return Math.max(r, g, b) - Math.min(r, g, b) < 24 && r >= pr - 6 && g >= pg - 6 && b >= pb - 6 && (r + g + b) - (pr + pg + pb) > 15;
    };
    // La remera blanca tiene el mismo color que la estela: lo que separa es que la estela está pegada al
    // fondo en todo su largo. Solo cuenta lo que está a menos de ESTELA_D px del fondo transparente y no es
    // más claro que la estela (las luces de la remera cortan el paso).
    const dist2bg = new Int32Array(N).fill(1e9), dq = [];
    for (let p = 0; p < N; p++) if (a[p] === 0) { dist2bg[p] = 0; dq.push(p); }
    for (let h = 0; h < dq.length; h++) {
      const p = dq[h], x = p % VW, d = dist2bg[p] + 1;
      if (d > ESTELA_D) continue;
      for (const n of [x > 0 ? p - 1 : -1, x < VW - 1 ? p + 1 : -1, p - VW, p + VW]) if (n >= 0 && n < N && dist2bg[n] > d) { dist2bg[n] = d; dq.push(n); }
    }
    const cand = new Uint8Array(N);
    for (let p = 0; p < N; p++) if (a[p] > 0 && dist2bg[p] <= ESTELA_D && f[p * 3] + f[p * 3 + 1] + f[p * 3 + 2] < ESTELA_MAX * 3 && like(p)) cand[p] = 1;
    for (let p = 0; p < N; p++) if (a[p] === 0) q.push(p);
    while (q.length) {
      const p = q.pop(), x = p % VW;
      for (const n of [x > 0 ? p - 1 : -1, x < VW - 1 ? p + 1 : -1, p - VW, p + VW]) {
        if (n < 0 || n >= N || veil[n] || !cand[n]) continue;
        veil[n] = 1; q.push(n);
      }
    }
    for (let p = 0; p < N; p++) if (veil[p]) {
      const l = f[p * 3] + f[p * 3 + 1] + f[p * 3 + 2], pl = plate[p * 3] + plate[p * 3 + 1] + plate[p * 3 + 2];
      a[p] = QUITAR ? 0 : Math.max(1, Math.min(255, Math.round(255 * (l - pl) / (765 - pl) * ESTELA_K)));
    }
  }
  // salida RGBA, sacando el color del fondo de los bordes semitransparentes
  const out = Buffer.alloc(N * 4);
  for (let p = 0; p < N; p++) {
    const al = a[p] / 255; out[p * 4 + 3] = a[p];
    for (let k = 0; k < 3; k++) {
      let v = f[p * 3 + k];
      if (al > 0 && al < 1) v = (v - (1 - al) * plate[p * 3 + k]) / al;
      out[p * 4 + k] = Math.max(0, Math.min(255, Math.round(v)));
    }
  }
  if (MATE) matte(f, out);
  if (VIDRIO) glass(f, out, hole);
  return out;
}

// Mate (--mate): cada píxel del borde es una mezcla del color de adentro (fg, el de MATE_B px más adentro, propagado
// hacia afuera) con el fondo; toma el color fg y la transparencia de cuánto fg tiene (proyección sobre fg - fondo)
function matte(f, out) {
  const solid = (p) => out[p * 4 + 3] >= 250;
  const d = new Int32Array(N).fill(1e9), q = [];
  for (let p = 0; p < N; p++) if (!solid(p)) { d[p] = 0; q.push(p); }
  for (let h = 0; h < q.length; h++) {
    const p = q[h], x = p % VW, nd = d[p] + 1;
    if (nd > MATE_B + 1) continue;
    for (const n of [x > 0 ? p - 1 : -1, x < VW - 1 ? p + 1 : -1, p - VW, p + VW]) if (n >= 0 && n < N && d[n] > nd) { d[n] = nd; q.push(n); }
  }
  // parecido al fondo (borroneado por el movimiento, mechones pálidos): se separa aunque esté más adentro del borde
  const bgLike = (p) => holeTone(f[p * 3], f[p * 3 + 1], f[p * 3 + 2], plate[p * 3], plate[p * 3 + 1], plate[p * 3 + 2]) < MATE_TONE
    && Math.abs(f[p * 3] + f[p * 3 + 1] + f[p * 3 + 2] - plate[p * 3] - plate[p * 3 + 1] - plate[p * 3 + 2]) / 3 < MATE_LUM;
  const dd = new Int32Array(N).fill(1e9), q2 = [];
  for (let p = 0; p < N; p++) if (!out[p * 4 + 3]) { dd[p] = 0; q2.push(p); }
  for (let h = 0; h < q2.length; h++) {
    const p = q2[h], x = p % VW, nd = dd[p] + 1;
    if (nd > MATE_NEAR) continue;
    for (const n of [x > 0 ? p - 1 : -1, x < VW - 1 ? p + 1 : -1, p - VW, p + VW]) if (n >= 0 && n < N && dd[n] > nd) { dd[n] = nd; q2.push(n); }
  }
  const pale = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (out[p * 4 + 3] && dd[p] <= MATE_NEAR && bgLike(p)) pale[p] = 1;
  if (process.env.DEBUG_MATE_IMG) {
    const dbg = Buffer.alloc(N * 3);
    for (let p = 0; p < N; p++) { const c = pale[p] ? [0, 230, 0] : !out[p * 4 + 3] ? [255, 0, 255] : [f[p * 3], f[p * 3 + 1], f[p * 3 + 2]]; dbg[p * 3] = c[0]; dbg[p * 3 + 1] = c[1]; dbg[p * 3 + 2] = c[2]; }
    sharp(dbg, { raw: { width: VW, height: VH, channels: 3 } }).png().toFile(process.env.DEBUG_MATE_IMG + '_' + curFrame + '.png');
  }
  const fg = new Float32Array(N * 3), has = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (d[p] > MATE_B && !pale[p]) { has[p] = 1; for (let k = 0; k < 3; k++) fg[p * 3 + k] = f[p * 3 + k]; }
  const fill = (test) => {
    const add = [];
    for (let p = 0; p < N; p++) {
      if (has[p] || !test(p)) continue;
      const x = p % VW; let c = 0, r = 0, g = 0, b = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, n = p + dy * VW + dx; if ((!dx && !dy) || nx < 0 || nx >= VW || n < 0 || n >= N || !has[n]) continue;
        c++; r += fg[n * 3]; g += fg[n * 3 + 1]; b += fg[n * 3 + 2];
      }
      if (c) add.push([p, r / c, g / c, b / c]);
    }
    for (const [p, r, g, b] of add) { has[p] = 1; fg[p * 3] = r; fg[p * 3 + 1] = g; fg[p * 3 + 2] = b; }
  };
  for (let k = MATE_B; k >= 1; k--) fill((p) => d[p] === k && !pale[p]);
  for (let k = 0; k < MATE_NEAR; k++) fill((p) => pale[p] && d[p] > 0);   // lo pálido, desde lo que no es fondo
  for (let k = 0; k < 2; k++) fill((p) => d[p] === 0 && out[p * 4 + 3] > 0);
  for (let p = 0; p < N; p++) {
    if (!has[p] || (d[p] > MATE_B && !pale[p]) || (d[p] === 0 && !out[p * 4 + 3])) continue;
    const v = [0, 1, 2].map((k) => f[p * 3 + k] - plate[p * 3 + k]), w = [0, 1, 2].map((k) => fg[p * 3 + k] - plate[p * 3 + k]);
    const ww = w[0] * w[0] + w[1] * w[1] + w[2] * w[2];
    if (ww < MATE_MIN * MATE_MIN) continue;
    const t = Math.max(0, Math.min(1, (v[0] * w[0] + v[1] * w[1] + v[2] * w[2]) / ww));
    if (t >= 0.9 && d[p] > 0 && !pale[p]) continue;   // ya es del color de adentro (las luces del borde se quedan)
    for (let k = 0; k < 3; k++) out[p * 4 + k] = Math.round(fg[p * 3 + k]);
    out[p * 4 + 3] = Math.round(255 * t);
  }
}

// cuánto se aclaró el fondo hacia GLASS_C en p (0 = fondo, 1 = GLASS_C); -1 si tira a otro tono
function glassT(f, p) {
  const v = [0, 1, 2].map((k) => f[p * 3 + k] - plate[p * 3 + k]), w = [0, 1, 2].map((k) => GLASS_C[k] - plate[p * 3 + k]);
  const ww = w[0] * w[0] + w[1] * w[1] + w[2] * w[2], tt = (v[0] * w[0] + v[1] * w[1] + v[2] * w[2]) / ww;
  return Math.hypot(v[0] - tt * w[0], v[1] - tt * w[1], v[2] - tt * w[2]) < GLASS_RES * 1.5 ? tt : -1;
}

// Vidrio (--vidrio): zonas grandes de fondo aclarado hacia blanco (lo que se ve a través del visor) y el fondo de
// adentro de ellas pasan a blanco semitransparente
function glass(f, out, hole) {
  const t = new Float32Array(N), res = new Float32Array(N), cand = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    const v = [0, 1, 2].map((k) => f[p * 3 + k] - plate[p * 3 + k]), w = [0, 1, 2].map((k) => GLASS_C[k] - plate[p * 3 + k]);
    const ww = w[0] * w[0] + w[1] * w[1] + w[2] * w[2], tt = (v[0] * w[0] + v[1] * w[1] + v[2] * w[2]) / ww;
    t[p] = tt; res[p] = Math.hypot(v[0] - tt * w[0], v[1] - tt * w[1], v[2] - tt * w[2]);
    if (res[p] < GLASS_RES && tt > GLASS_T[0] && tt < GLASS_T[1]) cand[p] = 1;
  }
  // zonas de vidrio (fondo aclarado hacia GLASS_C) de al menos GLASS_MIN px
  const mask = new Uint8Array(N), lab = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    if (cand[p] !== 1 || lab[p]) continue;
    const comp = [], q = [p]; lab[p] = 1;
    while (q.length) { const c = q.pop(); comp.push(c); const x = c % VW;
      for (const n of [x > 0 ? c - 1 : -1, x < VW - 1 ? c + 1 : -1, c - VW, c + VW]) if (n >= 0 && n < N && cand[n] === 1 && !lab[n]) { lab[n] = 1; q.push(n); } }
    if (process.env.DEBUG_VIDRIO && comp.length >= 40) { let sx = 0, sy = 0; for (const c of comp) { sx += c % VW; sy += (c / VW) | 0; } console.log('cand', curFrame, comp.length, Math.round(sx / comp.length), Math.round(sy / comp.length)); }
    if (comp.length < GLASS_MIN) continue;
    // tiene que tocar el borde blanco del visor (los huecos entre brazos y cuerpo, que el video pinta un poco más
    // claros que el fondo, no lo tocan)
    let rim = 0;
    for (const c of comp) { const x = c % VW; for (const n of [x > 1 ? c - 2 : -1, x < VW - 2 ? c + 2 : -1, c - 2 * VW, c + 2 * VW]) if (n >= 0 && n < N && t[n] > GLASS_RIM && res[n] < GLASS_RES * 1.5) rim++; }
    if (process.env.DEBUG_VIDRIO) { let sx = 0, sy = 0; for (const c of comp) { sx += c % VW; sy += (c / VW) | 0; } console.log('vidrio', curFrame, comp.length, Math.round(sx / comp.length), Math.round(sy / comp.length), 'borde', rim); }
    if (rim < GLASS_RIM_N) continue;
    for (const c of comp) mask[c] = 1;
  }
  // el visor: el vidrio más su borde blanco pegado; en cada fila, lo que quedó transparente entre su borde izquierdo y
  // el derecho también es vidrio (adentro el video pinta el fondo con manchas y salía a parches)
  const isRim = (p) => t[p] > GLASS_RIM && res[p] < GLASS_RES * 1.5;
  const vis = new Uint8Array(N), q = [];
  for (let p = 0; p < N; p++) if (mask[p]) { vis[p] = 1; q.push(p); }
  while (q.length) { const c = q.pop(); const x = c % VW;
    for (const n of [x > 0 ? c - 1 : -1, x < VW - 1 ? c + 1 : -1, c - VW, c + VW]) if (n >= 0 && n < N && !vis[n] && isRim(n)) { vis[n] = 1; q.push(n); } }
  for (let y = 0; y < VH; y++) {
    let x0 = -1, x1 = -1;
    for (let x = 0; x < VW; x++) if (vis[y * VW + x]) { if (x0 < 0) x0 = x; x1 = x; }
    if (x0 < 0) continue;
    for (let x = x0; x <= x1; x++) { const p = y * VW + x; if (!mask[p] && !vis[p] && out[p * 4 + 3] < GLASS_FILL_A && t[p] > -0.15) mask[p] = 1; }
  }
  // los huecos cerrados que tocan el visor (entre el casco y el borde del visor) también son vidrio
  const lab3 = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    if (!hole[p] || lab3[p]) continue;
    const comp = [], q2 = [p]; lab3[p] = 1; let touch = false;
    while (q2.length) { const c = q2.pop(); comp.push(c); const x = c % VW;
      for (const n of [x > 0 ? c - 1 : -1, x < VW - 1 ? c + 1 : -1, c - VW, c + VW, x > 1 ? c - 2 : -1, x < VW - 2 ? c + 2 : -1, c - 2 * VW, c + 2 * VW]) {
        if (n < 0 || n >= N) continue; if (vis[n]) touch = true; if (hole[n] && !lab3[n] && Math.abs((n % VW) - x) <= 1) { lab3[n] = 1; q2.push(n); } } }
    if (touch) for (const c of comp) if (out[c * 4 + 3] < GLASS_FILL_A) mask[c] = 1;
  }
  // costuras: lo transparente entre el vidrio y el cuerpo (el borde que se come siempre) también es vidrio, si casi todo
  // lo que lo rodea es vidrio o cuerpo (por fuera del visor no: ahí lo rodea el fondo)
  for (let it = 0; it < 3; it++) {
    const add = [];
    for (let y = 1; y < VH - 1; y++) for (let x = 1; x < VW - 1; x++) {
      const p = y * VW + x; if (mask[p] || out[p * 4 + 3] >= 60) continue;
      let m = 0, k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const n = p + dy * VW + dx; if (mask[n]) { m++; k++; } else if (out[n * 4 + 3] >= 128) k++; }
      if (m && k >= 5) add.push(p);
    }
    for (const p of add) mask[p] = 1;
  }
  if (process.env.DEBUG_VIDRIO_IMG) {   // vidrio verde, borde amarillo, transparente magenta (para revisar)
    const d = Buffer.alloc(N * 3);
    for (let p = 0; p < N; p++) {
      const c = mask[p] ? [0, 200, 0] : vis[p] ? [255, 230, 0] : out[p * 4 + 3] < 60 ? [255, 0, 255] : [f[p * 3], f[p * 3 + 1], f[p * 3 + 2]];
      d[p * 3] = c[0]; d[p * 3 + 1] = c[1]; d[p * 3 + 2] = c[2];
    }
    sharp(d, { raw: { width: VW, height: VH, channels: 3 } }).png().toFile(process.env.DEBUG_VIDRIO_IMG + '_' + curFrame + '.png');
  }
  for (let p = 0; p < N; p++) if (mask[p]) {
    const al = Math.max(GLASS_A[0], Math.min(GLASS_A[1], t[p]));
    out[p * 4] = GLASS_C[0]; out[p * 4 + 1] = GLASS_C[1]; out[p * 4 + 2] = GLASS_C[2]; out[p * 4 + 3] = Math.round(al * 255);
  }
}

function bbox(rgba) {
  let x0 = VW, y0 = VH, x1 = -1, y1 = -1;
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) if (rgba[(y * VW + x) * 4 + 3] > 128) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

// ---- 3) Medida, escala y exportación ----
// Tamaño del personaje en el cuadro de referencia: de ahí sale la escala, y los pies van al pivote
let place = null, curFrame = -1;
await frames((f, i) => {
  if (i !== ref) return;
  const rgba = cut(f), b = bbox(rgba);
  const scale = opt('escala') ? +opt('escala') : +opt('alto', 405) / (b.y1 - b.y0 + 1);
  let cx = (b.x0 + b.x1) / 2;
  if (flag('pies')) {   // centro de lo opaco en las filas pegadas al piso
    let fx0 = VW, fx1 = -1;
    for (let y = b.y1 - 12; y <= b.y1; y++) for (let x = 0; x < VW; x++) if (rgba[(y * VW + x) * 4 + 3] > 128) { fx0 = Math.min(fx0, x); fx1 = Math.max(fx1, x); }
    if (fx1 >= 0) cx = (fx0 + fx1) / 2;
  }
  place = { scale, cx, feet: b.y1 };
  console.log(`personaje ${b.x1 - b.x0 + 1}x${b.y1 - b.y0 + 1} px en el cuadro ${i} -> escala ${scale.toFixed(3)}`);
});
if (!place) throw new Error('El video no tiene el cuadro ' + ref);
if (flag('solo-colocar')) {
  if (opt('mascaras')) {
    fs.mkdirSync(opt('mascaras'), { recursive: true });
    await frames((f, i) => {
      if (i < from || i > to || (list && !list.includes(i))) return;
      const rgba = cut(f), m = Buffer.alloc(N);
      for (let p = 0; p < N; p++) m[p] = rgba[p * 4 + 3];
      fs.writeFileSync(path.join(opt('mascaras'), i + '.bin'), m);
      fs.writeFileSync(path.join(opt('mascaras'), i + '.rgb'), f);   // el color del original, para lo que se fuerza opaco
    });
  }
  console.log('COLOCAR ' + JSON.stringify(place)); process.exit(0);
}
if (COLOCAR) place = COLOCAR;
// tope del recorte viejo (MASKS): su alfa agrandado MASK_GROW px (máximo en un cuadrado, separable). Y al revés,
// bien adentro de lo que el recorte viejo daba opaco (achicado MASK_IN px) queda opaco aunque el alfa de Magnific
// lo dé semitransparente: el blanco de los ojos de los zombies le salía casi transparente (se veía el fondo). Solo
// donde el _cutout tiene algo de alfa (con 0 su color es negro)
const MASK_IN = 3;
function filtro(m, R, fn, init) {   // máximo o mínimo en un cuadrado de lado 2R+1, separable
  const t = Buffer.alloc(N), o = Buffer.alloc(N);
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
    let v = init; for (let k = Math.max(0, x - R); k <= Math.min(VW - 1, x + R); k++) v = fn(v, m[y * VW + k]);
    t[y * VW + x] = v;
  }
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
    let v = init; for (let k = Math.max(0, y - R); k <= Math.min(VH - 1, y + R); k++) v = fn(v, t[k * VW + x]);
    o[y * VW + x] = v;
  }
  return o;
}
function maskCap(rgba, i) {
  const file = path.join(MASKS, i + '.bin');
  if (!fs.existsSync(file)) return;
  const m = fs.readFileSync(file), big = filtro(m, MASK_GROW, Math.max, 0), core = filtro(m, MASK_IN, Math.min, 255);
  const rgbFile = path.join(MASKS, i + '.rgb'); origRGB = fs.existsSync(rgbFile) ? fs.readFileSync(rgbFile) : null;
  for (let q = 0; q < N; q++) {
    const p = q * 4 + 3;
    if (core[q] === 255 && rgba[p] < 250) {
      // el color del _cutout semitransparente sale teñido (el blanco del ojo, rosado): se mezcla con el del original
      if (origRGB) { const a = rgba[p] / 255; for (let c = 0; c < 3; c++) rgba[q * 4 + c] = rgba[q * 4 + c] * a + origRGB[q * 3 + c] * (1 - a); }
      if (origRGB || rgba[p] >= 8) rgba[p] = 255;
    }
    else if (rgba[p] > big[q]) rgba[p] = big[q];
  }
}
let origRGB = null;   // color del cuadro del video original (con fondo) del cuadro en curso

// huecos chicos cerrados (no se llega a ellos desde afuera sin pasar por lo opaco): en algunos cuadros de la
// caminata de los zombies el centro del ojo queda transparente en el _cutout y también en el recorte viejo (lo
// tomaba como fondo), así que el tope no lo arregla. Se rellenan los de hasta HOLE_FILL px del video con el color
// del video original (si no hay, el de alrededor, de afuera hacia adentro). DEBUG_HUECOS=1 lista cada uno.
const HOLE_FILL = 120;
function fillHoles(rgba) {
  const A = (q) => rgba[q * 4 + 3], out = new Uint8Array(N), st = [];
  for (let x = 0; x < VW; x++) st.push(x, (VH - 1) * VW + x);
  for (let y = 0; y < VH; y++) st.push(y * VW, y * VW + VW - 1);
  while (st.length) { const q = st.pop(); if (out[q] || A(q) >= 250) continue; out[q] = 1; const x = q % VW, y = (q / VW) | 0;
    if (x > 0) st.push(q - 1); if (x < VW - 1) st.push(q + 1); if (y > 0) st.push(q - VW); if (y < VH - 1) st.push(q + VW); }
  const seen = new Uint8Array(N);
  for (let q0 = 0; q0 < N; q0++) {
    if (out[q0] || seen[q0] || A(q0) >= 250) continue;
    const s = [q0], px = []; seen[q0] = 1;
    while (s.length && px.length <= HOLE_FILL) { const p = s.pop(); px.push(p); const x = p % VW, y = (p / VW) | 0;
      for (const nq of [x > 0 ? p - 1 : -1, x < VW - 1 ? p + 1 : -1, y > 0 ? p - VW : -1, y < VH - 1 ? p + VW : -1])
        if (nq >= 0 && !seen[nq] && !out[nq] && A(nq) < 250) { seen[nq] = 1; s.push(nq); } }
    if (px.length > HOLE_FILL) { while (s.length) { const p = s.pop(); const x = p % VW, y = (p / VW) | 0;   // marcar el resto
      for (const nq of [x > 0 ? p - 1 : -1, x < VW - 1 ? p + 1 : -1, y > 0 ? p - VW : -1, y < VH - 1 ? p + VW : -1])
        if (nq >= 0 && !seen[nq] && !out[nq] && A(nq) < 250) { seen[nq] = 1; s.push(nq); } } continue; }
    // color: los que tienen algo de alfa ya tienen el suyo; los de alfa ~0 toman el promedio de los vecinos con color
    if (origRGB) for (const p of px) { const a = A(p) / 255; for (let c = 0; c < 3; c++) rgba[p * 4 + c] = rgba[p * 4 + c] * a + origRGB[p * 3 + c] * (1 - a); }
    const need = new Set(origRGB ? [] : px.filter((p) => A(p) < 8));
    while (need.size) {
      const done = [];
      for (const p of need) { const x = p % VW, y = (p / VW) | 0; let r = 0, g = 0, b = 0, c = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nq = (y + dy) * VW + x + dx;
          if ((dx || dy) && !need.has(nq) && rgba[nq * 4 + 3] >= 8) { r += rgba[nq * 4]; g += rgba[nq * 4 + 1]; b += rgba[nq * 4 + 2]; c++; } }
        if (c) done.push([p, r / c, g / c, b / c]); }
      if (!done.length) break;
      for (const [p, r, g, b] of done) { rgba[p * 4] = r; rgba[p * 4 + 1] = g; rgba[p * 4 + 2] = b; rgba[p * 4 + 3] = 255; need.delete(p); }
    }
    for (const p of px) rgba[p * 4 + 3] = 255;
    if (process.env.DEBUG_HUECOS) console.log('hueco', curFrame, px.length, px[0] % VW, (px[0] / VW) | 0);
  }
}

const previa = opt('previa'), PV = 0.4; // vista previa animada (webp) a esta escala del video
const pv = [];
if (!flag('sinpng')) { fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true }); }
let n = 0, clipped = 0;
await frames(async (f, i) => {
  if (i < from || i > to || (list && !list.includes(i))) return;
  curFrame = i; const rgba = cut(f);
  if (MASKS) { maskCap(rgba, i); fillHoles(rgba); }
  // ventana del video que cae en el cuadro del atlas (pies en el pivote)
  const sw = Math.round(SRC_W / place.scale), sh = Math.round(SRC_H / place.scale);
  const sx = Math.round(place.cx - PIVOT.x * SRC_W / place.scale), sy = Math.round(place.feet + 1 - PIVOT.y * SRC_H / place.scale);
  const b = bbox(rgba);
  if (b.x0 < sx || b.x1 >= sx + sw || b.y0 < sy || b.y1 >= sy + sh) clipped++;
  if (!flag('sinpng')) {
    const win = Buffer.alloc(sw * sh * 4);
    for (let y = 0; y < sh; y++) {
      const vy = sy + y; if (vy < 0 || vy >= VH) continue;
      for (let x = 0; x < sw; x++) { const vx = sx + x; if (vx < 0 || vx >= VW) continue;
        rgba.copy(win, (y * sw + x) * 4, (vy * VW + vx) * 4, (vy * VW + vx) * 4 + 4); }
    }
    const png = await sharp(win, { raw: { width: sw, height: sh, channels: 4 } }).resize(SRC_W, SRC_H, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
    // con lista de cuadros, cada uno va en su lugar (un cuadro puede repetirse para sostener el golpe)
    const at = list ? list.map((x, k) => (x === i ? k : -1)).filter((k) => k >= 0) : [n];
    for (const k of at) fs.writeFileSync(path.join(outDir, `${name}_${String(k).padStart(3, '0')}.png`), png);
  }
  if (previa) pv.push({ i, b, img: await sharp(rgba, { raw: { width: VW, height: VH, channels: 4 } }).resize(Math.round(VW * PV)).png().toBuffer() });
  n++;
});
if (list) n = list.length;
if (MASKS) fs.rmSync(MASKS, { recursive: true, force: true });
console.log(`OK: ${n} cuadros` + (flag('sinpng') ? '' : ` -> ${outDir}`) + (clipped ? `  (OJO: en ${clipped} cuadros el personaje se sale del cuadro ${SRC_W}x${SRC_H})` : ''));

if (previa) {
  // recorta todos al mismo rectángulo (el que abarca al personaje en todo el video) y numera los cuadros
  const u = pv.reduce((a, { b }) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }), { x0: VW, y0: VH, x1: 0, y1: 0 });
  const left = Math.max(0, Math.floor((u.x0 - 20) * PV)), top = Math.max(0, Math.floor((u.y0 - 30) * PV));
  const width = Math.min(Math.round(VW * PV), Math.ceil((u.x1 + 20) * PV)) - left, height = Math.min(Math.round(VH * PV), Math.ceil((u.y1 + 10) * PV)) - top;
  const pages = [];
  for (const { i, img } of pv) {
    const label = Buffer.from(`<svg width="${width}" height="24"><text x="4" y="18" font-family="Arial" font-size="18" font-weight="bold" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${i}</text></svg>`);
    pages.push(await sharp(img).extract({ left, top, width, height }).composite([{ input: label, left: 0, top: 0 }]).png().toBuffer());
  }
  fs.mkdirSync(path.dirname(previa), { recursive: true });
  await sharp(pages, { join: { animated: true } }).webp({ loop: 0, delay: Array(pages.length).fill(Math.round(1000 / 24)), quality: 80 }).toFile(previa);
  console.log('previa ->', previa);
}
