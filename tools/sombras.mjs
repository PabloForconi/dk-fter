// Una imagen por personaje parado (primer cuadro de su espera) con su sombra tal cual la pone el juego (SHADOWS en
// src/config.js) y una regla en px del juego con el 0 en el pivote (donde apoya). Para revisar y corregir las sombras.
// Uso: node tools/sombras.mjs [carpeta de salida, material/_trabajo/sombras]
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { SHADOWS, ENEMY_SPRITES, PLAYER } from '../src/config.js';

const out = process.argv[2] ?? 'material/_trabajo/sombras';
fs.mkdirSync(out, { recursive: true });
const PIVOT = JSON.parse(fs.readFileSync('public/assets/duki_anims.json', 'utf8')).pivot;
const T = 'material/_trabajo';
// [nombre, cuadro, escala, sombra [ancho, alto, opacidad], centro de la sombra (px desde el pivote)]
const [ew, eh, ea] = SHADOWS.enemy;
const chars = [
  ['Duki', `${T}/duki/idle/idle_000.png`, PLAYER.scale, SHADOWS.duki, 0],
  ['Zombie alto', `${T}/zombie1/acciones/zombie1_espera/zombie1_espera_000.png`, 1, [...(ENEMY_SPRITES.zombie1.shadow ?? [ew, eh]), ea], ENEMY_SPRITES.zombie1.feet.idle],
  ['Zombie urbano', `${T}/zombie2/acciones/zombie2_espera/zombie2_espera_000.png`, 1, [...(ENEMY_SPRITES.zombie2.shadow ?? [ew, eh]), ea], ENEMY_SPRITES.zombie2.feet.idle],
  ['Fan 1', `${T}/fan1/acciones/fan1_espera/fan1_espera_000.png`, 1, SHADOWS.fan, SHADOWS.fanX],
];

const W = 900, H = 760, PX = 450, PY = 660;   // dónde cae el pivote en la imagen
const tiles = [];
for (const [name, file, scale, [sw, sh, sa], cx] of chars) {
  const meta = await sharp(file).metadata();
  const img = await sharp(file).resize(Math.round(meta.width * scale)).toBuffer();
  const left = Math.round(PX - PIVOT.x * meta.width * scale), top = Math.round(PY - PIVOT.y * meta.height * scale);
  // regla: rayita cada 25 px, número cada 50 (px del juego desde el pivote; + es hacia donde mira)
  let ruler = '';
  for (let x = -400; x <= 400; x += 25) {
    const big = x % 50 === 0;
    ruler += `<line x1="${PX + x}" y1="${PY + 30}" x2="${PX + x}" y2="${PY + (big ? 48 : 40)}" stroke="#fff" stroke-width="${x ? 1.5 : 3}"/>`;
    if (big) ruler += `<text x="${PX + x}" y="${PY + 70}" font-size="16" fill="#fff" text-anchor="middle" font-family="Arial">${x}</text>`;
  }
  const back = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="#6f7686"/>
    <line x1="0" y1="${PY}" x2="${W}" y2="${PY}" stroke="#4d5361" stroke-width="2"/>
    <ellipse cx="${PX + cx}" cy="${PY + SHADOWS.y}" rx="${sw / 2}" ry="${sh / 2}" fill="#000" fill-opacity="${sa}"/>
  </svg>`);
  const front = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <line x1="${PX}" y1="${PY + 22}" x2="${PX}" y2="${PY + 52}" stroke="#ffd166" stroke-width="3"/>
    <line x1="${PX - 400}" y1="${PY + 30}" x2="${PX + 400}" y2="${PY + 30}" stroke="#fff" stroke-width="1.5"/>
    ${ruler}
    <text x="20" y="40" font-size="28" fill="#fff" font-family="Arial" font-weight="bold">${name}</text>
    <text x="20" y="72" font-size="18" fill="#e8e8e8" font-family="Arial">sombra: ${sw} x ${sh} px, centro en ${cx}, opacidad ${sa}</text>
    <text x="20" y="${H - 14}" font-size="15" fill="#e8e8e8" font-family="Arial">regla en px del juego desde donde apoya (0, amarillo); + es hacia donde mira</text>
  </svg>`);
  const buf = await sharp(back).composite([{ input: img, left, top }, { input: front }]).png().toBuffer();
  const f = path.join(out, `sombra_${name.toLowerCase().replace(/ /g, '_')}.png`);
  fs.writeFileSync(f, buf);
  tiles.push(buf);
  console.log(f);
}
// las cuatro juntas
await sharp({ create: { width: W * 2, height: H * 2, channels: 4, background: '#000' } })
  .composite(tiles.map((b, i) => ({ input: b, left: (i % 2) * W, top: Math.floor(i / 2) * H })))
  .png().toFile(path.join(out, 'sombras_todas.png'));
console.log(path.join(out, 'sombras_todas.png'));
