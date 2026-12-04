// Panel de debug (solo con ?debug en la dirección). Es HTML encima del juego, así los toques sobre el
// panel no le llegan al juego.
// - La partida arranca sin enemigos: no viene nadie hasta que elegís.
// - Tocar un enemigo lo marca (se pueden marcar varios): de cada tipo marcado hay siempre uno, cuando el suyo
//   muere entra otro igual (por el lado elegido). Tocarlo de nuevo lo desmarca.
// - "Todos juntos" trae uno de cada tipo a la vez (una sola vez). "Juego normal" vuelve a la aparición de siempre.
// - FAN y SELFIE (debajo del botón DEBUG, siempre a mano; en PC, teclas F y S) traen un fan en cualquier momento,
//   también en el juego normal, por el lado elegido en el panel.
// - Zoom solo para mirar (las animaciones de lejos o un detalle de cerca): no cambia la cámara del juego.
// - Cuadro VUELO (a la derecha, siempre visible): cuánto vuela al morir cada dibujo (distancia, altura y tiempo en
//   el aire), en la muerte normal o la fuerte.
import { ENEMY_TYPES, PLAYER, ENEMY } from '../config.js';
import Enemy from '../entities/Enemy.js';

// [clave, nombre, tipo (para el color)]; el zombie normal va separado por dibujo (VARIANTES)
const TIPOS = [
  ['zurbano', 'Z Urbano', 'normal'], ['zalto', 'Z Alto', 'normal'], ['runner', 'Corredor'], ['feint', 'Amagador'], ['guard', 'Policía'],
  ['thrower', 'Tirador'], ['jumper', 'Saltarín'], ['grabber', 'Agarrador'], ['tough', 'Duro'], ['brute', 'Bruto'],
];
const EXTRA = [['pinza', 'Agarradores en pinza', 'grabber'], ['boss', 'Jefe', 'boss']];
// botones que son un tipo con un dibujo fijo: [tipo, dibujo]
const VARIANTES = { zurbano: ['normal', 'zombie2'], zalto: ['normal', 'zombie1'] };
// vuelo al morir de cada dibujo (ENEMY.flyMul[dibujo][normal|fuerte] = { dist, alt, time }): se guarda en el
// navegador (localStorage) para no perderlo al recargar; lo que quede bien se pasa a config.js
const VUELO_DIBUJOS = [['zombie2', 'Z Urbano'], ['zombie1', 'Z Alto'], ['policia', 'Policía']];
const VUELO_BARRAS = [['dist', 'Distancia', 0, 3], ['alt', 'Altura', 0, 4], ['time', 'Tiempo en el aire', 0.3, 3]];
const VUELO_KEY = 'dbg-vuelo3';
const NEXT_DELAY = 0.8;   // s entre que muere el último y entra el siguiente
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

