# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Qué es

Juego de pelea de dos botones (género "one-finger brawler"): el personaje está fijo en el centro de la pantalla y los enemigos entran por izquierda y derecha. Toque en la mitad izquierda/derecha de la pantalla, o flecha ←/→, = atacar hacia ese lado. Textos del juego y comentarios del código en español rioplatense.

Plataforma: navegador (PC y celular), horizontal. Alto fijo 1080; el **ancho `W` se calcula al cargar** según la proporción de pantalla (`calcWidth()` en `config.js`: 1920 en 16:9, hasta 2.4:1 en celulares) para ocupar todo el ancho sin franjas. Todo lo que se posiciona horizontalmente debe usar `W`, nunca 1920. Si la proporción cambia (girar el celular) `main.js` recarga la página, pero nunca en medio de una partida. A futuro se empaquetaría para Google Play / App Store, así que nada debe depender solo de teclado o de APIs exclusivas de escritorio.

## Comandos

- `jugar.bat` (doble clic): instala dependencias si faltan y corre `npm run dev` (Vite con `--open --host`, accesible desde el celular en la misma red).
- `npm run serve`: Vite en el puerto fijo 5173 sin abrir navegador (lo usa `.claude/launch.json` para el Browser pane).
- `npm run atlas [carpeta]`: junta las páginas exportadas (`duki_atlas_N.json/webp` + `duki_anims.json`, por defecto de `anim/prototipo2/assets`) en el multiatlas `public/assets/duki.json`. Correrlo cada vez que se re-exportan animaciones.
- `npm run build`: genera `dist/`. Con `base: './'` las rutas son relativas, así sirve igual en GitHub Pages y en Capacitor.
- Al simular no reemplazar `Math.random` mientras se crean objetos de Phaser: genera claves de textura repetidas ("Texture key already in use") y los textos fallan. Los popups tampoco se liberan al simular (sus tweens van con el reloj real): después de muchas corridas recargar la página.
- No hay tests ni linter. Para probar lógica sin depender del framerate: `window.__game.step(time, delta)` avanza frames a mano (arrancar `time` desde `__game.loop.time`, si no el reloj salta), y `__game.scene.getScene('game').onInput(-1|1|0)` simula toques (0 = empezar/reintentar).
- **Versión**: `package.json` `version` + commit corto se muestran abajo en pantalla (`__APP_VERSION__`, definido en `vite.config.js`). Subir la versión en cada actualización publicada.
- `?debug` en la URL muestra fps, intervalo de aparición y multiplicadores de dificultad.
- `?canvas` fuerza el render por Canvas: con el Browser pane oculto WebGL falla ("Framebuffer status: Incomplete Attachment") y el loop no avanza solo, así que hay que cargar con `?canvas` y avanzar el arranque a mano con `__game.step`.

## Arquitectura

- `src/config.js`: **todos** los números de gameplay (alcance, ventanas del combo, tipos de enemigo, curva de dificultad, cámara). Ajustar balance acá, no en el código.
- `GameScene` es el dueño del estado de la partida (modo `ready|intro|playing|over`, vidas, combo, puntaje, spawner, cámara). Los enemigos le avisan cuando su golpe conecta con `scene.enemyStrikes(enemy)`.
- Golpes del jugador: `onInput` elige el golpe, calcula el paso/acomodo para que la punta calce en `enemy.front()`, y lo deja en `pending` con el enemigo `locked`; `resolveHit` aplica daño/empujón/efectos cuando la animación llega a su `contactFrame`. Un toque nuevo resuelve el pendiente al instante. Durante un remate (`finisherActive`/`slowUntil`, dura toda la animación) enemigos y spawner reciben `dt * COMBO.slowmo` y el jugador es invulnerable.
- `BootScene.measureStrikes` mide del atlas `contactFrame`, `reach` y `frameCount` de cada golpe y calcula `PLAYER.attackRange` (muta los objetos de `config.js`).
- `UIScene` corre en paralelo y no se ve afectada por el zoom/corrimiento de la cámara del juego. Se comunica solo por eventos en `game.events`: `hud`, `mode`, `hurt`, `finisher`, `power`, `powerReady`, `powerBlast`, `muted`, `rage`, `grab`, `boss`, `wave`, `challenges`, `challengeDone`.
- `systems/Audio.js` (`sound`): todo el audio está **sintetizado con Web Audio** (música techno dura estilo 90s a 150 BPM con secuenciador propio — bombo en negras, bajo rolling, línea ácida tipo 303 y stabs rave en un loop de 8 compases — + efectos). Phaser tiene el audio desactivado. `sound.unlock()` se llama en el primer toque/tecla (requisito de los navegadores). En cámara lenta la música baja tempo/tono y se filtra (`setMusicState('slow')`).
- `Enemy` es una máquina de estados (`approach → attack → recover`, `hurt`, `dead`, más `block`, `feint`, `throw`, `jump`, `grab` según el tipo) dibujada con Graphics (placeholder). Por lado hacen fila: `GameScene.update` ordena por distancia y solo el primero puede atacar.
- `entities/Props.js`: lo que no es enemigo pero se toca del lado donde está, en `GameScene.props`: `Bottle` (del tirador), `Bystander` (fan) y `Heart`. Prioridad de un toque: botella que viene → enemigo al alcance → corazón/fan → golpe al aire.
- `systems/Background.js`: capas con `scrollFactor` distinto; el parallax sale de que la cámara se corre hacia el lado del último ataque (`CAMERA.shift`). El zoom fija la altura `CAMERA.focusY` ajustando `scrollY`.
- `public/assets/`: multiatlas que usa el juego, generado con `npm run atlas`. `BootScene` crea una animación por cada entrada de `duki_anims.json` (`counts`).
- `anim/prototipo/` y `anim/prototipo2/`: prototipos de animación del usuario (JS clásico, abren con doble clic gracias al atlas embebido en `duki_atlas.js`). Son la fuente de los atlas y referencia; el juego no los carga.

