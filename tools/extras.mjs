// Animalitos del fondo (la rata del borde de la pared, el murciélago de los faroles): saca los cuadros de sus videos
// ya sin fondo de Magnific (material/Extras/<animal>/..._cutout.mov, ProRes 4444 con transparencia) según
// tools/nombres/extras.json y arma el multiatlas public/assets/extras.json (una animación por acción).
// Cada cuadro va en un lienzo fijo con el 'ancla' del video en el 'pivote' (fracción del lienzo), así todas las
// acciones de un animal empalman en el mismo punto.
// Uso: node tools/extras.mjs [--solo rata_corre,...]
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import sharp from 'sharp';
import ffmpeg from 'ffmpeg-static';
import { buscarVideo, TRABAJO } from './rutas.mjs';

const args = process.argv.slice(2);
const solo = args.includes('--solo') ? args[args.indexOf('--solo') + 1].split(',') : null;
const cfg = JSON.parse(fs.readFileSync('tools/nombres/extras.json', 'utf8'));
const OUT = path.join(TRABAJO, 'extras/acciones');
const [LW, LH] = cfg.lienzo;

// cuadros RGBA del video, de a uno
function frames(video, fn) {
  const info = spawnSync(ffmpeg, ['-i', video], { encoding: 'utf8' }).stderr;
  const [, VW, VH] = /, (\d{2,5})x(\d{2,5})/.exec(info).map(Number), size = VW * VH * 4;
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ['-v', 'error', '-i', video, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
    let buf = Buffer.alloc(size), fill = 0, idx = 0, chain = Promise.resolve();
    p.stdout.on('data', (chunk) => {
      let o = 0;
      while (o < chunk.length) {
        const n = Math.min(size - fill, chunk.length - o);
        chunk.copy(buf, fill, o, o + n); fill += n; o += n;
        if (fill === size) { const f = buf, i = idx++; chain = chain.then(() => fn(f, i, VW, VH)); buf = Buffer.alloc(size); fill = 0; }
      }
    });
    p.on('error', reject);
    p.on('close', () => chain.then(() => resolve(idx), reject));
  });
}

for (const [name, a] of Object.entries(cfg.acciones)) {
  if (solo && !solo.includes(name)) continue;
  const video = buscarVideo((f) => f.includes(a.video) && /_cutout\./.test(f));
  if (!video) throw new Error('No encuentro el video ' + a.video);
  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const [PX, PY] = a.pivote ?? cfg.pivote;
  const k = a.escala * cfg.export;                         // escala del video al cuadro exportado
  const cw = Math.round(LW * k), ch = Math.round(LH * k);  // lienzo exportado
  let n = 0;
  await frames(video, async (f, i, VW, VH) => {
    if (i < a.desde || i > a.hasta) return;
    // el video escalado, con el ancla en el pivote del lienzo
    const img = await sharp(f, { raw: { width: VW, height: VH, channels: 4 } }).resize(Math.round(VW * k), Math.round(VH * k), { kernel: 'lanczos3' }).png().toBuffer();
    const left = Math.round(PX * cw - a.ancla[0] * k), top = Math.round(PY * ch - a.ancla[1] * k);
    // recorte de lo que cae dentro del lienzo
    const sx = Math.max(0, -left), sy = Math.max(0, -top);
    const w = Math.min(Math.round(VW * k) - sx, cw - Math.max(0, left)), h = Math.min(Math.round(VH * k) - sy, ch - Math.max(0, top));
    const part = await sharp(img).extract({ left: sx, top: sy, width: w, height: h }).png().toBuffer();
    await sharp({ create: { width: cw, height: ch, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: part, left: Math.max(0, left), top: Math.max(0, top) }]).png()
      .toFile(path.join(dir, `${name}_${String(n++).padStart(3, '0')}.png`));
  });
  console.log(`${name}: ${n} cuadros (${cw}x${ch})`);
}
execFileSync('node', ['tools/build-atlas.mjs', '--sin-base', '--recortes', OUT, '--nombre', 'extras'], { stdio: 'inherit' });
