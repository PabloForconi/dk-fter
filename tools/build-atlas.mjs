// Junta las páginas del atlas exportado (duki_atlas_N.json/webp + duki_anims.json)
// en un multiatlas de Phaser y lo copia a public/assets.
// Además suma las animaciones recortadas de videos (material/_trabajo/duki/<nombre>/<nombre>_NNN.png, ver
// tools/recortar.mjs): se empaquetan en páginas extra y, si se llaman igual que una del atlas, la reemplazan.
// Uso: npm run atlas            (solo los recortes: --sin-base)
//      npm run atlas:viejo [carpeta]   (también el atlas exportado, por defecto material/_viejo/prototipo2/assets)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { CUADROS_DUKI, VIEJO } from './rutas.mjs';

//      node tools/build-atlas.mjs --sin-base --recortes material/_trabajo/zombie1/acciones --nombre zombie1
//                               (otro personaje: public/assets/zombie1.json + zombie1_extra_N.webp, mismo pivote)
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const sinBase = args.includes('--sin-base');   // solo las animaciones recortadas (el atlas viejo no se copia)
const valued = new Set(['--recortes', '--nombre']);
const src = args.find((a, i) => !a.startsWith('--') && !valued.has(args[i - 1])) || VIEJO + '/prototipo2/assets';
const cuts = opt('recortes', CUADROS_DUKI);
const NAME = opt('nombre', 'duki');
const out = 'public/assets';
// pivote (y demás datos) del atlas: con --sin-base alcanza el que ya está en public/assets (el viejo puede no estar)
const infoFile = sinBase && fs.existsSync(path.join(out, 'duki_anims.json')) ? path.join(out, 'duki_anims.json') : path.join(src, 'duki_anims.json');
const info = JSON.parse(fs.readFileSync(infoFile, 'utf8'));

// ---- animaciones recortadas de videos ----
const extra = fs.existsSync(cuts)
  ? fs.readdirSync(cuts).filter((d) => !d.startsWith('_') && fs.statSync(path.join(cuts, d)).isDirectory())
    .map((name) => ({ name, files: fs.readdirSync(path.join(cuts, name)).filter((f) => new RegExp(`^${name}_\\d{3}\\.png$`).test(f)).sort() }))
    .filter((a) => a.files.length)
  : [];
const replaced = new Set(extra.map((a) => a.name));
const isReplaced = (filename) => replaced.has(filename.replace(/_\d{3}$/, ''));

// ---- páginas del atlas exportado ----
const textures = [];
if (sinBase) info.counts = {};
for (let i = 0; i < (sinBase ? 0 : info.pages); i++) {
  const page = JSON.parse(fs.readFileSync(path.join(src, `duki_atlas_${i}.json`), 'utf8'));
  const frames = (Array.isArray(page.frames)
    ? page.frames
    : Object.entries(page.frames).map(([filename, f]) => ({ filename, ...f }))).filter((f) => !isReplaced(f.filename));
  textures.push({ image: page.meta.image, format: 'RGBA8888', size: page.meta.size, scale: 1, frames });
  fs.copyFileSync(path.join(src, page.meta.image), path.join(out, page.meta.image));
}

// ---- páginas extra: cuadros recortados al contenido y acomodados en filas ----
const PAGE = 4096, PAD = 2;
let page = null, pageN = 0;
const flush = async () => {
  if (!page) return;
  const h = page.y + page.rowH;
  const image = `${NAME}_extra_${pageN++}.webp`;
  await sharp({ create: { width: PAGE, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(page.items).webp({ quality: 85, alphaQuality: 95, effort: 5 }).toFile(path.join(out, image));
  textures.push({ image, format: 'RGBA8888', size: { w: PAGE, h }, scale: 1, frames: page.frames });
  page = null;
};
for (const { name, files } of extra) {
  for (const f of files) {
    const img = sharp(path.join(cuts, name, f));
    const { width: sw, height: sh } = await img.metadata();
    const { data, info: t } = await img.clone().trim({ threshold: 0, lineArt: false }).toBuffer({ resolveWithObject: true });
    const w = t.width, h = t.height, ox = -(t.trimOffsetLeft ?? 0), oy = -(t.trimOffsetTop ?? 0);
    page ??= { x: 0, y: 0, rowH: 0, items: [], frames: [] };
    if (page.x + w > PAGE) { page.x = 0; page.y += page.rowH + PAD; page.rowH = 0; }
    if (page.y + h > PAGE) { await flush(); page = { x: 0, y: 0, rowH: 0, items: [], frames: [] }; }
    page.items.push({ input: data, left: page.x, top: page.y });
    page.frames.push({
      filename: f.replace(/\.png$/, ''), rotated: false, trimmed: true,
      frame: { x: page.x, y: page.y, w, h },
      spriteSourceSize: { x: ox, y: oy, w, h }, sourceSize: { w: sw, h: sh },
    });
    page.x += w + PAD; page.rowH = Math.max(page.rowH, h);
  }
  info.counts[name] = files.length;
}
await flush();
// borra páginas que ya no se usan
const old = new RegExp(`^${NAME}_(extra|atlas)_\\d+\\.webp$`);
for (const f of fs.readdirSync(out)) if (old.test(f) && !textures.some((t) => t.image === f)) fs.rmSync(path.join(out, f));

fs.writeFileSync(path.join(out, `${NAME}.json`), JSON.stringify({ textures, meta: { pivot: info.pivot, counts: info.counts } }));
if (NAME === 'duki') fs.writeFileSync(path.join(out, 'duki_anims.json'), JSON.stringify(info, null, 1));
console.log(`OK: ${textures.length} páginas, ${textures.reduce((n, t) => n + t.frames.length, 0)} frames ->`, out
  + (extra.length ? `\n   recortes: ${extra.map((a) => `${a.name} (${a.files.length})`).join(', ')}` : ''));
