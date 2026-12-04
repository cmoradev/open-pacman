// game.js
// Estado y reglas. Depende de globals de maze.js: MAZE, TUNNEL_ROW,
// PACMAN_START, GHOST_STARTS.

const DIRS = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};
const OPPOSITE = { left: 'right', right: 'left', up: 'down', down: 'up' };

const PACMAN_SPEED = 0.125; // 1/8 celda/frame -> alinea cada 8 frames
const GHOST_SPEED = 0.1;    // 1/10 celda/frame
const FRIGHTENED_MS = 6000; // duracion del modo asustado

// Crea una partida nueva. Copia MAZE (pristino) a game.grid para poder comer
// dots sin destruir el original, y reiniciar.
function createGame() {
  const grid = MAZE.map( ( row ) => row.slice() );
  // La celda de inicio de Pacman arranca sin dot.
  grid[ PACMAN_START.y ][ PACMAN_START.x ] = 0;

  let dots = 0;
  for ( const row of grid ) for ( const v of row ) if ( v === 2 || v === 4 ) dots++;

  return {
    state: 'start',
    score: 0,
    lives: 3,
    dotsRemaining: dots,
    grid,
    elapsedMs: 0,      // Reloj de la partida, para liberar fantasmas.
    lastFrameMs: null, // Timestamp del frame anterior.
    frightenedUntilMs: 0, // 0 = inactivo; si elapsedMs < frightenedUntilMs, modo asustado.
    ghostsEaten: 0,       // Combo del modo asustado; se reinicia con cada pellet.
    pacman: {
      x: PACMAN_START.x,
      y: PACMAN_START.y,
      dir: 'left',
      nextDir: null,
      speed: PACMAN_SPEED,
    },
    ghosts: GHOST_STARTS.map( ( g ) => ( {
      x: g.x,
      y: g.y,
      dir: 'up',
      speed: GHOST_SPEED,
      kind: g.kind,
      color: g.color,
      releaseAtMs: g.releaseAtMs,
      released: false,
      escaped: false,
      homeX: g.x,    // Celda inicial en la pen, para reaparecer tras ser comido.
      homeY: g.y,
      eaten: false,  // Comido: oculto y quieto hasta que acabe el modo.
    } ) ),
  };
}

function aligned( v ) {
  return Math.abs( v - Math.round( v ) ) < 1e-3;
}

// El modo asustado esta activo mientras no se agote su reloj.
function isFrightened( game ) {
  return game.elapsedMs < game.frightenedUntilMs;
}

// Cierra el modo asustado y devuelve los fantasmas comidos a la normalidad.
function endFrightened( game ) {
  game.frightenedUntilMs = 0;
  game.ghostsEaten = 0;
  game.ghosts.forEach( ( g ) => {
    g.eaten = false;
  } );
}

// Una celda es muro para el actor dado?
//   pacman: bloqueado por pared (1) y puerta (3)
//   ghost:  bloqueado por pared (1); la puerta (3) solo si allowDoor es false
function isWall( grid, x, y, actor, allowDoor ) {
  if ( y < 0 || y >= grid.length ) return true;
  if ( x < 0 || x >= grid[ 0 ].length ) return true;
  const v = grid[ y ][ x ];
  if ( v === 1 ) return true;
  if ( v === 3 && ( actor === 'pacman' || !allowDoor ) ) return true;
  return false;
}

// Puede el actor avanzar desde (x,y) en la direccion dir?
function canMove( grid, x, y, dir, actor, allowDoor ) {
  const d = DIRS[ dir ];
  if ( !d ) return false;
  const tx = x + d.x;
  const ty = y + d.y;
  // Tunel: salir por un borde en la fila del tunel siempre es valido.
  if ( ty === TUNNEL_ROW && ( tx < 0 || tx >= grid[ 0 ].length ) ) return true;
  return !isWall( grid, tx, ty, actor, allowDoor );
}

function wrapTunnel( a, width ) {
  if ( Math.round( a.y ) === TUNNEL_ROW ) {
    if ( a.x < 0 ) a.x += width;
    else if ( a.x >= width ) a.x -= width;
  }
}

function movePacman( game ) {
  const p = game.pacman;
  const grid = game.grid;
  const width = grid[ 0 ].length;

  if ( aligned( p.x ) && aligned( p.y ) ) {
    p.x = Math.round( p.x );
    p.y = Math.round( p.y );

    // Aplicar giro pendiente si es posible.
    if ( p.nextDir && canMove( grid, p.x, p.y, p.nextDir, 'pacman', false ) ) {
      p.dir = p.nextDir;
      p.nextDir = null;
    }
    // Comer dot o power pellet.
    const tile = grid[ p.y ][ p.x ];
    if ( tile === 2 ) {
      grid[ p.y ][ p.x ] = 0;
      game.score += 10;
      game.dotsRemaining--;
    } else if ( tile === 4 ) {
      grid[ p.y ][ p.x ] = 0;
      game.score += 50;
      game.dotsRemaining--;
      game.frightenedUntilMs = game.elapsedMs + FRIGHTENED_MS;
      game.ghostsEaten = 0;
    }
    // Si no puede seguir, se detiene en la celda.
    if ( !canMove( grid, p.x, p.y, p.dir, 'pacman', false ) ) return;
  }

  const d = DIRS[ p.dir ];
  p.x += d.x * p.speed;
  p.y += d.y * p.speed;
  wrapTunnel( p, width );
}

function manhattan( ax, ay, bx, by ) {
  return Math.abs( ax - bx ) + Math.abs( ay - by );
}

