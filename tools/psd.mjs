// Exporta cada capa de un PSD a PNG, todas del tamaño del lienzo (quedan alineadas solas).
//   node tools/psd.mjs <archivo.psd> [carpeta de salida]
// Salida (por defecto, una carpeta con el nombre del PSD al lado): NN_nombre.png de abajo hacia arriba,
// _completo.png (la imagen compuesta que guarda Photoshop, o las capas sumadas si no la tiene) y capas.json
// con la caja de cada capa. Las capas ocultas se saltean. Los grupos se recorren adentro (con el prefijo del grupo).
// Ojo: no aplica estilos de capa, máscaras, modos de fusión ni capas de ajuste (avisa si hay).
import fs from 'node:fs';
import path from 'node:path';
import { readPsd, initializeCanvas } from 'ag-psd';
import sharp from 'sharp';

// Sin canvas en node: alcanza con que ag-psd arme los píxeles crudos
initializeCanvas(() => { throw new Error('canvas no disponible'); },
  (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }));

const [file, outArg] = process.argv.slice(2);
if (!file) { console.error('Uso: node tools/psd.mjs <archivo.psd> [carpeta]'); process.exit(1); }
const out = outArg ?? path.join(path.dirname(file), path.basename(file, path.extname(file)));
fs.mkdirSync(out, { recursive: true });

const psd = readPsd(fs.readFileSync(file), { useImageData: true, skipThumbnail: true });
const W = psd.width, H = psd.height;
console.log(`${path.basename(file)}: ${W}x${H}`);

const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const save = (buf, name) => sharp(buf, { raw: { width: W, height: H, channels: 4 } }).png({ compressionLevel: 9 }).toFile(path.join(out, name));

// Pega la capa en un lienzo del tamaño del PSD (recorta lo que se sale) con su opacidad
function place(layer, into, blend = false) {
  const img = layer.imageData;
  const op = (layer.opacity ?? 1) * (layer.fillOpacity ?? 1);
  for (let y = 0; y < img.height; y++) {
    const ty = layer.top + y;
    if (ty < 0 || ty >= H) continue;
    for (let x = 0; x < img.width; x++) {
      const tx = layer.left + x;
      if (tx < 0 || tx >= W) continue;
      const s = (y * img.width + x) * 4, d = (ty * W + tx) * 4;
      const a = (img.data[s + 3] / 255) * op;
      if (!blend) { into[d] = img.data[s]; into[d + 1] = img.data[s + 1]; into[d + 2] = img.data[s + 2]; into[d + 3] = Math.round(a * 255); continue; }
      const da = into[d + 3] / 255, oa = a + da * (1 - a);
      if (!oa) continue;
      for (let c = 0; c < 3; c++) into[d + c] = Math.round((img.data[s + c] * a + into[d + c] * da * (1 - a)) / oa);
      into[d + 3] = Math.round(oa * 255);
    }
  }
}

const layers = [];
const walk = (list, prefix) => list?.forEach((l) => {
  if (l.hidden) { console.log(`  (oculta, salteada) ${prefix}${l.name}`); return; }
  if (l.children) return walk(l.children, `${prefix}${l.name}/`);
  const warn = [l.effects && 'estilos', l.mask && 'máscara', l.clipping && 'recorte', l.adjustment && 'ajuste',
    l.blendMode && l.blendMode !== 'normal' && `fusión ${l.blendMode}`].filter(Boolean);
  if (warn.length) console.log(`  ATENCIÓN ${l.name}: tiene ${warn.join(', ')} y no se exporta igual que en Photoshop`);
  if (l.imageData) layers.push({ layer: l, name: prefix + l.name });
});
walk(psd.children, '');

const all = new Uint8ClampedArray(W * H * 4);
const info = [];
for (const [i, { layer, name }] of layers.entries()) {
  const buf = new Uint8ClampedArray(W * H * 4);
  place(layer, buf);
  place(layer, all, true);
  const fname = `${String(i + 1).padStart(2, '0')}_${slug(name)}.png`;
  await save(buf, fname);
  info.push({ archivo: fname, capa: name, caja: [layer.left, layer.top, layer.right, layer.bottom] });
  console.log(`  ${fname}  (${layer.left},${layer.top})-(${layer.right},${layer.bottom})`);
}
await save(psd.imageData ? psd.imageData.data : all, '_completo.png');
fs.writeFileSync(path.join(out, 'capas.json'), JSON.stringify({ ancho: W, alto: H, capas: info }, null, 2));
console.log(`Listo: ${layers.length} capas en ${out}`);
