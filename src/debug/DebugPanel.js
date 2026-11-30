// Panel de debug (solo con ?debug en la dirección). Es HTML encima del juego, así los toques sobre el
// panel no le llegan al juego.
// - La partida arranca sin enemigos: no viene nadie hasta que elegís.
// - Tocar un enemigo lo marca (se pueden marcar varios): de cada tipo marcado hay siempre uno, cuando el suyo
//   muere entra otro igual (por el lado elegido). Tocarlo de nuevo lo desmarca.
// - "Todos juntos" trae uno de cada tipo a la vez (una sola vez). "Juego normal" vuelve a la aparición de siempre.
// - FAN y SELFIE (debajo del botón DEBUG, siempre a mano; en PC, teclas F y S) traen un fan en cualquier momento,
//   también en el juego normal, por el lado elegido en el panel.
import { ENEMY_TYPES, PLAYER } from '../config.js';
import Enemy from '../entities/Enemy.js';

const TIPOS = [
  ['normal', 'Normal'], ['runner', 'Corredor'], ['feint', 'Amagador'], ['guard', 'Guardia'],
  ['thrower', 'Tirador'], ['jumper', 'Saltarín'], ['grabber', 'Agarrador'], ['tough', 'Duro'], ['brute', 'Bruto'],
];
const EXTRA = [['pinza', 'Agarradores en pinza', 'grabber'], ['boss', 'Jefe', 'boss']];
const NEXT_DELAY = 0.8;   // s entre que muere el último y entra el siguiente
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

