// Junta las páginas del atlas exportado (duki_atlas_N.json/webp + duki_anims.json)
// en un multiatlas de Phaser y lo copia a public/assets.
// Uso: npm run atlas [carpeta]   (por defecto anim/prototipo2/assets)
import fs from 'node:fs';
import path from 'node:path';

const src = process.argv[2] || 'anim/prototipo2/assets';
const out = 'public/assets';
const info = JSON.parse(fs.readFileSync(path.join(src, 'duki_anims.json'), 'utf8'));

const textures = [];
for (let i = 0; i < info.pages; i++) {
  const page = JSON.parse(fs.readFileSync(path.join(src, `duki_atlas_${i}.json`), 'utf8'));
  const frames = Array.isArray(page.frames)
    ? page.frames
    : Object.entries(page.frames).map(([filename, f]) => ({ filename, ...f }));
  textures.push({ image: page.meta.image, format: 'RGBA8888', size: page.meta.size, scale: 1, frames });
  fs.copyFileSync(path.join(src, page.meta.image), path.join(out, page.meta.image));
}

fs.writeFileSync(path.join(out, 'duki.json'), JSON.stringify({ textures, meta: { pivot: info.pivot, counts: info.counts } }));
fs.writeFileSync(path.join(out, 'duki_anims.json'), JSON.stringify(info, null, 1));
console.log(`OK: ${textures.length} páginas, ${textures.reduce((n, t) => n + t.frames.length, 0)} frames ->`, out);
