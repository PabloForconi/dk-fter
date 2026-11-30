import Phaser from 'phaser';
import { W, FLOOR_Y, PLAYER_X, PLAYER, BACKGROUND } from '../config.js';

// Fondo en capas con parallax (scrollFactor), sacadas del PSD del usuario (BootScene carga las imágenes).
// Cada capa va centrada en la pantalla con una copia espejada a cada lado: espejadas empalman sin corte, y
// cubren lo que se ve de más en celulares anchos, con la cámara alejada del poder o corrida en cámara lenta.
// Profundidades: el color de la oleada (GameScene.setWaveTint) va en 3.9, entre la pared y el piso.

export function loadBackground(scene) {
  const base = `assets/fondos/${BACKGROUND.name}/`;
  scene.load.json('fondo', base + 'fondo.json');
  scene.load.once('filecomplete-json-fondo', (key, type, data) => {
    for (const c of data.capas) scene.load.image('fondo_' + c.clave, base + c.archivo);
  });
}

// Vaivén lento y al azar de un reflector: va a un ángulo cualquiera dentro de ±amp y al llegar elige otro
function sweep(scene, img) {
  const { amp, time } = BACKGROUND.sway, R = Phaser.Math;
  const next = () => scene.tweens.add({
    targets: img, angle: R.FloatBetween(-amp, amp), duration: R.FloatBetween(time[0], time[1]) * 1000,
    ease: 'Sine.easeInOut', onComplete: next,
  });
  img.setAngle(R.FloatBetween(-amp, amp));
  next();
}

// Color de fondo de la cámara: el promedio del borde de arriba del cielo, por si se ve más allá de todo
// Se calcula una sola vez: leer píxeles obliga al navegador a decodificar la imagen entera (traba)
const skyColors = {};
function skyColor(scene, key) {
  if (skyColors[key] === undefined) {
    const w = scene.textures.get(key).getSourceImage().width;
    let r = 0, g = 0, b = 0, n = 0;
    for (let x = 2; x < w; x += Math.floor(w / 40)) {
      const p = scene.textures.getPixel(x, 1, key);
      if (p) { r += p.red; g += p.green; b += p.blue; n++; }
    }
    skyColors[key] = n ? Phaser.Display.Color.GetColor(r / n, g / n, b / n) : 0x01282f;
  }
  scene.cameras.main.setBackgroundColor(skyColors[key]);
}

// Un pedazo del dibujo: columnas [a, b) y filas [r0, r1) del archivo de la capa, con la esquina de arriba a la
// izquierda en (x, y) del mundo, espejado o no
function piece(scene, key, a, b, r0, r1, x, y, ls, flipX, flipY, sf, depth) {
  const tex = scene.textures.get(key), frame = `p${a}_${b}_${r0}_${r1}`;
  if (!tex.has(frame)) tex.add(frame, 0, a, r0, b - a, r1 - r0);
  scene.add.image(x, y, key, frame).setOrigin(0).setScale(ls).setFlipX(flipX).setFlipY(flipY).setScrollFactor(sf).setDepth(depth);
}

// El cielo va aparte: su propio tamaño y más abajo que el resto, para que se vea la luna (arriba a la izquierda).
// Todo lo que se agrega alrededor empalma sin corte porque está espejado, y nunca repite la luna:
// - a la derecha, el cielo entero espejado;
// - a la izquierda, la franja de antes de la luna (mirrorLeft) espejada de ida y vuelta las veces que haga falta;
// - arriba, la franja de arriba (mirrorUp) espejada para arriba; sobre las columnas de la luna (moon) solo la
//   franja de más arriba (moonTop, que no la toca), también de ida y vuelta.
function drawSky(scene, c, key, aw, sf, depth) {
  const sky = BACKGROUND.sky, ls = sky.scale, lx = W / 2 - (aw * ls) / 2, ty = sky.top;
  skyColor(scene, key);
  const mb = Math.min(c.w, sky.mirrorLeft);
  const cols = [{ lo: 0, hi: c.w, x: 0, flip: false }, { lo: 0, hi: c.w, x: aw, flip: true }];
  for (let i = 1, x = -mb; x > -aw; i++, x -= mb) cols.push({ lo: 0, hi: mb, x, flip: i % 2 === 1 });
  const [m0, m1] = sky.moon;
  for (const p of cols) {
    piece(scene, key, p.lo, p.hi, 0, c.h, lx + p.x * ls, ty, ls, p.flip, false, sf, depth);
    // arriba: tramos de columnas fuera y dentro de la luna (en columnas del archivo)
    const segs = [[p.lo, Math.min(p.hi, m0)], [Math.max(p.lo, m0), Math.min(p.hi, m1)], [Math.max(p.lo, m1), p.hi]];
    for (const [a, b] of segs) {
      if (b <= a) continue;
      const sx = lx + (p.x + (p.flip ? p.hi - b : a - p.lo)) * ls;   // dónde cae ese tramo en el mundo
      const band = a >= m0 && b <= m1 ? sky.moonTop : sky.mirrorUp;
      for (let j = 1, h = 0; h < sky.mirrorUp; j++, h += band) {
        piece(scene, key, a, b, 0, band, sx, ty - (h + band) * ls, ls, p.flip, j % 2 === 1, sf, depth);
      }
    }
  }
}

