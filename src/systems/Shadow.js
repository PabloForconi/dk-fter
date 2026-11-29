// Sombra en el piso: un óvalo negro (con SHADOWS.soft, difuminado: negro en el centro, transparente en el borde). Las elipses
// lisas casi no se veían sobre el piso oscuro y brillante. La textura se arma una vez (BootScene).
import { SHADOWS } from '../config.js';

export const SHADOW_KEY = 'sombra';

export function makeShadowTexture(scene) {
  if (scene.textures.exists(SHADOW_KEY)) return;
  const W = 256, H = 64, tex = scene.textures.createCanvas(SHADOW_KEY, W, H), ctx = tex.getContext();
  if (!SHADOWS.soft) {
    // óvalo liso, de borde neto (para medirlas bien; SHADOWS.soft lo vuelve a difuminar)
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(W / 2, H / 2, W / 2 - 1, H / 2 - 1, 0, 0, Math.PI * 2);
    ctx.fill();
    tex.refresh();
    return;
  }
  // degradé circular estirado a óvalo
  ctx.save();
  ctx.scale(1, H / W);
  const g = ctx.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.85)');
  g.addColorStop(0.75, 'rgba(0,0,0,0.35)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, W);
  ctx.restore();
  tex.refresh();
}

// [ancho, alto, opacidad] en px del juego (ver SHADOWS en config.js)
export function addShadow(scene, x, y, [w, h, alpha]) {
  return scene.add.image(x, y, SHADOW_KEY).setDisplaySize(w, h).setAlpha(alpha);
}
