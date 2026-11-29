// Punta de cada cuadro del multiatlas de Duki (el punto más adelantado: puño o pie), precalculada.
// GameScene.strikeTip la usaba leyendo los píxeles del cuadro en el juego, pero la primera lectura de cada página
// del atlas obliga al navegador a decodificar la imagen entera (4096 px, ~300 ms): el juego se trababa en los
// primeros golpes (y de nuevo cuando el navegador descarta la imagen decodificada).
// Uso: node tools/puntas.mjs [atlas.json] [salida.json]   (por defecto public/assets/duki.json → duki_puntas.json)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const atlas = process.argv[2] ?? 'public/assets/duki.json';
const out = process.argv[3] ?? atlas.replace(/\.json$/, '_puntas.json');
const dir = path.dirname(atlas);
const data = JSON.parse(fs.readFileSync(atlas, 'utf8'));
const tips = {};

for (const page of data.textures) {
  const { data: px, info } = await sharp(path.join(dir, page.image)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, ch = info.channels;
  for (const f of page.frames) {
    if (f.rotated) throw new Error(`cuadro rotado, no soportado: ${f.filename}`);
    tips[f.filename] = null;   // sin punta (no hay nada opaco cerca del borde): el juego no la vuelve a buscar
    const { x: fx, y: fy, w, h } = f.frame;
    const ox = f.spriteSourceSize?.x ?? 0, oy = f.spriteSourceSize?.y ?? 0;
    // mismo criterio que GameScene.strikeTip: primera columna desde la derecha con algo opaco,
    // la altura es el promedio de esas filas (en coordenadas del cuadro sin recortar)
    for (let x = w - 1; x >= Math.max(0, w - 40); x--) {
      let sy = 0, n = 0;
      for (let y = 0; y < h; y++) if (px[((fy + y) * W + fx + x) * ch + 3] > 128) { sy += y; n++; }
      if (n) { tips[f.filename] = [ox + x, Math.round((oy + sy / n) * 10) / 10]; break; }
    }
  }
}

fs.writeFileSync(out, JSON.stringify(tips));
console.log(`${Object.keys(tips).length} puntas → ${out}`);
