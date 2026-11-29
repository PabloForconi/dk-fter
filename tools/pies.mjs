// Dónde apoya Duki en cada cuadro del multiatlas, precalculado para que la sombra siga a los pies (Player).
// Por cuadro: [atrás, adelante, abajo] en px desde el pivote (sin recortar, mirando a la derecha): de lo que toca el
// piso (las filas de más abajo hasta BAND px sobre el pivote), el borde de atrás y el de adelante; y cuán abajo llega
// el cuerpo (negativo: está en el aire). Sin nada cerca del piso: [null, null, abajo].
// Uso: node tools/pies.mjs [atlas.json] [salida.json]   (por defecto public/assets/duki.json → duki_pies.json)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const atlas = process.argv[2] ?? 'public/assets/duki.json';
const out = process.argv[3] ?? atlas.replace(/\.json$/, '_pies.json');
const dir = path.dirname(atlas);
const data = JSON.parse(fs.readFileSync(atlas, 'utf8'));
const pivot = JSON.parse(fs.readFileSync(path.join(dir, 'duki_anims.json'), 'utf8')).pivot;
const BAND = 14;
const feet = {};

for (const page of data.textures) {
  const { data: px, info } = await sharp(path.join(dir, page.image)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, ch = info.channels;
  for (const f of page.frames) {
    const { x: fx, y: fy, w, h } = f.frame;
    const ox = f.spriteSourceSize?.x ?? 0, oy = f.spriteSourceSize?.y ?? 0;
    const pxv = pivot.x * f.sourceSize.w, pyv = pivot.y * f.sourceSize.h;
    let bottom = -1e9;
    for (let y = h - 1; y >= 0 && bottom === -1e9; y--) for (let x = 0; x < w; x++) if (px[((fy + y) * W + fx + x) * ch + 3] > 128) { bottom = oy + y - pyv; break; }
    let lo = 1e9, hi = -1e9;
    for (let y = 0; y < h; y++) {
      const ry = oy + y - pyv;
      if (ry < -BAND || ry > 4) continue;
      for (let x = 0; x < w; x++) if (px[((fy + y) * W + fx + x) * ch + 3] > 128) { const rx = ox + x - pxv; if (rx < lo) lo = rx; if (rx > hi) hi = rx; }
    }
    feet[f.filename] = hi > lo ? [Math.round(lo), Math.round(hi), Math.round(bottom)] : [null, null, Math.round(bottom)];
  }
}
fs.writeFileSync(out, JSON.stringify(feet));
console.log(`${Object.keys(feet).length} cuadros → ${out}`);
