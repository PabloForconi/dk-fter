// Palo del policía: lo saca de los cuadros de "sale volando" desde que se le cae de la mano (el juego lo tira aparte,
// con su propia física) y recorta un cuadro donde se ve entero como sprite (public/assets/policia_palo.webp).
// Uso: node tools/palo.mjs [--acciones material/_trabajo/policia/acciones] [--salida material/_trabajo/policia/acciones_palo]
// Copia todas las acciones a --salida (policia_vuela sin el palo); el atlas se arma de ahí:
//   node tools/build-atlas.mjs --sin-base --recortes material/_trabajo/policia/acciones_palo --nombre policia
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const ACC = opt('acciones', 'material/_trabajo/policia/acciones');
const OUT = opt('salida', 'material/_trabajo/policia/acciones_palo');
const ANIM = 'policia_vuela';
const SUELTO = 16;      // desde este cuadro el palo ya no está en la mano
const ENTERO = 27;      // cuadro con el palo entero (horizontal, lejos del cuerpo): el sprite
const LARGO = 130;      // largo del palo en px del cuadro (medido en el 20 y el 27, donde se ve entero)
const ALFA = 20;        // umbral de lo opaco para separar piezas
// cuadros donde el palo toca la mano (no es una pieza suelta): se borra una franja a lo largo del palo, de la punta
// de arriba (cortada por el borde del video) a la de abajo, salvo la piel (la mano que está detrás)
const TOCA = {
  21: [[417, 779], [346, 821]],
  22: [[383, 779], [345, 835]],
  23: [[357, 779], [352, 847]],
  24: [[338, 779], [360, 843]],
  25: [[315, 779], [365, 829]],
};
// cuadros donde el palo pasaba por delante de la mano y al borrarlo queda el dedo roto: se pega encima la mano de
// otro cuadro (ya sin palo), desde el puño del guante para arriba, corrida lo que se corre el guante de uno al otro
// (medido comparando el puño). origen: [x0, y0, x1, y1] de la mano en el otro cuadro; limpiar: lo que se borra antes
// en este; sin: rectángulos que no se tocan (la otra mano)
const PARCHE = {
  22: { de: 21, mover: [-11, 1], origen: [334, 800, 382, 861], sinOrigen: [371, 852, 400, 900],
    limpiar: [320, 795, 372, 862], sinLimpiar: [367, 848, 400, 900] },
};
const RADIO = 10;       // medio ancho de la franja (el palo mide 14 px de grueso, más el borde suavizado)

const piezas = (data, W, H) => {
  const lab = new Int32Array(W * H), out = [];
  for (let i = 0; i < W * H; i++) {
    if (lab[i] || data[i * 4 + 3] <= ALFA) continue;
    const id = out.length + 1, st = [i], px = [];
    lab[i] = id;
    while (st.length) {
      const p = st.pop(), x = p % W, y = (p / W) | 0;
      px.push(p);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const q = yy * W + xx;
        if (!lab[q] && data[q * 4 + 3] > ALFA) { lab[q] = id; st.push(q); }
      }
    }
    out.push(px);
  }
  return out.sort((a, b) => b.length - a.length);
};
// borra también el borde suavizado (alfa <= ALFA) que rodea lo borrado
const borrar = (data, W, H, px) => {
  for (const p of px) {
    const x = p % W, y = (p / W) | 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const q = yy * W + xx;
      if (data[q * 4 + 3] <= ALFA) data[q * 4 + 3] = 0;
    }
    data[p * 4 + 3] = 0;
  }
};
const piel = (r, g, b) => r > b + 25 && g > b + 25;
const distSeg = (x, y, [ax, ay], [bx, by]) => {
  const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(x - ax - t * vx, y - ay - t * vy);
};
// eje principal de una pieza: centro, ángulo y las dos puntas
const eje = (px, W) => {
  let sx = 0, sy = 0;
  for (const p of px) { sx += p % W; sy += (p / W) | 0; }
  const cx = sx / px.length, cy = sy / px.length;
  let xx = 0, yy = 0, xy = 0;
  for (const p of px) { const dx = p % W - cx, dy = ((p / W) | 0) - cy; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
  const ang = 0.5 * Math.atan2(2 * xy, xx - yy), ux = Math.cos(ang), uy = Math.sin(ang);
  let lo = Infinity, hi = -Infinity;
  for (const p of px) { const t = (p % W - cx) * ux + (((p / W) | 0) - cy) * uy; lo = Math.min(lo, t); hi = Math.max(hi, t); }
  return { cx, cy, ang, a: [cx + ux * lo, cy + uy * lo], b: [cx + ux * hi, cy + uy * hi] };
};

// copia todas las acciones
fs.rmSync(OUT, { recursive: true, force: true });
for (const d of fs.readdirSync(ACC)) {
  if (d.startsWith('_') || !fs.statSync(path.join(ACC, d)).isDirectory()) continue;
  fs.mkdirSync(path.join(OUT, d), { recursive: true });
  for (const f of fs.readdirSync(path.join(ACC, d))) if (f.endsWith('.png')) fs.copyFileSync(path.join(ACC, d, f), path.join(OUT, d, f));
}

const dir = path.join(ACC, ANIM), files = fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort();
const info0 = await sharp(path.join(dir, files[0])).metadata();
const res = { anim: ANIM, frame: SUELTO, size: [info0.width, info0.height] };
for (let i = SUELTO; i < files.length; i++) {
  const { data, info } = await sharp(path.join(dir, files[i])).raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  let quitado = 0;
  if (TOCA[i]) {
    const [a, b] = TOCA[i], x0 = Math.min(a[0], b[0]) - RADIO - 2, x1 = Math.max(a[0], b[0]) + RADIO + 2;
    const y0 = Math.min(a[1], b[1]) - RADIO - 2, y1 = Math.max(a[1], b[1]) + RADIO + 2;
    for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
      const p = (y * W + x) * 4;
      if (!data[p + 3] || distSeg(x, y, a, b) > RADIO || piel(data[p], data[p + 1], data[p + 2])) continue;
      data[p + 3] = 0; quitado++;
    }
    // lo que quedó suelto de la franja (pedacitos del borde del palo)
    for (const px of piezas(data, W, H).slice(1)) if (px.length < 200) { borrar(data, W, H, px); quitado += px.length; }
  } else {
    const ps = piezas(data, W, H);
    // todo lo que no es el cuerpo (la pieza más grande): el palo y sus pedacitos de borde
    for (const px of ps.slice(1)) {
      if (i === SUELTO && px.length > 500) {
        // de dónde sale el palo: la punta de abajo es la de verdad (la de arriba la corta el borde del video)
        const e = eje(px, W), [lo, up] = e.a[1] > e.b[1] ? [e.a, e.b] : [e.b, e.a];
        const ux = (up[0] - lo[0]) / Math.hypot(up[0] - lo[0], up[1] - lo[1]), uy = (up[1] - lo[1]) / Math.hypot(up[0] - lo[0], up[1] - lo[1]);
        res.center = [Math.round(lo[0] + ux * LARGO / 2), Math.round(lo[1] + uy * LARGO / 2)];
        res.angle = Math.round(Math.atan2(uy, ux) * 180 / Math.PI);
      }
      borrar(data, W, H, px); quitado += px.length;
    }
  }
  await sharp(data, { raw: { width: W, height: H, channels: 4 } }).png().toFile(path.join(OUT, ANIM, files[i]));
  console.log(files[i], 'sin palo:', quitado, 'px');
}

