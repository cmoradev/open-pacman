# SPEC 01 — Cuatro fantasmas clásicos con liberación escalonada

> **Status:** Approved
> **Depends on:** ninguno
> **Date:** 2026-12-03
> **Objective:** Añadir cuatro fantasmas con personalidades y colores clásicos que esperan en la pen y se liberan uno cada 2 segundos.

## Por qué esta spec existe

Hoy el juego tiene dos fantasmas que salen de la pen al instante y solo usan dos comportamientos. Esta spec reemplaza ese arranque por el patrón clásico: cuatro fantasmas con identidad propia, una espera visible y una liberación escalonada que da tiempo al jugador.

## Alcance

**In:**

- Cuatro fantasmas definidos en `GHOST_STARTS` (`js/maze.js`) con posición, personalidad, color y momento de liberación.
- Espera visible dentro de la pen: los fantasmas no liberados permanecen quietos en su celda.
- Liberación secuencial en tiempo real: el primero al instante y los siguientes cada 2 segundos, en el orden rojo → rosa → cian → naranja.
- Cuatro personalidades clásicas simplificadas: persecución directa, emboscada, flanqueo y tímido.
- Salida determinista de la pen: mientras `escaped` sea `false`, las cuatro personalidades apuntan a la puerta y la cruzan antes de retomar su objetivo normal.
- Puerta de la pen de un solo sentido para los fantasmas: se puede cruzar de dentro hacia fuera, nunca al revés.
- Al perder una vida, Pac-Man vuelve al inicio y los fantasmas conservan posición, dirección y estado de liberación.
- Color de cada fantasma tomado de sus datos, no del índice del array.
- Comentarios nuevos en español, siguiendo el estilo del proyecto.

**Out of scope (para futuras specs):**

- Ciclos de dispersión y persecución (scatter/chase) del original.
- Modo asustado, power pellets y comer fantasmas.
- Protección o invulnerabilidad tras perder una vida.
- Fase guionizada completa de salida con un recorrido fijo celda a celda: solo se añade el objetivo puerta mientras el fantasma no haya salido.
- Movimiento con delta time para Pac-Man o para los fantasmas.
- Cambios de velocidad, laberinto, dots, túnel o condiciones de victoria/derrota.
- HUD nuevo, sonidos, menús o pantallas adicionales.
- Nuevos archivos JS, módulos, build o tooling.

## Modelo de datos

Se amplía `GHOST_STARTS` en `js/maze.js` a cuatro entradas. Los cuatro esperan en la fila central de la pen, `y = 14`.

```js
// js/maze.js
const GHOST_STARTS = [
  { x: 12, y: 14, kind: 'chaser',   color: '#ff0000', releaseAtMs: 0 },    // Blinky
  { x: 13, y: 14, kind: 'ambusher', color: '#ffb8ff', releaseAtMs: 2000 }, // Pinky
  { x: 14, y: 14, kind: 'flanker',  color: '#00ffff', releaseAtMs: 4000 }, // Inky
  { x: 15, y: 14, kind: 'shy',      color: '#ffb852', releaseAtMs: 6000 }, // Clyde
];
```

`createGame()` añade estos campos a la partida y a cada fantasma. Los campos `x`, `y`, `dir` y `speed` ya existen y no cambian.

```js
// Campos nuevos del objeto que devuelve createGame()
{
  elapsedMs: 0,      // reloj de la partida; solo avanza mientras state === 'playing'
  lastFrameMs: null, // timestamp del frame anterior; null en la primera actualización
  ghosts: [{
    x, y, dir: 'up', speed: 0.1,
    kind, color, releaseAtMs,
    released: false, // ya le tocó salir
    escaped: false,  // ya cruzó la puerta; no puede volver a entrar
  }],
}
```

### Reglas de las IAs

| `kind`     | Fantasma | Color  | Objetivo                                                                                              |
| ---------- | -------- | ------ | ----------------------------------------------------------------------------------------------------- |
| `chaser`   | Blinky   | Rojo   | Celda actual de Pac-Man.                                                                              |
| `ambusher` | Pinky    | Rosa   | Celda de Pac-Man más 4 celdas en su dirección actual.                                                 |
| `flanker`  | Inky     | Cian   | Reflejo de Blinky respecto de un punto 2 celdas delante de Pac-Man: `2 * (P + 2d) - B`.               |
| `shy`      | Clyde    | Naranja | Pac-Man si su distancia Manhattan es mayor que 8; si es 8 o menos, la dirección que más se aleja.     |

- Cada fantasma decide solo al llegar a un centro de celda, como hoy.
- Las direcciones candidatas excluyen la reversa. Si no hay ninguna, se permite la reversa.
- Se elige la candidata con menor distancia Manhattan al objetivo. Clyde invierte el criterio cuando huye.
- Los empates se resuelven en el orden `left`, `right`, `up`, `down`.
- Inky busca a Blinky por `kind === 'chaser'`. Si no lo encuentra, usa la celda de Pac-Man como referencia.
- El objetivo puede caer fuera del laberinto; la distancia Manhattan se calcula igual.
- Mientras `escaped === false`, el objetivo de las cuatro personalidades es la puerta `(13, 12)`. Al llegar a la fila 11, `escaped` pasa a `true` y recuperan su objetivo normal.
- Un fantasma con `released === false` no decide ni se mueve.

