# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Qué es

Juego de pelea de dos botones (género "one-finger brawler"): el personaje está fijo en el centro de la pantalla y los enemigos entran por izquierda y derecha. Toque en la mitad izquierda/derecha de la pantalla, o flecha ←/→, = atacar hacia ese lado. Textos del juego y comentarios del código en español rioplatense.

Plataforma: navegador (PC y celular), horizontal 1920x1080 con `Phaser.Scale.FIT`. A futuro se empaquetaría para Google Play / App Store, así que nada debe depender solo de teclado o de APIs exclusivas de escritorio.

## Comandos

- `jugar.bat` (doble clic): instala dependencias si faltan y corre `npm run dev` (Vite con `--open --host`, accesible desde el celular en la misma red).
- `npm run serve`: Vite en el puerto fijo 5173 sin abrir navegador (lo usa `.claude/launch.json` para el Browser pane).
- `npm run build`: genera `dist/`. Con `base: './'` las rutas son relativas, así sirve igual en GitHub Pages y en Capacitor.
- No hay tests ni linter. Para probar lógica sin depender del framerate: `window.__game.step(time, delta)` avanza frames a mano, y `__game.scene.getScene('game').onInput(-1|1|0)` simula toques (0 = empezar/reintentar).
- `?debug` en la URL muestra fps, intervalo de aparición y multiplicadores de dificultad.

## Arquitectura

- `src/config.js`: **todos** los números de gameplay (alcance, ventanas del combo, tipos de enemigo, curva de dificultad, cámara). Ajustar balance acá, no en el código.
- `GameScene` es el dueño del estado de la partida (modo `ready|playing|over`, vidas, combo, puntaje, spawner, cámara). Los enemigos le avisan cuando su golpe conecta con `scene.enemyStrikes(enemy)`.
- `UIScene` corre en paralelo y no se ve afectada por el zoom/corrimiento de la cámara del juego. Se comunica solo por eventos en `game.events`: `hud`, `mode`, `hurt`.
- `Enemy` es una máquina de estados (`approach → attack → recover`, `hurt`, `dead`) dibujada con Graphics (placeholder). Por lado hacen fila: `GameScene.update` ordena por distancia y solo el primero puede atacar.
- `systems/Background.js`: capas con `scrollFactor` distinto; el parallax sale de que la cámara se corre hacia el lado del último ataque (`CAMERA.shift`). El zoom fija la altura `CAMERA.focusY` ajustando `scrollY`.
- `public/assets/`: atlas que usa el juego (copiado de `anim/prototipo/assets`). Si se regeneran las animaciones, volver a copiarlo.
- `anim/prototipo/`: prototipo viejo de animaciones (JS clásico, abre con doble clic gracias al atlas embebido en `duki_atlas.js`). Queda como referencia, el juego no lo usa.

## Assets

- `anim/idle`, `anim/jab`, `anim/kick`: frames PNG sueltos (fuente). Idle 48 frames @12fps en loop, jab 13 @24fps, kick 31 @24fps.
- `anim/prototipo/assets/duki_atlas.{png,webp,json}`: los mismos frames empaquetados. Nombres `idle_000`, `jab_012`, `kick_030`. Frames recortados (trimmed) con `sourceSize` común de 465x424.
- **Pivote**: `meta.pivot` del atlas (≈0.303, 0.993) cae en los pies. El sprite mira a la derecha; al espejar con `setFlipX` hay que usar origin `1 - pivot.x`, si no el personaje salta de lugar.
- `modelos/`: hojas de referencia de estilo (no se usan en el juego). Solo el atuendo floral tiene animaciones.
- No hay arte de enemigos todavía: se usan placeholders (formas con color por tipo) hasta que haya sprites.

## Diseño acordado (fuente de verdad para el gameplay)

- **Vidas**: 3. Cada golpe enemigo que conecta quita una. Al llegar a 0 → game over → reiniciar el loop.
- **Ataque del jugador**: cada toque es un golpe. El golpe elegido (piña o patada) depende del tiempo entre toques, encadenando un combo; esperar demasiado reinicia el combo. Las ventanas de tiempo van en configuración para ajustarlas jugando.
- **Alcance**: hay una zona de alcance a cada lado. Si al tocar no hay enemigo en alcance de ese lado, el golpe sale al aire y el jugador queda vulnerable un instante (castigo).
- **Respuesta inmediata**: el impacto se resuelve al tocar; la animación no debe bloquear el siguiente input (la patada dura ~1.3 s a 24fps, demasiado para este género — acelerarla o cortarla).
- **Enemigos**: personas hostiles que entran caminando o corriendo directo hacia el jugador; al llegar pegan, y el tiempo de su golpe es el de una piña/patada natural (sin "carga" telegrafiada aparte). Golpearlos durante ese tiempo los interrumpe.
- **Categorías de enemigo** por resistencia: normales mueren con 2-3 golpes; otras categorías con el doble o el triple. Cada golpe los empuja un poco hacia atrás. Valores a balancear jugando.
- **Dificultad progresiva**: cada vez menos tiempo entre apariciones, enemigos más rápidos y más duros.
- **Progreso**: puntaje con multiplicador por combo + récord guardado en `localStorage`. Partida infinita.
- **Look 2D/2.5D**: fondo en capas con parallax (cielo/skyline, edificios, calle, primer plano por delante). Como el jugador no se desplaza, la cámara se corre levemente hacia el lado del ataque para generar el parallax. Zoom de impacto por golpe, zoom progresivo con el combo y zoom dramático en remates/pérdida de vida. Frames de Duki ~420 px de alto: no pasar de ~1.3x de zoom sin re-exportar a mayor resolución.

## Publicación

Repo público `PabloForconi/dk-fter`. Cada push a `main` dispara `.github/workflows/deploy.yml`, que compila y publica en `https://pabloforconi.github.io/dk-fter/` para que testeen otras personas. Más adelante, Capacitor para Google Play / App Store reusando el mismo build.

## Git / GitHub

Ver instrucciones globales del usuario (cuenta PabloForconi, clave SSH `~/.ssh/DesktopPablo` configurada por repo con `core.sshCommand`, sin atribución a Claude en commits ni PRs).
