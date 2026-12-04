import Phaser from 'phaser';
import { W, BACKGROUND, CRITTERS } from '../config.js';

// Animalitos del fondo (no se tocan, son ambiente): una rata que cruza la pantalla corriendo por el borde de arriba
// de la pared o por el borde de la calle, al pie de la pared (algunas frenan, se paran en dos patas, miran y siguen) y un murciélago que revolotea alrededor de un
// farol (los de la capa de los árboles), baja y se esconde detrás de la pared y vuelve a subir en otro farol.
// Van dentro de la capa del fondo (bgLayer: el modo diablo los tiñe igual), con el parallax de la capa donde están,
// y con el tiempo del mundo (cámara lenta incluida). Arte: tools/extras.mjs (public/assets/extras.json).
const R = Phaser.Math;
const rand = ([a, b]) => R.FloatBetween(a, b);

export function createCritters(scene) {
  if (!scene.textures.exists('extras')) return null;
  const meta = scene.cache.json.get('fondo');
  const s = BACKGROUND.scale, aw = meta.ancho;
  const left = W / 2 - (aw * s) / 2, top = BACKGROUND.groundY - BACKGROUND.groundLine * s;
  const wx = (px) => left + px * s, wy = (py) => top + py * s;   // del PSD al mundo
  const cam = scene.cameras.main;
  // lo que se ve, en el mundo de una capa con scrollFactor sf (la cámara hace zoom alrededor del centro)
  const view = (sf) => {
    const half = W / 2 / cam.zoom, c = cam.scrollX * sf + W / 2;
    return { l: c - half, r: c + half };
  };
  const list = [];
  if (CRITTERS.rat?.enabled) list.push(rat(scene, CRITTERS.rat, wx, wy, view));
  if (CRITTERS.bat?.enabled) list.push(bat(scene, CRITTERS.bat, wx, wy, view, aw));
  for (const c of list) scene.bgLayer.add(c.sprite);
  if (CRITTERS.rat?.tint != null) list.find((c) => c.kind === 'rat')?.sprite.setTint(CRITTERS.rat.tint);
  if (CRITTERS.bat?.tint != null) list.find((c) => c.kind === 'bat')?.sprite.setTint(CRITTERS.bat.tint);
  return {
    // dt: el del mundo (con la cámara lenta); k: cuánto más lento que el real va el mundo (para las animaciones)
    update(dt, k) { for (const c of list) c.update(dt, k); },
    reset() { for (const c of list) c.reset(); },
    now() { for (const c of list) c.now(); },   // que aparezcan ya (para probar: __game.scene.getScene('game').critters.now())
  };
}

// ---- la rata: cruza por el borde de la pared ----
function rat(scene, C, wx, wy, view) {
  const [ox, oy] = C.origin;
  const sp = scene.add.sprite(0, wy(C.paths[0].y), 'extras').setScale(C.scale).setScrollFactor(C.sf).setDepth(C.paths[0].depth).setVisible(false);
  let st = 'wait', timer = rand(C.first), dir = 1, speed = 0, stopX = null;
  const face = () => sp.setFlipX(dir < 0).setOrigin(dir < 0 ? 1 - ox : ox, oy);   // el video mira a la derecha
  const run = () => { st = 'run'; sp.play({ key: 'rata_corre', timeScale: speed / C.animSpeed, startFrame: R.Between(0, 34) }); };
  sp.on('animationcomplete-rata_para', () => { if (st === 'stand') run(); });
  const spawn = () => {
    const v = view(C.sf);
    dir = Math.random() < 0.5 ? 1 : -1;
    speed = rand(C.speed);
    stopX = Math.random() < C.stopChance ? Phaser.Math.Linear(v.l, v.r, rand(C.stopAt)) : null;
    const path = Phaser.Utils.Array.GetRandom(C.paths);   // por arriba de la pared o por el borde de la calle
    sp.setPosition(dir > 0 ? v.l - C.margin : v.r + C.margin, wy(path.y)).setDepth(path.depth).setVisible(true);
    face(); run();
  };
  return {
    kind: 'rat', sprite: sp,
    update(dt, k) {
      sp.anims.timeScale = (st === 'stand' ? C.standSpeed : speed / C.animSpeed) * k;
      if (st === 'wait') { if ((timer -= dt) <= 0) spawn(); return; }
      if (st !== 'run') return;
      sp.x += dir * speed * dt;
      if (stopX !== null && (sp.x - stopX) * dir >= 0) {
        stopX = null; st = 'stand';
        sp.play({ key: 'rata_para', timeScale: C.standSpeed * k });
      }
      const v = view(C.sf);
      if ((dir > 0 && sp.x > v.r + C.margin) || (dir < 0 && sp.x < v.l - C.margin)) {
        st = 'wait'; timer = rand(C.every); sp.setVisible(false).stop();
      }
    },
    reset() { st = 'wait'; timer = rand(C.first); sp.setVisible(false).stop(); },
    now() { if (st === 'wait') timer = 0; },
  };
}