### Reglas de liberación y puerta

- `update(game, nowMs)` recibe el timestamp de `requestAnimationFrame` desde `js/main.js`.
- En la primera actualización, `lastFrameMs` es `null`: se guarda `nowMs` y el delta es 0.
- En las siguientes, `elapsedMs` acumula el delta real. El delta se limita a 100 ms para que una pestaña en segundo plano no libere a todos los fantasmas de golpe.
- Un fantasma pasa a `released = true` cuando `elapsedMs >= releaseAtMs`. Con `releaseAtMs = 0`, Blinky se libera en la primera actualización.
- `elapsedMs`, `released` y `escaped` no se reinician al perder una vida. Solo se reinician en `createGame()`, es decir, al empezar o reiniciar la partida.
- La puerta son los tiles de valor 3. `canMove` recibe un parámetro `allowDoor`: `false` para Pac-Man y `!g.escaped` para fantasmas.
- `escaped` cambia a `true` la primera vez que el fantasma queda alineado en la fila 11, la inmediatamente superior a la puerta. Desde entonces la puerta es muro para él.
- Los fantasmas no liberados se dibujan en su celda de espera, sin animación de movimiento.

## Plan de implementación

1. En `js/maze.js`, reemplazar las dos entradas de `GHOST_STARTS` por las cuatro del modelo de datos, con `kind`, `color` y `releaseAtMs`. Verificación manual: cargar la página y comprobar que aparecen cuatro fantasmas y que la consola no muestra errores.
2. En `js/game.js` y `js/main.js`, añadir `elapsedMs`, `lastFrameMs`, `released` y `escaped`. Pasar el timestamp de `requestAnimationFrame` a `update` y mover solo los fantasmas liberados. Verificación manual: al iniciar, solo se mueve Blinky; hacia los 2, 4 y 6 segundos se liberan Pinky, Inky y Clyde.
3. En `js/game.js`, sustituir la decisión actual por las cuatro personalidades: `chaser`, `ambusher`, `flanker` y `shy`, con la selección por distancia Manhattan y el desempate indicado. Mientras `escaped` sea `false`, usar la puerta `(13, 12)` como objetivo y marcar `escaped` al llegar a la fila 11. Verificación manual: con Pac-Man quieto en `(13, 23)`, los cuatro fantasmas salen de la pen y después muestran su personalidad.
4. En `js/game.js`, hacer la puerta de un solo sentido: extender `canMove` con `allowDoor` y usar `!g.escaped` para fantasmas. Verificación manual: un fantasma que ya salió no vuelve a entrar; Pac-Man sigue bloqueado por la puerta.
5. En `js/game.js`, cambiar `resetPositions` para que solo reposicione a Pac-Man y no toque a los fantasmas. Verificación manual: perder una vida y comprobar que Pac-Man reaparece en `(13, 23)` mientras los fantasmas mantienen su posición y su horario de liberación.
6. En `js/render.js`, dibujar cada fantasma con `g.color` y eliminar la constante `GHOST_COLORS`. Verificación manual: los cuatro fantasmas muestran rojo, rosa, cian y naranja, respectivamente.

## Criterios de aceptación

- [ ] La página carga sin errores en la consola.
- [ ] Al iniciar la partida se ven cuatro fantasmas en las celdas `(12, 14)`, `(13, 14)`, `(14, 14)` y `(15, 14)`, con colores rojo, rosa, cian y naranja en ese orden.
- [ ] Solo Blinky se mueve al inicio; Pinky, Inky y Clyde permanecen quietos en la pen.
- [ ] Entre la liberación de un fantasma y la del siguiente transcurren 2 segundos reales, con una tolerancia de ±0,2 segundos medida con cronómetro.
- [ ] El orden de liberación es Blinky, Pinky, Inky y Clyde.
- [ ] Con Pac-Man quieto en `(13, 23)`, cada fantasma liberado cruza la puerta y sale de la pen en menos de 3 segundos.
- [ ] Un fantasma que ya salió no vuelve a entrar en la pen.
- [ ] Pac-Man sigue sin poder cruzar la puerta.
- [ ] Al perder una vida, Pac-Man vuelve a `(13, 23)` y los fantasmas conservan posición, dirección y estado de liberación.
- [ ] Los fantasmas pendientes siguen liberándose según el horario original después de perder una vida.
- [ ] Al reiniciar la partida, los cuatro fantasmas vuelven a la pen y el ciclo de liberación empieza de nuevo.
- [ ] Blinky elige en cada cruce la dirección que reduce su distancia Manhattan a Pac-Man, sin reversa salvo en un callejón.
- [ ] Pinky apunta a 4 celdas por delante de la dirección actual de Pac-Man.
- [ ] Inky usa como objetivo el reflejo de Blinky respecto de un punto 2 celdas por delante de Pac-Man.
- [ ] Clyde persigue cuando está a más de 8 celdas de Pac-Man y se aleja cuando está a 8 o menos.
- [ ] Los fantasmas conservan la velocidad de `1/10` celda por frame y siguen girando solo en centros de celda.
- [ ] El túnel, los dots, el puntaje y las condiciones de victoria y derrota siguen funcionando igual.
- [ ] Comer un dot sigue sumando 10 puntos y los dots comidos no reaparecen hasta reiniciar.

