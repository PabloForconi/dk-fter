import Phaser from 'phaser';
import { W, H, ANIM_FPS, ANIM_LOOP, STRIKES, CHAINS, PLAYER, COMBO, ENEMY, ENEMY_SPRITES, FAN_SPRITES, POWER } from '../config.js';

// Personajes con arte además de Duki (enemigos y fans): un multiatlas cada uno (tools/build-atlas.mjs --nombre)
const SPRITES = { ...ENEMY_SPRITES, ...FAN_SPRITES };
import { makeShadowTexture } from '../systems/Shadow.js';
import { makeFlareTextures } from '../systems/Flare.js';
import { loadBackground } from '../systems/Background.js';
import bangers from '@fontsource/bangers/files/bangers-latin-400-normal.woff2?url';
import kanit from '@fontsource/kanit/files/kanit-latin-900-italic.woff2?url';
import teko from '@fontsource/teko/files/teko-latin-600-normal.woff2?url';
import sedgwick from '@fontsource/sedgwick-ave-display/files/sedgwick-ave-display-latin-400-normal.woff2?url';

export default class BootScene extends Phaser.Scene {
  constructor() { super('boot'); }

  preload() {
    const bar = this.add.rectangle(W / 2 - 300, H / 2, 0, 16, 0xffd166).setOrigin(0, 0.5);
    this.add.rectangle(W / 2, H / 2, 604, 20).setStrokeStyle(2, 0x48506e);
    this.load.on('progress', (p) => { bar.width = 600 * p; });

    // Multiatlas generado con `npm run atlas`. Rutas relativas: sirven en dev, GitHub Pages y Capacitor.
    this.load.multiatlas('duki', 'assets/duki.json', 'assets/');
    this.load.atlas('fx', 'assets/fx.webp', 'assets/fx.json');   // efectos (tools/fx.mjs)
    this.load.json('duki_anims', 'assets/duki_anims.json');  // pivote y cantidad de frames
    this.load.json('duki_puntas', 'assets/duki_puntas.json');  // punta de cada cuadro (tools/puntas.mjs)
    this.load.json('duki_pies', 'assets/duki_pies.json');  // dónde apoya en cada cuadro, para la sombra (tools/pies.mjs)
    this.load.font('Bangers', bangers, 'woff2');   // las fuentes de los textos: tienen que estar antes de crearlos (FONTS)
    this.load.font('Kanit', kanit, 'woff2');   // la Black Italic (900): la única que se usa
    this.load.font('Teko', teko, 'woff2');
    this.load.font('Sedgwick Ave Display', sedgwick, 'woff2');
    loadBackground(this);
    for (const key of Object.keys(SPRITES)) this.load.multiatlas(key, `assets/${key}.json`, 'assets/');
    this.load.multiatlas('extras', 'assets/extras.json', 'assets/');   // animalitos del fondo (tools/extras.mjs)
    // lo que se les cae al salir volando (el palo del policía)
    for (const spr of Object.values(ENEMY_SPRITES)) if (spr.drop) this.load.image(spr.drop.key, spr.drop.file);
  }