// ---- el murciélago: revolotea en un farol, se esconde detrás de la pared y sube en otro ----
function bat(scene, C, wx, wy, view, aw) {
  // los faroles, de a pares por lado; la capa va espejada a cada lado, así que cada par también está en las copias
  const groups = C.lamps.flatMap((g) => [g, g.map((x) => -x), g.map((x) => 2 * aw - x)]).map((g) => g.map((x) => wx(x)));
  const lamps = groups.flat();
  const lampY = wy(C.lampY), hideY = wy(C.wallTop) + C.hideBelow;
  const sp = scene.add.sprite(0, 0, 'extras').setScale(C.scale).setScrollFactor(C.sf).setDepth(C.depth).setVisible(false);
  let st = 'rest', timer = rand(C.first), lamp = null, vx = 0, vy = 0, tx = 0, ty = 0, phase = 0, jx = 0, jy = 0, jt = 0;
  let f = 1, hopFrom = 0;   // f: tamaño de esta vuelta (1 = el más grande; más chico = más lejos)
  // el aleteo mueve el cuerpo: con las alas bajando/abajo sube, con las alas abiertas baja. De cada cuadro, lo de más
  // abajo del dibujo (las puntas de las alas cuando están abajo), centrado y de -1 a 1
  const wings = scene.anims.get('murcielago_vuela').frames.map((fr) => { const d = fr.frame.data.spriteSourceSize; return d.y + d.h; });
  const mean = wings.reduce((a, b) => a + b, 0) / wings.length, amp = Math.max(...wings.map((v) => Math.abs(v - mean))) || 1;
  const lift = wings.map((v) => (v - mean) / amp);
  const visible = (x) => { const v = view(C.sf), m = (v.r - v.l) * 0.03; return x > v.l + m && x < v.r - m; };
  const pickLamp = () => {
    const ok = lamps.filter((x) => visible(x) && x !== lamp);
    return ok.length ? Phaser.Utils.Array.GetRandom(ok) : null;
  };
  // el otro farol de su par (mismo lado), si se ve
  const partner = () => {
    const g = groups.find((g) => g.includes(lamp));
    const o = g?.find((x) => x !== lamp);
    return o != null && visible(o) ? o : null;
  };
  const rise = () => {
    const l = pickLamp();
    if (l === null) { st = 'rest'; timer = 1; return; }
    lamp = l; st = 'rise'; timer = rand(C.stay); phase = R.FloatBetween(0, Math.PI * 2);
    f = R.FloatBetween(C.far ?? 1, 1);
    sp.setScale(C.scale * f).setFlipX(Math.random() < 0.5);   // espejado al azar, para variedad (pedido del usuario)
    sp.setPosition(lamp + R.FloatBetween(-C.orbit[0], C.orbit[0]) * f, hideY + 20).setVisible(true);
    vx = 0; vy = -C.speed * f;
    if (!sp.anims.isPlaying) sp.play({ key: 'murcielago_vuela', startFrame: R.Between(0, 47) });
  };
  return {
    kind: 'bat', sprite: sp,
    update(dt, k) {
      sp.anims.timeScale = C.flap * k;
      if (st === 'rest' || st === 'hidden') {
        if ((timer -= dt) <= 0) {
          if (st === 'hidden' && Math.random() < C.restChance) { st = 'rest'; timer = rand(C.rest); }
          else rise();
        }
        return;
      }
      // a dónde va: alrededor del farol (un ocho irregular), al otro farol de su lado, o abajo, detrás de la pared
      phase += dt * C.orbitSpeed;
      // quiebres al azar: cada 'dart' s el punto al que va salta para otro lado (vuelo errático, como los de verdad)
      if ((jt -= dt) <= 0) { jt = rand(C.dart); jx = R.FloatBetween(-1, 1) * C.dartSize[0] * f; jy = R.FloatBetween(-1, 1) * C.dartSize[1] * f; }
      const oy = lampY - C.above * f;
      if (st === 'rise' || st === 'orbit') {
        tx = lamp + (Math.cos(phase) * C.orbit[0] + Math.sin(phase * 2.3) * C.orbit[0] * 0.35) * f + jx;
        ty = oy + Math.sin(phase * 1.6) * C.orbit[1] * f + jy;
        if (st === 'rise' && Math.abs(sp.y - ty) < C.orbit[1]) st = 'orbit';
        if (st === 'orbit' && (timer -= dt) <= 0) {
          const o = Math.random() < (C.hopChance ?? 0) ? partner() : null;
          if (o !== null) { st = 'hop'; hopFrom = sp.x; lamp = o; timer = rand(C.stay); }
          else { st = 'dive'; tx = sp.x + R.FloatBetween(-80, 80); }
        }
      } else if (st === 'hop') {
        // al otro farol con una curva hacia arriba; al llegar, revolotea ahí
        const p = R.Clamp((sp.x - hopFrom) / (lamp - hopFrom), 0, 1);
        tx = lamp + jx;
        ty = oy - Math.sin(p * Math.PI) * C.hopArc * f + jy;
        if (Math.abs(sp.x - lamp) < C.orbit[0] * f) st = 'orbit';
      } else if (st === 'dive') {
        ty = hideY + 40;
        if (sp.y > hideY) { st = 'hidden'; timer = rand(C.hidden); sp.setVisible(false); return; }
      }
      // vuela hacia ahí con inercia, y el aleteo lo sube (alas abajo) y lo baja (alas abiertas)
      vx += ((tx - sp.x) * C.pull - vx * C.damp) * dt;
      vy += ((ty - sp.y) * C.pull - vy * C.damp) * dt;
      const vmax = (st === 'dive' ? C.diveSpeed ?? C.speed : C.speed) * f;
      const v = Math.hypot(vx, vy); if (v > vmax) { vx *= vmax / v; vy *= vmax / v; }
      sp.x += vx * dt;
      sp.y += vy * dt - (lift[sp.anims.currentFrame?.index - 1] ?? 0) * C.bob * f * dt;
      sp.setAngle(R.Clamp(vx / f * C.tilt, -18, 18));
    },
    reset() { st = 'rest'; timer = rand(C.first); sp.setVisible(false); },
    now() { if (st === 'rest' || st === 'hidden') timer = 0; },
  };
}