export default function debugPanel(game) {
  const scene = () => game.scene.getScene('game');
  let lado = 0;            // -1 izquierda, 0 al azar, 1 derecha
  const marcados = new Set();   // tipos que vienen de a uno cada uno (o 'pinza' / 'boss')
  const waits = {};             // s hasta que entra el siguiente de cada tipo
  let normal = false;      // aparición normal del juego
  let god = false;         // vidas infinitas

  const css = document.createElement('style');
  css.textContent = `
    #dbg-btn { position: fixed; z-index: 20; left: max(8px, env(safe-area-inset-left, 0px)); top: 50%; transform: translateY(-50%);
      font: 700 12px system-ui, sans-serif; color: #ffd166; background: rgba(11,13,20,.85); border: 1px solid #ffd166; border-radius: 8px; padding: 8px 6px; cursor: pointer; writing-mode: vertical-rl; }
    #dbg { position: fixed; z-index: 21; left: max(8px, env(safe-area-inset-left, 0px)); top: max(8px, env(safe-area-inset-top, 0px)); bottom: max(8px, env(safe-area-inset-bottom, 0px));
      width: min(300px, 70vw); overflow: auto; background: rgba(11,13,20,.94); color: #eee; border: 1px solid #3a3657; border-radius: 10px;
      font: 13px system-ui, sans-serif; padding: 10px; display: flex; flex-direction: column; gap: 10px; touch-action: pan-y; }
    #dbg[hidden], #dbg-btn[hidden], #dbg-quick[hidden] { display: none; }
    #dbg-quick { position: fixed; z-index: 20; left: max(8px, env(safe-area-inset-left, 0px)); top: calc(50% + 52px); display: flex; flex-direction: column; gap: 6px; }
    #dbg-quick button { font: 700 11px system-ui, sans-serif; color: #11121a; background: #ffd166; border: 0; border-radius: 8px; padding: 8px 5px; cursor: pointer; }
    #dbg-quick button:active { transform: scale(.94); }
    #dbg h3 { margin: 0; font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: #a49fc2; }
    #dbg .row { display: flex; flex-wrap: wrap; gap: 6px; }
    #dbg button { font: 600 13px system-ui, sans-serif; color: #eee; background: #1c1a2b; border: 1px solid #3a3657; border-radius: 7px; padding: 7px 9px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
    #dbg button:active { transform: scale(.96); }
    #dbg button.on { background: #ffd166; color: #11121a; border-color: #ffd166; }
    #dbg .dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; box-shadow: 0 0 0 1px rgba(0,0,0,.4); }
    #dbg .top { display: flex; justify-content: space-between; align-items: center; }
    #dbg .status { color: #a49fc2; font-size: 12px; min-height: 2.6em; }
    #dbg .status b { color: #ffd166; }
    #dbg .big { width: 100%; justify-content: center; }
    #dbg input[type=range] { flex: 1; accent-color: #ffd166; min-width: 0; }
  `;
  document.head.appendChild(css);

  const btn = document.createElement('button');
  btn.id = 'dbg-btn'; btn.textContent = 'DEBUG';
  const panel = document.createElement('div');
  panel.id = 'dbg'; panel.hidden = true;
  const typeBtn = ([key, nombre, color = key]) => `<button data-tipo="${key}"><span class="dot" style="background:${hex(ENEMY_TYPES[color].color)}"></span>${nombre}</button>`;
  panel.innerHTML = `
    <div class="top"><b>Debug</b><button data-a="cerrar">Cerrar</button></div>
    <div class="status" id="dbg-status"></div>
    <h3>Velocidad del juego: <span id="dbg-vel">1x</span></h3>
    <div class="row"><input id="dbg-speed" type="range" min="0.05" max="2" step="0.05" value="1" aria-label="Velocidad del juego"><button data-a="vel1">1x</button></div>
    <h3>Lado</h3>
    <div class="row"><button data-lado="-1">← Izquierda</button><button data-lado="0" class="on">Al azar</button><button data-lado="1">Derecha →</button></div>
    <h3>Vienen de a uno (marcá los que quieras)</h3>
    <div class="row">${TIPOS.map(typeBtn).join('')}${EXTRA.map(typeBtn).join('')}</div>
    <h3>Todos juntos</h3>
    <button data-a="todos" class="big">Uno de cada (sin el jefe)</button>
    <h3>Partida</h3>
    <div class="row">
      <button data-a="normal">Juego normal</button>
      <button data-a="god">Vidas infinitas</button>
      <button data-a="limpiar">Sacar a todos</button>
      <button data-a="poder">Poder lleno</button>
      <button data-a="fan">Fan</button>
      <button data-a="selfie">Fan de la selfie</button>
    </div>`;
  // Atajos siempre a mano: traer un fan cuando quieras
  const quick = document.createElement('div');
  quick.id = 'dbg-quick';
  quick.innerHTML = '<button data-a="fan" title="Fan (tecla F)">FAN</button><button data-a="selfie" title="Fan de la selfie (tecla S)">SELFIE</button>';
  document.body.append(btn, panel, quick);
  const $ = (sel) => panel.querySelector(sel);

  // que los toques sobre el panel no lleguen al juego
  for (const el of [btn, panel, quick]) for (const ev of ['pointerdown', 'pointerup', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation());

  const side = () => (lado || (Math.random() < 0.5 ? -1 : 1));
  const playing = () => scene()?.mode === 'playing';

  // Aparece un enemigo sin el límite por lado del juego; 'offset' lo corre hacia afuera (para los que entran juntos)
  function spawn(key, s = side(), offset = 0) {
    const gs = scene();
    const e = new Enemy(gs, s, key, ENEMY_TYPES[key], gs.mods());
    e.root.x += s * offset;
    gs.enemies.push(e);
    return e;
  }
  function spawnTipo(key) {
    const gs = scene();
    if (key === 'boss') gs.spawnBoss();
    else if (key === 'pinza') gs.pincer(spawn('grabber'));
    else spawn(key);
  }
  // ¿hay uno vivo de este tipo marcado?
  const vivo = (key) => scene().enemies.some((e) => e.alive &&
    (key === 'boss' ? e.type.boss : key === 'pinza' ? e.type.grab : e.typeKey === key));

  // Reemplaza la aparición del juego: nada, uno de cada tipo marcado, o la normal
  function spawner(dt) {
    const gs = scene();
    if (normal) return Object.getPrototypeOf(gs).updateSpawner.call(gs, dt);
    for (const key of marcados) {
      if (vivo(key)) { waits[key] = NEXT_DELAY; continue; }
      waits[key] = (waits[key] ?? NEXT_DELAY) - dt;
      if (waits[key] <= 0) { spawnTipo(key); waits[key] = NEXT_DELAY; }
    }
  }
  const hook = () => { const gs = scene(); if (gs && gs.updateSpawner !== spawner) gs.updateSpawner = spawner; };

  const NOMBRES = Object.fromEntries([...TIPOS, ...EXTRA].map(([k, n]) => [k, n]));
  function status() {
    const gs = scene(); if (!gs) return;
    const vivos = gs.enemies.filter((e) => e.alive).length;
    const que = normal ? '<b>juego normal</b>' : marcados.size ? `vienen de a uno: <b>${[...marcados].map((k) => NOMBRES[k]).join(', ')}</b>` : '<b>no viene nadie</b> (marcá enemigos)';
    $('#dbg-status').innerHTML = `${que}<br>${playing() ? `${vivos} vivos · ${gs.kills} muertes · ${gs.lives} vidas` : 'Tocá el juego para empezar la partida'}`;
    panel.querySelectorAll('[data-tipo]').forEach((b) => b.classList.toggle('on', marcados.has(b.dataset.tipo) && !normal));
    $('[data-a="normal"]').classList.toggle('on', normal);
    $('[data-a="god"]').classList.toggle('on', god);
  }

  // Velocidad del juego en tiempo real: escala el tiempo que le llega al juego en cada cuadro (todo: enemigos,
  // animaciones, efectos, relojes), sin tocar el código del juego
  let speed = 1, vt = null;
  const base = game.loop.callback;
  game.loop.callback = (time, delta) => { const d = delta * speed; vt = (vt ?? time) + d; base(vt, d); };
  const setSpeed = (v) => {
    speed = Math.max(0.05, Math.min(2, +v));
    // los tweens (efectos, carteles, vidrios) llevan su propio reloj: también se frenan
    for (const sc of game.scene.getScenes(false)) if (sc.tweens) sc.tweens.timeScale = speed;
    $('#dbg-speed').value = speed;
    $('#dbg-vel').textContent = (Math.round(speed * 100) / 100).toString().replace('.', ',') + 'x';
  };
  $('#dbg-speed').addEventListener('input', (e) => setSpeed(e.target.value));

  // respeta que no haya dos fans iguales a la vez: si el único dibujo ya está en pantalla, no viene nadie
  const fan = (selfie) => { const gs = scene(); if (gs?.mode === 'playing') gs.addFan(side(), false, selfie); };
  quick.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) fan(b.dataset.a === 'selfie'); });
  window.addEventListener('keydown', (ev) => {
    if (ev.repeat) return;
    if (ev.code === 'KeyF') fan(false);
    else if (ev.code === 'KeyS') fan(true);
  });

  btn.addEventListener('click', () => { panel.hidden = false; btn.hidden = true; quick.hidden = true; status(); });
  panel.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const gs = scene(); hook();
    if (b.dataset.lado != null) {
      lado = +b.dataset.lado;
      panel.querySelectorAll('[data-lado]').forEach((x) => x.classList.toggle('on', x === b));
    } else if (b.dataset.tipo) {
      // marcarlo: entra uno ya (si no hay ninguno de ese tipo) y después de a uno; tocarlo de nuevo lo desmarca
      const key = b.dataset.tipo;
      if (normal) { normal = false; marcados.clear(); }
      if (marcados.has(key)) marcados.delete(key);
      else {
        marcados.add(key);
        if (playing() && !vivo(key)) spawnTipo(key);
        waits[key] = NEXT_DELAY;
      }
    } else switch (b.dataset.a) {
      case 'cerrar': panel.hidden = true; btn.hidden = false; quick.hidden = false; break;
      case 'vel1': setSpeed(1); break;
      case 'todos': {
        if (!playing()) break;
        // uno de cada, alternando lados y escalonados para que no entren encimados
        const n = { [-1]: 0, [1]: 0 };
        TIPOS.forEach(([key], i) => { const s = lado || (i % 2 ? 1 : -1); spawn(key, s, n[s]++ * 150); });
        break;
      }
      case 'normal': normal = !normal; if (normal) marcados.clear(); break;
      case 'god': god = !god; break;
      case 'limpiar':
        if (!playing()) break;
        for (const e of gs.enemies) if (e.alive) e.die({ power: true, knockback: 0, type: 'kick' });
        for (const p of gs.props) if (p.kind === 'bottle') p.remove();
        if (gs.grab) gs.endGrab();
        gs.game.events.emit('boss', null);
        break;
      case 'poder': if (playing()) gs.addPower(1); break;
      case 'fan': fan(false); break;
      case 'selfie': fan(true); break;
    }
    status();
  });

  // Vidas infinitas
  game.events.on('step', () => {
    hook();
    const gs = scene();
    if (god && gs?.mode === 'playing' && gs.lives < PLAYER.lives) { gs.lives = PLAYER.lives; gs.emitHud(); }
  });
  setInterval(() => { if (!panel.hidden) status(); }, 500);
  game.events.on('mode', () => { hook(); for (const k in waits) waits[k] = NEXT_DELAY; status(); });
}
