// Arma los datos del visor de animaciones (tools/visor/index.html): una hoja de cuadros por animación,
// todas a la misma escala del juego y alineadas por el pivote (los pies), más datos/manifest.json.
//   - Animaciones del juego: salen del multiatlas public/assets/duki.json (correr antes `npm run atlas`).
//   - Videos recortados: cada carpeta de --cortes con cuadros <nombre>_NNN.png (salida de `npm run recortar`).
// Uso: node tools/visor.mjs [--cortes CARPETA] [--escala 0.6]
//      node tools/visor.mjs --nombres   (solo aplica tools/nombres/duki.json al manifest, sin rehacer las hojas)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { hoja, cuadroRecortado } from './hojas.mjs';
import { NOMBRES_DUKI, CUADROS_DUKI, buscarVideo } from './rutas.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const S = +opt('escala', 0.6);          // escala respecto del juego (el visor puede agrandar)
const cortes = opt('cortes', CUADROS_DUKI);
const out = 'tools/visor/datos';
const MAX_W = 4096;

const atlas = JSON.parse(fs.readFileSync('public/assets/duki.json', 'utf8'));
const { pivot, counts } = atlas.meta;
const LOOP = { idle: 12, walk: 24 };    // como ANIM_LOOP en src/config.js

const sheet = (id, frames) => hoja(frames, { id, out, scale: S, maxW: MAX_W });

// Nombre y orden de los videos según tools/nombres/duki.json (los que no figuran quedan al final)
function nombrar(list) {
  const file = NOMBRES_DUKI;
  const info = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).videos : [];
  const pos = (a) => { const i = info.findIndex((v) => v.clave === a.clave); return i < 0 ? 1e6 : i; };
  for (const a of list) {
    if (a.grupo !== 'video') continue;
    const v = info.find((v) => v.clave === a.clave);
    a.nombre = v ? v.nombre : a.clave;
    a.categoria = v ? v.categoria : 'Sin clasificar';
  }
  const videos = list.filter((a) => a.grupo === 'video').sort((a, b) => pos(a) - pos(b));
  // Nuevas acciones: el tramo de cada video que eligió tools/acciones.mjs (misma hoja, solo esos cuadros)
  const acciones = [];
  for (const a of videos) {
    const v = info.find((v) => v.clave === a.clave);
    if (!v || v.desde == null || v.usar === false) continue;
    const cuadros = v.cuadros || Array.from({ length: v.hasta - v.desde + 1 }, (_, i) => v.desde + i);
    acciones.push({ ...a, id: 'accion-' + v.accion, grupo: 'accion', accion: v.accion, loop: !!v.loop, cuadros, desde: v.desde, hasta: v.hasta });
  }
  return [...list.filter((a) => a.grupo === 'juego'), ...acciones, ...videos];
}
if (args.includes('--nombres')) {
  const mf = path.join(out, 'manifest.json'), m = JSON.parse(fs.readFileSync(mf, 'utf8'));
  for (const a of m.animaciones) if (a.grupo === 'video') a.clave ??= a.id.replace(/^video-/, '');
  m.animaciones = nombrar(m.animaciones);
  fs.writeFileSync(mf, JSON.stringify(m, null, 1));
  console.log('OK: nombres actualizados en', mf);
  process.exit(0);
}

// vacía la carpeta (sin borrarla: en Windows puede estar abierta en otro programa)
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(out)) fs.rmSync(path.join(out, f), { recursive: true, force: true });
const list = [];

// ---- animaciones del juego ----
const pages = new Map();
const page = async (img) => { if (!pages.has(img)) pages.set(img, await sharp(path.join('public/assets', img)).png().toBuffer()); return pages.get(img); };
const byName = new Map();
for (const t of atlas.textures) for (const f of t.frames) byName.set(f.filename, { ...f, image: t.image });
for (const [name, count] of Object.entries(counts)) {
  const frames = [];
  for (let i = 0; i < count; i++) {
    const f = byName.get(`${name}_${String(i).padStart(3, '0')}`);
    if (!f) continue;
    const px = pivot.x * f.sourceSize.w, py = pivot.y * f.sourceSize.h;
    frames.push({
      x: f.spriteSourceSize.x - px, y: f.spriteSourceSize.y - py, w: f.frame.w, h: f.frame.h,
      load: async () => sharp(await page(f.image)).extract({ left: f.frame.x, top: f.frame.y, width: f.frame.w, height: f.frame.h }).png().toBuffer(),
    });
  }
  list.push({ id: 'juego-' + name, nombre: name, grupo: 'juego', fps: LOOP[name] || 24, loop: !!LOOP[name], ...(await sheet('juego-' + name, frames)) });
  console.log('juego', name, frames.length);
}

// ---- videos recortados ----
if (fs.existsSync(cortes)) {
  for (const name of fs.readdirSync(cortes).sort()) {
    const dir = path.join(cortes, name);
    if (name.startsWith('_') || !fs.statSync(dir).isDirectory()) continue;
    const files = fs.readdirSync(dir).filter((f) => /_\d{3}\.png$/.test(f) && !f.startsWith('_')).sort();
    if (!files.length) continue;
    const frames = [];
    for (const f of files) {
      frames.push(await cuadroRecortado(path.join(dir, f), pivot));
    }
    const video = buscarVideo((v) => v.startsWith('magnific_') && v.replace(/-static-locked-off-camera/, '').includes(name.split('_').pop()));
    list.push({ id: 'video-' + name, clave: name, nombre: name, grupo: 'video', video: video ? video.split(path.sep).join('/') : '', fps: 24, loop: true, ...(await sheet('video-' + name, frames)) });
    console.log('video', name, frames.length);
  }
}

fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ escala: S, animaciones: nombrar(list) }, null, 1));
const total = fs.readdirSync(out).reduce((a, f) => a + fs.statSync(path.join(out, f)).size, 0);
console.log(`OK: ${list.length} animaciones, ${(total / 1e6).toFixed(1)} MB -> ${out}`);
