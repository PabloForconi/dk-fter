// Lo que toca el piso en cada cuadro de una animación recortada (px desde el pivote, a resolución completa), para
// revisar los pasos de una caminata: node tools/pasos.mjs <carpeta de cuadros> [filas sobre el piso, 6]
import sharp from 'sharp'; import fs from 'node:fs'; import path from 'node:path';
const dir = process.argv[2], band = +(process.argv[3] ?? 6), P = { x: 0.3082, y: 0.9836 };
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.png')).sort()) {
  const { data, info } = await sharp(path.join(dir, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, px = W * P.x, py = info.height * P.y;
  const op = (x, y) => data[(y * W + x) * 4 + 3] > 128;
  let bot = 0; for (let y = 0; y < info.height; y++) for (let x = 0; x < W; x++) if (op(x, y)) bot = Math.max(bot, y);
  // tramos de columnas con algo en las 'band' filas pegadas al piso del juego (pivote)
  const segs = []; let s = -1;
  for (let x = 0; x <= W; x++) {
    let on = false; if (x < W) for (let y = Math.round(py) - band; y <= Math.round(py) + 2; y++) if (y >= 0 && y < info.height && op(x, y)) { on = true; break; }
    if (on && s < 0) s = x; if (!on && s >= 0) { segs.push([Math.round(s - px), Math.round(x - 1 - px)]); s = -1; }
  }
  console.log(f.match(/\d+/g).pop(), 'bajo', Math.round(bot - py), 'piso', JSON.stringify(segs));
}
