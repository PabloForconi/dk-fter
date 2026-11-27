import Phaser from 'phaser';
import { W, H, HORIZON_Y, FLOOR_Y, PLAYER_X, PLAYER } from '../config.js';

// Fondo provisorio dibujado por código, en capas con parallax (scrollFactor).
// Cuando haya arte final, cada capa se reemplaza por una imagen del mismo ancho:
//   cielo 0.05 · skyline 0.2 · edificios 0.5 · pared 0.8 · calle 1.0 · primer plano 1.4
// Ancho recomendado de cada imagen: W + 1000 px (de -500 a W+500), para cubrir corrimiento y zoom.

const L = -500;
const R = W + 500;

export function createBackground(scene) {
  const rnd = new Phaser.Math.RandomDataGenerator(['dk-fter']);
  const layer = (sf, depth) => scene.add.graphics().setScrollFactor(sf).setDepth(depth);

  // Cielo nocturno
  const sky = layer(0.05, 0);
  sky.fillGradientStyle(0x0d0a24, 0x0d0a24, 0x4a1e4f, 0x4a1e4f, 1);
  sky.fillRect(L, -400, R - L, HORIZON_Y + 400);
  sky.fillStyle(0xfff1d6, 0.12).fillCircle(W * 0.7, 230, 120);
  sky.fillStyle(0xfff1d6, 0.9).fillCircle(W * 0.7, 230, 70);
  for (let i = 0; i < 90; i++) {
    sky.fillStyle(0xffffff, rnd.realInRange(0.2, 0.7));
    sky.fillRect(rnd.between(L, R), rnd.between(-300, 450), 2, 2);
  }

  // Skyline lejano
  const far = layer(0.2, 1);
  for (let x = L; x < R;) {
    const w = rnd.between(60, 160), h = rnd.between(160, 400);
    far.fillStyle(0x251a46).fillRect(x, HORIZON_Y - h, w, h);
    for (let wy = HORIZON_Y - h + 14; wy < HORIZON_Y - 20; wy += 22) {
      for (let wx = x + 10; wx < x + w - 10; wx += 18) {
        if (rnd.frac() < 0.22) far.fillStyle(0xffd27a, rnd.realInRange(0.35, 0.85)).fillRect(wx, wy, 6, 9);
      }
    }
    x += w + rnd.between(0, 14);
  }

  // Edificios medios con carteles de neón
  const mid = layer(0.5, 2);
  const neon = [0xff3c8e, 0x29e7cd, 0xffd166, 0x7b61ff];
  for (let x = L; x < R;) {
    const w = rnd.between(180, 320), h = rnd.between(280, 520);
    mid.fillStyle(0x161029).fillRect(x, HORIZON_Y - 60 - h, w, h + 60);
    mid.fillStyle(0x221a3d).fillRect(x, HORIZON_Y - 60 - h, w, 10);
    for (let wy = HORIZON_Y - h; wy < HORIZON_Y - 120; wy += 46) {
      for (let wx = x + 18; wx < x + w - 30; wx += 44) {
        if (rnd.frac() < 0.3) mid.fillStyle(0xffc46b, 0.55).fillRect(wx, wy, 18, 24);
      }
    }
    if (rnd.frac() < 0.55) {
      const c = rnd.pick(neon), sw = rnd.between(70, 140), sx = x + rnd.between(10, Math.max(12, w - sw - 10));
      const sy = HORIZON_Y - rnd.between(150, Math.max(160, h - 40));
      mid.fillStyle(c, 0.18).fillRoundedRect(sx - 10, sy - 10, sw + 20, 54, 12);
      mid.lineStyle(4, c, 0.95).strokeRoundedRect(sx, sy, sw, 34, 8);
    }
    x += w + rnd.between(10, 40);
  }

  // Pared baja con grafitis
  const wall = layer(0.8, 3);
  wall.fillStyle(0x2c2640).fillRect(L, HORIZON_Y - 150, R - L, 150);
  wall.fillStyle(0x3a3354).fillRect(L, HORIZON_Y - 150, R - L, 8);
  const graffiti = [0xff3c8e, 0x29e7cd, 0xffd166, 0x9cff57, 0x7b61ff];
  for (let x = L + 40; x < R; x += rnd.between(160, 320)) {
    const c = rnd.pick(graffiti), gw = rnd.between(90, 200);
    wall.fillStyle(c, 0.35).fillRoundedRect(x, HORIZON_Y - 125, gw, rnd.between(50, 90), 30);
    wall.lineStyle(5, c, 0.6).strokeRoundedRect(x + 8, HORIZON_Y - 115, gw - 16, 40, 18);
  }
  for (let x = L; x < R; x += 120) wall.fillStyle(0x221d33).fillRect(x, HORIZON_Y - 150, 4, 150);

  // Calle con líneas en perspectiva (sensación 2.5D)
  const street = layer(1, 4);
  street.fillStyle(0x3d3754).fillRect(L, HORIZON_Y, R - L, 34);
  street.fillStyle(0x565073).fillRect(L, HORIZON_Y + 34, R - L, 6);
  street.fillGradientStyle(0x272338, 0x272338, 0x151320, 0x151320, 1);
  street.fillRect(L, HORIZON_Y + 40, R - L, H + 200 - HORIZON_Y);
  const top = HORIZON_Y + 40, vpY = 300;
  const k = (H + 200 - vpY) / (top - vpY);
  street.lineStyle(2, 0xffffff, 0.05);
  for (let i = -16; i <= 16; i++) {
    const x0 = PLAYER_X + i * 140;
    street.lineBetween(x0, top, PLAYER_X + (x0 - PLAYER_X) * k, H + 200);
  }
  for (let y = top + 20, step = 18; y < H + 200; y += step, step *= 1.35) {
    street.lineBetween(L, y, R, y);
  }
  street.fillStyle(0xffffff, 0.08);
  for (let x = L; x < R; x += 260) street.fillRect(x, 1010, 140, 10);

  // Zona de alcance en el piso
  const range = layer(1, 8);
  range.fillStyle(0xffffff, 0.035).fillRect(PLAYER_X - PLAYER.attackRange, FLOOR_Y - 14, PLAYER.attackRange * 2, 28);
  range.lineStyle(3, 0xffffff, 0.22);
  for (const s of [-1, 1]) {
    const x = PLAYER_X + s * PLAYER.attackRange;
    range.lineBetween(x, FLOOR_Y - 16, x, FLOOR_Y + 16);
    range.lineBetween(x, FLOOR_Y - 16, x - s * 14, FLOOR_Y - 16);
    range.lineBetween(x, FLOOR_Y + 16, x - s * 14, FLOOR_Y + 16);
  }

  // Primer plano: bolsas abajo en las esquinas que pasan por delante de todo.
  // Ojo: nada alto en esta capa cerca de los bordes; con la cámara alejada del poder (zoom < 1)
  // entra en cuadro y se ve como franjas negras a los costados.
  const fg = layer(1.4, 20);
  fg.fillStyle(0x0b0a12).fillEllipse(140, 1090, 260, 120).fillEllipse(W - 60, 1095, 300, 110);

  // Bruma sobre el horizonte
  const haze = layer(0.6, 3.5);
  haze.fillGradientStyle(0x4a1e4f, 0x4a1e4f, 0x4a1e4f, 0x4a1e4f, 0, 0, 0.35, 0.35);
  haze.fillRect(L, HORIZON_Y - 220, R - L, 220);
}
