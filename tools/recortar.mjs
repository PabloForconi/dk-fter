// Saca el fondo liso (y la sombra del piso) de un video de animación y lo exporta como cuadros PNG
// con el mismo tamaño y pivote que el atlas actual (477x428, pies en el pivote), listos para `npm run atlas`.
//
// Uso: npm run recortar -- <video> <nombre> [opciones]
//   --desde N / --hasta N   cuadros a usar (a 24 fps; --hasta incluido). Por defecto, todo el video.
//   --cuadros 3,4,6,6,9     lista exacta de cuadros del video (pueden repetirse)
//   --accion NOMBRE         usa el video, el nombre y los cuadros de anim/recortes/nombres.json
//                           (npm run recortar -- --accion jab); --nombre OTRO le cambia el nombre de salida
//   --nombres ARCHIVO       otra lista para --accion (los zombies: anim/Zombies/nombres.json, con 'video' y 'opciones')
//   --ref N                 cuadro donde se mide el tamaño del personaje (por defecto --desde)
//   --alto PX               alto del personaje en ese cuadro, en el atlas (por defecto 405, como el idle)
//   --escala X              escala fija (ignora --alto); útil para que varias tomas queden iguales
//   --lienzo K              tamaño del cuadro respecto del atlas viejo (477x428); por defecto 1.5, para que
//                           entren pasos y saltos (los cuadros se recortan al empaquetar, no ocupa más)
//   --out CARPETA           por defecto anim/recortes
//   --previa ARCHIVO.webp   guarda una vista previa animada (con el número de cada cuadro)
//   --sinpng                no guarda los cuadros (solo la vista previa)
//   --espejar               da vuelta el video (los enemigos de Magnific miran a la izquierda; en el atlas todo mira
//                           a la derecha, como Duki, y el juego los espeja según el lado)
//   --estela                deja blanca y semitransparente la estela dibujada (como "estela": true en nombres.json)
//   --suela                 no borra como sombra la suela oscura de las botas (ver SOLE_K)
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import ffmpeg from 'ffmpeg-static';
import sharp from 'sharp';

// ---- tamaño del atlas actual (anim/prototipo2) ----
// El cuadro puede ser más grande (--lienzo) mientras el pivote quede en la misma proporción:
// el juego usa el pivote como fracción del cuadro, así que los pies quedan en el mismo lugar.
const PIVOT = { x: 0.3082, y: 0.9836 };

// ---- umbrales del recorte (distancia de color al fondo, 0-441) ----
const T_IN = 16;        // menos que esto: fondo seguro
const HUE_W = 2;        // cuánto pesa la diferencia de tono en la distancia al fondo
const T_OUT = 44;       // más que esto: personaje seguro (en el medio, borde semitransparente)
const SHADOW_K = [0.35, 1.03]; // la sombra es el mismo color del fondo, más oscuro (factor de brillo)
const SHADOW_RES = 13;  // tolerancia de "mismo color" para la sombra
const SHADOW_ABOVE = 40; // la sombra se busca desde esta altura por encima de la suela (px del video)
// --suela: la suela de goma oscura (botas del zombie) tiene el tono del fondo oscurecido y se borraba a medias como
// sombra (quedaban "dientes" negros). Lo muy oscuro (menos de SOLE_K del brillo del fondo; la sombra de verdad anda
// por 0,5) hasta SOLE_H px debajo del personaje sólido es suela.
const SOLE_K = 0.42;
const SOLE_H = 16;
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
const valued = new Set(['desde', 'hasta', 'ref', 'alto', 'escala', 'out', 'lienzo', 'previa', 'cuadros', 'accion', 'nombre', 'nombres']);
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && valued.has(args[i - 1].slice(2))));
let [video, name] = pos;
// --accion NOMBRE: toma video, nombre y cuadros de anim/recortes/nombres.json (lo que eligió tools/acciones.mjs)
let list = opt('cuadros') ? opt('cuadros').split(',').map(Number) : null;
// --nombres ARCHIVO: otra lista de videos (por defecto la de Duki); los videos se buscan al lado del archivo
// (o en 'video' de cada entrada), y las 'opciones' de la entrada se agregan a las de la línea de comandos
const NOMBRES = opt('nombres', 'anim/recortes/nombres.json');
let ACCION = null;
if (opt('accion')) {
  const v = JSON.parse(fs.readFileSync(NOMBRES, 'utf8')).videos.find((v) => v.accion === opt('accion'));
  if (!v) throw new Error('No hay ninguna acción "' + opt('accion') + '" en ' + NOMBRES);
  const dirs = v.video ? [path.dirname(NOMBRES)] : ['anim', 'anim/Duki'];
  const match = (f) => (v.video ? f === v.video
    : f.startsWith('magnific_') && f.replace('magnific_', '').replace('-static-locked-off-camera', '').replace(/\.\w+$/, '') === v.clave);
  const dir = dirs.find((d) => fs.existsSync(d) && fs.readdirSync(d).some(match));
  if (!dir) throw new Error('No encontré el video de ' + v.clave + ' en ' + dirs.join(' ni '));
  video = path.join(dir, fs.readdirSync(dir).find(match)); name = opt('nombre', v.accion);
  list = v.cuadros || Array.from({ length: v.hasta - v.desde + 1 }, (_, i) => v.desde + i);
  args.push(...(v.opciones ?? []));
  ACCION = v;
}
// Efectos dibujados en el video (en anim/recortes/nombres.json): "estela": true los deja blancos y semitransparentes;
// "efecto": "quitar" los borra (queda solo el personaje: la parte más grande, sin lo claro pegado al fondo)
const ENTRY = ACCION ?? (() => {
  try {
    const clave = path.basename(video || '').replace('magnific_', '').replace('-static-locked-off-camera', '').replace(/\.\w+$/, '');
    return JSON.parse(fs.readFileSync('anim/recortes/nombres.json', 'utf8')).videos.find((v) => v.clave === clave) || {};
  } catch { return {}; }
})();
const QUITAR = flag('quitar-efecto') || ENTRY.efecto === 'quitar';
const SUELA = flag('suela');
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
const outDir = path.join(opt('out', 'anim/recortes'), name);

