// Recorta la hoja de efectos (material/Props/efectos/hoja_efectos.webp, fondo transparente, 5 columnas x 3 filas) en sprites
// sueltos y los empaqueta en el atlas del juego public/assets/fx.webp + fx.json (formato JSON hash de Phaser).
// Cada pieza (zona opaca conectada) va a la celda de la grilla donde cae su centro; en la celda de la botella
// solo queda la botella (la pieza más grande), sin las rayitas de alrededor.
// Uso: node tools/fx.mjs   (también guarda cada recorte en material/_trabajo/fx/ para mirarlos)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { EFECTOS, TRABAJO } from './rutas.mjs';

const SRC = EFECTOS + '/hoja_efectos.webp';
const RECORTES = TRABAJO + '/fx';
const COLS = 5, ROWS = 3;
// nombre de cada celda, fila por fila (null: se ignora)
const NOMBRES = [
  'estrella', 'destello', 'destello_amarillo', 'rayos', 'rayos_diagonal',
  'anillo', 'anillo_amarillo', 'mira', 'explosion', 'rayo',
  'particulas', 'esquirlas', 'lineas', 'swoosh', 'botella',
];
const SOLO_LA_MAS_GRANDE = new Set(['botella']);
// sprites que vienen en archivos aparte (fondo transparente): reemplazan al de la hoja con el mismo nombre
const EXTRA = {
  botella: { file: EFECTOS + '/botella_cerveza.webp', height: 360 },
  botella_verde: { file: EFECTOS + '/botella_verde.webp', height: 360 },
};
// además de la imagen entera, cada pieza suelta (nombre_0, nombre_1...): para tirarlas para distintos lados
const SEPARAR = new Set(['esquirlas', 'particulas', 'destello']);
const ALPHA = 12;      // desde este alfa cuenta como parte de una pieza
const JOIN = 6;        // piezas a menos de esto (px) se juntan
const PAD = 2;

const { data, info } = await sharp(SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height, N = W * H;
// límites de las celdas (las filas 2 y 3 no tienen un hueco limpio y las rayitas de la botella están cerca del swoosh)
const rowsY = [0, 340, 630, H];
const colsX = [[0, 307, 614, 921, 1229, W], [0, 307, 614, 921, 1229, W], [0, 300, 560, 860, 1175, W]];

// piezas: componentes conectados (con un poco de margen para juntar las partes de un mismo efecto)
const solid = new Uint8Array(N);
for (let p = 0; p < N; p++) if (data[p * 4 + 3] >= ALPHA) solid[p] = 1;
const lab = new Int32Array(N).fill(-1);
const comps = [];
for (let p = 0; p < N; p++) {
  if (!solid[p] || lab[p] >= 0) continue;
  const id = comps.length, q = [p], px = [];
  lab[p] = id;
  while (q.length) {
    const c = q.pop(); px.push(c);
    const x = c % W, y = (c / W) | 0;
    for (let dy = -JOIN; dy <= JOIN; dy += JOIN) for (let dx = -JOIN; dx <= JOIN; dx += JOIN) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      // vecinos inmediatos y saltos de JOIN px (junta piezas separadas por poco)
      for (const n of [ny * W + nx, y * W + Math.min(W - 1, Math.max(0, x + Math.sign(dx))) + Math.sign(dy) * W]) {
        if (n >= 0 && n < N && solid[n] && lab[n] < 0) { lab[n] = id; q.push(n); }
      }
    }
  }
  let sx = 0, sy = 0;
  for (const c of px) { sx += c % W; sy += (c / W) | 0; }
  comps.push({ px, cx: sx / px.length, cy: sy / px.length });
}
const cellOf = ({ cx, cy }) => {
  const row = rowsY.findIndex((y, i) => i < ROWS && cy >= y && cy < rowsY[i + 1]);
  const col = colsX[row].findIndex((x, i) => i < COLS && cx >= x && cx < colsX[row][i + 1]);
  return row * COLS + col;
};

