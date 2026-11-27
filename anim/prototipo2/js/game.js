// Duki Fight Game - prototipo de animaciones
// Idle, caminata y combo de 3 golpes mezclable. La animación de cada golpe depende de su lugar en la cadena.

const W = 1920, H = 1080, FLOOR_Y = 900;
const COMBO_WINDOW = 0.45;            // segundos para encadenar el siguiente golpe
const ATK_FPS = 24;

// Cadena por tipo de golpe: posición 1, 2 y 3 (remate)
const CHAINS = {
  punch: [{ anim: 'jab', label: 'JAB' }, { anim: 'cross', label: 'DIRECTO' }, { anim: 'upper', label: 'UPPERCUT' }],
  kick:  [{ anim: 'kick1', label: 'FRONTAL' }, { anim: 'kick2', label: 'CIRCULAR' }, { anim: 'kickfin', label: 'GIRATORIA' }],
};
const ATTACKS = ['jab', 'cross', 'upper1', 'upper2', 'kick1', 'kick2', 'kickfin'];

class Main extends Phaser.Scene {
  constructor() { super('main'); }

  create() {
    const A = window.DUKI_ATLAS;
    let loaded = 0;
    const imgs = A.images.map((src) => {
      const img = new Image();
      img.onload = () => { if (++loaded === A.images.length) { this.textures.addAtlasJSONArray('duki', imgs, A.data); this.build(); } };
      img.src = src;
      return img;
    });
  }

  build() {
    const meta = window.DUKI_ATLAS.meta;
    this.pivot = meta.pivot;

    // Escenario
    this.add.rectangle(W / 2, H / 2, W, H, 0x1b1f2e);
    this.add.rectangle(W / 2, FLOOR_Y + 90, W, 180, 0x2a3045);
    this.add.rectangle(W / 2, FLOOR_Y, W, 3, 0x48506e);
    // Marcas en el piso para ver el desplazamiento al caminar
    for (let x = 0; x <= W; x += 160) this.add.rectangle(x, FLOOR_Y + 40, 4, 24, 0x3a4260);

    this.shadow = this.add.ellipse(W / 2, FLOOR_Y, 220, 34, 0x000000, 0.35);

    const mk = (key, fps, repeat = 0) => this.anims.create({
      key, frameRate: fps, repeat,
      frames: this.anims.generateFrameNames('duki', { prefix: key + '_', start: 0, end: meta.counts[key] - 1, zeroPad: 3 }),
    });
    mk('idle', 12, -1);
    mk('walk', 24, -1); mk('walk_start', 24); mk('walk_end', 24);
    ATTACKS.forEach((k) => mk(k, ATK_FPS));

    this.player = this.add.sprite(W / 2, FLOOR_Y, 'duki', 'idle_000');
    this.face(1);
    this.player.play('idle');
    this.player.on('animationcomplete', (anim) => this.onAnimEnd(anim.key));

    this.pivotMark = this.add.graphics().lineStyle(2, 0x00ffcc)
      .lineBetween(-20, 0, 20, 0).lineBetween(0, -20, 0, 20).setVisible(false);

    this.st = { mode: 'idle', queue: [], chain: [], lastEnd: -10, speed: 1, walkSpeed: 220, upper: 'upper2' };

    // Textos
    const tx = { fontFamily: 'Arial', color: '#e6e9f5' };
    this.add.text(40, 36, 'Duki Fight Game · prueba de animaciones', { ...tx, fontSize: '34px', fontStyle: 'bold' });
    this.add.text(40, 86,
      'Flechas o A / D (mantener): caminar\n' +
      'J o Z: piña      K o X: patada      (combo de 3, se puede mezclar)\n' +
      'U: cambiar versión de uppercut      P: ver pivote\n' +
      '+ / -: velocidad de golpes      [ / ]: velocidad de caminata      0: reset',
      { ...tx, fontSize: '24px', lineSpacing: 8, color: '#aab0c8' });
    this.comboText = this.add.text(W / 2, 300, '', { ...tx, fontSize: '56px', fontStyle: 'bold', color: '#ffd166' }).setOrigin(0.5);
    this.seqText = this.add.text(W / 2, 370, '', { ...tx, fontSize: '30px' }).setOrigin(0.5);
    this.infoText = this.add.text(W - 40, 40, '', { ...tx, fontSize: '24px', color: '#aab0c8', align: 'right', lineSpacing: 6 }).setOrigin(1, 0);
    this.updateInfo();

    const k = this.input.keyboard;
    this.keys = k.addKeys('LEFT,RIGHT,A,D');
    k.on('keydown', (e) => {
      const c = e.code;
      if (c === 'KeyJ' || c === 'KeyZ') this.attack('punch');
      else if (c === 'KeyK' || c === 'KeyX') this.attack('kick');
      else if (c === 'KeyU') { this.st.upper = this.st.upper === 'upper1' ? 'upper2' : 'upper1'; this.updateInfo(); }
      else if (c === 'Equal' || c === 'NumpadAdd') this.st.speed = Math.min(2.5, this.st.speed + 0.1);
      else if (c === 'Minus' || c === 'NumpadSubtract') this.st.speed = Math.max(0.5, this.st.speed - 0.1);
      else if (c === 'BracketRight') this.st.walkSpeed = Math.min(600, this.st.walkSpeed + 20);
      else if (c === 'BracketLeft') this.st.walkSpeed = Math.max(40, this.st.walkSpeed - 20);
      else if (c === 'Digit0' || c === 'Numpad0') { this.st.speed = 1; this.st.walkSpeed = 220; }
      else if (c === 'KeyP') this.pivotMark.setVisible(!this.pivotMark.visible);
      this.updateInfo();
    });
  }

