import Phaser from 'phaser';
import { W, H, FLOOR_Y, PLAYER_X, PLAYER, BACKGROUND, DUST } from '../config.js';

// Fondo en capas con parallax (scrollFactor), sacadas del PSD del usuario (BootScene carga las imágenes).
// Cada capa va centrada en la pantalla con una copia espejada a cada lado: espejadas empalman sin corte, y
// cubren lo que se ve de más en celulares anchos, con la cámara alejada del poder o corrida en cámara lenta.
// Profundidades: el color de la oleada (GameScene.setWaveTint) va en 3.9, entre la pared y el piso.

export function loadBackground(scene) {
  const base = `assets/fondos/${BACKGROUND.name}/`;
  scene.load.json('fondo', base + 'fondo.json');
  if (DUST.enabled) scene.load.image('polvo', DUST.file);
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

// Parpadeo de una luz de antena: prendida, apagada, prendida, apagada, seco (sin fundido), cada una a su ritmo y
// arrancando en un momento cualquiera
function blink(scene, img) {
  const { on, off, slow } = BACKGROUND.blink, R = Phaser.Math;
  const k = R.FloatBetween(slow[0], slow[1]);   // unas más lentas que otras
  const tOn = R.FloatBetween(on[0], on[1]) * k * 1000, tOff = R.FloatBetween(off[0], off[1]) * k * 1000;
  const step = (lit) => { img.setVisible(lit); scene.time.delayedCall(lit ? tOn : tOff, () => step(!lit)); };
  scene.time.delayedCall(R.FloatBetween(0, tOn + tOff), () => step(true));
}

// Polvo: una franja que se repite de corrido (TileSprite), invisible hasta que pasa una ráfaga: aparece, corre unos
// segundos para un lado y se va. Ancha de sobra para la cámara alejada o corrida
function createDust(scene) {
  const D = DUST, R = Phaser.Math, src = scene.textures.get('polvo').getSourceImage();
  const ts = scene.add.tileSprite(W / 2, D.bottom, W * 2.4, src.height * D.scale, 'polvo')
    .setOrigin(0.5, 1).setTileScale(D.scale).setDepth(D.depth).setAlpha(0);
  const trial = [...(D.trial ?? [])];   // prueba: las primeras ráfagas a otras velocidades
  let timer = null;
  const later = (s) => { timer?.remove(); timer = scene.time.delayedCall(s * 1000, gust); };
  // la neblina se va (el FLOW: no tiene que tapar la carga) y la próxima viene con la espera de siempre
  scene.dust = {
    hide() {
      scene.tweens.killTweensOf(ts);
      scene.tweens.add({ targets: ts, alpha: 0, duration: D.hide * 1000 });
      later(R.FloatBetween(D.every[0], D.every[1]));
    },
    // al empezar cada partida ya está (pedido del usuario): visible desde el arranque, con el hueco sobre Duki
    // cuando termina el acercamiento de la intro (at s), y después sigue como cualquier neblina
    start(at = 0) {
      scene.tweens.killTweensOf(ts);
      gust({ instant: true, at });
    },
  };
  const gust = (o = {}) => {
    const k = trial.length ? trial.shift() : 1, next = trial.length ? D.trialGap : R.FloatBetween(D.every[0], D.every[1]);
    const dir = Math.random() < 0.5 ? -1 : 1, time = R.FloatBetween(D.time[0], D.time[1]), speed = R.FloatBetween(D.speed[0], D.speed[1]) * k;
    // instant (al empezar la partida): ya visible, sin fundido de entrada
    const fadeIn = o.instant ? 0 : D.fade, total = (time + fadeIn + D.fade) * 1000;
    // arranca con el hueco del dibujo (DUST.gapX, la columna menos densa) sobre Duki, cuando termina de aparecer
    // (DUST.gapAt del fundido de entrada; o.at s al empezar la partida); después corre como siempre (pedido del
    // usuario: tapaba a Duki)
    if (D.gapX != null) {
      const px = scene.player?.sprite?.x ?? W / 2, local = px - (ts.x - ts.width / 2);
      const t0 = o.instant ? (o.at ?? 0) : D.fade * (D.gapAt ?? 1);
      ts.tilePositionX = D.gapX - local / D.scale + dir * speed * t0 / D.scale;
    } else ts.tilePositionX = R.Between(0, src.width);
    scene.tweens.add({ targets: ts, tilePositionX: ts.tilePositionX - dir * speed * (total / 1000) / D.scale, duration: total });
    if (o.instant) {
      ts.setAlpha(D.alpha);
      scene.tweens.add({ targets: ts, alpha: 0, duration: D.fade * 1000, ease: 'Sine.easeInOut', delay: time * 1000 });
    } else scene.tweens.add({ targets: ts, alpha: D.alpha, duration: D.fade * 1000, ease: 'Sine.easeInOut', yoyo: true, hold: time * 1000 });
    later(total / 1000 + next);
  };
  later(R.FloatBetween(D.first[0], D.first[1]));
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
    const byPrefix = Object.entries(BACKGROUND.layersByPrefix ?? {}).find(([p]) => c.clave.startsWith(p))?.[1];
    const [sf, depth] = BACKGROUND.layers[c.clave] ?? byPrefix ?? [1, 4];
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
    if (BACKGROUND.single?.some((p) => c.clave.startsWith(p))) {
      // una sola copia (obelisco, luces de las antenas): en las espejadas de los costados se repetirían
      const img = scene.add.image(lx + c.x * ls, ty + c.y * ls, key).setOrigin(0).setScale(ls).setScrollFactor(sf).setDepth(depth);
      const bl = BACKGROUND.blink;
      if (bl?.enabled && c.clave.startsWith(bl.prefix)) blink(scene, img);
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
    // debajo del piso, un fondo del color de su parte de abajo, enorme: con la cámara alejada (el poder) o inclinada
    // se veía más allá del dibujo el color de la cámara (el verde del cielo)
    if (isFloor && floor.under != null) {
      scene.add.rectangle(W / 2, ty + c.y * ls, W * 6, H * 6, floor.under).setOrigin(0.5, 0).setScrollFactor(1).setDepth(depth - 0.01);
    }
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

  if (DUST.enabled) createDust(scene);

  // Zona de alcance en el piso (BACKGROUND.rangeMarks)
  if (!BACKGROUND.rangeMarks) return;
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