  create() {
    const meta = this.cache.json.get('duki_anims');
    for (const [key, count] of Object.entries(meta.counts)) {
      const loopFps = ANIM_LOOP[key];
      this.anims.create({
        key,
        frames: this.anims.generateFrameNames('duki', { prefix: key + '_', start: 0, end: count - 1, zeroPad: 3 }),
        frameRate: loopFps || ANIM_FPS,
        repeat: loopFps ? -1 : 0,
      });
    }
    // Enemigos y fans con arte: una animación por cada nombre de cuadro (zombie1_camina_000...), a 24 fps
    for (const [atlas, sp] of Object.entries(SPRITES)) {
      if (!this.textures.exists(atlas)) continue;
      const names = this.textures.get(atlas).getFrameNames();
      for (const key of Object.values(sp.anims)) {
        const frames = names.filter((n) => n.startsWith(key + '_')).sort().map((frame) => ({ key: atlas, frame }));
        if (frames.length) this.anims.create({ key, frames, frameRate: 24, repeat: sp.loops.includes(key) ? -1 : 0 });
      }
    }
    // animalitos del fondo: una animación por acción (la rata corriendo y el murciélago, en loop)
    if (this.textures.exists('extras')) {
      const names = this.textures.get('extras').getFrameNames();
      for (const key of ['rata_corre', 'rata_para', 'murcielago_vuela']) {
        const frames = names.filter((n) => n.startsWith(key + '_')).sort().map((frame) => ({ key: 'extras', frame }));
        if (frames.length) this.anims.create({ key, frames, frameRate: 24, repeat: key === 'rata_para' ? 0 : -1 });
      }
    }
    makeShadowTexture(this);
    makeFlareTextures(this);
    // FLOW: la carga (boom) y la giratoria en el aire en una sola animación; el impacto, en el de la giratoria
    const boom = this.anims.get('boom'), gir = this.anims.get('giratoria_aire');
    if (boom && gir && !this.anims.exists('flow')) {
      const b = boom.frames.slice(0, POWER.boomTo + 1), k = gir.frames.slice(POWER.kickFrom);
      const charge = b.length;
      for (let i = 0; i < (POWER.holdFrames ?? 0); i++) b.push(boom.frames[POWER.boomTo]);   // quieto un momentito
      this.anims.create({ key: 'flow', frames: [...b, ...k].map((af) => ({ key: 'duki', frame: af.frame.name })), frameRate: ANIM_FPS, repeat: 0 });
      STRIKES.flow.contactFrame = b.length + STRIKES.giratoria_aire.contactFrame - POWER.kickFrom;
      STRIKES.flow.chargeFrames = charge;                                // hasta acá, la carga (la cámara se acerca)
      STRIKES.flow.jumpFrame = b.length + POWER.jumpFrame - POWER.kickFrom;   // despega (la cámara se aleja)
    }
    this.measureStrikes(meta.pivot);
    this.scene.start('game');
  }

  // Para cada golpe busca el frame donde llega más lejos (contacto) y cuánto llega desde los pies.
  // Así, si se re-exportan las animaciones, el impacto y el alcance se ajustan solos.
  measureStrikes(pivot) {
    let maxReach = 0;
    for (const [key, s] of Object.entries(STRIKES)) {
      const frames = this.anims.get(s.key).frames;
      let best = -1, bestIdx = 0, srcW = 0;
      frames.forEach((af, i) => {
        const d = af.frame.customData;
        const ext = d.spriteSourceSize.x + d.spriteSourceSize.w;
        srcW = d.sourceSize.w;
        if (ext > best) { best = ext; bestIdx = i; }
      });
      s.frameCount = frames.length;
      if (s.hits === 2) {
        // Golpe doble: el primer impacto es el primer pico de extensión (después retrocede), el segundo el máximo
        const ext = frames.map((af) => af.frame.customData.spriteSourceSize.x + af.frame.customData.spriteSourceSize.w);
        let first = bestIdx;
        for (let i = 1; i < bestIdx; i++) {
          if (ext[i] - ext[0] > 60 && ext[i] >= ext[i - 1] && ext[i] >= ext[i + 1] && ext[i] - Math.min(...ext.slice(i, bestIdx)) > 20) { first = i; break; }
        }
        s.contactFrame ??= first;
        s.contactFrame2 ??= bestIdx;
        s.reach ??= Math.round((ext[first] - pivot.x * srcW) * PLAYER.scale);
        s.reach2 ??= Math.round((best - pivot.x * srcW) * PLAYER.scale);
      }
      s.contactFrame ??= bestIdx;
      s.reach ??= Math.round((best - pivot.x * srcW) * PLAYER.scale);
      // el alcance del jugador lo marcan las patadas comunes (las especiales no agrandan la zona de ataque)
      if (CHAINS.kick.includes(key)) maxReach = Math.max(maxReach, s.reach);
    }
    // Alcance máximo desde el centro: patada más larga + paso + medio enemigo
    PLAYER.attackRange = maxReach - COMBO.overlap + COMBO.maxStep + COMBO.enemySlack + ENEMY.halfWidth;
  }
}
