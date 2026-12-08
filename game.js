/* CPU-MAN — a TheLanout-themed maze game with a built-in level editor. No dependencies. */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Maze data
   * #  wall      .  data        o  overclock cell    -  airlock door
   * ------------------------------------------------------------------ */
  const RAW_MAZE = [
    '############################',
    '#............##............#',
    '#.####.#####.##.#####.####.#',
    '#o####.#####.##.#####.####o#',
    '#.####.#####.##.#####.####.#',
    '#..........................#',
    '#.####.##.########.##.####.#',
    '#.####.##.########.##.####.#',
    '#......##....##....##......#',
    '######.#####.##.#####.######',
    '######.#####.##.#####.######',
    '######.##..........##.######',
    '######.##.###--###.##.######',
    '######.##.#      #.##.######',
    '######.##.#      #.##.######',
    '..........#      #..........',
    '######.##.#      #.##.######',
    '######.##.########.##.######',
    '######.##..........##.######',
    '######.##.########.##.######',
    '#............##............#',
    '#.####.#####.##.#####.####.#',
    '#.####.#####.##.#####.####.#',
    '#o..##.......##.......##..o#',
    '###.##.##.########.##.##.###',
    '###.##.##.########.##.##.###',
    '#......##....##....##......#',
    '#.##########.##.##########.#',
    '#.##########.##.##########.#',
    '#..........................#',
    '############################',
  ];

  const COLS = 28;
  const ROWS = RAW_MAZE.length;
  const TS = 24;
  const W = COLS * TS;
  const H = ROWS * TS;

  const BASE_START = { c: 13, r: 18 };
  const BASE_EXIT = { c: 13, r: 11 };
  const BASE_HOUSE = { c: 13, r: 14 };

  const SAVE_KEY = 'pacman-custom-level';
  const HIGH_KEY = 'pacman-high';
  const SPEED_KEY = 'pacman-speed';
  const SPEED_MIN = 0.5;
  const SPEED_MAX = 2;
  const SPEED_STEP = 0.1;

  const UP = { x: 0, y: -1 };
  const DOWN = { x: 0, y: 1 };
  const LEFT = { x: -1, y: 0 };
  const RIGHT = { x: 1, y: 0 };
  const DIR_ORDER = [UP, LEFT, DOWN, RIGHT];

  // The arcade playfield spans rows 3..33; those map onto our rows 0..30.
  const arcadeRow = (r) => r - 3;

  // Scatter 7s, Chase 20s, Scatter 7s, Chase 20s, Scatter 5s,
  // Chase 20s, Scatter 5s, Chase forever.
  const MODE_SEQ = [
    ['scatter', 7],
    ['chase', 20],
    ['scatter', 7],
    ['chase', 20],
    ['scatter', 5],
    ['chase', 20],
    ['scatter', 5],
    ['chase', Infinity],
  ];

  // Scatter corners in arcade coordinates.
  const SCATTER_TARGETS = {
    blinky: { c: 25, r: arcadeRow(0) }, // top-right (25,0)
    pinky: { c: 2, r: arcadeRow(0) }, // top-left (2,0)
    inky: { c: 27, r: arcadeRow(35) }, // bottom-right (27,35)
    clyde: { c: 0, r: arcadeRow(35) }, // bottom-left (0,35)
  };

  // TheLanout palette
  const FONT_STACK = 'ui-monospace, "DejaVu Sans Mono", "Liberation Mono", monospace';

  // Touch-first devices get swipe/pause-button copy instead of key legends.
  const TOUCH_FIRST =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(hover: none)').matches);
  const C = {
    field: '#101b17',
    surface: '#22342e',
    line: '#3b5148',
    ink: '#e4eee9',
    muted: '#a8bbb2',
    green: '#61b79b',
    mint: '#a5dfc8',
    coral: '#ff9c83',
    lime: '#c8ee82',
    // board material
    substrate: '#16241f',
    grid: 'rgba(164, 210, 188, 0.045)',
    guide: 'rgba(164, 210, 188, 0.10)',
    trace: 'rgba(97, 183, 155, 0.62)',
    pad: 'rgba(165, 223, 200, 0.75)',
    haze: 'rgba(8, 14, 12, 0.88)',
    bit: 'rgba(165, 223, 200, 0.9)',
    quarantine: '#3f7a68',
    quarantineGlow: 'rgba(255, 156, 131, 0.35)',
  };

  // The rig: GPU (red), RAM (pink), SSD (cyan), HDD (orange).
  const GHOST_LABELS = { blinky: 'GPU', pinky: 'RAM', inky: 'SSD', clyde: 'HDD' };

  const cssColor = (name, fallback) => {
    if (typeof getComputedStyle !== 'function') return fallback;
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
  };

  const PART_COLORS = {
    blinky: cssColor('--gpu', '#ff9c83'),
    pinky: cssColor('--ram', '#f4a3c6'),
    inky: cssColor('--ssd', '#74d6e6'),
    clyde: cssColor('--hdd', '#f2b45a'),
  };

  const GHOST_DEFS = [
    { name: 'blinky', color: PART_COLORS.blinky, start: { c: 13, r: 11 }, outside: { c: 13, r: 11 } },
    { name: 'pinky', color: PART_COLORS.pinky, start: { c: 13, r: 14 }, outside: { c: 11, r: 11 } },
    { name: 'inky', color: PART_COLORS.inky, start: { c: 11, r: 14 }, outside: { c: 15, r: 11 } },
    { name: 'clyde', color: PART_COLORS.clyde, start: { c: 16, r: 14 }, outside: { c: 13, r: 13 } },
  ];

  // Tiles where ghosts may not turn up during scatter/chase.
  // Arcade: (12,14) (15,14) (12,26) (15,26).
  const NO_UP_TILES = new Set(
    [
      [12, 14],
      [15, 14],
      [12, 26],
      [15, 26],
    ].map(([c, r]) => c + ',' + arcadeRow(r))
  );

  // Movement speed in tiles per second at the arcade's "100%".
  // 100% is 75.76 pixels/sec on 8px arcade tiles (~9.47 tiles/sec); we keep 9.6
  // so every fraction below is measured against the same playable wheel.
  const BASE_SPEED = 9.6;

  // Frightened duration by level (index 0 = level 1); level 17+ has none.
  const FRIGHT_SECONDS = [6, 5, 4, 3, 2, 5, 2, 2, 1, 5, 2, 1, 1, 3, 1, 1, 0];

  // Dots remaining that start Cruise Elroy 1, by level (Elroy 2 = half).
  const ELROY_DOTS = [20, 30, 40, 40, 40, 50, 50, 50, 60, 60, 60, 80, 80, 80, 100, 100, 100, 100, 120, 120, 120];

  // Cruise Elroy speed by level: [stage 1, stage 2] as a fraction of "100%".
  // Stage 1 reaches the CPU's speed; stage 2 passes it, so the GPU stays faster
  // even with no data left to eat.
  const ELROY_SPEED = [
    [0.8, 0.85], // 1
    [0.9, 0.95], // 2
    [0.9, 0.95], // 3
    [0.9, 0.95], // 4
    [1.0, 1.05], // 5 and up
  ];

  const elroySpeed = (lvl) => ELROY_SPEED[Math.min(lvl, ELROY_SPEED.length) - 1];

  // Side-tunnel crawl for the parts: 40% on level 1, 50% from level 5 on.
  const tunnelSpeed = (lvl) => (lvl >= 5 ? 0.5 : lvl === 1 ? 0.4 : 0.45);

  // Dots that must be eaten before each ghost leaves the house.
  function houseDots(name) {
    if (name === 'blinky') return 0;
    if (houseAfterDeath) return { pinky: 7, inky: 17, clyde: 32 }[name];
    if (level === 1) return { pinky: 0, inky: 30, clyde: 60 }[name];
    if (level === 2) return { pinky: 0, inky: 0, clyde: 50 }[name];
    return 0;
  }

  // Level markers: '1'-'4' are open tiles that spawn a specific ghost.
  // A marker may appear more than once, so a level can carry extra parts.
  const GHOST_MARKERS = { 1: 'blinky', 2: 'pinky', 3: 'inky', 4: 'clyde' };
  const GHOST_COLOR = PART_COLORS;
  const GHOST_CYCLE = ['1', '2', '3', '4'];

  // 'C' is the CPU spawn. Only one may exist; without one the stock tile is used.
  const CPU_MARKER = 'C';

  /* ------------------------------------------------------------------ *
   * Canvas + DOM
   * ------------------------------------------------------------------ */
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const els = {
    score: document.getElementById('score'),
    high: document.getElementById('high'),
    level: document.getElementById('level'),
    lives: document.getElementById('lives'),
    finalScore: document.getElementById('final-score'),
    speed: document.getElementById('speed'),
    speedValue: document.getElementById('speed-value'),
    speedMin: document.getElementById('speed-min'),
    speedMax: document.getElementById('speed-max'),
    pauseBtn: document.querySelector('.pause-btn'),
    menuPause: document.getElementById('menu-pause'),
    menuOver: document.getElementById('menu-over'),
    editorUI: document.getElementById('editor-ui'),
    editorStatus: document.getElementById('editor-status'),
    countDaemons: document.getElementById('count-daemons'),
    countData: document.getElementById('count-data'),
    countOverclock: document.getElementById('count-overclock'),
    countCpu: document.getElementById('count-cpu'),
  };

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  /* ------------------------------------------------------------------ *
   * Screen fit
   * The board gets the largest width the window can hold. The chrome is
   * measured as it actually renders (nav, scoreboard, footer, roster, site
   * footer), so no window size can push the page past the viewport.
   * ------------------------------------------------------------------ */
  const shellEl = document.querySelector('.shell');
  const stageEl = document.querySelector('.stage');
  const pageFooter = document.getElementById('site-footer');
  const BOARD_MAX = 580;
  const BOARD_MIN = 200;
  const BOARD_RATIO = COLS / ROWS; // width per height

  const cssPx = (value) => {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
  };

  function chromeHeight() {
    // Everything in the shell except the board itself: scoreboard, footer,
    // roster margins and the gaps between them, measured as rendered.
    const shellRect = shellEl.getBoundingClientRect();
    const stageRect = stageEl.getBoundingClientRect();
    const inside =
      stageRect.top - shellRect.top + (shellRect.bottom - stageRect.bottom);

    const bodyCS = getComputedStyle(document.body);
    const footerCS = getComputedStyle(pageFooter);
    const footerH = pageFooter.getBoundingClientRect().height;
    const padBottom = cssPx(bodyCS.paddingBottom);
    const below = footerCS.position === 'fixed'
      ? Math.max(padBottom, footerH + 20)
      : footerH + cssPx(footerCS.marginTop) + padBottom;

    return shellRect.top + window.scrollY + inside + below;
  }

  // Keep the drawing buffer sharp if the window moves to another display.
  let backingDpr = dpr;
  function syncBacking() {
    const next = Math.min(window.devicePixelRatio || 1, 2);
    if (next === backingDpr) return;
    backingDpr = next;
    canvas.width = Math.round(W * next);
    canvas.height = Math.round(H * next);
    ctx.setTransform(next, 0, 0, next, 0, 0);
  }

  function fitBoard() {
    const root = document.documentElement;
    const viewW = root.clientWidth || window.innerWidth;
    const viewH = root.clientHeight || window.innerHeight;

    const applyFit = () => {
      const bodyCS = getComputedStyle(document.body);
      const maxW = Math.min(
        BOARD_MAX,
        viewW - cssPx(bodyCS.paddingLeft) - cssPx(bodyCS.paddingRight)
      );

      // The roster wraps differently at different widths, so settle the fit
      // with a few passes instead of relying on one measurement.
      let width = Math.max(120, maxW);
      for (let pass = 0; pass < 6; pass++) {
        shellEl.style.setProperty('--board-w', width + 'px');
        const room = viewH - chromeHeight();
        const next = Math.min(maxW, Math.max(BOARD_MIN, room * BOARD_RATIO));
        if (Math.abs(next - width) < 1) {
          width = next;
          break;
        }
        width = next;
      }
      shellEl.style.setProperty('--board-w', Math.max(120, Math.floor(width)) + 'px');
    };

    document.body.classList.remove('compact');
    applyFit();

    // If the full chrome cannot hold the board, trade the fixed footer and the
    // roster for a layout that fits rather than covering the maze.
    if (root.scrollHeight > viewH + 1) {
      document.body.classList.add('compact');
      applyFit();
    }
    syncBacking();
  }

  let fitPending = false;
  function queueFit() {
    if (fitPending) return;
    fitPending = true;
    requestAnimationFrame(() => {
      fitPending = false;
      fitBoard();
    });
  }

  fitBoard();
  window.addEventListener('resize', queueFit);
  window.addEventListener('orientationchange', queueFit);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', queueFit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(queueFit);

  /* ------------------------------------------------------------------ *
   * Grid
   * ------------------------------------------------------------------ */
  const cells = RAW_MAZE.map((row) => Array.from(row, () => ({ wall: false, door: false, pellet: 0 })));

  let mazeGrid = RAW_MAZE;
  let pacStartTile = { c: BASE_START.c, r: BASE_START.r };
  let exitTile = { c: BASE_EXIT.c, r: BASE_EXIT.r };
  let houseTile = { c: BASE_HOUSE.c, r: BASE_HOUSE.r };

  const wrapC = (c) => ((c % COLS) + COLS) % COLS;
  const inBounds = (r) => r >= 0 && r < ROWS;
  const cellAt = (c, r) => cells[r][wrapC(c)];

  function pacBlocked(c, r) {
    if (!inBounds(r)) return true;
    const cell = cellAt(c, r);
    return cell.wall || cell.door;
  }

  function ghostBlocked(g, c, r) {
    if (!inBounds(r)) return true;
    const cell = cellAt(c, r);
    if (cell.wall) return true;
    if (cell.door) return !(g.state === 'eyes' || g.state === 'exiting');
    return false;
  }

  const tileCenter = (v) => v * TS + TS / 2;
  const entityPos = (e) => ({
    x: (e.c + 0.5 + e.dir.x * e.t) * TS,
    y: (e.r + 0.5 + e.dir.y * e.t) * TS,
  });

  const gridHasDoor = () => mazeGrid.some((row) => row.indexOf('-') !== -1);

  // Every marker is its own daemon: name -> [{c, r}, ...] in board order.
  function findGhostSpawns(grid) {
    const found = {};
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const name = GHOST_MARKERS[grid[r][c]];
        if (!name) continue;
        (found[name] || (found[name] = [])).push({ c, r });
      }
    }
    return found;
  }

  function findCpuSpawn(grid) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (grid[r][c] === CPU_MARKER) return { c, r };
      }
    }
    return null;
  }

  function findNearestOpen(c0, r0) {
    const startC = Math.min(COLS - 1, Math.max(0, c0));
    const startR = Math.min(ROWS - 1, Math.max(0, r0));
    const seen = new Set([startR * COLS + startC]);
    const queue = [[startC, startR]];
    let head = 0;
    let doorFallback = null;

    while (head < queue.length && head < 2048) {
      const [c, r] = queue[head++];
      const cell = cells[r][c];
      if (!cell.wall) {
        if (!cell.door) return { c, r };
        if (!doorFallback) doorFallback = { c, r };
      }
      for (const d of DIR_ORDER) {
        const nc = wrapC(c + d.x);
        const nr = r + d.y;
        if (!inBounds(nr)) continue;
        const key = nr * COLS + nc;
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push([nc, nr]);
      }
    }
    return doorFallback || { c: startC, r: startR };
  }

  function walkableOrNearest(tile) {
    if (inBounds(tile.r)) {
      const cell = cells[tile.r][wrapC(tile.c)];
      if (!cell.wall && !cell.door) return { c: tile.c, r: tile.r };
    }
    return findNearestOpen(tile.c, tile.r);
  }

  function applyMaze(rows) {
    mazeGrid = rows.slice();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = mazeGrid[r][c];
        cells[r][c].wall = ch === '#';
        cells[r][c].door = ch === '-';
      }
    }
    const cpu = findCpuSpawn(mazeGrid);
    pacStartTile = cpu || walkableOrNearest(BASE_START);
    exitTile = walkableOrNearest(BASE_EXIT);
    houseTile = walkableOrNearest(BASE_HOUSE);
    ghosts = buildGhosts(mazeGrid);
  }

  const gridFromRows = (rows) => rows.map((row) => row.split(''));
  const rowsFromGrid = (grid) => grid.map((row) => row.join(''));

  /* ------------------------------------------------------------------ *
   * Game state
   * ------------------------------------------------------------------ */
  const pac = {
    c: BASE_START.c,
    r: BASE_START.r,
    t: 0,
    dir: { x: LEFT.x, y: LEFT.y },
    want: null,
    moved: false,
    speed: 7.9,
    eatTimer: 0,
  };

  function makeGhost(def, spot, placed) {
    return {
      name: def.name,
      color: def.color,
      scatter: SCATTER_TARGETS[def.name],
      start: def.start,
      outside: def.outside,
      spawn: { c: spot.c, r: spot.r },
      placed: !!placed,
      c: spot.c,
      r: spot.r,
      t: 0,
      dir: { x: LEFT.x, y: LEFT.y },
      state: def.name === 'blinky' ? 'normal' : 'house',
      frightened: false,
      leaveAt: 0,
      bob: 0,
      moved: false,
    };
  }

  // One daemon per marker, so painting '1' twice puts two GPUs on the board.
  // A kind with no marker still spawns at its stock tile.
  function buildGhosts(grid) {
    const markers = findGhostSpawns(grid);
    const list = [];
    for (const def of GHOST_DEFS) {
      const marks = markers[def.name] || [];
      const spots = marks.length ? marks : [{ c: def.start.c, r: def.start.r }];
      for (let i = 0; i < spots.length; i++) {
        list.push(makeGhost(def, spots[i], marks.length > 0));
      }
    }
    return list;
  }

  let ghosts = buildGhosts(RAW_MAZE);

  let screen = 'game'; // 'game' | 'editor'
  let state = 'start'; // start | ready | playing | dying | levelclear | gameover | paused
  let pausedFrom = 'playing';
  let gameSpeed = 1;
  let stateTimer = 0;
  let elapsed = 0;
  let score = 0;
  let highScore = 0;
  let level = 1;
  let lives = 3;
  let pelletsLeft = 0;
  let frightTimer = 0;
  let boostAnnounced = 0;
  let elroySuspended = false;
  let ghostsEaten = 0;
  let mode = 'scatter';
  let modeIndex = 0;
  let modeTimer = MODE_SEQ[0][1];
  let popups = [];
  let deathTimer = 0;
  let editorOrigin = 'pause';
  let dotsEaten = 0;
  let houseAfterDeath = false;
  let inactivity = 0;

  try {
    highScore = Number(localStorage.getItem(HIGH_KEY)) || 0;
  } catch (err) {
    highScore = 0;
  }

  /* ------------------------------------------------------------------ *
   * Level setup
   * ------------------------------------------------------------------ */
  function resetPellets() {
    pelletsLeft = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = mazeGrid[r][c];
        const cell = cells[r][c];
        cell.pellet = ch === '.' ? 1 : ch === 'o' ? 2 : 0;
        if (cell.pellet) pelletsLeft++;
      }
    }
    const start = cells[pacStartTile.r][pacStartTile.c];
    if (start.pellet) {
      start.pellet = 0;
      pelletsLeft--;
    }
  }

  function resetActors(afterDeath) {
    pac.c = pacStartTile.c;
    pac.r = pacStartTile.r;
    pac.t = 0;
    pac.dir = { x: LEFT.x, y: LEFT.y };
    pac.want = null;
    pac.moved = false;
    pac.eatTimer = 0;

    houseAfterDeath = !!afterDeath;
    dotsEaten = 0;
    inactivity = 0;

    const hasDoor = gridHasDoor();

    for (const g of ghosts) {
      let spot;
      let startsInHouse = false;

      if (g.placed) {
        // An editor-placed daemon starts exactly where it was put.
        spot = { c: g.spawn.c, r: g.spawn.r };
      } else {
        const anchor = hasDoor ? g.start : g.outside;
        spot = walkableOrNearest(anchor);
        startsInHouse =
          hasDoor && g.name !== 'blinky' && spot.c === anchor.c && spot.r === anchor.r;
      }

      g.c = spot.c;
      g.r = spot.r;
      g.t = 0;
      g.dir = { x: LEFT.x, y: LEFT.y };
      g.frightened = false;
      g.bob = 0;
      g.moved = false;
      g.state = startsInHouse ? 'house' : 'normal';
      g.leaveAt = startsInHouse ? houseDots(g.name) : 0;
    }

    // A crash suspends the boost clock until the HDD leaves the airlock again.
    const clyde = ghosts.find((g) => g.name === 'clyde');
    elroySuspended = !!afterDeath && !!clyde && clyde.state === 'house';
    if (elroySuspended) boostAnnounced = 0;

    frightTimer = 0;
    ghostsEaten = 0;
    mode = 'scatter';
    modeIndex = 0;
    modeTimer = MODE_SEQ[0][1];
    popups = [];
    deathTimer = 0;
  }

  let livesShown = -1;
  function syncHud() {
    els.score.textContent = String(score);
    els.high.textContent = String(Math.max(highScore, score));
    els.level.textContent = String(level);
    if (livesShown === lives) return;
    livesShown = lives;
    els.lives.textContent = '';
    for (let i = 0; i < Math.max(lives, 0); i++) {
      const dot = document.createElement('div');
      dot.className = 'life';
      els.lives.appendChild(dot);
    }
  }

  // The pause menu's slider scales game time: movement, fright and mode clocks.
  function setGameSpeed(value, persist) {
    const stepped = Math.round(value / SPEED_STEP) * SPEED_STEP;
    const clamped = Math.min(SPEED_MAX, Math.max(SPEED_MIN, stepped));
    gameSpeed = Number.isFinite(clamped) ? Number(clamped.toFixed(2)) : 1;
    els.speed.value = String(gameSpeed);
    els.speed.style.setProperty(
      '--fill',
      (((gameSpeed - SPEED_MIN) / (SPEED_MAX - SPEED_MIN)) * 100).toFixed(2) + '%'
    );
    els.speedValue.textContent = gameSpeed.toFixed(1) + '\u00d7';

    if (!persist) return;
    try {
      localStorage.setItem(SPEED_KEY, String(gameSpeed));
    } catch (err) {
      /* storage unavailable */
    }
  }

  function openMenuEl() {
    if (!els.menuPause.hidden) return els.menuPause;
    if (!els.menuOver.hidden) return els.menuOver;
    return null;
  }

  // An open panel is modal: keep the page behind it out of reach too.
  const PAGE_REGIONS = ['.topbar', '.hud', '.board-footer', '.roster', '#site-footer'];
  function setPageInert(on) {
    for (const selector of PAGE_REGIONS) {
      const region = document.querySelector(selector);
      if (region) region.inert = on;
    }
  }

  function menuControls(menu) {
    return Array.from(menu.querySelectorAll('button, input, a[href]')).filter(
      (el) => !el.disabled && el.offsetParent !== null
    );
  }

  // Tab stays inside the panel that is covering the board.
  function cycleMenuFocus(e, menu) {
    const items = menuControls(menu);
    if (!items.length) return false;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;

    if (!menu.contains(active)) {
      (e.shiftKey ? last : first).focus();
      return true;
    }
    if (e.shiftKey && (active === first || active === menu)) {
      last.focus();
      return true;
    }
    if (!e.shiftKey && active === last) {
      first.focus();
      return true;
    }
    return false;
  }

  function showMenu(name) {
    els.menuPause.hidden = name !== 'pause';
    els.menuOver.hidden = name !== 'over';
    // Hide the control without collapsing the footer, which would resize the board.
    els.pauseBtn.style.visibility = 'hidden';
    setPageInert(true);
    if (name === 'over') els.finalScore.textContent = String(score);

    const open = name === 'pause' ? els.menuPause : name === 'over' ? els.menuOver : null;
    if (open) open.focus({ preventScroll: true });
  }

  function hideMenus() {
    const open = openMenuEl();
    if (open && document.activeElement && open.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    els.menuPause.hidden = true;
    els.menuOver.hidden = true;
    els.pauseBtn.style.visibility = '';
    setPageInert(false);
  }

  function startGame(rows) {
    applyMaze(rows || mazeGrid);
    exitEditorUi();
    score = 0;
    lives = 3;
    level = 1;
    boostAnnounced = 0;
    resetPellets();
    resetActors();
    syncHud();
    hideMenus();
    state = 'ready';
    stateTimer = 1.8;
    last = 0;
  }

  function nextLevel() {
    level++;
    boostAnnounced = 0;
    resetPellets();
    resetActors();
    syncHud();
    state = 'ready';
    stateTimer = 1.6;
  }

  function gameOver() {
    if (score > highScore) {
      highScore = score;
      try {
        localStorage.setItem(HIGH_KEY, String(highScore));
      } catch (err) {
        /* storage unavailable */
      }
    }
    syncHud();
    state = 'gameover';
    showMenu('over');
  }

  /* ------------------------------------------------------------------ *
   * Movement
   * ------------------------------------------------------------------ */
  function advance(e, dist, chooseDir, blocked) {
    e.moved = false;
    let remaining = dist;
    let guard = 0;

    while (remaining > 1e-9 && guard++ < 256) {
      if (e.t <= 1e-9) {
        e.t = 0;
        const nextDir = chooseDir(e);
        if (!nextDir) return;
        e.dir = nextDir;
      }

      if (blocked(e.c + e.dir.x, e.r + e.dir.y)) return;

      const step = Math.min(remaining, 1 - e.t);
      e.t += step;
      remaining -= step;
      e.moved = true;

      if (e.t >= 1 - 1e-9) {
        e.c = wrapC(e.c + e.dir.x);
        e.r += e.dir.y;
        e.t = 0;
      }
    }
  }

  function reverseEntity(e) {
    if (e.t > 0) {
      e.c = wrapC(e.c + e.dir.x);
      e.r += e.dir.y;
      e.t = 1 - e.t;
    }
    e.dir = { x: -e.dir.x, y: -e.dir.y };
  }

  function pacChoose(e) {
    const want = pac.want;
    if (!want) return null;
    if (!pacBlocked(e.c + want.x, e.r + want.y)) return { x: want.x, y: want.y };
    if (!pacBlocked(e.c + e.dir.x, e.r + e.dir.y)) return e.dir;
    return null;
  }

  function ghostTarget(g) {
    // Cruise Elroy = boost clock: the GPU ignores Scatter and stays on the CPU.
    if (g.name === 'blinky' && activeElroy() > 0) return { c: pac.c, r: pac.r };
    if (mode === 'scatter') return g.scatter;

    const pd = pac.dir;
    const goingUp = pd.y < 0;

    switch (g.name) {
      case 'blinky':
        return { c: pac.c, r: pac.r };
      case 'pinky':
        // Up bug: four tiles up plus four to the left.
        return goingUp
          ? { c: pac.c - 4, r: pac.r - 4 }
          : { c: pac.c + pd.x * 4, r: pac.r + pd.y * 4 };
      case 'inky': {
        // Pivot is two tiles ahead; up bug applies to the pivot too.
        const pivot = goingUp
          ? { c: pac.c - 2, r: pac.r - 2 }
          : { c: pac.c + pd.x * 2, r: pac.r + pd.y * 2 };
        const b = ghosts[0];
        return { c: pivot.c * 2 - b.c, r: pivot.r * 2 - b.r };
      }
      default: {
        // Clyde: Euclidean distance, chase only when at least 8 tiles away.
        const away = Math.hypot(pac.c - g.c, pac.r - g.r);
        return away >= 8 ? { c: pac.c, r: pac.r } : g.scatter;
      }
    }
  }

  function bfsDir(g, targetC, targetR) {
    const startKey = g.r * COLS + g.c;
    const goalKey = targetR * COLS + targetC;
    if (startKey === goalKey) return null;

    const prev = new Map();
    prev.set(startKey, null);
    const queue = [[g.c, g.r]];
    let head = 0;

    while (head < queue.length) {
      const [c, r] = queue[head++];
      if (r * COLS + c === goalKey) break;
      for (const d of DIR_ORDER) {
        const nc = wrapC(c + d.x);
        const nr = r + d.y;
        if (!inBounds(nr)) continue;
        if (cells[nr][nc].wall) continue;
        const key = nr * COLS + nc;
        if (prev.has(key)) continue;
        prev.set(key, { c, r, d });
        queue.push([nc, nr]);
      }
    }

    if (!prev.has(goalKey)) return null;

    let key = goalKey;
    let first = null;
    let steps = 0;
    while (key !== startKey && steps++ < COLS * ROWS) {
      const node = prev.get(key);
      if (!node) return null;
      first = node.d;
      key = node.r * COLS + node.c;
    }
    return first;
  }

  function ghostChoose(g) {
    if (g.state === 'exiting') {
      if (g.c === exitTile.c && g.r === exitTile.r) {
        g.state = 'normal';
        g.bob = 0;
      } else {
        const dir = bfsDir(g, exitTile.c, exitTile.r);
        if (dir) return { x: dir.x, y: dir.y };
        g.state = 'normal';
        g.bob = 0;
      }
    }

    if (g.state === 'eyes') {
      if (g.c === houseTile.c && g.r === houseTile.r) {
        g.state = 'house';
        g.leaveAt = dotsEaten + 1;
        g.frightened = false;
        return null;
      }
      const dir = bfsDir(g, houseTile.c, houseTile.r);
      if (dir) return { x: dir.x, y: dir.y };
      g.state = 'house';
      g.leaveAt = dotsEaten + 1;
      g.frightened = false;
      return null;
    }

    let options = DIR_ORDER.filter(
      (d) =>
        !ghostBlocked(g, g.c + d.x, g.r + d.y) &&
        !(d.x === -g.dir.x && d.y === -g.dir.y)
    );

    // No-up tiles apply in scatter/chase only (never while frightened).
    if (!g.frightened && NO_UP_TILES.has(g.c + ',' + g.r)) {
      const noUp = options.filter((d) => !(d.x === 0 && d.y === -1));
      if (noUp.length) options = noUp;
    }

    if (options.length === 0) {
      const back = { x: -g.dir.x, y: -g.dir.y };
      return ghostBlocked(g, g.c + back.x, g.r + back.y) ? null : back;
    }

    if (g.frightened) {
      const pick = options[(Math.random() * options.length) | 0];
      return { x: pick.x, y: pick.y };
    }

    const target = ghostTarget(g);
    let best = options[0];
    let bestDist = Infinity;
    for (const d of options) {
      const dc = g.c + d.x - target.c;
      const dr = g.r + d.y - target.r;
      const dist = dc * dc + dr * dr;
      if (dist < bestDist) {
        bestDist = dist;
        best = d;
      }
    }
    return { x: best.x, y: best.y };
  }

  function levelBoost() {
    return Math.min(level - 1, 6) * 0.2;
  }

  // CPU: 80% normally, 71% while munching. Never slowed in the tunnel.
  function pacSpeed() {
    const pct = pac.eatTimer > 0 ? 0.71 : 0.8;
    return BASE_SPEED * pct + levelBoost();
  }

  // Cruise Elroy is driven by dots REMAINING (never dots eaten):
  // stage 1 at the level's threshold, stage 2 at exactly half of it.
  function elroyStage() {
    const dots = ELROY_DOTS[Math.min(level, ELROY_DOTS.length) - 1];
    if (pelletsLeft <= dots / 2) return 2;
    if (pelletsLeft <= dots) return 1;
    return 0;
  }

  // Same stage, but silenced while the post-crash hold is in effect.
  function activeElroy() {
    return elroySuspended ? 0 : elroyStage();
  }

  const inTunnel = (c, r) => r === 15 && (c <= 5 || c >= 22);

  function ghostSpeed(g) {
    const boost = levelBoost();
    if (g.state === 'eyes') return BASE_SPEED * 1.5 + boost; // ~2x, tunnel immune
    if (g.state === 'exiting') return BASE_SPEED * 0.85;
    if (g.frightened) return BASE_SPEED * 0.5 + boost * 0.5;

    let pct = 0.75;
    if (g.name === 'blinky') {
      // GPU: 75% until the boost clock lifts it to the CPU's speed and past it.
      const stage = activeElroy();
      if (stage > 0) pct = elroySpeed(level)[stage - 1];
    } else if (g.name === 'inky') {
      pct = 0.78; // SSD is quick and drifts
    } else if (g.name === 'clyde') {
      pct = 0.68; // HDD lags behind
    }
    // The parts (not the CPU) crawl in the side tunnel; this beats any boost.
    if (inTunnel(g.c, g.r)) pct = tunnelSpeed(level);
    return BASE_SPEED * pct + boost;
  }

  /* ------------------------------------------------------------------ *
   * Bits
   * ------------------------------------------------------------------ */
  function addPopup(x, y, text, color) {
    popups.push({ x, y, text, color, ttl: 0.9 });
  }

  // Cruise Elroy is the GPU's boost clock: say so the first time it kicks in.
  function announceBoost() {
    const stage = activeElroy();
    if (stage <= boostAnnounced) return;
    boostAnnounced = stage;
    const gpu = ghosts.find((g) => g.name === 'blinky');
    if (!gpu) return;
    const p = entityPos(gpu);
    addPopup(p.x, p.y - 20, stage === 2 ? 'BOOST CLOCK x2' : 'BOOST CLOCK', C.coral);
  }

  function eatAt(c, r) {
    const cell = cells[r][c];
    if (!cell.pellet) return;

    dotsEaten++;
    inactivity = 0;
    pac.eatTimer = 0.15;

    if (cell.pellet === 1) {
      cell.pellet = 0;
      pelletsLeft--;
      score += 10;
    } else {
      cell.pellet = 0;
      pelletsLeft--;
      score += 50;
      frightenAll();
      const at = entityPos(pac);
      addPopup(at.x, at.y - 18, 'OVERCLOCK', C.lime);
    }
    syncHud();

    if (pelletsLeft <= 0) {
      state = 'levelclear';
      stateTimer = 1.9;
    }
  }

  function frightenAll() {
    const seconds = level >= 17 ? 0 : FRIGHT_SECONDS[level - 1];
    ghostsEaten = 0;

    // Every energizer reverses the ghosts, even at levels with no blue time.
    for (const g of ghosts) {
      if (g.state === 'normal') reverseEntity(g);
    }

    if (seconds <= 0) {
      frightTimer = 0;
      return;
    }

    frightTimer = seconds;
    for (const g of ghosts) {
      if (g.state === 'normal') g.frightened = true;
    }
  }

  /* ------------------------------------------------------------------ *
   * Update
   * ------------------------------------------------------------------ */
  function updateMode(dt) {
    if (frightTimer > 0) return;
    if (modeIndex >= MODE_SEQ.length) return;
    modeTimer -= dt;
    if (modeTimer > 0) return;

    modeIndex++;
    if (modeIndex >= MODE_SEQ.length) return;
    mode = MODE_SEQ[modeIndex][0];
    modeTimer = MODE_SEQ[modeIndex][1];
    for (const g of ghosts) {
      if (g.state === 'normal') reverseEntity(g);
    }
  }

  // House release: dot counters, plus an inactivity timer of 4s (3s from level 5).
  function updateHouse() {
    const limit = level <= 4 ? 4 : 3;

    for (const g of ghosts) {
      if (g.state !== 'house') continue;
      if (dotsEaten >= g.leaveAt) {
        g.state = 'exiting';
        g.bob = 0;
      }
    }

    // Elroy resumes the moment the HDD is out of the house (or was never in it).
    if (elroySuspended) {
      const clyde = ghosts.find((g) => g.name === 'clyde');
      if (!clyde || clyde.state !== 'house') elroySuspended = false;
    }

    if (inactivity < limit) return;
    const waiting = ghosts.filter((g) => g.state === 'house');
    if (!waiting.length) return;
    waiting[0].state = 'exiting';
    waiting[0].bob = 0;
    inactivity = 0;
  }

  function updateGhost(g, dt) {
    if (g.state === 'house') {
      g.bob = Math.sin(elapsed * 7 + g.start.c) * 3;
      return;
    }

    g.bob = 0;
    advance(g, ghostSpeed(g) * dt, ghostChoose, (c, r) => ghostBlocked(g, c, r));
  }

  function collide() {
    const p = entityPos(pac);
    for (const g of ghosts) {
      if (g.state === 'eyes' || g.state === 'house' || g.state === 'exiting') continue;
      const gp = entityPos(g);
      if (Math.hypot(p.x - gp.x, p.y - gp.y) > TS * 0.62) continue;

      if (g.frightened) {
        ghostsEaten++;
        const points = 200 * Math.pow(2, ghostsEaten - 1);
        score += points;
        addPopup(gp.x, gp.y, '+' + points, C.lime);
        g.frightened = false;
        g.state = 'eyes';
        syncHud();
      } else {
        state = 'dying';
        deathTimer = 0;
        stateTimer = 1.5;
        return;
      }
    }
  }

  function updatePlaying(dt) {
    if (pac.eatTimer > 0) pac.eatTimer = Math.max(0, pac.eatTimer - dt);
    if (pac.want && pac.want.x === -pac.dir.x && pac.want.y === -pac.dir.y && pac.t > 0) {
      reverseEntity(pac);
    }
    pac.speed = pacSpeed();
    advance(pac, pac.speed * dt, pacChoose, pacBlocked);
    eatAt(pac.c, pac.r);

    inactivity += dt;
    for (const g of ghosts) updateGhost(g, dt);
    updateHouse();

    if (frightTimer > 0) {
      frightTimer = Math.max(0, frightTimer - dt);
      if (frightTimer === 0) {
        for (const g of ghosts) g.frightened = false;
        ghostsEaten = 0;
      }
    }

    updateMode(dt);

    for (const p of popups) p.ttl -= dt;
    popups = popups.filter((p) => p.ttl > 0);

    if (state === 'playing') collide();
  }

  function loseLife() {
    lives--;
    syncHud();
    if (lives <= 0) {
      gameOver();
      return;
    }
    resetActors(true);
    state = 'ready';
    stateTimer = 1.6;
  }

  function update(dt) {
    elapsed += dt;

    if (state === 'playing') {
      updatePlaying(dt * gameSpeed);
      announceBoost();
    } else if (state === 'ready') {
      stateTimer -= dt;
      if (stateTimer <= 0) state = 'playing';
    } else if (state === 'dying') {
      deathTimer += dt;
      stateTimer -= dt;
      if (stateTimer <= 0) loseLife();
    } else if (state === 'levelclear') {
      stateTimer -= dt;
      if (stateTimer <= 0) nextLevel();
    }
  }

  /* ------------------------------------------------------------------ *
   * Drawing
   * ------------------------------------------------------------------ */
  function roundedGlow(color, blur) {
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
  }

  function roundRectPath(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function drawBoardBackground() {
    ctx.fillStyle = C.field;
    ctx.fillRect(0, 0, W, H);

    // the site's 28px grid, aligned to the tiles
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < COLS; c++) {
      ctx.moveTo(c * TS, 0);
      ctx.lineTo(c * TS, H);
    }
    for (let r = 1; r < ROWS; r++) {
      ctx.moveTo(0, r * TS);
      ctx.lineTo(W, r * TS);
    }
    ctx.stroke();
  }

  function drawMazeGrid(isWall, isDoor) {
    drawBoardBackground();

    // substrate
    ctx.fillStyle = C.substrate;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (isWall(c, r)) ctx.fillRect(c * TS, r * TS, TS, TS);
      }
    }

    const openAt = (c, r) => {
      if (r < 0 || r >= ROWS) return true;
      if (c < 0 || c >= COLS) return true;
      return !isWall(c, r);
    };

    // copper traces along every exposed wall face
    ctx.lineWidth = 2;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = C.trace;
    roundedGlow('rgba(97, 183, 155, 0.32)', 6);
    ctx.beginPath();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!isWall(c, r)) continue;
        const x = c * TS;
        const y = r * TS;
        if (openAt(c, r - 1)) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + TS, y);
        }
        if (openAt(c, r + 1)) {
          ctx.moveTo(x, y + TS);
          ctx.lineTo(x + TS, y + TS);
        }
        if (openAt(c - 1, r)) {
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + TS);
        }
        if (openAt(c + 1, r)) {
          ctx.moveTo(x + TS, y);
          ctx.lineTo(x + TS, y + TS);
        }
      }
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // solder pads where traces turn
    ctx.fillStyle = C.pad;
    const pad = 3;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!isWall(c, r)) continue;
        const x = c * TS;
        const y = r * TS;
        const top = openAt(c, r - 1);
        const bottom = openAt(c, r + 1);
        const left = openAt(c - 1, r);
        const right = openAt(c + 1, r);
        if (top && left) ctx.fillRect(x - pad / 2, y - pad / 2, pad, pad);
        if (top && right) ctx.fillRect(x + TS - pad / 2, y - pad / 2, pad, pad);
        if (bottom && left) ctx.fillRect(x - pad / 2, y + TS - pad / 2, pad, pad);
        if (bottom && right) ctx.fillRect(x + TS - pad / 2, y + TS - pad / 2, pad, pad);
      }
    }

    // airlock door
    ctx.strokeStyle = C.coral;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    roundedGlow('rgba(255, 156, 131, 0.5)', 6);
    ctx.beginPath();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!isDoor(c, r)) continue;
        const y = r * TS + TS / 2;
        ctx.moveTo(c * TS, y);
        ctx.lineTo((c + 1) * TS, y);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
  }

  function drawMaze() {
    drawMazeGrid(
      (c, r) => cells[r][c].wall,
      (c, r) => cells[r][c].door
    );
  }

  function drawPelletDots(kindAt) {
    const pulse = 0.75 + 0.25 * Math.sin(elapsed * 6);

    // bits
    ctx.fillStyle = C.bit;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (kindAt(c, r) !== 1) continue;
        ctx.fillRect(tileCenter(c) - 1.4, tileCenter(r) - 1.4, 2.8, 2.8);
      }
    }

    // overclock cells
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (kindAt(c, r) !== 2) continue;
        const x = tileCenter(c);
        const y = tileCenter(r);
        const s = 5.2 * pulse;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = C.lime;
        roundedGlow('rgba(200, 238, 130, 0.8)', 12);
        ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.restore();
        ctx.shadowBlur = 0;

        ctx.strokeStyle = 'rgba(200, 238, 130, ' + (0.5 - 0.32 * pulse).toFixed(2) + ')';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, 8 * pulse, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function drawPellets() {
    drawPelletDots((c, r) => cells[r][c].pellet);
  }

  function drawCpuChip(x, y, angle, radius, opts) {
    const o = opts || {};
    const glitch = o.glitch || 0;
    const coreScale = o.coreScale === undefined ? 1 : o.coreScale;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // pins (dropped at phone scale so the die stays big)
    if (!o.small) {
      const pinLen = Math.max(2, radius * 0.28);
      const pinW = Math.max(2, radius * 0.16);
      ctx.fillStyle = glitch ? C.coral : C.mint;
      for (let k = -1; k <= 1; k++) {
        const off = k * radius * 0.6;
        ctx.fillRect(off - pinW / 2, -radius - pinLen, pinW, pinLen);
        ctx.fillRect(off - pinW / 2, radius, pinW, pinLen);
        ctx.fillRect(-radius - pinLen, off - pinW / 2, pinLen, pinW);
        ctx.fillRect(radius, off - pinW / 2, pinLen, pinW);
      }
    }

    // package
    roundRectPath(-radius, -radius, radius * 2, radius * 2, Math.max(2, radius * 0.2));
    ctx.fillStyle = C.surface;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = glitch ? C.coral : C.green;
    ctx.shadowColor = glitch ? 'rgba(255, 156, 131, 0.85)' : 'rgba(97, 183, 155, 0.7)';
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // die
    const core = radius * (o.small ? 0.7 : 0.58) * coreScale;
    if (core > 0.5) {
      ctx.fillStyle = glitch ? C.coral : C.mint;
      ctx.shadowColor = glitch ? 'rgba(255, 156, 131, 0.9)' : 'rgba(165, 223, 200, 0.95)';
      ctx.shadowBlur = 14;
      ctx.fillRect(-core / 2, -core / 2, core, core);
      ctx.shadowBlur = 0;
    }

    // pin-1 marker on the leading edge
    ctx.fillStyle = C.coral;
    ctx.fillRect(radius * 0.54, -radius * 0.36, Math.max(2, radius * (o.small ? 0.26 : 0.16)), radius * 0.72);

    ctx.restore();
  }

  function drawPac() {
    const p = entityPos(pac);
    const angle = Math.atan2(pac.dir.y, pac.dir.x);
    const base = TS * 0.36;

    if (state === 'dying') {
      const k = Math.min(1, deathTimer / 1.15);
      if (k >= 1) return;

      const jitter = k * 5;
      drawCpuChip(
        p.x + (Math.random() - 0.5) * jitter,
        p.y + (Math.random() - 0.5) * jitter,
        angle,
        base * (1 - k * 0.55),
        { glitch: 1, coreScale: Math.max(0, 1 - k * 1.5), small: smallSprites }
      );

      ctx.fillStyle = 'rgba(255, 156, 131, ' + (1 - k).toFixed(2) + ')';
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(p.x + (Math.random() - 0.5) * 34, p.y + (Math.random() - 0.5) * 34, 2, 2);
      }
      return;
    }

    const coreScale = pac.eatTimer > 0 ? 1.25 : pac.moved ? 1 : 0.7;
    drawCpuChip(p.x, p.y, angle, base, { coreScale, small: smallSprites });

    // lime socket brackets are the player's permanent marker
    const q = base * (smallSprites ? 1.42 : 1.36);
    const arm = base * 0.42;
    ctx.strokeStyle = C.lime;
    ctx.lineWidth = smallSprites ? 2.5 : 1.5;
    ctx.beginPath();
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const bx = p.x + sx * q;
      const by = p.y + sy * q;
      ctx.moveTo(bx, by - sy * arm);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx - sx * arm, by);
    }
    ctx.stroke();
  }

  // A daemon is a process window: title bar, window dots, cursor feet.
  function drawDaemonBody(x, y, r, color, quarantined) {
    const w = r * 2;
    const h = r * 2.05;
    const left = x - w / 2;
    const top = y - h / 2;
    const radius = Math.max(2, r * 0.22);

    // dark halo keeps every daemon readable over traces and bits
    roundRectPath(left - 1.5, top - 1.5, w + 3, h + 3, radius + 2);
    ctx.fillStyle = C.haze;
    ctx.fill();

    roundRectPath(left, top, w, h, radius);
    ctx.fillStyle = color;
    ctx.shadowColor = quarantined ? C.quarantineGlow : 'rgba(97, 183, 155, 0.28)';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.save();
    roundRectPath(left, top, w, h, radius);
    ctx.clip();

    // title bar (bolder when the board is phone-sized)
    ctx.fillStyle = 'rgba(12, 22, 18, 0.72)';
    ctx.fillRect(left, top, w, r * (smallSprites ? 0.82 : 0.7));
    ctx.fillStyle = quarantined ? C.coral : 'rgba(228, 238, 233, 0.75)';
    if (smallSprites) {
      ctx.fillRect(left + r * 0.28, top + r * 0.26, r * 0.26, r * 0.26);
      ctx.fillRect(left + r * 1.02, top + r * 0.26, r * 0.26, r * 0.26);
    } else {
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(left + r * 0.2 + i * r * 0.3, top + r * 0.22, r * 0.2, r * 0.2);
      }
      // taskbar feet only survive at full size
      ctx.fillStyle = 'rgba(8, 14, 12, 0.92)';
      const foot = w / 5;
      for (let i = 0; i < 2; i++) {
        ctx.fillRect(left + foot * (i * 2 + 1), top + h - r * 0.34, foot * 0.92, r * 0.34);
      }
    }
    ctx.restore();

    roundRectPath(left, top, w, h, radius);
    ctx.strokeStyle = quarantined ? 'rgba(255, 156, 131, 0.85)' : 'rgba(228, 238, 233, 0.4)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawGhost(g) {
    const p = entityPos(g);
    const x = p.x;
    const y = p.y + g.bob;
    const r = TS * 0.42;

    if (g.state === 'eyes') {
      // A returning daemon is just a stub: keep its window outline visible.
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(165, 223, 200, 0.5)';
      ctx.lineWidth = 1;
      roundRectPath(x - r, y - r * 1.02, r * 2, r * 2.05, Math.max(2, r * 0.22));
      ctx.stroke();
      ctx.restore();
      drawGhostEyes(g, { x: x, y: y }, r);
      return;
    }

    // Five flashes over the last two seconds.
    const flashing = g.frightened && frightTimer > 0 && frightTimer < 2 && Math.floor(frightTimer * 5) % 2 === 0;
    const bodyColor = g.frightened ? (flashing ? C.coral : C.quarantine) : g.color;

    drawDaemonBody(x, y, r, bodyColor, g.frightened);

    if (g.frightened) {
      drawQuarantineFace(x, y, r, flashing);
      return;
    }

    drawGhostEyes(g, { x: x, y: y }, r);
  }

  function drawQuarantineFace(x, y, r, flashing) {
    ctx.strokeStyle = flashing ? C.field : C.coral;
    ctx.lineWidth = 2;
    const s = r * 0.22;
    for (const dx of [-r * 0.34, r * 0.34]) {
      ctx.beginPath();
      ctx.moveTo(x + dx - s, y + r * 0.2 - s);
      ctx.lineTo(x + dx + s, y + r * 0.2 + s);
      ctx.moveTo(x + dx + s, y + r * 0.2 - s);
      ctx.lineTo(x + dx - s, y + r * 0.2 + s);
      ctx.stroke();
    }
  }

  function drawGhostEyes(g, p, r) {
    const eyeDX = r * 0.36;
    const eyeY = p.y + r * (smallSprites ? 0.26 : 0.12);
    const eyeW = r * 0.4;

    for (const sx of [-1, 1]) {
      const x = p.x + sx * eyeDX - eyeW / 2;
      ctx.fillStyle = 'rgba(16, 27, 23, 0.94)';
      ctx.fillRect(x, eyeY - eyeW * 0.62, eyeW, eyeW * 1.1);
      ctx.strokeStyle = 'rgba(165, 223, 200, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x + 0.6, eyeY - eyeW * 0.62 + 0.6, eyeW - 1.2, eyeW * 1.1 - 1.2);
    }

    const px = p.x + g.dir.x * eyeW * 0.22;
    const py = eyeY + g.dir.y * eyeW * 0.24;
    const pw = eyeW * 0.52;
    ctx.fillStyle = C.mint;
    ctx.fillRect(px - eyeDX - pw / 2, py - pw / 2, pw, pw);
    ctx.fillRect(px + eyeDX - pw / 2, py - pw / 2, pw, pw);
  }

  function drawPopups() {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 12px ' + FONT_STACK;
    for (const p of popups) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.ttl / 0.9));
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y - (0.9 - p.ttl) * 22);
    }
    ctx.globalAlpha = 1;
  }

  function label(text, y, size, color, glow) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 ' + size + 'px ' + FONT_STACK;
    ctx.fillStyle = color;
    if (glow) {
      ctx.shadowColor = glow;
      ctx.shadowBlur = 18;
    }
    ctx.fillText(text, W / 2, y);
    ctx.shadowBlur = 0;
  }

  function drawOverlay() {
    if (state === 'start') {
      ctx.fillStyle = 'rgba(16, 27, 23, 0.86)';
      ctx.fillRect(0, 0, W, H);

      // A phone shows the 672-unit board at ~360px: keep the card readable.
      const shownW = canvas.getBoundingClientRect().width || W;
      const compact = shownW / W < 0.72;
      const tiny = shownW / W < 0.45;
      const pw = compact ? Math.min(W - 32, 540) : Math.min(W - 48, 470);
      const ph = compact ? 316 : 286;
      const px = (W - pw) / 2;
      const py = H * 0.5 - ph / 2;
      const barY = py + (compact ? 72 : 64);

      // terminal card
      roundRectPath(px, py, pw, ph, 8);
      ctx.fillStyle = C.surface;
      ctx.fill();
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(px, barY);
      ctx.lineTo(px + pw, barY);
      ctx.strokeStyle = C.line;
      ctx.stroke();

      const dot = compact ? 9 : 6;
      const dotY = py + (compact ? 24 : 17);
      ctx.fillStyle = C.coral;
      ctx.fillRect(px + 18, dotY, dot, dot);
      ctx.fillStyle = C.lime;
      ctx.fillRect(px + 18 + dot + 6, dotY, dot, dot);
      ctx.fillStyle = C.green;
      ctx.fillRect(px + 18 + (dot + 6) * 2, dotY, dot, dot);

      const cursor = Math.floor(elapsed * 2) % 2 === 0 ? '_' : ' ';

      if (compact) {
        if (tiny) {
          // A 200px board leaves no room for fine print: fewer lines, larger type.
          label('CPU-MAN', py + 116, 60, C.mint, 'rgba(97, 183, 155, 0.55)');
          label('> TAP TO START' + cursor, py + 184, 36, C.ink);
          label('YOU ARE THE CPU.', py + 238, 32, C.mint);
          label(TOUCH_FIRST ? 'SWIPE · PAUSE BELOW' : 'ARROWS · P PAUSE', py + 282, 30, C.muted);
          return;
        }
        label('CPU-MAN', py + 112, 56, C.mint, 'rgba(97, 183, 155, 0.55)');
        label('THELANOUT ARCADE / BUILD 1.0', py + 158, 18, C.muted);
        label('> TAP TO START' + cursor, py + 208, 26, C.ink);
        label('YOU ARE THE CPU.', py + 248, 24, C.mint);
        label('PARTS ARE HUNTING.', py + 280, 24, C.muted);
        label(TOUCH_FIRST ? 'SWIPE TO STEER · PAUSE BELOW' : 'ARROWS/WASD · P/ESC PAUSE', py + 300, 20, C.muted);
        return;
      }

      label('CPU-MAN', py + 118, 40, C.mint, 'rgba(97, 183, 155, 0.55)');
      label('THELANOUT ARCADE / BUILD 1.0', py + 152, 10, C.muted);
      label('> PRESS ENTER OR TAP TO START' + cursor, py + 192, 13, C.ink);
      label('YOU ARE THE CPU. THE PARTS ARE HUNTING.', py + 218, 10, C.mint);
      label('EAT THE DATA. OVERCLOCK CELLS THROTTLE THEM.', py + 240, 10, C.muted);
      label(
        TOUCH_FIRST ? 'SWIPE TO STEER · PAUSE BUTTON BELOW' : 'ARROWS / WASD STEER · P / ESC PAUSE',
        py + 262,
        10,
        C.muted
      );
      return;
    }

    if (state === 'ready') {
      label('> READY', tileCenter(20), 15, C.mint, 'rgba(97, 183, 155, 0.5)');
    } else if (state === 'levelclear') {
      label('> SECTOR CLEARED', tileCenter(20), 15, C.lime, 'rgba(200, 238, 130, 0.45)');
    } else if (state === 'dying') {
      ctx.globalAlpha = Math.min(1, deathTimer * 2.2);
      label('SEGFAULT', H * 0.5, 20, C.coral, 'rgba(255, 156, 131, 0.6)');
      ctx.globalAlpha = 1;
    }
  }

  function drawProcessMarker(x, y, color) {
    const r = TS * 0.29;
    drawDaemonBody(x, y, r, color, false);

    const eyeW = r * 0.32;
    ctx.fillStyle = C.field;
    ctx.fillRect(x - r * 0.4 - eyeW / 2, y + r * 0.08, eyeW, eyeW);
    ctx.fillRect(x + r * 0.4 - eyeW / 2, y + r * 0.08, eyeW, eyeW);
  }

  function drawEditor() {
    const grid = editor.grid;
    if (!grid) return;

    drawMazeGrid(
      (c, r) => grid[r][c] === '#',
      (c, r) => grid[r][c] === '-'
    );

    drawPelletDots((c, r) => (grid[r][c] === '.' ? 1 : grid[r][c] === 'o' ? 2 : 0));

    // daemon spawn markers
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const name = GHOST_MARKERS[grid[r][c]];
        if (!name) continue;
        drawProcessMarker(tileCenter(c), tileCenter(r), GHOST_COLOR[name]);
      }
    }

    // tile guides
    ctx.strokeStyle = C.guide;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < COLS; c++) {
      ctx.moveTo(c * TS, 0);
      ctx.lineTo(c * TS, H);
    }
    for (let r = 1; r < ROWS; r++) {
      ctx.moveTo(0, r * TS);
      ctx.lineTo(W, r * TS);
    }
    ctx.stroke();

    // cpu start marker: the placed one, or the stock tile it falls back to
    const cpu = findCpuSpawn(grid);
    const cpuTile = cpu || BASE_START;
    drawCpuChip(tileCenter(cpuTile.c), tileCenter(cpuTile.r), 0, TS * 0.32, {
      coreScale: 0.9,
      small: smallSprites,
    });
    ctx.strokeStyle = cpu ? 'rgba(200, 238, 130, 0.7)' : 'rgba(255, 156, 131, 0.55)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(cpuTile.c * TS + 1, cpuTile.r * TS + 1, TS - 2, TS - 2);
    ctx.setLineDash([]);

    // hover
    const { c, r } = editor.hover;
    if (c >= 0 && c < COLS && r >= 0 && r < ROWS) {
      ctx.fillStyle = 'rgba(200, 238, 130, 0.14)';
      ctx.fillRect(c * TS, r * TS, TS, TS);
      ctx.strokeStyle = 'rgba(200, 238, 130, 0.6)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(c * TS + 0.75, r * TS + 0.75, TS - 1.5, TS - 1.5);
    }
  }

  let smallSprites = false;

  function draw() {
    const shownWidth = canvas.getBoundingClientRect().width || W;
    smallSprites = TS * (shownWidth / W) < 14;

    if (screen === 'editor') {
      drawEditor();
      return;
    }

    drawMaze();
    drawPellets();
    drawPopups();

    if (state !== 'levelclear' && state !== 'start') {
      if (state !== 'dying') {
        for (const g of ghosts) drawGhost(g);
      }
      drawPac();
    }
    drawOverlay();
  }

  /* ------------------------------------------------------------------ *
   * Loop
   * ------------------------------------------------------------------ */
  let last = 0;
  function frame(now) {
    if (!last) last = now;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (screen === 'editor') {
      elapsed += dt;
    } else {
      update(dt);
    }
    draw();
    requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------ *
   * Menus / editor
   * ------------------------------------------------------------------ */
  const editor = {
    grid: null,
    loaded: false,
    brush: 'wall',
    painting: false,
    hover: { c: -1, r: -1 },
    ghostType: GHOST_CYCLE[0],
    cpuPending: null,
  };

  const BRUSH_CHAR = { wall: '#', pellet: '.', power: 'o', empty: ' ' };

  // Live tally of the draft: daemons against the cap, data, overclocks, and
  // whether the CPU spawn is a placed marker or the stock fallback tile.
  function updateCounters() {
    if (!editor.grid) return;
    const marked = { blinky: 0, pinky: 0, inky: 0, clyde: 0 };
    let data = 0;
    let overclock = 0;
    let cpu = false;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = editor.grid[r][c];
        const name = GHOST_MARKERS[ch];
        if (name) marked[name]++;
        else if (ch === '.') data++;
        else if (ch === 'o') overclock++;
        else if (ch === CPU_MARKER) cpu = true;
      }
    }
    // A kind with no marker still spawns at its stock tile, so it counts.
    let daemons = 0;
    for (const def of GHOST_DEFS) daemons += marked[def.name] || 1;
    els.countDaemons.textContent = String(daemons);
    els.countData.textContent = String(data);
    els.countOverclock.textContent = String(overclock);
    els.countCpu.textContent = cpu ? 'Set' : 'Stock';
  }

  // Clicking open floor adds a daemon of the pen's type; clicking a daemon
  // changes its type on the spot, and one more click past HDD removes it.
  function paintGhost(c, r) {
    const index = GHOST_CYCLE.indexOf(editor.grid[r][c]);

    if (index === -1) {
      editor.grid[r][c] = editor.ghostType;
    } else {
      const next = GHOST_CYCLE[index + 1] || null;
      editor.grid[r][c] = next || ' ';
      if (next) editor.ghostType = next;
    }
    setStatus(daemonNote(editor.grid[r][c]));
  }

  // Only one CPU spawn exists: painting places or moves it. Removing is a
  // click (pointerup on the marker without leaving its tile), handled below.
  function paintCpu(c, r) {
    if (editor.grid[r][c] === CPU_MARKER) return;
    for (let rr = 0; rr < ROWS; rr++) {
      for (let cc = 0; cc < COLS; cc++) {
        if (editor.grid[rr][cc] === CPU_MARKER) editor.grid[rr][cc] = ' ';
      }
    }
    editor.grid[r][c] = CPU_MARKER;
    setStatus('CPU-MAN start placed. Click it again to remove it.');
  }

  function setStatus(text, kind) {
    els.editorStatus.textContent = text || '';
    els.editorStatus.className = 'editor-status' + (kind ? ' ' + kind : '');
  }

  // The counter row carries the totals; the status line names what the click did.
  function daemonNote(ch) {
    const name = GHOST_MARKERS[ch];
    if (!name) return 'Daemon marker removed.';
    return (GHOST_LABELS[name] || 'Daemon') + ' marker placed. Click again to cycle its type.';
  }

  function updateToolButtons() {
    document.querySelectorAll('[data-brush]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.brush === editor.brush);
    });
  }

  function loadSavedGrid() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const rows = JSON.parse(raw);
      if (!Array.isArray(rows) || rows.length !== ROWS) return null;
      if (!rows.every((row) => typeof row === 'string' && row.length === COLS)) return null;
      // returns a grid of character arrays (same shape as gridFromRows)
      return rows.map((row) =>
        row.split('').map((ch) => ('.#o-1234C'.indexOf(ch) >= 0 ? ch : ' '))
      );
    } catch (err) {
      return null;
    }
  }

  // Flood fill over a char grid; the airlock door counts as a wall unless asked.
  function floodGrid(grid, sc, sr, passDoors) {
    const seen = new Set([sr * COLS + sc]);
    const queue = [[sc, sr]];
    let head = 0;
    while (head < queue.length) {
      const [c, r] = queue[head++];
      for (const d of DIR_ORDER) {
        const nc = wrapC(c + d.x);
        const nr = r + d.y;
        if (!inBounds(nr)) continue;
        const ch = grid[nr][nc];
        if (ch === '#' || (!passDoors && ch === '-')) continue;
        const key = nr * COLS + nc;
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push([nc, nr]);
      }
    }
    return seen;
  }

  function validateRows(rows) {
    const grid = gridFromRows(rows);
    const cpu = findCpuSpawn(grid) || BASE_START;
    const sc = cpu.c;
    const sr = cpu.r;
    const startCh = grid[sr][sc];

    if (startCh === '#' || startCh === '-') return 'The CPU start tile must be open.';

    let pellets = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = grid[r][c];
        if (ch === '.' || ch === 'o') pellets++;
      }
    }
    if (pellets === 0) return 'Add at least one data tile to run the sector.';

    const seen = floodGrid(grid, sc, sr, false);

    let walledOff = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = grid[r][c];
        if (ch !== '.' && ch !== 'o') continue;
        if (!seen.has(r * COLS + c)) walledOff++;
      }
    }
    if (walledOff > 0) return walledOff + ' data tile(s) are walled off from the CPU.';

    // daemons must be able to reach the CPU (they may pass the airlock door)
    const markers = findGhostSpawns(rows);
    const names = Object.keys(markers);
    if (names.length) {
      const ghostSeen = floodGrid(grid, sc, sr, true);
      for (const name of names) {
        for (const m of markers[name]) {
          if (m.c === sc && m.r === sr) return 'A daemon is standing on the CPU start tile.';
          if (!ghostSeen.has(m.r * COLS + m.c)) {
            return 'The ' + (GHOST_LABELS[name] || name) + ' is sealed off and can never reach the CPU.';
          }
        }
      }
    }

    return null;
  }

  function openEditor() {
    editorOrigin = state === 'gameover' ? 'over' : 'pause';
    editor.cpuPending = null;
    // Reopening in the same session keeps the draft, including anything played but not saved.
    if (!editor.loaded) {
      editor.grid = loadSavedGrid() || gridFromRows(mazeGrid);
      editor.brush = 'wall';
      editor.loaded = true;
    }
    editor.hover = { c: -1, r: -1 };
    editor.painting = false;
    editor.ghostType = GHOST_CYCLE[0];
    updateToolButtons();
    updateCounters();
    setStatus('Drag to draw. Part cycles GPU → RAM → SSD → HDD, no limit. CPU places your start.');
    hideMenus();
    els.editorUI.hidden = false;
    document.body.classList.add('editing');
    screen = 'editor';
    last = 0;
    fitBoard();
  }

  function exitEditorUi() {
    editor.cpuPending = null;
    els.editorUI.hidden = true;
    document.body.classList.remove('editing');
    editor.painting = false;
    screen = 'game';
    fitBoard();
  }

  function closeEditor() {
    exitEditorUi();
    if (editorOrigin === 'over') showMenu('over');
    else showMenu('pause');
  }

  function paintAt(c, r) {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
    const hadDaemon = !!GHOST_MARKERS[editor.grid[r][c]];
    if (editor.brush === 'ghost') {
      paintGhost(c, r);
      updateCounters();
      return;
    }
    if (editor.brush === 'cpu') {
      paintCpu(c, r);
      if (hadDaemon) setStatus('Daemon marker replaced by the CPU start tile.');
      updateCounters();
      return;
    }
    const ch = BRUSH_CHAR[editor.brush];
    if (editor.grid[r][c] === ch) return;
    editor.grid[r][c] = ch;
    updateCounters();
    if (hadDaemon) setStatus('Daemon marker removed.');
  }

  function saveCurrentLevel() {
    const rows = rowsFromGrid(editor.grid);
    const problem = validateRows(rows);
    if (problem) {
      setStatus(problem, 'error');
      return;
    }
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(rows));
      setStatus('Saved to this browser. It reopens here next time.', 'ok');
    } catch (err) {
      setStatus('Save failed: browser storage is unavailable.', 'error');
    }
  }

  function playEditorLevel() {
    const rows = rowsFromGrid(editor.grid);
    const problem = validateRows(rows);
    if (problem) {
      setStatus(problem, 'error');
      return;
    }
    startGame(rows);
  }

  function clearEditor() {
    const grid = [];
    for (let r = 0; r < ROWS; r++) {
      const row = [];
      for (let c = 0; c < COLS; c++) {
        const border = r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1;
        row.push(border ? '#' : ' ');
      }
      grid.push(row);
    }
    editor.grid = grid;
    updateCounters();
    setStatus('New board. Draw traces, then paint data.');
  }

  function resetEditorToClassic() {
    editor.grid = gridFromRows(RAW_MAZE);
    updateCounters();
    setStatus('Stock rig loaded.');
  }

  function resumeGame() {
    hideMenus();
    state = pausedFrom || 'playing';
    last = 0;
  }

  function togglePause() {
    if (screen === 'editor') {
      closeEditor();
      return;
    }
    if (state === 'paused') {
      resumeGame();
      return;
    }
    if (state === 'gameover') return;

    pausedFrom = state;
    state = 'paused';
    showMenu('pause');
  }

  document.addEventListener('click', (e) => {
    const tool = e.target.closest('[data-brush]');
    if (tool) {
      editor.brush = tool.dataset.brush;
      updateToolButtons();
      if (editor.brush === 'cpu') {
        setStatus('Click a tile to place CPU-MAN. Click the marker again to remove it.');
      }
      return;
    }

    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (btn.blur) btn.blur();

    if (action === 'resume') resumeGame();
    else if (action === 'restart') startGame();
    else if (action === 'editor') openEditor();
    else if (action === 'back') closeEditor();
    else if (action === 'save') saveCurrentLevel();
    else if (action === 'play') playEditorLevel();
    else if (action === 'clear') clearEditor();
    else if (action === 'classic') resetEditorToClassic();
    else if (action === 'pause') togglePause();
  });

  els.speed.addEventListener('input', () => {
    setGameSpeed(Number(els.speed.value), true);
  });

  /* ------------------------------------------------------------------ *
   * Input
   * ------------------------------------------------------------------ */
  function setWant(dir) {
    pac.want = dir;
  }

  function primaryAction() {
    if (state === 'start' || state === 'gameover') startGame();
  }

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    const openMenu = openMenuEl();

    if (openMenu && k === 'tab') {
      if (cycleMenuFocus(e, openMenu)) e.preventDefault();
      return;
    }

    // Let a focused control activate itself instead of swallowing Enter/Space.
    const onControl =
      e.target instanceof Element &&
      e.target.closest('button, a[href], input, select, textarea, [role="button"]');
    if (onControl && (k === 'enter' || k === ' ')) return;

    // Leave arrows/home/end to the focused slider instead of steering the CPU.
    if (
      e.target === els.speed &&
      ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'home', 'end', 'pageup', 'pagedown'].indexOf(k) !== -1
    ) {
      return;
    }
    let handled = true;

    if (k === 'arrowup' || k === 'w') {
      if (screen === 'game') setWant({ x: UP.x, y: UP.y });
    } else if (k === 'arrowdown' || k === 's') {
      if (screen === 'game') setWant({ x: DOWN.x, y: DOWN.y });
    } else if (k === 'arrowleft' || k === 'a') {
      if (screen === 'game') setWant({ x: LEFT.x, y: LEFT.y });
    } else if (k === 'arrowright' || k === 'd') {
      if (screen === 'game') setWant({ x: RIGHT.x, y: RIGHT.y });
    } else if (k === 'enter' || k === ' ') {
      if (screen === 'game') primaryAction();
    } else if (k === 'p' || k === 'escape') {
      togglePause();
    } else handled = false;

    if (handled) e.preventDefault();
  });

  function tileFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;
    return { c: Math.floor(x / TS), r: Math.floor(y / TS) };
  }

  let touchOrigin = null;

  canvas.addEventListener('pointerdown', (e) => {
    if (screen === 'editor') {
      editor.painting = true;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {
        /* capture unsupported */
      }
      const t = tileFromEvent(e);
      editor.hover = t;
      const cell = editor.grid[t.r] ? editor.grid[t.r][t.c] : null;
      if (editor.brush === 'cpu' && cell === CPU_MARKER) {
        // Do not remove yet: a drag must be able to pick the marker up.
        editor.cpuPending = { c: t.c, r: t.r };
      } else {
        editor.cpuPending = null;
        paintAt(t.c, t.r);
      }
      e.preventDefault();
      return;
    }

    touchOrigin = { x: e.clientX, y: e.clientY };
    if (state === 'start' || state === 'gameover') primaryAction();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (screen !== 'editor') return;
    const t = tileFromEvent(e);
    editor.hover = t;
    if (!editor.painting || editor.brush === 'ghost') return;
    if (editor.cpuPending) {
      // Jitter inside the pressed tile must not toggle or repaint the marker.
      if (t.c === editor.cpuPending.c && t.r === editor.cpuPending.r) return;
      editor.cpuPending = null;
    }
    paintAt(t.c, t.r);
  });

  function endPaint() {
    editor.cpuPending = null;
    editor.painting = false;
    editor.hover = { c: -1, r: -1 };
  }

  canvas.addEventListener('pointerup', (e) => {
    if (screen === 'editor') {
      if (editor.cpuPending) {
        const { c, r } = editor.cpuPending;
        editor.cpuPending = null;
        const t = tileFromEvent(e);
        if (t.c === c && t.r === r && editor.grid[r][c] === CPU_MARKER) {
          editor.grid[r][c] = ' ';
          updateCounters();
          setStatus('CPU-MAN start removed. The stock tile is used instead.');
        }
      }
      editor.painting = false;
      return;
    }

    if (!touchOrigin) return;
    const dx = e.clientX - touchOrigin.x;
    const dy = e.clientY - touchOrigin.y;
    touchOrigin = null;
    if (Math.hypot(dx, dy) < 22) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      setWant(dx > 0 ? { x: RIGHT.x, y: RIGHT.y } : { x: LEFT.x, y: LEFT.y });
    } else {
      setWant(dy > 0 ? { x: DOWN.x, y: DOWN.y } : { x: UP.x, y: UP.y });
    }
  });

  canvas.addEventListener('pointercancel', endPaint);
  canvas.addEventListener('pointerleave', () => {
    if (screen === 'editor' && !editor.painting) editor.hover = { c: -1, r: -1 };
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'game' && (state === 'playing' || state === 'ready')) {
      pausedFrom = state;
      state = 'paused';
      showMenu('pause');
    }
  });

  /* ------------------------------------------------------------------ *
   * Boot
   * ------------------------------------------------------------------ */
  applyMaze(RAW_MAZE);
  resetPellets();
  resetActors();
  syncHud();

  els.speed.min = String(SPEED_MIN);
  els.speed.max = String(SPEED_MAX);
  els.speed.step = String(SPEED_STEP);
  els.speedMin.textContent = SPEED_MIN.toFixed(1) + '\u00d7';
  els.speedMax.textContent = SPEED_MAX.toFixed(1) + '\u00d7';

  let bootSpeed = 1;
  try {
    const rawSpeed = localStorage.getItem(SPEED_KEY);
    if (rawSpeed !== null) bootSpeed = Number(rawSpeed);
  } catch (err) {
    bootSpeed = 1;
  }
  setGameSpeed(bootSpeed, false);

  requestAnimationFrame(frame);
})();
