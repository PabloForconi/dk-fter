// Mide de los cuadros recortados de un personaje (zombie o fan) lo que el juego necesita para moverlo sin que
// patine ni salte (ver ENEMY_SPRITES en src/config.js):
// - pasos: cuánto se corre el pie apoyado de un cuadro al siguiente en la caminata (camina en el lugar) y en la
//   carrera (velocidad a 1x);
// - corrimientos: cuánto hay que correr cada animación para que su silueta coincida con la espera;
// - empalmes: al pasar de caminar/correr a zarpazo o espera, dónde tiene que aparecer la nueva para coincidir con
//   el cuadro en curso (el zarpazo desde la caminata, por las botas);
// - salida de recibir golpe: en qué cuadro de la caminata arrancar y cuánto correrla para que coincida con el último
//   cuadro del golpe (y cuánto correr la espera), así al volver a caminar no salta (hurtExit);
// - cuadros de la caminata con botas como las del arranque del zarpazo, cuadro del zarpazo que llega más lejos,
//   y cuándo queda acostado al salir volando (y a qué altura del piso).
// Uso: node tools/calibrar.mjs --acciones material/_trabajo/zombie2/acciones --nombre zombie2 [--golpes golpe,cabeza]
// Las carpetas de cada acción se llaman <nombre>_espera, _camina, _corre, _ataque, _golpe, _vuela (las que falten
// se saltean). Todo en px del cuadro (antes de type.scale).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const dir = opt('acciones'), name = opt('nombre');
if (!dir || !name) { console.log('Uso: node tools/calibrar.mjs --acciones CARPETA --nombre zombie2'); process.exit(1); }
const PIVOT = JSON.parse(fs.readFileSync('public/assets/duki_anims.json', 'utf8')).pivot;

// Máscaras en una grilla común con el pivote (los pies) en el origen: cada animación tiene su tamaño de cuadro
// (--lienzo), pero el pivote está en la misma proporción. Achicadas a la mitad (D) para que sea rápido.
const D = 2, GX0 = -700, GX1 = 900, GY0 = -1000, GY1 = 40;
const GW = (GX1 - GX0) / D, GH = (GY1 - GY0) / D;
async function load(anim) {
  const d = path.join(dir, anim);
  if (!fs.existsSync(d)) return null;
  const files = fs.readdirSync(d).filter((f) => /_\d{3}\.png$/.test(f)).sort();
  const out = [];
  for (const f of files) {
    const { data, info } = await sharp(path.join(d, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const px = info.width * PIVOT.x, py = info.height * PIVOT.y;
    const m = new Uint8Array(GW * GH);
    let right = -1e9, bottom = -1e9, sy = 0, n = 0;
    // a resolución completa: qué columnas tocan el piso (las filas pegadas al pivote), para seguir el pie apoyado
    const ground = new Set(), gy0 = Math.round(py) - 6, gy1 = Math.round(py) + 2;
    for (let y = Math.max(0, gy0); y <= Math.min(info.height - 1, gy1); y++)
      for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] > 128) ground.add(Math.round(x - px));
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] <= 128) continue;
      const rx = x - px, ry = y - py;
      right = Math.max(right, rx); bottom = Math.max(bottom, ry); sy += ry; n++;
      const gx = Math.floor((rx - GX0) / D), gy = Math.floor((ry - GY0) / D);
      if (gx >= 0 && gx < GW && gy >= 0 && gy < GH) m[gy * GW + gx] = 1;
    }
    out.push({ m, right, bottom, cy: n ? sy / n : 0, ground });
  }
  return out;
}

// Coincidencia (intersección / unión) de b corrida dx px contra a, solo en las filas [y0, y1) (px desde los pies)
function iou(a, b, dx, y0 = GY0, y1 = GY1) {
  const s = Math.round(dx / D), r0 = Math.max(0, Math.floor((y0 - GY0) / D)), r1 = Math.min(GH, Math.ceil((y1 - GY0) / D));
  let inter = 0, uni = 0;
  for (let r = r0; r < r1; r++) {
    const o = r * GW;
    for (let x = 0; x < GW; x++) {
      const xb = x - s, va = a[o + x], vb = xb >= 0 && xb < GW ? b[o + xb] : 0;
      if (va & vb) inter++; if (va | vb) uni++;
    }
  }
  return uni ? inter / uni : 0;
}
// dx (px, hacia adelante) que mejor apoya b sobre a: b corrida dx coincide con a
function best(a, b, { range = 120, y0, y1 } = {}) {
  let bd = 0, bv = -1;
  for (let dx = -range; dx <= range; dx += D) { const v = iou(a, b, dx, y0, y1); if (v > bv) { bv = v; bd = dx; } }
  return { dx: bd, v: bv };
}

const A = {};
for (const k of ['espera', 'camina', 'corre', 'ataque', 'golpe', 'vuela']) A[k] = await load(`${name}_${k}`);
const res = {};
const idle0 = A.espera?.[0]?.m;
const BOOTS = { y0: -70, y1: 10 }, GROUND = { y0: -16, y1: 6 };

