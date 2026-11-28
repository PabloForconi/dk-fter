import Phaser from 'phaser';
import { W, H, calcWidth } from './config.js';
import BootScene from './scenes/BootScene.js';
import GameScene from './scenes/GameScene.js';
import UIScene from './scenes/UIScene.js';
import { sound } from './systems/Audio.js';

const game = new Phaser.Game({
  // ?canvas fuerza el render por Canvas (sirve para probar con el navegador oculto, sin WebGL)
  type: new URLSearchParams(location.search).has('canvas') ? Phaser.CANVAS : Phaser.AUTO,
  parent: 'game',
  width: W,
  height: H,
  backgroundColor: '#0b0d14',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 3 },
  audio: { noAudio: true },   // el sonido lo maneja systems/Audio.js
  scene: [BootScene, GameScene, UIScene],
});

// El audio solo puede arrancar con un gesto del usuario
const unlock = () => sound.unlock();
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);

// El ancho del juego depende de la proporción de pantalla. Si cambia bastante (girar el celular,
// cambiar el tamaño de la ventana) se recarga, pero nunca en medio de una partida.
let relayoutPending = false;
const checkLayout = () => {
  if (Math.abs(calcWidth() - W) < W * 0.06) { relayoutPending = false; return; }
  const mode = game.scene.getScene('game')?.mode;
  if (mode === 'playing' || mode === 'intro') { relayoutPending = true; return; }
  location.reload();
};
let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(checkLayout, 400); });
game.events.on('mode', () => { if (relayoutPending) checkLayout(); });

// Acceso desde la consola para depurar
window.__game = game;

// ?debug: panel para elegir qué enemigos entran (se carga aparte, no pesa en el juego normal)
if (new URLSearchParams(location.search).has('debug')) import('./debug/DebugPanel.js').then((m) => m.default(game));
