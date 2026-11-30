import { FONT, FONTS, TEXT_STROKE, TEXT_SCALE } from '../config.js';

// Estilo de todos los textos del juego. size: tamaño base (se multiplica por TEXT_SCALE).
// thickness: grosor del borde oscuro (solo si TEXT_STROKE está prendido)
// padding: Bangers es inclinada y la última letra se sale del ancho que mide el navegador (se cortaba la R)
// extra.font: 'cartel' | 'chico' | 'calle' (FONTS en config); sin font, Bangers
export function textStyle(size, color, thickness = 8, { font, ...extra } = {}) {
  const f = FONTS[font];
  const px = Math.round(size * TEXT_SCALE * (f?.scale ?? 1));
  return {
    fontFamily: f?.family ?? FONT, fontSize: px + 'px', color,
    padding: { x: Math.ceil(px * 0.15), y: Math.ceil(px * 0.08) },
    ...(TEXT_STROKE && thickness ? { stroke: '#0b0d14', strokeThickness: thickness } : {}),
    ...extra,
  };
}
