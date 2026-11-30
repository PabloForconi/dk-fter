// Cambia el color de la ropa de un personaje en todos sus cuadros recortados (para variantes o para cambiarle el color
// para siempre), conservando la luz de cada píxel: toma los píxeles de un tono parecido a --de (por defecto el violeta
// oscuro apagado de la ropa del zombie urbano), poco saturados y no muy claros, y les pone el tono --a. Piel, heridas,
// detalles de color vivo y lo muy claro quedan igual. Con --suave, más apagado y casi sin tocar pelo ni contornos.
// Uso: node tools/recolor.mjs --cuadros material/_trabajo/zombie2/acciones --salida material/_trabajo/zombie2/acciones_azul
//        --a 215 --sat 0.5 [--de 310] [--suave]
// Después: node tools/build-atlas.mjs --sin-base --recortes <salida> --nombre zombie2
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const src = opt('cuadros'), dst = opt('salida');
const TO = Number(opt('a', 215)), SAT = Number(opt('sat', 0.5)), FROM = Number(opt('de', 310)), SOFT = args.includes('--suave');
if (!src || !dst) { console.log('Uso: node tools/recolor.mjs --cuadros CARPETA --salida CARPETA --a TONO --sat 0.5 [--de 310] [--suave]'); process.exit(1); }

const rgb2hsl = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h = d ? (mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) : 0;
  return [(h * 60 + 360) % 360, s, l];
};
const hsl2rgb = (h, s, l) => {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
};
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// cuánto es "ropa" un píxel (0..1): tono cerca de FROM, poco saturado, no muy claro (con bordes suaves)
function weight(h, s, l) {
  const dh = Math.min(Math.abs(h - FROM), 360 - Math.abs(h - FROM));
  let w = (1 - smooth(35, 50, dh)) * (1 - smooth(0.32, 0.42, s)) * (1 - smooth(0.55, 0.68, l)) * smooth(0.01, 0.04, s);
  if (SOFT) w *= smooth(0.1, 0.24, l);   // el pelo y los contornos casi no cambian
  return w;
}

let n = 0;
for (const dir of fs.readdirSync(src).filter((d) => fs.statSync(path.join(src, d)).isDirectory() && !d.startsWith('_'))) {
  fs.mkdirSync(path.join(dst, dir), { recursive: true });
  for (const f of fs.readdirSync(path.join(src, dir)).filter((x) => x.endsWith('.png'))) {
    const { data, info } = await sharp(path.join(src, dir, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 8) continue;
      const [h, s, l] = rgb2hsl(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255), w = weight(h, s, l);
      if (w <= 0) continue;
      const [r, g, b] = hsl2rgb(TO, Math.min(1, (SOFT ? SAT * 0.6 : SAT) + s * 0.5), l);
      data[i] += (r - data[i]) * w; data[i + 1] += (g - data[i + 1]) * w; data[i + 2] += (b - data[i + 2]) * w;
    }
    await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toFile(path.join(dst, dir, f));
    n++;
  }
}
console.log(`${n} cuadros → ${dst}`);
