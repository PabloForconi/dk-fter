// Pasa al juego las capas de un fondo exportadas con tools/psd.mjs.
//   node tools/fondo.mjs <carpeta de capas> [nombre]      (ej: node tools/fondo.mjs material/Fondos/bg_01)
// Recorta cada capa a lo que tiene pintado, la guarda en WebP en public/assets/fondos/<nombre>/ y escribe fondo.json
// con el tamaño del arte y dónde va cada capa (x, y en píxeles del PSD). Las capas se llaman como en el PSD sin el
// número (cielo, ciudad_atras...): con esa clave se les da el parallax en config.js (BACKGROUND.layers).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const [dir, nameArg] = process.argv.slice(2);
if (!dir) { console.error('Uso: node tools/fondo.mjs <carpeta de capas> [nombre]'); process.exit(1); }
const name = nameArg ?? path.basename(path.resolve(dir));
const out = path.join('public/assets/fondos', name);
fs.mkdirSync(out, { recursive: true });

const files = fs.readdirSync(dir).filter((f) => /^\d\d_.+\.png$/.test(f)).sort();
const capas = [];
let ancho = 0, alto = 0;
for (const f of files) {
  const { data, info } = await sharp(path.join(dir, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  ancho = w; alto = h;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) { console.log(`  ${f}: vacía, salteada`); continue; }
  const clave = f.replace(/^\d\d_/, '').replace(/\.png$/, '');
  const archivo = clave + '.webp';
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  await sharp(path.join(dir, f)).extract({ left: x0, top: y0, width: cw, height: ch })
    .webp({ quality: 92, alphaQuality: 100, effort: 6 }).toFile(path.join(out, archivo));
  capas.push({ clave, archivo, x: x0, y: y0, w: cw, h: ch });
  console.log(`  ${archivo.padEnd(24)} ${cw}x${ch} en (${x0},${y0})  ${(fs.statSync(path.join(out, archivo)).size / 1024).toFixed(0)} KB`);
}
fs.writeFileSync(path.join(out, 'fondo.json'), JSON.stringify({ ancho, alto, capas }, null, 2));
console.log(`Listo: ${capas.length} capas en ${out}`);