// el sprite: el palo entero del cuadro ENTERO, horizontal
{
  const { data, info } = await sharp(path.join(dir, files[ENTERO])).raw().toBuffer({ resolveWithObject: true });
  const W = info.width, px = piezas(data, W, info.height)[1], e = eje(px, W);
  let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1;
  for (const p of px) { const x = p % W, y = (p / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const pad = 3, keep = new Set(px);
  const out = Buffer.alloc(data.length);
  // solo el palo (con su borde suavizado), nada del cuerpo
  for (const p of keep) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const q = p + dy * W + dx;
    if (keep.has(q) || data[q * 4 + 3] <= ALFA) data.copy(out, q * 4, q * 4, q * 4 + 4);
  }
  const crop = await sharp(out, { raw: { width: W, height: info.height, channels: 4 } })
    .extract({ left: x0 - pad, top: y0 - pad, width: x1 - x0 + 1 + 2 * pad, height: y1 - y0 + 1 + 2 * pad }).png().toBuffer();
  await sharp(crop)
    .rotate(-e.ang * 180 / Math.PI, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .trim({ threshold: 1 }).webp({ quality: 92, alphaQuality: 100 }).toFile('public/assets/policia_palo.webp');
  res.sprite = { from: ENTERO, tilt: +(e.ang * 180 / Math.PI).toFixed(1), length: Math.round(Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1])) };
}
const dentro = (x, y, r) => r && x >= r[0] && y >= r[1] && x <= r[2] && y <= r[3];
for (const [i, P] of Object.entries(PARCHE)) {
  const src = await sharp(path.join(OUT, ANIM, files[P.de])).raw().toBuffer({ resolveWithObject: true });
  const dst = await sharp(path.join(OUT, ANIM, files[i])).raw().toBuffer({ resolveWithObject: true });
  const W = dst.info.width, d = dst.data, o = src.data, [mx, my] = P.mover;
  const [l0, t0, l1, t1] = P.limpiar;
  for (let y = t0; y <= t1; y++) for (let x = l0; x <= l1; x++) if (!dentro(x, y, P.sinLimpiar)) d[(y * W + x) * 4 + 3] = 0;
  const [x0, y0, x1, y1] = P.origen;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (dentro(x, y, P.sinOrigen)) continue;
    const si = (y * W + x) * 4, di = ((y + my) * W + x + mx) * 4, a = o[si + 3] / 255;
    if (!a) continue;
    // encima de lo que haya (el borde suavizado se mezcla)
    const da = d[di + 3] / 255, oa = a + da * (1 - a);
    for (let c = 0; c < 3; c++) d[di + c] = Math.round((o[si + c] * a + d[di + c] * da * (1 - a)) / oa);
    d[di + 3] = Math.round(oa * 255);
  }
  await sharp(d, { raw: { width: W, height: dst.info.height, channels: 4 } }).png().toFile(path.join(OUT, ANIM, files[i]));
  console.log(files[i], `mano de ${files[P.de]}`);
}
console.log(JSON.stringify(res));