## Assets

- Animaciones actuales (de `anim/prototipo2/assets`, sourceSize 477x428, frames `nombre_000`): `idle` (loop 12fps), `walk_start`/`walk`/`walk_end` (24fps, caminata a 220 px/s para que no patinen los pies), `jab`, `cross`, `upper1` (exagerado), `upper2` (realista), `kick1` (frontal), `kick2` (circular), `kickfin` (giratoria), todas a 24fps.
- Frame de contacto = frame de mayor extensión (`spriteSourceSize.x + w`); se mide solo al cargar. Valores actuales: jab 4 (alcance 205 px desde los pies), cross 4 (215), upper1 16 (228), upper2 13 (170), kick1 10 (319), kick2 15 (322), kickfin 26 (327).
- `anim/idle|jab|kick` (PNG sueltos) y `anim/prototipo` son la primera exportación, ya reemplazada. Los `.mov` de `anim/` son videos fuente y están en `.gitignore`.
- **Velocidad de animación**: en Phaser `sprite.play('clave')` sin `timeScale` hereda el `timeScale` de la animación anterior. Siempre pasar la velocidad (`play({ key, timeScale })`); para el idle usar `Player.idle()`, si no queda con la velocidad del último golpe.
- **Pivote**: `pivot` de `duki_anims.json` (≈0.308, 0.984) cae en los pies. El sprite mira a la derecha; al espejar con `setFlipX` hay que usar origin `1 - pivot.x`, si no el personaje salta de lugar.
- `modelos/`: hojas de referencia de estilo (no se usan en el juego). Solo el atuendo floral tiene animaciones.
- No hay arte de enemigos todavía: se usan placeholders (formas con color por tipo) hasta que haya sprites.

## Diseño acordado (fuente de verdad para el gameplay)