// Lee los cuadros del video de a uno (RGB) y llama a fn(rgb, índice)
function frames(fn) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ['-v', 'error', '-i', video, ...(flag('espejar') ? ['-vf', 'hflip'] : []), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    const size = N * 3; let buf = Buffer.alloc(size), fill = 0, idx = 0, chain = Promise.resolve();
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
await frames((f, i) => {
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
{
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

// ---- 2) Recorte de cada cuadro ----
function cut(f) {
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
    if (Math.max(r, g, b) - Math.min(r, g, b) < HOLE_SAT && Math.abs((r + g + b) - (pr + pg + pb)) / 3 < HOLE_LUM) gray[p] = 1;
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
  for (let p = 0, id = 1; p < N; p++) {
    const seed = (q) => dist[q] < T_IN * 0.8 || gray[q];
    if (seen[p] || lab[p] || !seed(p)) continue;
    const comp = [], q = [p]; lab[p] = id;
    while (q.length) { const c = q.pop(); comp.push(c); const x = c % VW;
      for (const n of [x > 0 ? c - 1 : -1, x < VW - 1 ? c + 1 : -1, c - VW, c + VW]) if (n >= 0 && n < N && !lab[n] && !seen[n] && seed(n)) { lab[n] = id; q.push(n); } }
    id++;
    if (comp.length < HOLE_MIN) continue;
    // La sombra gris de la remera blanca se parece al fondo: un hueco de verdad no está rodeado de blanco
    const white = whiteAround(comp, id - 1);
    if (process.env.DEBUG_HUECOS) { let sx = 0, sy = 0; for (const c of comp) { sx += c % VW; sy += (c / VW) | 0; } console.log('hueco', curFrame, comp.length, Math.round(sx / comp.length), Math.round(sy / comp.length), white.toFixed(2)); }
    // si casi todo el hueco es exactamente el fondo (no un gris parecido), es fondo aunque lo rodee blanco (la estela)
    const exact = comp.reduce((s, q) => s + (dist[q] < T_IN * 0.8 ? 1 : 0), 0) / comp.length;
    if (white > HOLE_WHITE && exact < 0.6) continue;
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
      if (Math.max(r, g, b) - Math.min(r, g, b) < HOLE_SAT * 1.8 && Math.abs((r + g + b) - (plate[p * 3] + plate[p * 3 + 1] + plate[p * 3 + 2])) / 3 < HOLE_LUM * 1.6) grow.push(p);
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
  for (let it = 0; it < ERODE; it++) {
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
  return out;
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
  const b = bbox(cut(f));
  const scale = opt('escala') ? +opt('escala') : +opt('alto', 405) / (b.y1 - b.y0 + 1);
  place = { scale, cx: (b.x0 + b.x1) / 2, feet: b.y1 };
  console.log(`personaje ${b.x1 - b.x0 + 1}x${b.y1 - b.y0 + 1} px en el cuadro ${i} -> escala ${scale.toFixed(3)}`);
});
if (!place) throw new Error('El video no tiene el cuadro ' + ref);

const previa = opt('previa'), PV = 0.4; // vista previa animada (webp) a esta escala del video
const pv = [];
if (!flag('sinpng')) { fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true }); }
let n = 0, clipped = 0;
await frames(async (f, i) => {
  if (i < from || i > to || (list && !list.includes(i))) return;
  curFrame = i; const rgba = cut(f);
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
