// Hojas de cuadros para el visor y el probador: todos los cuadros de una animación en una grilla,
// cada uno en una celda del mismo tamaño y alineados por el pivote (los pies).
import path from 'node:path';
import sharp from 'sharp';

// frames: [{ load(): buffer PNG recortado al contenido, x, y (esquina respecto del pivote), w, h }]
// Devuelve { sheet, tw, th, cols, count, px, py } (px/py: el pivote dentro de cada celda).
export async function hoja(frames, { id, out, scale = 1, maxW = 4096, quality = 82 }) {
  const x0 = Math.min(...frames.map((f) => f.x)), y0 = Math.min(...frames.map((f) => f.y));
  const x1 = Math.max(...frames.map((f) => f.x + f.w)), y1 = Math.max(...frames.map((f) => f.y + f.h));
  const tw = Math.ceil((x1 - x0) * scale) + 2, th = Math.ceil((y1 - y0) * scale) + 2;
  const cols = Math.max(1, Math.min(frames.length, Math.floor(maxW / tw)));
  const rows = Math.ceil(frames.length / cols);
  const comp = [];
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const w = Math.max(1, Math.round(f.w * scale)), h = Math.max(1, Math.round(f.h * scale));
    const input = await sharp(await f.load()).resize(w, h, { fit: 'fill' }).png().toBuffer();
    comp.push({ input, left: (i % cols) * tw + Math.round((f.x - x0) * scale) + 1, top: Math.floor(i / cols) * th + Math.round((f.y - y0) * scale) + 1 });
  }
  const file = id + '.webp';
  await sharp({ create: { width: cols * tw, height: rows * th, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(comp).webp({ quality, alphaQuality: 90, effort: 4 }).toFile(path.join(out, file));
  return { sheet: file, tw, th, cols, count: frames.length, px: Math.round(-x0 * scale) + 1, py: Math.round(-y0 * scale) + 1 };
}

// Un cuadro de `npm run recortar` (cuadro entero con el pivote en la proporción del atlas), recortado al contenido
export async function cuadroRecortado(file, pivot) {
  const img = sharp(file);
  const { width: sw, height: sh } = await img.metadata();
  const { data, info } = await img.clone().trim({ threshold: 0 }).png().toBuffer({ resolveWithObject: true });
  return { x: -(info.trimOffsetLeft ?? 0) - pivot.x * sw, y: -(info.trimOffsetTop ?? 0) - pivot.y * sh, w: info.width, h: info.height, load: async () => data };
}