export function createBackground(scene) {
  const meta = scene.cache.json.get('fondo');
  const s = BACKGROUND.scale, aw = meta.ancho;
  const left = W / 2 - (aw * s) / 2;                          // borde izquierdo del arte en el mundo
  const top = BACKGROUND.groundY - BACKGROUND.groundLine * s;  // la línea pared/piso cae en groundY
  const floor = BACKGROUND.floor, sky = BACKGROUND.sky;
  for (const c of meta.capas) {
    const [sf, depth] = BACKGROUND.layers[c.clave] ?? [1, 4];
    const key = 'fondo_' + c.clave, tex = scene.textures.get(key);
    if (sky && c.clave === sky.layer) { drawSky(scene, c, key, aw, sf, depth); continue; }
    const ls = s, lx = left, ty = top;
    const pivot = BACKGROUND.sway?.layers[c.clave];
    if (pivot) {
      // reflector: una sola copia (las espejadas quedarían flotando sin el edificio), girando desde la punta fina
      const img = scene.add.image(left + pivot[0] * s, top + pivot[1] * s, key)
        .setOrigin((pivot[0] - c.x) / c.w, (pivot[1] - c.y) / c.h).setScale(s).setScrollFactor(sf).setDepth(depth)
        .setBlendMode(Phaser.BlendModes[BACKGROUND.sway.blend] ?? Phaser.BlendModes.NORMAL).setAlpha(BACKGROUND.sway.alpha ?? 1);
      sweep(scene, img);
      continue;
    }
    const band = BACKGROUND.mirrorBand?.[c.clave] ?? aw;
    // tramos del arte que se dibujan: el del medio y las copias espejadas de los costados
    // (de cada copia, el tramo [lo, hi] del arte dentro de 'band' del borde, reflejado en ese borde)
    const parts = [{ id: 0, lo: c.x, hi: c.x + c.w, x: c.x, flip: false }];
    for (const k of [-1, 1]) {
      const lo = Math.max(c.x, k < 0 ? 0 : aw - band), hi = Math.min(c.x + c.w, k < 0 ? band : aw);
      if (hi > lo) parts.push({ id: k, lo, hi, x: k < 0 ? -hi : 2 * aw - hi, flip: true });
    }
    // El piso va en franjas horizontales, cada una con su parallax: arriba se mueve como la pared y a la altura de
    // los pies como los personajes (y más abajo, más rápido). Así se inclina en perspectiva y no se despega de la pared.
    const isFloor = floor && c.clave === floor.layer;
    const rows = isFloor ? floor.strip : c.h;
    for (const p of parts) {
      for (let r0 = 0; r0 < c.h; r0 += rows) {
        const rh = Math.min(rows, c.h - r0), frame = `t${p.id}_${r0}`;
        if (!tex.has(frame)) tex.add(frame, 0, p.lo - c.x, r0, p.hi - p.lo, rh);
        const y = ty + (c.y + r0) * ls;
        const f = isFloor
          ? floor.topSf + (1 - floor.topSf) * (y + (rh * ls) / 2 - BACKGROUND.groundY) / (FLOOR_Y - BACKGROUND.groundY)
          : sf;
        scene.add.image(lx + p.x * ls, y, key, frame).setOrigin(0).setScale(ls).setFlipX(p.flip)
          .setScrollFactor(f).setDepth(depth);
      }
    }
  }

  // Zona de alcance en el piso
  const range = scene.add.graphics().setScrollFactor(1).setDepth(8);
  range.fillStyle(0xffffff, 0.035).fillRect(PLAYER_X - PLAYER.attackRange, FLOOR_Y - 14, PLAYER.attackRange * 2, 28);
  range.lineStyle(3, 0xffffff, 0.22);
  for (const side of [-1, 1]) {
    const x = PLAYER_X + side * PLAYER.attackRange;
    range.lineBetween(x, FLOOR_Y - 16, x, FLOOR_Y + 16);
    range.lineBetween(x, FLOOR_Y - 16, x - side * 14, FLOOR_Y - 16);
    range.lineBetween(x, FLOOR_Y + 16, x - side * 14, FLOOR_Y + 16);
  }
}
