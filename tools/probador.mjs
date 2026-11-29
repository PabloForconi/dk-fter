// Arma los datos del probador de acciones (tools/probador/index.html): una hoja por acción nueva
// (solo los cuadros que eligió tools/acciones.mjs, sin repetir) y datos/manifest.json.
// Uso: node tools/probador.mjs --cortes CARPETA [--escala 0.85]
//   CARPETA: los cuadros de cada video entero (salida de `npm run recortar`), como para tools/acciones.mjs
import fs from 'node:fs';
import path from 'node:path';
import { hoja, cuadroRecortado } from './hojas.mjs';
import { NOMBRES_DUKI } from './rutas.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const cortes = opt('cortes');
if (!cortes) { console.log('Uso: node tools/probador.mjs --cortes CARPETA'); process.exit(1); }
const S = +opt('escala', 0.85);
const out = 'tools/probador/datos';
const PIVOT = JSON.parse(fs.readFileSync('public/assets/duki_anims.json', 'utf8')).pivot;
const info = JSON.parse(fs.readFileSync(NOMBRES_DUKI, 'utf8')).videos;

fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(out)) fs.rmSync(path.join(out, f), { recursive: true, force: true });

const acciones = [];
for (const v of info) {
  if (v.desde == null || v.usar === false) continue;
  const dir = path.join(cortes, v.clave);
  if (!fs.existsSync(dir)) { console.log('falta', dir); continue; }
  const cuadros = v.cuadros || Array.from({ length: v.hasta - v.desde + 1 }, (_, i) => v.desde + i);
  const unicos = [...new Set(cuadros)].sort((a, b) => a - b);
  const frames = [];
  for (const c of unicos) frames.push(await cuadroRecortado(path.join(dir, `${v.clave}_${String(c).padStart(3, '0')}.png`), PIVOT));
  const h = await hoja(frames, { id: v.accion, out, scale: S, quality: 85 });
  acciones.push({ accion: v.accion, nombre: v.nombre, categoria: v.categoria, loop: !!v.loop, seq: cuadros.map((c) => unicos.indexOf(c)), ...h });
  console.log(v.accion, cuadros.length);
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ escala: S, acciones }));
const total = fs.readdirSync(out).reduce((a, f) => a + fs.statSync(path.join(out, f)).size, 0);
console.log(`OK: ${acciones.length} acciones, ${(total / 1e6).toFixed(1)} MB -> ${out}`);
