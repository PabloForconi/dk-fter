// Duki Fight Game - prototipo de animaciones
// Idle, piña y patada desde el atlas generado con Magnific, con cadena de combo de 3 golpes.

const W = 1920, H = 1080, FLOOR_Y = 900;
const COMBO_WINDOW = 0.45;          // segundos para encadenar el siguiente golpe
const ANIMS = {
  idle: { count: 48, fps: 12, loop: true },
  jab:  { count: 13, fps: 24, label: 'PIÑA' },
  kick: { count: 31, fps: 24, label: 'PATADA' },
};

class Main extends Phaser.Scene {
  constructor() { super('main'); }

  create() {
    const img = new Image();
    img.onload = () => {
      this.textures.addAtlas('duki', img, window.DUKI_ATLAS_JSON);
      this.build();
    };
    img.src = window.DUKI_ATLAS_IMG;
  }

  build() {
    const meta = window.DUKI_ATLAS_JSON.meta;

    // Fondo simple: pared, piso y línea de horizonte
    this.add.rectangle(W / 2, H / 2, W, H, 0x1b1f2e);
    this.add.rectangle(W / 2, FLOOR_Y + 90, W, 180, 0x2a3045);
    this.add.rectangle(W / 2, FLOOR_Y, W, 3, 0x48506e);

    // Sombra dibujada en el motor (la de Magnific se recortó)
    this.shadow = this.add.ellipse(W / 2, FLOOR_Y, 220, 34, 0x000000, 0.35);

    for (const [key, a] of Object.entries(ANIMS)) {
      this.anims.create({
        key,
        frames: this.anims.generateFrameNames('duki', { prefix: key + '_', start: 0, end: a.count - 1, zeroPad: 3 }),
        frameRate: a.fps,
        repeat: a.loop ? -1 : 0,
      });
    }

    this.player = this.add.sprite(W / 2, FLOOR_Y, 'duki', 'idle_000')
      .setOrigin(meta.pivot.x, meta.pivot.y);
    this.player.play('idle');
    this.player.on('animationcomplete', (anim) => this.onAttackEnd(anim.key));

    // Marca del pivote, para revisar que no tiemble entre animaciones
    this.pivotMark = this.add.graphics().lineStyle(2, 0x00ffcc)
      .lineBetween(-20, 0, 20, 0).lineBetween(0, -20, 0, 20).setPosition(W / 2, FLOOR_Y).setVisible(false);

    this.state = { attacking: false, buffered: null, chain: [], lastEnd: -10, speed: 1 };

    // Textos
    const st = { fontFamily: 'Arial', color: '#e6e9f5' };
    this.add.text(40, 36, 'Duki Fight Game · prueba de animaciones', { ...st, fontSize: '34px', fontStyle: 'bold' });
    this.add.text(40, 86,
      'Flechas o A / D: mirar a la izquierda o a la derecha\n' +
      'J o Z: piña      K o X: patada\n' +
      '+ / -: velocidad de los golpes      P: ver pivote      0: velocidad 1x', { ...st, fontSize: '24px', lineSpacing: 8, color: '#aab0c8' });
    this.comboText = this.add.text(W / 2, 250, '', { ...st, fontSize: '56px', fontStyle: 'bold', color: '#ffd166' }).setOrigin(0.5);
    this.seqText = this.add.text(W / 2, 320, '', { ...st, fontSize: '30px', color: '#e6e9f5' }).setOrigin(0.5);
    this.speedText = this.add.text(W - 40, 40, '', { ...st, fontSize: '24px', color: '#aab0c8' }).setOrigin(1, 0);
    this.updateSpeedText();

    // Teclado
    const k = this.input.keyboard;
    k.on('keydown', (e) => {
      const c = e.code;
      if (c === 'ArrowLeft' || c === 'KeyA') this.face(-1);
      else if (c === 'ArrowRight' || c === 'KeyD') this.face(1);
      else if (c === 'KeyJ' || c === 'KeyZ') this.attack('jab');
      else if (c === 'KeyK' || c === 'KeyX') this.attack('kick');
      else if (c === 'Equal' || c === 'NumpadAdd') this.setSpeed(this.state.speed + 0.1);
      else if (c === 'Minus' || c === 'NumpadSubtract') this.setSpeed(this.state.speed - 0.1);
      else if (c === 'Digit0' || c === 'Numpad0') this.setSpeed(1);
      else if (c === 'KeyP') this.pivotMark.setVisible(!this.pivotMark.visible);
    });
  }

  face(dir) {
    if (this.state.attacking) { this.state.pendingFace = dir; return; }
    this.player.setFlipX(dir < 0);
    // Al espejar, el pivote tiene que quedar sobre los pies
    const meta = window.DUKI_ATLAS_JSON.meta;
    this.player.setOrigin(dir < 0 ? 1 - meta.pivot.x : meta.pivot.x, meta.pivot.y);
  }

  attack(type) {
    const s = this.state;
    if (s.attacking) { s.buffered = type; return; }   // se ejecuta al terminar el golpe actual
    const now = this.time.now / 1000;
    if (now - s.lastEnd > COMBO_WINDOW || s.chain.length >= 3) s.chain = [];
    s.chain.push(type);
    s.attacking = true;
    this.player.play({ key: type, timeScale: s.speed });

    const n = s.chain.length;
    const labels = s.chain.map((t) => ANIMS[t].label);
    if (n === 3) {
      labels[2] = 'REMATE DE ' + ANIMS[type].label;
      this.comboText.setText('¡COMBO!');
      // Los remates todavía no están: se marca con un destello para ver el timing
      this.player.setTint(0xffe08a);
      this.time.delayedCall(120, () => this.player.clearTint());
      this.cameras.main.shake(120, 0.004);
    } else {
      this.comboText.setText(n + ' / 3');
    }
    this.seqText.setText(labels.join('  →  '));
  }

  onAttackEnd(key) {
    if (key === 'idle') return;
    const s = this.state;
    s.attacking = false;
    s.lastEnd = this.time.now / 1000;
    if (s.pendingFace) { this.face(s.pendingFace); s.pendingFace = null; }
    if (s.buffered) { const b = s.buffered; s.buffered = null; this.attack(b); return; }
    this.player.play('idle');
    this.time.delayedCall(COMBO_WINDOW * 1000, () => {
      if (!s.attacking && this.time.now / 1000 - s.lastEnd >= COMBO_WINDOW) {
        this.comboText.setText(''); this.seqText.setText(''); s.chain = [];
      }
    });
  }

  setSpeed(v) {
    this.state.speed = Math.round(Phaser.Math.Clamp(v, 0.5, 2.5) * 10) / 10;
    this.updateSpeedText();
  }

  updateSpeedText() {
    this.speedText.setText(
      'Velocidad golpes: ' + this.state.speed.toFixed(1) + 'x\n' +
      'Piña: ' + Math.round(ANIMS.jab.fps * this.state.speed) + ' fps  ·  ' +
      'Patada: ' + Math.round(ANIMS.kick.fps * this.state.speed) + ' fps');
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  width: W, height: H,
  backgroundColor: '#111318',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: Main,
});
