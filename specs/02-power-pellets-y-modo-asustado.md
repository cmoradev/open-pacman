# SPEC 02 — Power pellets y modo asustado

> **Status:** Approved
> **Depends on:** SPEC 01
> **Date:** 2026-12-03
> **Objective:** Añadir cuatro power pellets que, durante 6 segundos, ponen a los fantasmas en modo asustado, los hacen huir de Pac-Man y permiten comerlos con puntaje creciente.

## Por qué esta spec existe

La SPEC 01 dejó fuera explícitamente el modo asustado, las power pellets y comer fantasmas. El juego actual solo tiene una forma de perder vidas y ninguna de invertir la presión. Esta spec añade el ciclo clásico de riesgo y recompensa usando el motor de decisión que ya existe, sin pathfinding ni cambios de arquitectura.

## Alcance

**In:**

- Cuatro power pellets en las esquinas clásicas `(1,3)`, `(26,3)`, `(1,23)` y `(26,23)`, representadas con el tile 4 y el carácter `o` en `MAZE_STR`.
- Comer una power pellet suma 50 puntos, la elimina de `game.grid` y cuenta para la victoria.
- Modo asustado global de 6 segundos reales, medido con `elapsedMs` como las liberaciones de la SPEC 01.
- Comer otra power pellet durante el modo reinicia el contador a 6 segundos y reinicia el combo.
- Huida dirigida: en cada centro de celda los fantasmas asustados eligen la dirección que más aumenta su distancia Manhattan a Pac-Man.
- Combo de 200, 400, 800 y 1600 puntos por los fantasmas comidos dentro de un mismo modo.
- El fantasma comido vuelve a su celda inicial de la pen, queda oculto y quieto hasta que termina el modo, y después sale de nuevo.
- Perder una vida durante el modo lo termina y devuelve la normalidad a los fantasmas.
- Fantasmas asustados en azul, con parpadeo azul/blanco en los últimos 2 segundos.
- Comentarios nuevos en español, siguiendo el estilo del proyecto.

**Out of scope (para futuras specs):**

- Modos scatter/chase y cambios de personalidad por tiempo.
- Aumento de velocidad de Pac-Man o de los fantasmas durante el modo.
- Frutas, bonuses, sonidos, HUD nuevo o popups de puntaje.
- Animación de los ojos del fantasma comido volviendo a la pen.
- Invulnerabilidad o protección al reaparecer tras perder una vida.
- Persistencia, high-scores, niveles múltiples o progresión.
- Movimiento con delta time; sigue siendo por frame.
- Nuevos archivos JS, módulos, build o tooling.

## Modelo de datos

En `js/maze.js` cambian solo las filas 3 y 23 de `MAZE_STR` y el parser:

```js
// js/maze.js
// '#' pared(1) · '.' dot(2) · 'o' power pellet(4) · ' ' vacío(0) · '-' puerta(3)
'#o####.#####.##.#####.####o#', // 3
// ...
'#o..##................##..o#', // 23

function parseTile( ch ) {
  if ( ch === '#' ) return 1;
  if ( ch === '.' ) return 2;
  if ( ch === 'o' ) return 4;
  if ( ch === '-' ) return 3;
  return 0;
}
```

El tile 4 es transitable: `isWall` solo bloquea 1 y 3, así que no requiere cambios.

En `js/game.js` se añade el reloj del modo y el combo a la partida, y dos campos nuevos a cada fantasma:

```js
const FRIGHTENED_MS = 6000;

// Campos nuevos del objeto que devuelve createGame()
{
  frightenedUntilMs: 0, // 0 = inactivo; si elapsedMs < frightenedUntilMs, modo asustado
  ghostsEaten: 0,       // combo dentro del modo; se reinicia con cada pellet y al terminar
  ghosts: [{
    // x, y, dir, speed, kind, color, releaseAtMs, released, escaped ya existen
    homeX: g.x,       // celda inicial en la pen, para reaparecer tras ser comido
    homeY: g.y,
    eaten: false,     // comido: oculto y quieto hasta que acabe el modo
  }],
}
```

En `js/render.js` se añaden las constantes de presentación:

```js
const FRIGHTENED_COLOR = '#2121de';
const FRIGHTENED_FLASH_MS = 2000;       // últimos 2 segundos
const FRIGHTENED_FLASH_INTERVAL_MS = 250;
const POWER_PELLET_RADIUS = 6;
```

### Reglas de las pellets

- `dotsRemaining` cuenta los tiles 2 y 4. Al reemplazar cuatro dots por pellets, el total no cambia.
- Pac-Man come la pellet en el centro de la celda, igual que los dots.
- Comerla suma 50 puntos, pone la celda a 0 y decrementa `dotsRemaining`.
- La condición de victoria sigue siendo `dotsRemaining <= 0`, así que las cuatro pellets son obligatorias para ganar.
- Las pellets comidas no reaparecen hasta `createGame()`.

### Reglas del modo asustado

- `isFrightened( game )` devuelve `game.elapsedMs < game.frightenedUntilMs`.
- Al comer una pellet: `frightenedUntilMs = elapsedMs + FRIGHTENED_MS` y `ghostsEaten = 0`.
- El reloj avanza solo con `state === 'playing'` y con el delta limitado a 100 ms de la SPEC 01.
- Comer otra pellet reinicia el contador a 6 segundos; no se acumula.
- El modo termina cuando `frightenedUntilMs > 0` y `elapsedMs >= frightenedUntilMs`.
- Al terminar: `frightenedUntilMs = 0`, `ghostsEaten = 0` y `eaten = false` en todos los fantasmas.
- Perder una vida durante el modo ejecuta el mismo cierre y después `resetPositions( game )`.
- Reiniciar la partida restaura pellets, reloj y combo desde `createGame()`.

### Reglas de la IA asustada

- Si el fantasma no ha salido (`escaped === false`), conserva el objetivo puerta `(13, 12)` aunque esté asustado.
- Si ya salió, ignora su personalidad y elige, entre las direcciones válidas, la que maximiza la distancia Manhattan a la celda actual de Pac-Man.
- Se mantiene la prohibición de reversa y se permite solo en un callejón sin salida.
- Los empates se resuelven en el orden `left`, `right`, `up`, `down`.
- No hay inversión de dirección forzada al empezar el modo; la huida se decide en el siguiente centro de celda.
- Los fantasmas no liberados no se mueven; si el modo está activo, se dibujan azules igual que el resto.

### Reglas de colisión y puntaje

- Con el modo asustado activo, tocar un fantasma no `eaten` lo come: suma `200 * 2^ghostsEaten` y luego incrementa `ghostsEaten`.
- El orden de puntaje dentro de un modo es 200, 400, 800 y 1600; con cuatro fantasmas el máximo es 1600.
- El fantasma comido pasa a `eaten = true`, `released = true`, `escaped = false`, `dir = 'up'` y vuelve a `(homeX, homeY)`.
- Mientras `eaten` sea `true`, el fantasma no se mueve, no colisiona y no se dibuja.
- Al terminar el modo, `eaten` vuelve a `false` y el fantasma sale de la pen con el objetivo puerta de la SPEC 01.
- Si el modo no está activo, la colisión mantiene el comportamiento actual: se pierde una vida.
- Si Pac-Man come la pellet y toca un fantasma en el mismo frame, gana el modo asustado porque `movePacman` se ejecuta antes de mover fantasmas y comprobar colisiones.

### Reglas de dibujo

- Las pellets se dibujan como círculos de radio 6 con `DOT_COLOR`, después de los dots.
- Todos los fantasmas no comidos, incluidos los de la pen, usan `FRIGHTENED_COLOR` mientras el modo está activo.
- En los últimos 2 segundos el color alterna entre `FRIGHTENED_COLOR` y blanco cada 250 ms, usando `game.elapsedMs`.
- Los ojos y su orientación no cambian.
- Un fantasma `eaten` no se dibuja hasta que termina el modo.

## Plan de implementación