- **Vidas**: 3. Cada golpe enemigo que conecta quita una. Al llegar a 0 → game over → reiniciar el loop.
- **Ataque del jugador**: cada toque es un golpe. La **distancia** elige el tipo (enemigo cerca → puños, lejos → patadas); cada tipo **alterna** siempre sus variantes (jab/cross = una mano y la otra; frontal/circular); el **timing** entre toques arma la cadena que habilita el remate.
- **Remates**: si el golpe va a matar y es el 3º o más de la cadena, sale uppercut (puño, versión 1 o 2 al azar) o patada giratoria. La cámara lenta es **solo a veces** (`COMBO.slowChance`, con al menos `slowMinGap` s entre una y otra; seguro si pasaron `slowMaxGap` s, y en el primer remate de la partida): en ese caso se ven **completos**, con el resto del mundo en cámara lenta, zoom y franjas de cine, y el jugador no puede recibir golpes. Si no, el mismo remate sale a velocidad normal (`HEAVY.contactTime`). La patada giratoria vuela a todos los enemigos pegados detrás del primero. En el código, `strike.slow` marca el remate en cámara lenta (y el poder).
- **Golpe pesado**: cada `HEAVY.every` (4) golpes seguidos de la cadena sale uppercut o giratoria a velocidad normal aunque no mate (`strike.heavy`, daño `HEAVY.damage`, la giratoria también barre).
- **Alcance**: cada golpe tiene su alcance real (medido del atlas). Si el enemigo queda lejos para ese golpe, Duki da un paso corto (máx. `COMBO.maxStep`) y vuelve al centro; si queda demasiado cerca, el enemigo se corre un poco hacia atrás. Si no hay nadie, el golpe sale al aire y el jugador queda vulnerable un instante (castigo).
- **Impacto sincronizado**: no se saltean frames: la animación se **acelera** hasta el contacto (`contactTime`, ~0,07-0,09 s) y después sigue a `recoverSpeed`; así los frames quedan para la cámara lenta. El daño se aplica en el frame de contacto, con el enemigo congelado mientras tanto. La animación nunca bloquea el siguiente toque. El empujón se limita para que el enemigo no salga del alcance.
- **Sin entrada caminando**: Duki arranca en el centro. Las animaciones `walk*` están cargadas pero sin uso.
- **Golpe al aire**: uno suelto solo corta el combo. **Errar seguido** (`SPAM.whiffs` en `SPAM.window` s) hace **trastabillar** a Duki `SPAM.stumbleTime` s sin poder pegar: es el castigo al spam.
- **Fans** (`BYSTANDER`): cruzan a sacarse una foto (remera blanca, cartel FAN). Sobre todo aparecen por **spam**: al trastabillar entra uno corriendo del lado que tocabas; si no, muy de vez en cuando (`chance`, como mucho uno cada `cooldown` s). Solo reciben el golpe si no hay ningún enemigo al alcance de ese lado; pegarles saca combo, poder y puntos.
- **Golpe perfecto** (`PERFECT`): pegarle a un enemigo en los primeros `window` s de su ataque da puntos y poder extra.
- **Corazón** (`HEART`): a veces, al matar, si te falta vida; se agarra tocando su lado.
- **Jefe** (`BOSS`, tipo `boss`) cada `BOSS.every` muertes, con barra de vida abajo. Se espera a que se vacíe la pantalla y entra **solo**; recién cuando le queda `minionsBelow` de la vida se suman enemigos de a uno, cada vez más seguido. Tiene guardia de 3, amagues en cada vuelta y armadura (mientras pega, recién `armorHits` golpes comunes lo frenan; un pesado siempre). Mientras está, aparecen menos enemigos.
- **Oleadas** (`WAVE`): cada `every` muertes `rest` s de respiro (también al derrotar al jefe), cartel "OLEADA N" y cambio de color del fondo (rectángulo con `scrollFactor 0` en depth 3.9, entre la pared y la calle).
- **Desafíos** (`CHALLENGES`): **desactivados** (`enabled: false`) y sin nada en pantalla, porque el usuario quiere que el juego se aprenda jugando, no leyendo. La lógica queda (`GameScene.bump(stat, value?)` suma o fija el máximo de una estadística).
- **Sin textos que expliquen**: nada de carteles de tutorial ni instrucciones durante la partida; cada mecánica se tiene que entender jugándola.
- **Presentación de tipos especiales** (los que tienen `intro: true`): la primera vez en la partida se espera a que se vacíe la pantalla y entra **solo**, sin texto; no aparece nadie más hasta derrotarlo (`GameScene.presenting`). Después entra al sorteo, pero nunca hay dos del mismo tipo especial vivos a la vez. Orden por `unlockKills`: corredor 5, amagador 8, guardia 14, tirador 20, saltarín 28, agarrador 36, duro 42, bruto 55.
- **Golpe recibido**: temblor fuerte, destello rojo en toda la pantalla (dos pulsos), parpadeo rápido e invulnerabilidad exactamente ese tiempo.
- **Arranque**: pantalla de inicio en negro total con título, instrucciones resumidas (4 renglones) y ayuda de PC. Al tocar, el negro y el texto se funden mientras la cámara se aleja desde muy cerca (`CAMERA.introZoom`) hasta `baseZoom` (modo `intro`); al terminar aparece el cartel **FIGHT!** con su golpe de sonido y empieza la partida.
- **Tweens y simulación**: los tweens de Phaser avanzan con el reloj real, no con `__game.step`; al simular, las animaciones de UI (fundidos, carteles) van a parecer atrasadas.
- **Barra de PODER** (arriba al centro): se carga con cada golpe que conecta (`POWER.perHit`, más extra por muerte). Llena, se dispara **manteniendo apretados los dos lados a la vez** `POWER.holdTime` s (antes era tocarlos casi a la vez y salía solo al tocar rápido de un lado al otro; en PC también espacio/flecha arriba). `GameScene` recuerda qué lados están apretados (`held` por dedo, `keysHeld` por tecla): patada giratoria en cámara lenta **sin franjas de cine**: la cámara se acerca (`powerZoomIn`), en el impacto termina la cámara lenta, se aleja más que lo normal (`powerZoomOut`) mientras todos los enemigos en pantalla salen volando en direcciones distintas, y vuelve al zoom normal (`GameScene.powerZoom`).
- **Cámara lenta** (remate o poder): zoom extra según cuántos enemigos hay en pantalla (más enemigos → más cerca, `CAMERA.slowZoomMin..Max` ± azar), inclinación de cámara al azar de 2° a 7° y corrimiento hacia el lado del golpe.
- **Sonido**: música techno dura de los 90, frenética, efectos de swing/impacto/daño, y efecto de "cinta que se frena" al entrar en cámara lenta. M silencia.
- **Enemigos**: personas hostiles que entran caminando o corriendo directo hacia el jugador; al llegar pegan, y el tiempo de su golpe es el de una piña/patada natural (sin "carga" telegrafiada aparte). Golpearlos durante ese tiempo los interrumpe. El último tramo lo hacen embistiendo (`ENEMY.rushDist`/`rushMul`), así el tiempo entre que entran en alcance y pegan es corto.
- **Balance**: el bot humano (decide en el momento del toque, cada 0,18-0,32 s; termina al guardia que está en `block`; zafa del agarre) aguanta ~90 s perdiendo 1-3 vidas; tocar sin parar alternando lados (un toque cada 70 ms) muere entre los 41 y 60 s pegándole a 16-17 fans (antes del tropezón y los fans aguantaba 90 s). Para medir dificultad hay un bot "humano" de referencia (reacción 0,18-0,32 s, 8% de toques al lado equivocado) simulado con `__game.step`; con los valores actuales pierde vidas antes de los 45 s.
- **Furia** (`RAGE`): se activa sola cuando te **rodean de cerca** (`closeTotal` enemigos a menos de `closeDist`, con al menos uno de cada lado, durante `surroundTime` s; los que recién entran a pantalla no cuentan), dura `duration` s (cada muerte la estira hasta `maxDuration`) y tiene `cooldown`. Duki pega `speed` veces más rápido, el mundo va a `worldMul`, un poco de zoom, estela de fantasmas rojos (`Player.ghost`: copia del cuadro actual con blend ADD), bordes rojos que laten, cartel ¡FURIA! y música más rápida/aguda (`sound.rage`).
- **Enemigos con comportamiento**: `guard` se cubre (antebrazo levantado): hay que darle `guardHits` (2-3) golpes comunes seguidos para romper la guardia (no hacen daño; queda `ENEMY.guardOpen` s abierta). Cada golpe bloqueado lo deja en estado `block` con un "!": si pegás para el otro lado o no le volvés a pegar en `counterWindow` s, contraataca rápido (`counterTime`). Pesados, remates y poder la rompen de una y pegan; mientras ataca no está cubierto. `feint` amaga (`feints` veces): frena justo afuera del alcance (`attackRange + feintMargin`) y hace la carga de un golpe; si tocás, pegás al aire y se corta el combo.
- **Más enemigos con comportamiento**: `thrower` se queda a `ENEMY.throwDist` tirando botellas (tocás su lado cuando viene y se la devolvés; si no, te pega) y cuando se le acaban entra a pegar. `jumper` a `jumpDist` salta por encima de Duki y cae del otro lado (en el aire no se le puede pegar). `grabber`: entra **en pinza** con un normal del lado contrario (`GameScene.pincer`, que llega `GRAB.pincerDelay` s después: si pegara primero, la invulnerabilidad haría fallar el agarre) y su golpe aguanta un golpe común (`armorHits: 2`). Si conecta te agarra; hay que tocar `GRAB.taps` veces en `GRAB.time` s o te pega (mientras, los demás no atacan).
- **Categorías de enemigo** por resistencia: normales mueren con 2-3 golpes; otras categorías con el doble o el triple. Cada golpe los empuja un poco hacia atrás. Valores a balancear jugando.
- **Dificultad progresiva**: cada vez menos tiempo entre apariciones, enemigos más rápidos y más duros.
- **Progreso**: puntaje con multiplicador por combo + récord guardado en `localStorage`. Partida infinita.
- **Look 2D/2.5D**: fondo en capas con parallax (cielo/skyline, edificios, calle, primer plano por delante). Como el jugador no se desplaza, la cámara se corre levemente hacia el lado del ataque para generar el parallax. Zoom de impacto por golpe, zoom progresivo con el combo y zoom dramático en remates/pérdida de vida. Frames de Duki ~420 px de alto: no pasar de ~1.3x de zoom sin re-exportar a mayor resolución.

## Publicación

Repo público `PabloForconi/dk-fter`. Cada push a `main` dispara `.github/workflows/deploy.yml`, que compila y publica en `https://pabloforconi.github.io/dk-fter/` para que testeen otras personas. **No publicar (commit/push) hasta que el usuario diga "publicá"**: se acumulan varios ajustes probados en local y se publican juntos, subiendo la versión una vez. Más adelante, Capacitor para Google Play / App Store reusando el mismo build.

## Git / GitHub

Ver instrucciones globales del usuario (cuenta PabloForconi, clave SSH `~/.ssh/DesktopPablo` configurada por repo con `core.sshCommand`, sin atribución a Claude en commits ni PRs).
