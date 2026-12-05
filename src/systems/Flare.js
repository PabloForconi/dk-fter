// Estrellas del golpe dibujadas en el juego (pedido del usuario: blancas y sólidas, sin brillo ni halo; antes venían
// de la hoja de efectos). Son blancas, así que se tiñen bien (la guardia las usa en tonos tierra). Texturas:
// 'flare' (CRITICAL!: cuatro puntas largas y cuatro cortas en diagonal), 'flare_hit' (golpe común: solo las cuatro
// puntas) y 'flare_chispa' (chiquita de cuatro puntas, para las chispitas que salen disparadas).

// Estrella sólida: puntas (largo como fracción del radio) alternadas con el hueco entre ellas (inner)
function star(scene, key, size, { long, short = 0, inner }) {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, size, size);
  const ctx = tex.getContext(), c = size / 2;
  const tips = [];
  for (let i = 0; i < 4; i++) {
    tips.push([i * Math.PI / 2, long]);
    if (short) tips.push([i * Math.PI / 2 + Math.PI / 4, short]);
  }
  const n = tips.length, step = Math.PI * 2 / n;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  tips.forEach(([a, r], i) => {
    const b = a + step / 2;   // el hueco entre esta punta y la siguiente
    if (i === 0) ctx.moveTo(c + Math.cos(a) * c * r, c + Math.sin(a) * c * r);
    else ctx.lineTo(c + Math.cos(a) * c * r, c + Math.sin(a) * c * r);
    ctx.lineTo(c + Math.cos(b) * c * inner, c + Math.sin(b) * c * inner);
  });
  ctx.closePath();
  ctx.fill();
  tex.refresh();
}

export function makeFlareTextures(scene) {
  // las diagonales, del largo de las puntas de la normal en pantalla (0,6 x 0,4 de escala = 0,27 x 0,9: si se
  // cambian las escalas en FX.flare, recalcular)
  star(scene, 'flare', 256, { long: 0.98, short: 0.27, inner: 0.1 });
  star(scene, 'flare_hit', 256, { long: 0.6, inner: 0.13 });   // picos más cortos (pedido del usuario; antes 0,9)
  // chispita: como la normal pero un poco más gordita (chiquitas, con la proporción de la normal se veían todo punta)
  star(scene, 'flare_chispa', 64, { long: 0.95, inner: 0.28 });
}
