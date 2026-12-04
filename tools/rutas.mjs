// Dónde está cada cosa (para las herramientas). El juego solo usa public/.
// - material/: ignorada entera por git. El usuario tira ahí todo el material (videos, PSD, referencias), ordenado
//   por tema (Duki 1, Zombies, Fondos, Props...). Lo que se genera de ahí (cuadros recortados, previas) va en
//   material/_trabajo/ y lo viejo que ya no se usa en material/_viejo/.
// - tools/nombres/: qué tramo de cada video es cada acción (hecho a mano / con tools/acciones.mjs): va en git.
import fs from 'node:fs';
import path from 'node:path';

export const MATERIAL = 'material';
export const TRABAJO = 'material/_trabajo';
export const VIEJO = 'material/_viejo';
export const NOMBRES_DUKI = 'tools/nombres/duki.json';
export const CUADROS_DUKI = 'material/_trabajo/duki';        // una carpeta por acción: <nombre>/<nombre>_NNN.png
export const EFECTOS = 'material/Props/efectos';

// Clave de un video de Magnific: el nombre sin 'magnific_', sin '-static-locked-off-camera' y sin extensión
// (los _cutout, el mismo video ya sin fondo, tienen la misma clave)
export const claveVideo = (f) => path.basename(f).replace('magnific_', '').replace('-static-locked-off-camera', '').replace(/\.\w+$/, '').replace(/_cutout$/, '');

// Todos los videos (.mov/.mp4) de material/, en cualquier subcarpeta (menos _trabajo y _viejo)
export function videos(dir = MATERIAL) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!e.name.startsWith('_')) out.push(...videos(p)); }
    else if (/\.(mov|mp4)$/i.test(e.name)) out.push(p);
  }
  return out;
}

// El primer video que cumple test(nombreDeArchivo), o null
export const buscarVideo = (test) => videos().find((p) => test(path.basename(p))) ?? null;

// El video ya sin fondo (_cutout) de un video, si existe; si no, el mismo
export const conCutout = (p) => {
  if (!p || esCutout(p)) return p;
  const base = path.basename(p).replace(/\.\w+$/, '') + '_cutout';
  return videos().find((v) => path.basename(v).replace(/\.\w+$/, '') === base) ?? p;
};
// ...y al revés: el original con fondo de un _cutout (en Old/), o null
export const sinCutout = (p) => {
  if (!p || !esCutout(p)) return null;
  const base = path.basename(p).replace(/\.\w+$/, '').replace(/_cutout$/, '');
  return videos().find((v) => path.basename(v).replace(/\.\w+$/, '') === base) ?? null;
};
export const esCutout = (p) => /_cutout\.\w+$/i.test(p);