1. En `js/maze.js`, añadir el tile 4 al comentario y a `parseTile`, y poner `o` en `(1,3)`, `(26,3)`, `(1,23)` y `(26,23)`. En `js/render.js`, añadir `drawPellets` con radio 6 y llamarlo después de `drawDots`. Verificación manual: se ven cuatro pellets grandes en las esquinas, son transitables y la consola no muestra errores.
2. En `js/game.js`, contar los tiles 4 en `dotsRemaining` y comerlos en `movePacman`: 50 puntos, celda a 0 y decremento del contador. Verificación manual: comer una pellet suma 50, desaparece y la partida solo se gana tras comerse dots y pellets.
3. En `js/game.js`, añadir `frightenedUntilMs`, `ghostsEaten`, `homeX`, `homeY`, `eaten` e `isFrightened`; activar el reloj al comer una pellet y cerrarlo al agotarse. En `js/render.js`, pintar a los fantasmas en azul y añadir el parpadeo de los últimos 2 segundos. Verificación manual: al comer una pellet todos los fantasmas se ven azules 6 segundos, parpadean al final y luego recuperan su color.
4. En `js/game.js`, añadir la huida a `decideGhost`: si el fantasma está asustado y ya salió, maximiza la distancia Manhattan a Pac-Man; si no ha salido, conserva el objetivo puerta. Verificación manual: con Pac-Man quieto, los fantasmas asustados se alejan y no se quedan orbitando en la pen.
5. En `js/game.js`, cambiar el bucle de colisiones para comer fantasmas asustados con combo, enviarlos a la pen como `eaten`, revivirlos al terminar el modo y cerrar el modo al perder una vida. Verificación manual: comer fantasmas da 200, 400, 800 y 1600, desaparecen y reaparecen en la pen al acabar el efecto; perder una vida lo corta.

## Criterios de aceptación

- [ ] La página carga sin errores en la consola.
- [ ] Se ven cuatro pellets grandes en `(1,3)`, `(26,3)`, `(1,23)` y `(26,23)`.
- [ ] Pac-Man puede entrar en las cuatro celdas de pellet y comerlas al pasar.
- [ ] Comer una pellet suma exactamente 50 puntos y la hace desaparecer.
- [ ] Las pellets comidas no reaparecen hasta reiniciar la partida.
- [ ] La pantalla de victoria solo aparece cuando se han comido todos los dots y las cuatro pellets.
- [ ] Tras comer una pellet, los fantasmas se ven azules durante 6 segundos reales con tolerancia de ±0,2 segundos.
- [ ] En los últimos 2 segundos el cuerpo alterna azul y blanco cada 250 ms aproximadamente.
- [ ] Los fantasmas no liberados de la pen también se ven azules mientras dura el modo.
- [ ] Un fantasma asustado y ya salido elige en cada cruce la dirección que más aleja su distancia Manhattan de Pac-Man, sin reversa salvo en callejón.
- [ ] Un fantasma asustado que aún no ha salido mantiene el objetivo puerta y sale de la pen.
- [ ] Tocar un fantasma asustado lo come en lugar de restar una vida.
- [ ] El primer fantasma comido en un modo suma 200 puntos; el segundo 400, el tercero 800 y el cuarto 1600.
- [ ] El fantasma comido desaparece de la pantalla y no vuelve a colisionar hasta que termina el modo.
- [ ] Al terminar el modo, cada fantasma comido reaparece en su celda inicial de la pen y sale de nuevo.
- [ ] Comer otra pellet con el modo activo reinicia el contador a 6 segundos y el combo vuelve a 200.
- [ ] Al agotarse los 6 segundos, los fantasmas recuperan su color y su personalidad normal.
- [ ] Perder una vida con el modo activo lo termina; los fantasmas comidos reaparecen en la pen y Pac-Man vuelve a `(13, 23)`.
- [ ] Tras perder una vida, los dots y pellets ya comidos siguen comidos.
- [ ] Al reiniciar la partida vuelven las cuatro pellets y el reloj y el combo empiezan a cero.
- [ ] Las liberaciones de la SPEC 01, el túnel, los dots, el puntaje y las condiciones de victoria y derrota siguen funcionando.
- [ ] Pac-Man conserva `1/8` celda por frame y los fantasmas `1/10`, con giros solo en centros de celda.

## Decisiones