## Decisiones

- **Sí:** cuatro IAs clásicas simplificadas con selección voraz por distancia Manhattan. Es fiel en personalidad y cabe en el motor actual, que no tiene pathfinding.
- **No:** IA clásica completa con modos scatter/chase y objetivos que cambian con el tiempo. Añade estado y reglas que esta spec no necesita.
- **Sí:** liberaciones en los milisegundos 0, 2000, 4000 y 6000. El primer fantasma presiona desde el inicio y el resto da margen creciente.
- **No:** esperar 2 segundos antes del primer fantasma. El usuario eligió presión inmediata.
- **Sí:** temporizador en tiempo real con el timestamp de `requestAnimationFrame`. Los 2 segundos se cumplen también en pantallas de 120 o 144 Hz.
- **No:** contar frames. A 60 fps coincide, pero en otras frecuencias la espera real cambia.
- **Sí:** limitar el delta del reloj a 100 ms. Evita que volver de una pestaña en segundo plano libere a los cuatro fantasmas a la vez.
- **Sí:** objetivo puerta mientras el fantasma no haya salido (`escaped === false`); después usa su personalidad normal. Evita que la persecución los deje orbitando dentro de la pen.
- **No:** fase guionizada completa con recorrido fijo celda a celda. Basta con sustituir el objetivo mientras están dentro.
- **Sí:** enmienda tras verificar que, con Pac-Man quieto en el inicio, la IA normal nunca elegía la puerta y los fantasmas quedaban orbitando. La spec original asumía que saldrían solos.
- **Sí:** puerta de un solo sentido para fantasmas, controlada por `escaped`. Evita que la IA de persecución los devuelva a la pen.
- **Sí:** conservar posición y liberación de los fantasmas al perder una vida. El usuario lo eligió y mantiene la presión.
- **No:** devolver a todos los fantasmas a la pen tras una muerte. Reiniciaría el ciclo y contradice la decisión anterior.
- **Sí:** color y personalidad dentro de `GHOST_STARTS`. El render deja de depender del orden del array.
- **No:** mantener `GHOST_COLORS` indexado en `render.js`. Se desincroniza en cuanto cambia el orden o el número de fantasmas.
- **Sí:** fila de cuatro en `y = 14`, de `x = 12` a `x = 15`. La salida por las columnas 13 y 14 queda cerca para todos.
- **Sí:** mantener la velocidad en `1/10` celda por frame para los cuatro. No altera el alineado de giros ni la dificultad base.

## Riesgos

| Riesgo                                                                 | Mitigación                                                                                                                   |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Los cuatro fantasmas apuntan a la misma puerta y pueden solaparse.       | No hay colisión entre fantasmas; se acepta el solapamiento visual.                                                           |
| Un fantasma conserva una posición cercana a Pac-Man y lo mata al reaparecer. | Se detecta en la verificación manual; una spec futura puede añadir invulnerabilidad breve tras perder una vida.              |
| El objetivo de Inky queda desviado mientras Blinky sigue en la pen.     | Se acepta como aproximación clásica; no impide jugar ni rompe el movimiento.                                                  |
| `escaped` se marca tarde o temprano y el fantasma vuelve a entrar.      | Se verifica visualmente en la puerta y se cubre con dos criterios de aceptación.                                              |
| Una pestaña en segundo plano acumula un delta enorme.                   | El delta se limita a 100 ms; como máximo se libera un fantasma por vuelta al primer plano.                                    |
| En pantallas de más de 60 Hz la liberación es real pero el movimiento es por frame. | Se documenta; migrar todo el movimiento a delta time queda fuera de esta spec.                                                |

## Qué no entra en esta spec

- Modos scatter/chase del Pac-Man original.
- Power pellets, modo asustado y comer fantasmas.
- Fase guionizada completa de salida con recorrido fijo.
- Invulnerabilidad o protección al reaparecer.
- Delta time para el movimiento de los actores.
- Cambios en laberinto, dots, túnel, puntaje o condiciones de fin de partida.
- HUD, sonidos, menús o pantallas nuevas.
- Nuevos archivos, módulos o tooling.

Cada uno de esos puntos, si llega, va en su propia spec.