fs.mkdirSync(RECORTES, { recursive: true });
const sprites = [];
for (let cell = 0; cell < COLS * ROWS; cell++) {
  const name = NOMBRES[cell]; if (!name || EXTRA[name]) continue;
  let mine = comps.filter((c) => cellOf(c) === cell && c.px.length > 30);
  if (SOLO_LA_MAS_GRANDE.has(name)) mine = mine.sort((a, b) => b.px.length - a.px.length).slice(0, 1);
  if (!mine.length) { console.log('vacía:', name); continue; }
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (const c of mine) for (const p of c.px) { const x = p % W, y = (p / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  // un borde para no cortar el semitransparente de los costados
  x0 = Math.max(0, x0 - 3); y0 = Math.max(0, y0 - 3); x1 = Math.min(W - 1, x1 + 3); y1 = Math.min(H - 1, y1 + 3);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const keep = new Uint8Array(N);
  for (const c of mine) for (const p of c.px) keep[p] = 1;
  // también el semitransparente de alrededor de las piezas propias (no el de otras celdas)
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y0 + y) * W + (x0 + x);
    const own = keep[p] || (!solid[p] && [p - 1, p + 1, p - W, p + W, p - 2, p + 2, p - 2 * W, p + 2 * W].some((n) => n >= 0 && n < N && keep[n]));
    if (!own) continue;
    data.copy(buf, (y * w + x) * 4, p * 4, p * 4 + 4);
  }
  const png = await sharp(buf, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
  fs.writeFileSync(path.join(RECORTES, name + '.png'), png);
  sprites.push({ name, w, h, png });
  console.log(name.padEnd(18), `${w}x${h}`, `${mine.length} pieza(s)`);
  if (SEPARAR.has(name)) {
    const piezas = mine.filter((m) => m.px.length > 60).sort((a, b) => b.px.length - a.px.length);
    for (const [i, m] of piezas.entries()) {
      let a0 = W, b0 = H, a1 = 0, b1 = 0;
      for (const p of m.px) { const x = p % W, y = (p / W) | 0; if (x < a0) a0 = x; if (x > a1) a1 = x; if (y < b0) b0 = y; if (y > b1) b1 = y; }
      a0 = Math.max(0, a0 - 2); b0 = Math.max(0, b0 - 2); a1 = Math.min(W - 1, a1 + 2); b1 = Math.min(H - 1, b1 + 2);
      const pw = a1 - a0 + 1, ph = b1 - b0 + 1, own = new Uint8Array(N);
      for (const p of m.px) own[p] = 1;
      const pb = Buffer.alloc(pw * ph * 4);
      for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
        const p = (b0 + y) * W + (a0 + x);
        if (own[p] || (!solid[p] && [p - 1, p + 1, p - W, p + W].some((n) => n >= 0 && n < N && own[n]))) data.copy(pb, (y * pw + x) * 4, p * 4, p * 4 + 4);
      }
      sprites.push({ name: `${name}_${i}`, w: pw, h: ph, png: await sharp(pb, { raw: { width: pw, height: ph, channels: 4 } }).png().toBuffer() });
    }
    console.log('   ', piezas.length, 'piezas sueltas');
  }
}

for (const [name, { file, height }] of Object.entries(EXTRA)) {
  const png = await sharp(file).trim({ threshold: 0 }).resize({ height }).png().toBuffer();
  const m = await sharp(png).metadata();
  fs.writeFileSync(path.join(RECORTES, name + '.png'), png);
  sprites.push({ name, w: m.width, h: m.height, png });
  console.log(name.padEnd(18), `${m.width}x${m.height}`, '(archivo aparte)');
}

// atlas: filas de izquierda a derecha
const MAXW = 2048;
let x = 0, y = 0, rowH = 0;
const frames = {}, comp = [];
for (const s of sprites.sort((a, b) => b.h - a.h)) {
  if (x + s.w > MAXW) { x = 0; y += rowH + PAD; rowH = 0; }
  comp.push({ input: s.png, left: x, top: y });
  frames[s.name] = { frame: { x, y, w: s.w, h: s.h }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: s.w, h: s.h }, sourceSize: { w: s.w, h: s.h } };
  x += s.w + PAD; rowH = Math.max(rowH, s.h);
}
const AW = MAXW, AH = y + rowH;
await sharp({ create: { width: AW, height: AH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(comp).webp({ quality: 88, alphaQuality: 95 }).toFile('public/assets/fx.webp');
fs.writeFileSync('public/assets/fx.json', JSON.stringify({ frames, meta: { image: 'fx.webp', size: { w: AW, h: AH }, scale: 1 } }, null, 1));
console.log(`OK: ${sprites.length} efectos -> public/assets/fx.webp (${AW}x${AH})`);