// pasos: el pie apoyado (lo que toca el piso) se corre para atrás de un cuadro al siguiente. Se sigue a resolución
// completa: el corrimiento (0-15 px) que mejor apoya lo que toca el piso en un cuadro sobre el anterior. Si no hay
// un pie apoyado en los dos (menos de la mitad coincide: está en el aire o arrastrando el pie que va adelante),
// avanza el promedio de los demás (con 0 frenaba en seco y caminaba a los tirones)
function footShift(a, b) {
  let bs = null, bv = 0;
  for (let s = 0; s <= 15; s++) {
    let hit = 0;
    for (const x of b) if (a.has(x + s)) hit++;
    const v = hit / Math.max(1, Math.min(a.size, b.size));
    if (v > bv + 1e-9) { bv = v; bs = s; }
  }
  return bv >= 0.5 && a.size >= 8 && b.size >= 8 ? bs : null;
}
function steps(fr) {
  const st = fr.map((f, i) => footShift(f.ground, fr[(i + 1) % fr.length].ground));
  const ok = st.filter((v) => v !== null), avg = ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : 0;
  // un salto de más del doble de la mediana es un error de seguimiento (por ejemplo, cuando se juntan los dos pies)
  const nz = ok.filter((v) => v > 0).sort((a, b) => a - b), med = nz.length ? nz[nz.length >> 1] : 0;
  return st.map((v) => (v === null ? Math.round(avg) : med && v > 2 * med ? med : v));
}
if (A.camina) {
  res.walkSteps = steps(A.camina);
  res.walkPorVuelta = res.walkSteps.reduce((a, b) => a + b, 0);
}
// corriendo casi siempre está en el aire: solo cuentan los pares de cuadros con un pie apoyado en los dos
if (A.corre) {
  const fr = A.corre, v = [];
  fr.forEach((f, i) => {
    const g = fr[(i + 1) % fr.length];
    if (f.bottom >= -4 && g.bottom >= -4) v.push(best(f.m, g.m, { range: 110, ...GROUND }).dx);
  });
  // la mediana, sin los que tocan el borde del rango (no encontró nada mejor)
  const ok = v.filter((x) => x > 0 && x < 106).sort((a, b) => a - b);
  res.runSpeed = ok.length ? Math.round(ok[ok.length >> 1] * 24) : null;
  res.runContactos = v;
}
// corrimientos respecto de la espera: la espera corrida dx coincide con la animación → la animación va en -dx
if (idle0) {
  res.offsets = {};
  for (const k of ['camina', 'corre', 'vuela']) {
    if (!A[k]) continue;
    const fr = k === 'vuela' ? A[k].slice(0, 1) : A[k];
    const m = fr.reduce((s, f) => s + best(f.m, idle0).dx, 0) / fr.length;
    res.offsets[{ camina: 'walk', corre: 'run', vuela: 'fly' }[k]] = -Math.round(m / 2) * 2;
  }
}
const off = res.offsets ?? {};
// empalmes: la nueva (cuadro 0) corrida from[f] coincide con el cuadro f de la anterior
if (A.ataque && A.camina) {
  const a0 = A.ataque[0].m, sc = [];
  res.blendAttackWalk = A.camina.map((f) => { const b = best(f.m, a0, BOOTS); sc.push(b.v); return b.dx; });
  // cuadros de la caminata con botas como las del arranque del zarpazo (el tramo más largo con coincidencia alta)
  const th = [...sc].sort((a, b) => b - a)[Math.floor(sc.length * 0.4)];
  let bestRun = [0, 0], s = -1;
  sc.forEach((v, i) => { if (v >= th) { if (s < 0) s = i; if (i - s > bestRun[1] - bestRun[0]) bestRun = [s, i]; } else s = -1; });
  res.attackFrames = bestRun;
  res.bootsMatch = sc.map((v) => Math.round(v * 100));
}
if (A.ataque && A.corre) res.blendAttackRun = A.corre.map((f) => best(f.m, A.ataque[0].m).dx);
if (idle0 && A.camina) res.blendIdleWalk = A.camina.map((f) => best(f.m, idle0).dx);
// zarpazo: el cuadro que llega más lejos (y cuánto, desde los pies)
if (A.ataque) {
  const r = A.ataque.map((f) => f.right), max = Math.max(...r);
  res.hitFrame = r.findIndex((v) => v >= max - 4);
  res.reach = Math.round(max);
}
// salir volando: altura de lo más bajo del cuerpo sobre el piso en cada cuadro; landFrame = el primero ya acostado
// (pasada la mitad, el más bajo), ground = esa altura
if (A.vuela) {
  const h = A.vuela.map((f) => Math.round(-f.bottom));
  res.flyHeights = h;
  const from = Math.floor(h.length / 2);
  let lf = from;
  for (let i = from; i < h.length; i++) if (h[i] < h[lf]) lf = i;
  res.fly = { landFrame: lf, ground: h[lf] };
}
// salida de recibir golpe (--golpes: las carpetas de los golpes, golpe por defecto): el cuadro de la caminata que
// mejor coincide con el último del golpe y cuánto correrlo (px hacia adelante, con el golpe en 0); la espera, cuánto
// (y qué tan bien coinciden, 0-1: un paso normal de la caminata da 0,78-0,93)
for (const g of opt('golpes', 'golpe').split(',')) {
  const fr = A[g] ?? await load(`${name}_${g}`);
  if (!fr) continue;
  const last = fr[fr.length - 1].m, e = (res.hurtExit ??= {})[g] = {};
  if (A.camina) {
    let b = { v: -1 };
    A.camina.forEach((f, i) => { const r = best(last, f.m, { range: 200 }); if (r.v > b.v) b = { ...r, i }; });
    e.walk = [b.i, b.dx, +b.v.toFixed(2)];
  }
  if (idle0) { const r = best(last, idle0, { range: 200 }); e.idle = [r.dx, +r.v.toFixed(2)]; }
}
if (A.espera) res.torso = Math.round(-A.espera[0].cy);   // altura del centro del cuerpo (giro del poder)
console.log(JSON.stringify(res, (k, v) => (Array.isArray(v) ? JSON.stringify(v) : v), 1).replace(/"\[/g, '[').replace(/\]"/g, ']'));