// Cartel arriba de la cabeza de Duki con la animación que está haciendo (nombre, clave y cuadro), para ver qué golpes
// salen. Si la animación es la de un golpe, dice también si es el uno o el dos del uno-dos, pesado o remate.
const NOMBRES = {
  idle: 'guardia', jab: 'jab', cross: 'directo', uno_dos: 'uno-dos', kick1: 'patada lateral', kick2: 'patada frontal',
  upper1: 'uppercut agachado', uppercut2: 'uppercut parado', kickfin: 'giratoria de espalda', pina_baja: 'piña baja',
  frontal_arriba: 'frontal hacia arriba', volado: 'volado', backfist: 'puño giratorio', patada_alta: 'patada alta',
  lateral_larga: 'lateral larga', voladora: 'patada voladora', giratoria_aire: 'giratoria en el aire', flow: 'FLOW',
  rodillazo: 'rodillazo', festejo: 'festejo', golpe_cara: 'golpe en la cara', golpe_cuerpo: 'golpe en el cuerpo', boom: 'carga',
};
function animLabel(gs) {
  const p = gs?.player;
  if (!p?.sprite?.anims) return;
  if (!p.strike.__dbg) {
    // anota cómo salió cada golpe (el uno-dos usa la misma animación para el uno y el dos)
    const orig = p.strike.bind(p);
    p.strike = (st, w) => {
      const extra = st.second ? 'el dos' : st.split ? 'el uno' : st.heavy ? 'pesado' : st.slow ? 'remate lento' : st.finisher ? 'remate' : '';
      p.dbgStrike = { key: st.key, extra };
      return orig(st, w);
    };
    p.strike.__dbg = true;
  }
  if (!p.dbgText || !p.dbgText.scene) {
    p.dbgText = gs.add.text(0, 0, '', {
      fontFamily: 'system-ui, sans-serif', fontSize: '30px', fontStyle: 'bold', color: '#ffd166',
      stroke: '#000000', strokeThickness: 6, align: 'center',
    }).setOrigin(0.5, 1).setDepth(30);
  }
  const a = p.sprite.anims, key = a.currentAnim?.key ?? '-';
  const st = p.dbgStrike?.key === key ? p.dbgStrike.extra : '';
  const name = (NOMBRES[key] ?? key) + (st ? ` · ${st}` : '');
  p.dbgText.setText(`${name}\n${key} ${a.currentFrame ? a.currentFrame.index - 1 : ''}${a.isPaused ? ' (quieto)' : ''}`);
  p.dbgText.setPosition(p.sprite.x, p.sprite.y - 470);
}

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
    #dbg-vuelo { position: fixed; z-index: 20; right: max(8px, env(safe-area-inset-right, 0px)); top: 50%; transform: translateY(-50%);
      width: min(210px, 34vw); max-height: calc(100% - 16px); overflow: auto; background: rgba(11,13,20,.88); color: #eee;
      border: 1px solid #3a3657; border-radius: 10px; font: 12px system-ui, sans-serif; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
    #dbg-vuelo b.t { color: #ffd166; letter-spacing: .08em; }
    #dbg-vuelo .row { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
    #dbg-vuelo button { font: 600 12px system-ui, sans-serif; color: #eee; background: #1c1a2b; border: 1px solid #3a3657; border-radius: 6px; padding: 5px 6px; cursor: pointer; }
    #dbg-vuelo button.on { background: #ffd166; color: #11121a; border-color: #ffd166; }
    #dbg-vuelo .sel button { flex: 1; }
    #dbg-vuelo .bn { flex-basis: 100%; color: #a49fc2; margin-bottom: -3px; }
    #dbg-vuelo input[type=range] { flex: 1; accent-color: #ffd166; min-width: 0; }
    #dbg-vuelo .v { width: 2.8em; text-align: right; color: #ffd166; font-weight: 700; }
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
    <h3>Zoom (solo para mirar): <span id="dbg-zoomv">1x</span></h3>
    <div class="row"><input id="dbg-zoom" type="range" min="0.3" max="2.5" step="0.05" value="1" aria-label="Zoom para mirar"><button data-a="zoom1">1x</button></div>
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
  // Cuadro VUELO, siempre a la vista (a la derecha): dibujo, muerte normal o fuerte y sus tres barras
  const vbox = document.createElement('div');
  vbox.id = 'dbg-vuelo';
  vbox.innerHTML = `
    <b class="t">VUELO AL MORIR</b>
    <div class="row sel">${VUELO_DIBUJOS.map(([k, n]) => `<button data-look="${k}">${n}</button>`).join('')}</div>
    <div class="row sel"><button data-kind="normal">Muerte normal</button><button data-kind="fuerte" title="Remate, pesado o poder">Muerte fuerte</button></div>
    ${VUELO_BARRAS.map(([k, n, lo, hi]) => `<div class="row"><span class="bn">${n}</span><input data-bar="${k}" type="range" min="${lo}" max="${hi}" step="0.05" value="1" aria-label="${n}"><span class="v" data-bv="${k}">1x</span><button data-reset="${k}">1x</button></div>`).join('')}
    <button data-reset="todo">Todo de este a 1x</button>`;
  document.body.append(btn, panel, quick, vbox);
  const $ = (sel) => panel.querySelector(sel);

  // que los toques sobre el panel no lleguen al juego
  for (const el of [btn, panel, quick, vbox]) for (const ev of ['pointerdown', 'pointerup', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation());

  const side = () => (lado || (Math.random() < 0.5 ? -1 : 1));
  const playing = () => scene()?.mode === 'playing';

  // Aparece un enemigo sin el límite por lado del juego; 'offset' lo corre hacia afuera (para los que entran juntos)
  function spawn(key, s = side(), offset = 0) {
    const gs = scene(), [type, look] = VARIANTES[key] ?? [key];
    // con dibujo fijo (Z Urbano, Z Alto): el juego elige el dibujo con nextLook
    const nextLook = gs.nextLook;
    if (look) gs.nextLook = (k, looks) => (looks.includes(look) ? look : nextLook.call(gs, k, looks));
    let e;
    try { e = new Enemy(gs, s, type, ENEMY_TYPES[type], gs.mods()); } finally { gs.nextLook = nextLook; }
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
    (key === 'boss' ? e.type.boss : key === 'pinza' ? e.type.grab
      : VARIANTES[key] ? e.typeKey === VARIANTES[key][0] && e.look === VARIANTES[key][1] : e.typeKey === key));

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

  // Zoom solo para mirar: GameScene lo multiplica al zoom de siempre (viewZoom), sin cambiar el juego
  const setZoom = (v) => {
    const z = Math.round(Math.max(0.3, Math.min(2.5, +v)) * 100) / 100, gs = scene();
    if (gs) gs.viewZoom = z;
    $('#dbg-zoom').value = z;
    $('#dbg-zoomv').textContent = z.toString().replace('.', ',') + 'x';
  };
  $('#dbg-zoom').addEventListener('input', (e) => setZoom(e.target.value));

  // Vuelo al morir: cambia ENEMY.flyMul en vivo (vale para el próximo que muera)
  const vuelo = {};
  const fresh = () => ({ dist: 1, alt: 1, time: 1 });
  for (const [look] of VUELO_DIBUJOS) vuelo[look] = { normal: { ...fresh(), ...ENEMY.flyMul?.[look]?.normal }, fuerte: { ...fresh(), ...ENEMY.flyMul?.[look]?.fuerte } };
  // lo guardado vale solo mientras config.js no cambie (si se pasaron valores nuevos a config.js, mandan esos)
  const baseVuelo = JSON.stringify(vuelo);
  try {
    const saved = JSON.parse(localStorage.getItem(VUELO_KEY) || '{}');
    if (saved.base === baseVuelo) {
      for (const [look, m] of Object.entries(saved.vals ?? {})) {
        for (const kind of ['normal', 'fuerte']) if (vuelo[look] && m?.[kind]) Object.assign(vuelo[look][kind], m[kind]);
      }
    }
  } catch { /* nada guardado */ }
  ENEMY.flyMul = vuelo;
  const saveVuelo = () => localStorage.setItem(VUELO_KEY, JSON.stringify({ base: baseVuelo, vals: vuelo }));
  let vLook = VUELO_DIBUJOS[0][0], vKind = 'normal';
  const vq = (sel) => vbox.querySelector(sel);
  const fmt = (n) => n.toString().replace('.', ',') + 'x';
  const showVuelo = () => {
    vbox.querySelectorAll('[data-look]').forEach((b) => b.classList.toggle('on', b.dataset.look === vLook));
    vbox.querySelectorAll('[data-kind]').forEach((b) => b.classList.toggle('on', b.dataset.kind === vKind));
    for (const [k] of VUELO_BARRAS) { const n = vuelo[vLook][vKind][k]; vq(`[data-bar="${k}"]`).value = n; vq(`[data-bv="${k}"]`).textContent = fmt(n); }
  };
  const setBar = (k, v) => {
    const [, , lo, hi] = VUELO_BARRAS.find((b) => b[0] === k);
    vuelo[vLook][vKind][k] = Math.round(Math.max(lo, Math.min(hi, +v)) * 100) / 100;
    saveVuelo();
    showVuelo();
  };
  vbox.querySelectorAll('[data-bar]').forEach((el) => el.addEventListener('input', (e) => setBar(el.dataset.bar, e.target.value)));
  vbox.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.look) vLook = b.dataset.look;
    else if (b.dataset.kind) vKind = b.dataset.kind;
    else if (b.dataset.reset === 'todo') { for (const [k] of VUELO_BARRAS) vuelo[vLook][vKind][k] = 1; saveVuelo(); }
    else if (b.dataset.reset) return setBar(b.dataset.reset, 1);
    showVuelo();
  });
  showVuelo();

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
      case 'zoom1': setZoom(1); break;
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
    animLabel(gs);
  });
  setInterval(() => { if (!panel.hidden) status(); }, 500);
  game.events.on('mode', () => { hook(); for (const k in waits) waits[k] = NEXT_DELAY; status(); });
}