  // Dirección que el jugador está pidiendo con las flechas (-1, 0 o 1)
  inputDir() {
    const K = this.keys;
    const l = K.LEFT.isDown || K.A.isDown, r = K.RIGHT.isDown || K.D.isDown;
    return l === r ? 0 : (l ? -1 : 1);
  }

  face(dir) {
    this.dir = dir;
    this.player.setFlipX(dir < 0);
    // Al espejar, el pivote tiene que seguir sobre los pies
    this.player.setOrigin(dir < 0 ? 1 - this.pivot.x : this.pivot.x, this.pivot.y);
  }

  update(time, delta) {
    if (!this.player) return;
    const st = this.st, d = this.inputDir();

    if (st.mode === 'idle' && d !== 0) {
      this.face(d); st.mode = 'walkStart'; this.player.play('walk_start');
    } else if ((st.mode === 'walk' || st.mode === 'walkStart') && d === 0) {
      st.mode = 'walkEnd'; this.player.play('walk_end');
    } else if ((st.mode === 'walk' || st.mode === 'walkStart') && d !== this.dir) {
      this.face(d);
    }

    // Solo se desplaza durante el ciclo de caminata (en las transiciones también, más lento)
    const moveK = st.mode === 'walk' ? 1 : st.mode === 'walkStart' ? 0.5 : 0;
    if (moveK) {
      this.player.x = Phaser.Math.Clamp(this.player.x + this.dir * st.walkSpeed * moveK * delta / 1000, 220, W - 220);
    }
    this.shadow.x = this.player.x;
    this.pivotMark.setPosition(this.player.x, FLOOR_Y);
  }

  attack(type) {
    const st = this.st;
    if (st.mode === 'attack') {             // queda en cola y sale apenas termina el golpe actual
      if (st.chain.length + st.queue.length < 3) st.queue.push(type);
      return;
    }
    const now = this.time.now / 1000;
    if (now - st.lastEnd > COMBO_WINDOW || st.chain.length >= 3) st.chain = [];
    const d = this.inputDir();
    if (d !== 0) this.face(d);

    const step = CHAINS[type][st.chain.length];
    st.chain.push({ type, label: step.label });
    const anim = step.anim === 'upper' ? st.upper : step.anim;
    st.mode = 'attack';
    this.player.play({ key: anim, timeScale: st.speed });

    const n = st.chain.length;
    this.comboText.setText(n === 3 ? '¡REMATE!' : n + ' / 3');
    this.seqText.setText(st.chain.map((c) => c.label).join('  →  '));
    if (n === 3) this.cameras.main.shake(140, 0.004);
  }

  onAnimEnd(key) {
    const st = this.st;
    if (key === 'walk_start') { if (st.mode === 'walkStart') { st.mode = 'walk'; this.player.play('walk'); } return; }
    if (key === 'walk_end') { if (st.mode === 'walkEnd') { st.mode = 'idle'; this.player.play('idle'); } return; }
    if (!ATTACKS.includes(key)) return;

    st.lastEnd = this.time.now / 1000;
    st.mode = 'idle';
    if (st.queue.length && st.chain.length < 3) { this.attack(st.queue.shift()); return; }
    st.queue = [];
    this.player.play('idle');
    this.time.delayedCall(COMBO_WINDOW * 1000, () => {
      if (st.mode !== 'attack' && this.time.now / 1000 - st.lastEnd >= COMBO_WINDOW) {
        this.comboText.setText(''); this.seqText.setText(''); st.chain = [];
      }
    });
  }

  updateInfo() {
    const st = this.st;
    this.infoText.setText(
      'Uppercut: versión ' + (st.upper === 'upper1' ? '1 (exagerada)' : '2 (realista)') + '\n' +
      'Velocidad golpes: ' + st.speed.toFixed(1) + 'x (' + Math.round(ATK_FPS * st.speed) + ' fps)\n' +
      'Velocidad caminata: ' + st.walkSpeed + ' px/s');
  }
}

window.game = new Phaser.Game({
  type: Phaser.AUTO,
  width: W, height: H,
  backgroundColor: '#111318',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: Main,
});