// Objetivo de cada personalidad, en coordenadas de celda.
function ghostTarget( game, g ) {
  // Mientras no haya salido, la puerta es el objetivo comun.
  if ( !g.escaped ) return { x: 13, y: 12 };

  const p = game.pacman;
  const px = Math.round( p.x );
  const py = Math.round( p.y );
  const d = DIRS[ p.dir ] || { x: 0, y: 0 };

  if ( g.kind === 'ambusher' ) {
    // Pinky apunta 4 celdas por delante de Pac-Man.
    return { x: px + d.x * 4, y: py + d.y * 4 };
  }
  if ( g.kind === 'flanker' ) {
    // Inky refleja a Blinky respecto de un punto 2 celdas delante de Pac-Man.
    const blinky = game.ghosts.find( ( other ) => other.kind === 'chaser' );
    const bx = blinky ? Math.round( blinky.x ) : px;
    const by = blinky ? Math.round( blinky.y ) : py;
    return {
      x: ( px + d.x * 2 ) * 2 - bx,
      y: ( py + d.y * 2 ) * 2 - by,
    };
  }
  // Blinky persigue directo; Clyde usa este mismo objetivo cuando esta lejos.
  return { x: px, y: py };
}

function decideGhost( game, g ) {
  const grid = game.grid;
  const p = game.pacman;

  const options = Object.keys( DIRS ).filter(
    ( dir ) => dir !== OPPOSITE[ g.dir ] && canMove( grid, g.x, g.y, dir, 'ghost', !g.escaped )
  );
  // Sin salida (callejon): permitir el giro de 180.
  const choices = options.length ? options : [ OPPOSITE[ g.dir ] ];

  // Asustado y ya fuera de la pen: huye de Pac-Man maximizando la distancia.
  // Dentro de la pen conserva el objetivo puerta para no quedarse orbitando.
  const frightened = isFrightened( game ) && g.escaped;
  const target = frightened
    ? { x: Math.round( p.x ), y: Math.round( p.y ) }
    : ghostTarget( game, g );

  // Clyde huye cuando esta a 8 celdas o menos de Pac-Man.
  const fleeing =
    frightened ||
    ( g.kind === 'shy' &&
      manhattan( g.x, g.y, Math.round( p.x ), Math.round( p.y ) ) <= 8 );

  let best = choices[ 0 ];
  let bestDist = fleeing ? -Infinity : Infinity;
  for ( const dir of choices ) {
    const d = DIRS[ dir ];
    const dist = manhattan( g.x + d.x, g.y + d.y, target.x, target.y );
    // Los empates conservan la primera direccion del orden de DIRS.
    if ( fleeing ? dist > bestDist : dist < bestDist ) {
      bestDist = dist;
      best = dir;
    }
  }
  g.dir = best;
}

function moveGhost( game, g ) {
  const grid = game.grid;
  const width = grid[ 0 ].length;

  if ( aligned( g.x ) && aligned( g.y ) ) {
    g.x = Math.round( g.x );
    g.y = Math.round( g.y );
    decideGhost( game, g );
    if ( !canMove( grid, g.x, g.y, g.dir, 'ghost', !g.escaped ) ) return;
  }

  const d = DIRS[ g.dir ];
  g.x += d.x * g.speed;
  g.y += d.y * g.speed;
  wrapTunnel( g, width );

  // Cruzar a la fila 11 marca la salida definitiva de la pen.
  if ( !g.escaped && aligned( g.y ) && Math.round( g.y ) === 11 ) g.escaped = true;
}

function resetPositions( game ) {
  const p = game.pacman;
  p.x = PACMAN_START.x;
  p.y = PACMAN_START.y;
  p.dir = 'left';
  p.nextDir = null;
  // Los fantasmas conservan posicion, direccion y estado de liberacion.
}

function collides( a, b ) {
  return Math.abs( a.x - b.x ) < 0.5 && Math.abs( a.y - b.y ) < 0.5;
}

function update( game, nowMs ) {
  // Reloj real con tope: una pestaña inactiva no debe liberar a todos de golpe.
  if ( game.lastFrameMs === null ) {
    game.lastFrameMs = nowMs;
  } else {
    const dt = Math.min( nowMs - game.lastFrameMs, 100 );
    game.elapsedMs += dt;
    game.lastFrameMs = nowMs;
  }

  // Liberar los fantasmas cuyo turno ya llego.
  game.ghosts.forEach( ( g ) => {
    if ( !g.released && game.elapsedMs >= g.releaseAtMs ) g.released = true;
  } );

  // Cerrar el modo asustado cuando se agota su reloj.
  if ( game.frightenedUntilMs > 0 && game.elapsedMs >= game.frightenedUntilMs ) {
    endFrightened( game );
  }

  movePacman( game );
  game.ghosts.forEach( ( g ) => {
    if ( g.released && !g.eaten ) moveGhost( game, g );
  } );

  for ( const g of game.ghosts ) {
    if ( g.eaten || !collides( game.pacman, g ) ) continue;

    // Asustado: se lo come, suma combo y vuelve a la pen hasta el final del modo.
    if ( isFrightened( game ) ) {
      game.score += 200 * Math.pow( 2, game.ghostsEaten );
      game.ghostsEaten++;
      g.eaten = true;
      g.released = true;
      g.escaped = false;
      g.dir = 'up';
      g.x = g.homeX;
      g.y = g.homeY;
      continue;
    }

    game.lives--;
    if ( game.lives <= 0 ) {
      game.state = 'lost';
      return;
    }
    endFrightened( game );
    resetPositions( game );
    break;
  }

  if ( game.dotsRemaining <= 0 ) game.state = 'won';
}

window.createGame = createGame;
window.update = update;
window.DIRS = DIRS;
window.isFrightened = isFrightened;
