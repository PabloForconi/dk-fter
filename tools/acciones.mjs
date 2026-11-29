// Busca en cada video recortado el tramo de la acción, con el mismo criterio que las animaciones viejas:
// arranca en la guardia, hace el movimiento y termina de vuelta en la guardia (sin cuadros quietos de más).
// Para las que son loop (la guardia quieta) busca el tramo que mejor empalma el último cuadro con el primero.
// Además saca los cuadros repetidos y los quietos largos (lista 'cuadros').
// Escribe desde/hasta/cuadros en tools/nombres/duki.json (salvo las que tengan "fijo": true, que se respetan).
// Uso: node tools/acciones.mjs --cortes CARPETA [--solo clave_o_accion,...]   (carpeta con los cuadros del video entero, de `npm run recortar`)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { NOMBRES_DUKI } from './rutas.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const cortes = opt('cortes');
if (!cortes) { console.log('Uso: node tools/acciones.mjs --cortes CARPETA'); process.exit(1); }
const file = opt('nombres', NOMBRES_DUKI);   // --nombres: otra lista (tools/nombres/zombie1.json)
const info = JSON.parse(fs.readFileSync(file, 'utf8'));

const SW = 96, SH = 86;          // los cuadros se comparan achicados
const LOOP = [36, 90];           // largo de los loops (cuadros a 24 fps)
const MOVE = 1.0;                // diferencia entre cuadros seguidos que cuenta como movimiento
const STEP = 0.8;                // un cuadro se queda si cambia al menos esto respecto del último que quedó
const HOLD = 6;                  // un quieto de más de estos cuadros queda en 2 cuadros (el golpe se lee)

async function load(dir) {
  const files = fs.readdirSync(dir).filter((f) => /_\d{3}\.png$/.test(f)).sort();
  const out = [];
  for (const f of files) {
    const { data } = await sharp(path.join(dir, f)).resize(SW, SH, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
    const v = new Float32Array(SW * SH * 4);
    for (let p = 0; p < SW * SH; p++) { const a = data[p * 4 + 3] / 255; for (let k = 0; k < 3; k++) v[p * 4 + k] = data[p * 4 + k] * a; v[p * 4 + 3] = data[p * 4 + 3]; }
    out.push(v);
  }
  return out;
}
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

const solo = opt('solo')?.split(',');   // --solo clave1,clave2: solo esos videos (el resto queda como está)
for (const v of info.videos) {
  if (solo && !solo.includes(v.clave) && !solo.includes(v.accion)) continue;
  if (v.fijo) { console.log(`${v.nombre}: fijo ${v.desde}-${v.hasta}`); continue; }
  const dir = path.join(cortes, v.clave);
  if (!fs.existsSync(dir)) { console.log(`${v.nombre}: no está en ${cortes}`); continue; }
  const fr = await load(dir), n = fr.length;
  if (v.loop) {
    // el par de cuadros más parecido con la distancia de un loop (el último es el anterior al que empalma)
    let best = null;
    for (let a = 0; a < n; a++) for (let b = a + LOOP[0]; b <= Math.min(n - 1, a + LOOP[1]); b++) {
      const d = diff(fr[a], fr[b]);
      if (!best || d < best.d) best = { a, b, d };
    }
    v.desde = best.a; v.hasta = best.b - 1;
  } else {
    // Tramo de la acción: desde el cuadro anterior al primer movimiento hasta que deja de moverse
    const m = fr.map((f, i) => (i ? diff(f, fr[i - 1]) : 0));
    const act = (i) => m[i] > MOVE;
    let s = 3; while (s < n && !act(s)) s++;
    let e = n - 1; while (e > s && !act(e)) e--;
    if (s >= n) { s = 0; e = n - 1; }
    s = Math.max(0, s - 1);
    // Sin cuadros repetidos ni quietos: los videos de Magnific repiten cuadros y se quedan quietos en
    // el golpe; las animaciones viejas no (cada cuadro cambia). Un quieto largo queda en 2 cuadros.
    const keep = [s];
    let skipped = 0;
    for (let i = s + 1; i <= e; i++) {
      if (diff(fr[i], fr[keep[keep.length - 1]]) >= STEP) {
        if (skipped >= HOLD) keep.push(keep[keep.length - 1]);
        keep.push(i); skipped = 0;
      } else skipped++;
    }
    v.desde = s; v.hasta = e; v.cuadros = keep;
  }
  console.log(`${v.nombre.padEnd(42)} ${String(v.desde).padStart(3)}-${String(v.hasta).padStart(3)}  -> ${v.cuadros ? v.cuadros.length : v.hasta - v.desde + 1} cuadros (video: ${n})`);
}
fs.writeFileSync(file, JSON.stringify(info, null, 1) + '\n');
console.log('OK ->', file);