- **Sí:** tile 4 con carácter `o` dentro de `MAZE_STR`. Una sola fuente de verdad para el mapa y el estado de cada pellet vive en `game.grid`.
- **No:** lista `POWER_PELLET_CELLS` separada. Obligaría a sincronizar dos estructuras y a decidir cuándo se come cada una.
- **Sí:** esquinas `(1,3)`, `(26,3)`, `(1,23)` y `(26,23)`. Es la distribución clásica y ya contienen dots, así que el total de dots no cambia.
- **Sí:** 50 puntos por pellet. Mantiene la recompensa clásica sin alterar el valor de los dots.
- **Sí:** las pellets cuentan para la victoria. Son dots especiales, no un bonus opcional.
- **Sí:** temporizador global de 6 segundos con `elapsedMs`. Reusa el reloj real de la SPEC 01 y respeta el tope de 100 ms por frame.
- **No:** contar frames. A 60 fps coincide, pero cambia con la frecuencia del monitor.
- **Sí:** comer otra pellet reinicia a 6 segundos y el combo. Evita acumulaciones y cadenas infinitas.
- **Sí:** huida voraz maximizando distancia Manhattan. Reusa `decideGhost` y no introduce azar ni pathfinding.
- **No:** movimiento aleatorio. Es menos predecible y no garantiza que el fantasma se aleje.
- **No:** inversión forzada al empezar el modo. Añade un caso especial de giro fuera de los centros de celda.
- **Sí:** combo 200/400/800/1600. Es la progresión clásica y premia comerse varios fantasmas en un mismo modo.
- **Sí:** un fantasma comido vuelve a la pen y espera oculto hasta el final del modo. Evita que se pueda comer dos veces con la misma pellet.
- **No:** reaparición instantánea. Permitiría cadenas artificiales y obligaría a decidir si sigue asustado.
- **Sí:** el modo termina al perder una vida. Mantiene el estado simple y evita que Pac-Man reaparezca invulnerable.
- **No:** mantener el modo tras la muerte. Alarga el efecto sin que el jugador lo vea activo y complica la revivencia de fantasmas.
- **Sí:** todos los fantasmas se pintan azules, incluidos los no liberados. Coherencia visual con el estado global.
- **Sí:** parpadeo en los últimos 2 segundos. Es la única señal de que el efecto está a punto de terminar.
- **Sí:** `homeX` y `homeY` guardados en cada fantasma. Evita buscar la posición inicial por índice o por `kind`.
- **Sí:** `released = true` al comer un fantasma. Ya estaba fuera; al revivir no debe esperar de nuevo su `releaseAtMs`.
- **Sí:** peligro de muerte eliminado mientras el modo esté activo. Es la regla central de la feature.
- **No:** cambiar velocidades, HUD, sonidos ni añadir popups. No son necesarios para que la mecánica se entienda.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El combo completo es difícil de alcanzar porque Clyde se libera a los 6 segundos. | Se acepta; la pellet de la esquina inferior suele comerse con los cuatro fantasmas ya fuera. No se altera el horario de la SPEC 01. |
| La huida por Manhattan no entiende el túnel y puede dar rodeos cerca de los bordes. | Se acepta como aproximación; el fantasma sigue huyendo y no rompe el movimiento. |
| Un fantasma comido teletransportado a la pen puede solaparse con uno que espera. | No hay colisión entre fantasmas; se acepta el solapamiento visual. |
| Comer la pellet y tocar un fantasma en el mismo frame podría resolverse al revés. | El orden de `update` es fijo: `movePacman`, movimiento de fantasmas y colisiones; la pellet siempre gana. |
| Un fantasma revivido sale de la pen hacia Pac-Man y puede matarlo al reaparecer. | El jugador está en `(13, 23)`, lejos de la puerta; si ocurre, se acepta como riesgo de la SPEC 01. |
| El modo dura 6 segundos reales pero el movimiento es por frame. | Se documenta; migrar todo a delta time sigue fuera de alcance. |
| El parpadeo se calcula con `elapsedMs` y no con un reloj propio. | Es el mismo reloj del modo; no hay desincronización posible. |

## Qué no entra en esta spec

- Modos scatter/chase y personalidades por tiempo.
- Cambios de velocidad de Pac-Man o de los fantasmas.
- Frutas, bonuses, sonidos, HUD o popups de puntaje.
- Animación de ojos volviendo a la pen.
- Invulnerabilidad tras perder una vida.
- Persistencia, high-scores, niveles o progresión.
- Delta time para el movimiento.
- Nuevos archivos, módulos, build o tooling.

Cada uno de esos puntos, si llega, va en su propia spec.
