// Connect Four Master Edition - nx.js (Nintendo Switch) Port
// Renders directly to 1280x720 Canvas 2D with full Joy-Con / Pro Controller & Touch support.

const W = 1280;
const H = 720;

const ctx = screen.getContext('2d');

const ROWS = 6;
const COLS = 7;
const EMPTY = 0;
const P1 = 1;
const P2 = 2;
const SABOTAGE = 3;
const WALL = 4;
const ANVIL = 5;
const DUAL = 6;

const COLORS = {
  bg: '#0f172a',
  card: '#1e293b',
  board: '#1d4ed8',
  boardBorder: '#1e40af',
  empty: '#0f172a',
  p1: '#ef4444',
  p1Hover: 'rgba(252, 165, 165, 0.45)',
  p2: '#eab308',
  p2Hover: 'rgba(254, 240, 138, 0.45)',
  sabotage: '#64748b',
  wall: '#475569',
  anvil: '#334155',
  text: '#f8fafc',
  sub: '#94a3b8',
  accent: '#38bdf8',
  win: '#ffffff'
};

const MODES = [
  'normal', 'blitz', 'popout', 'connect3', 'flipflop', 'gridded',
  'powerup', 'colonies', 'memory', 'cylinder', 'torus', 'tetris',
  'schrodinger', 'gravity', 'reserve', 'rowshift', 'columnshift',
  'matrixshift', 'infection', 'mirror', 'fogofwar', 'sabotage',
  'mode4d', 'origami', 'hypercube', 'conveyor', 'doublo', 'scale'
] as const;

const MODE_LABELS: Record<string, string> = {
  normal: 'Normal', blitz: 'Blitz Mode', popout: 'PopOut', connect3: 'ConnectThree',
  flipflop: 'FlipFlop', gridded: 'Gridded', powerup: 'PowerUp', colonies: 'Colonies',
  memory: 'Memory', cylinder: 'Cylinder', torus: 'Torus', tetris: 'Tetris',
  schrodinger: "Schrodinger's", gravity: 'Gravity Shift', reserve: 'Reserve',
  rowshift: 'Rowshift', columnshift: 'Columnshift', matrixshift: 'MatrixShift',
  infection: 'Infection', mirror: 'Mirror', fogofwar: 'Fog of War',
  sabotage: 'Sabotage', mode4d: '4D (3 Boards)', origami: 'Origami',
  hypercube: 'HyperCube (6 Boards)', conveyor: 'Conveyor', doublo: 'Doublo', scale: 'Scale'
};

const BOARD_NAMES_4D = ['Past', 'Present', 'Future'];
const BOARD_NAMES_HYPERCUBE = [
  'Prime: Past', 'Prime: Present', 'Prime: Future',
  'Alt: Past', 'Alt: Present', 'Alt: Future'
];
const BOARD_NAMES_DOUBLO = ['Board A (Col 7 ->)', '(<- Col 1) Board B'];

// --- Game State ---
let modeIdx = 0;
let mode = MODES[modeIdx];
let vsCpu = true;
let cpuLevel = 50;

let boards: number[][][] = [];
let numBoards = 1;
let gravityDir: 'DOWN' | 'UP' | 'LEFT' | 'RIGHT' = 'DOWN';
let currentPlayer = P1;
let selectedChipColor = P1;
let schrodingerCurrentChip = P1;
let selectedPowerUp: string | null = null;
let extraTurnPending = false;
let gameOver = false;
let isCpuThinking = false;
let isBoardRevealed = false;
let statusMessage = "Player 1's Turn";
let winningCells: number[][] = [];

let sabotageRemaining = 6;
let origamiFoldUsed: Record<number, boolean> = { 1: false, 2: false };
let reserves: Record<number, number> = { 1: EMPTY, 2: EMPTY };
let powerInventory: Record<number, Record<string, number>> = {
  1: { wall: 2, play2: 1, bomb: 1, anvil: 1 },
  2: { wall: 2, play2: 1, bomb: 1, anvil: 1 }
};

let lastDropCol: number | null = null;
let lastDropRow: number | null = null;
let lastDropBoard: number | null = null;
let lastShiftAction: { b: number; type: string; index: number; dir: number } | null = null;

// Cursor state
let cursorB = 0;
let cursorR = 2;
let cursorC = 3;

// Blitz timer
let blitzSeconds = 5;
let timeLeft = 5;
let lastFrameTime = Date.now();
let timerAcc = 0;
let cpuDelay = 0;

// Cached board layout rects for touch input
interface BoardRect { b: number; x: number; y: number; w: number; h: number; cellSize: number; gap: number; pad: number; }
let boardRects: BoardRect[] = [];

// --- Button Edge Detection ---
let prevButtons: Record<number, boolean> = {};
function isJustPressed(pad: Gamepad, idx: number): boolean {
  const down = !!pad.buttons[idx]?.pressed;
  const was = !!prevButtons[idx];
  return down && !was;
}
function snapshotButtons(pad: Gamepad) {
  for (let i = 0; i < pad.buttons.length; i++) {
    prevButtons[i] = !!pad.buttons[i]?.pressed;
  }
}

// --- Core Logic ---
function resetGame() {
  mode = MODES[modeIdx];
  if (mode === 'mode4d') numBoards = 3;
  else if (mode === 'hypercube') numBoards = 6;
  else if (mode === 'doublo') numBoards = 2;
  else numBoards = 1;

  boards = [];
  for (let b = 0; b < numBoards; b++) {
    boards.push(Array.from({ length: ROWS }, () => Array(COLS).fill(EMPTY)));
  }

  gravityDir = 'DOWN';
  currentPlayer = P1;
  selectedChipColor = P1;
  selectedPowerUp = null;
  extraTurnPending = false;
  gameOver = false;
  isCpuThinking = false;
  isBoardRevealed = false;
  winningCells = [];
  sabotageRemaining = 6;
  origamiFoldUsed = { 1: false, 2: false };
  reserves = { 1: EMPTY, 2: EMPTY };
  powerInventory = {
    1: { wall: 2, play2: 1, bomb: 1, anvil: 1 },
    2: { wall: 2, play2: 1, bomb: 1, anvil: 1 }
  };
  lastDropBoard = null; lastDropRow = null; lastDropCol = null;
  lastShiftAction = null;
  cursorB = 0; cursorR = 2; cursorC = 3;
  timeLeft = blitzSeconds;
  timerAcc = 0;
  cpuDelay = 0;

  if (mode === 'schrodinger') rollSchrodingerChip();
  updateStatusMessage();
}

function rollSchrodingerChip() {
  schrodingerCurrentChip = Math.random() < 0.5 ? P1 : P2;
}

function updateStatusMessage() {
  if (gameOver) return;
  if (vsCpu) {
    statusMessage = currentPlayer === P1 ? "Your Turn (P1)" : "CPU Thinking...";
  } else {
    statusMessage = `Player ${currentPlayer}'s Turn`;
  }
}

function getScaleCounts() {
  let left = 0, right = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (boards[0][r][c] !== EMPTY) {
        if (c <= 2) left++;
        else if (c >= 4) right++;
      }
    }
  }
  return { left, right };
}

function isColumnBlockedByScale(c: number): boolean {
  if (mode !== 'scale' || c === 3) return false;
  const { left, right } = getScaleCounts();
  if (c <= 2 && left - right >= 3) return true;
  if (c >= 4 && right - left >= 3) return true;
  return false;
}

function getOpenRow(boardState: number[][], col: number): number {
  if (gravityDir === 'UP') {
    for (let r = 0; r < ROWS; r++) if (boardState[r][col] === EMPTY) return r;
  } else {
    for (let r = ROWS - 1; r >= 0; r--) if (boardState[r][col] === EMPTY) return r;
  }
  return -1;
}

function applyGravityToGrid() {
  if (mode === 'torus') return;
  for (let b = 0; b < numBoards; b++) {
    if (gravityDir === 'DOWN') {
      for (let c = 0; c < COLS; c++) {
        let open = ROWS - 1;
        for (let r = ROWS - 1; r >= 0; r--) {
          if (boards[b][r][c] !== EMPTY) {
            const t = boards[b][r][c]; boards[b][r][c] = EMPTY; boards[b][open][c] = t; open--;
          }
        }
      }
    } else if (gravityDir === 'UP') {
      for (let c = 0; c < COLS; c++) {
        let open = 0;
        for (let r = 0; r < ROWS; r++) {
          if (boards[b][r][c] !== EMPTY) {
            const t = boards[b][r][c]; boards[b][r][c] = EMPTY; boards[b][open][c] = t; open++;
          }
        }
      }
    } else if (gravityDir === 'LEFT') {
      for (let r = 0; r < ROWS; r++) {
        let open = 0;
        for (let c = 0; c < COLS; c++) {
          if (boards[b][r][c] !== EMPTY) {
            const t = boards[b][r][c]; boards[b][r][c] = EMPTY; boards[b][r][open] = t; open++;
          }
        }
      }
    } else if (gravityDir === 'RIGHT') {
      for (let r = 0; r < ROWS; r++) {
        let open = COLS - 1;
        for (let c = COLS - 1; c >= 0; c--) {
          if (boards[b][r][c] !== EMPTY) {
            const t = boards[b][r][c]; boards[b][r][c] = EMPTY; boards[b][r][open] = t; open--;
          }
        }
      }
    }
  }
}

function makeMove(b: number, col: number, rowHint: number | null = null): boolean {
  if (gameOver || isColumnBlockedByScale(col)) return false;

  if (mode === 'torus') {
    const r = rowHint ?? cursorR;
    if (boards[b][r][col] !== EMPTY) return false;
    boards[b][r][col] = currentPlayer;
    lastDropBoard = b; lastDropRow = r; lastDropCol = col;
  } else if (mode === 'powerup' && selectedPowerUp) {
    if (!executePowerUp(b, col, selectedPowerUp, currentPlayer)) return false;
  } else {
    const row = getOpenRow(boards[b], col);
    if (row === -1) return false;
    let chipColor = currentPlayer;
    if (mode === 'sabotage') chipColor = selectedChipColor;
    if (mode === 'schrodinger') chipColor = schrodingerCurrentChip;

    if (chipColor === SABOTAGE) {
      if (sabotageRemaining <= 0) return false;
      sabotageRemaining--;
    }

    boards[b][row][col] = chipColor;
    lastDropBoard = b; lastDropRow = row; lastDropCol = col;

    if (mode === 'mirror') {
      const mirrorCol = 6 - col;
      if (mirrorCol !== col) {
        const opp = currentPlayer === P1 ? P2 : P1;
        const mRow = getOpenRow(boards[b], mirrorCol);
        if (mRow !== -1) boards[b][mRow][mirrorCol] = opp;
      }
    }
  }

  lastShiftAction = null;
  processTurnEnd();
  return true;
}

function executePowerUp(b: number, col: number, power: string, player: number): boolean {
  const opp = player === P1 ? P2 : P1;
  if (power === 'wall') {
    const r = getOpenRow(boards[b], col); if (r === -1) return false;
    boards[b][r][col] = WALL; powerInventory[player].wall--;
    lastDropBoard = b; lastDropRow = r; lastDropCol = col;
  } else if (power === 'play2') {
    const r = getOpenRow(boards[b], col); if (r === -1) return false;
    boards[b][r][col] = player; powerInventory[player].play2--; extraTurnPending = true;
    lastDropBoard = b; lastDropRow = r; lastDropCol = col;
  } else if (power === 'bomb') {
    if (boards[b][ROWS - 1][col] !== opp) return false;
    for (let r = ROWS - 1; r > 0; r--) boards[b][r][col] = boards[b][r - 1][col];
    boards[b][0][col] = EMPTY; powerInventory[player].bomb--;
  } else if (power === 'anvil') {
    for (let r = 0; r < ROWS; r++) boards[b][r][col] = EMPTY;
    boards[b][ROWS - 1][col] = ANVIL; powerInventory[player].anvil--;
    lastDropBoard = b; lastDropRow = ROWS - 1; lastDropCol = col;
  }
  selectedPowerUp = null;
  return true;
}

function handlePopout(b: number, col: number) {
  if (gameOver || mode !== 'popout') return;
  if (boards[b][ROWS - 1][col] !== currentPlayer) return;
  for (let r = ROWS - 1; r > 0; r--) boards[b][r][col] = boards[b][r - 1][col];
  boards[b][0][col] = EMPTY;
  processTurnEnd();
}

function handleOrigamiFold() {
  if (gameOver || mode !== 'origami' || origamiFoldUsed[currentPlayer]) return;
  origamiFoldUsed[currentPlayer] = true;
  for (let b = 0; b < numBoards; b++) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < 3; c++) {
        const mc = 6 - c;
        const l = boards[b][r][c], rt = boards[b][r][mc];
        if (l !== EMPTY || rt !== EMPTY) {
          if (l === rt) { boards[b][r][c] = l; boards[b][r][mc] = EMPTY; }
          else if (l !== EMPTY && rt !== EMPTY) { boards[b][r][c] = EMPTY; boards[b][r][mc] = EMPTY; }
          else { boards[b][r][c] = l !== EMPTY ? l : rt; boards[b][r][mc] = EMPTY; }
        }
      }
    }
  }
  applyGravityToGrid();
  processTurnEnd();
}

function handleShiftRow(b: number, row: number, dir: number) {
  if (gameOver || (mode !== 'rowshift' && mode !== 'matrixshift')) return;
  if (lastShiftAction && lastShiftAction.b === b && lastShiftAction.type === 'row' && lastShiftAction.index === row && lastShiftAction.dir === -dir) return;
  const nr = Array(COLS).fill(EMPTY);
  for (let c = 0; c < COLS; c++) nr[(c + dir + COLS) % COLS] = boards[b][row][c];
  boards[b][row] = nr;
  lastShiftAction = { b, type: 'row', index: row, dir };
  applyGravityToGrid();
  processTurnEnd();
}

function handleShiftCol(b: number, col: number, dir: number) {
  if (gameOver || (mode !== 'columnshift' && mode !== 'matrixshift')) return;
  if (lastShiftAction && lastShiftAction.b === b && lastShiftAction.type === 'col' && lastShiftAction.index === col && lastShiftAction.dir === -dir) return;
  const nc = Array(ROWS).fill(EMPTY);
  for (let r = 0; r < ROWS; r++) nc[(r + dir + ROWS) % ROWS] = boards[b][r][col];
  for (let r = 0; r < ROWS; r++) boards[b][r][col] = nc[r];
  lastShiftAction = { b, type: 'col', index: col, dir };
  applyGravityToGrid();
  processTurnEnd();
}

function handleMemoryClaimWin() {
  if (gameOver || (mode !== 'memory' && mode !== 'fogofwar')) return;
  isBoardRevealed = true;
  gameOver = true;
  const win = evaluateGlobalWinState(currentPlayer, mode);
  if (win) {
    winningCells = win;
    statusMessage = `Correct! Player ${currentPlayer} Wins! (+ Reset)`;
  } else {
    const opp = currentPlayer === P1 ? P2 : P1;
    statusMessage = `Wrong Guess! Player ${opp} Wins! (+ Reset)`;
  }
}

function applyInfection(player: number) {
  const opp = player === P1 ? P2 : P1;
  for (let b = 0; b < numBoards; b++) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (boards[b][r][c] === opp) {
          if (c > 0 && c < COLS - 1 && boards[b][r][c - 1] === player && boards[b][r][c + 1] === player) boards[b][r][c] = player;
          else if (r > 0 && r < ROWS - 1 && boards[b][r - 1][c] === player && boards[b][r + 1][c] === player) boards[b][r][c] = player;
        }
      }
    }
  }
}

function applyConveyorShift() {
  for (let b = 0; b < numBoards; b++) {
    const top = [...boards[b][0]];
    for (let c = 0; c < COLS; c++) boards[b][0][c] = top[(c - 1 + COLS) % COLS];
  }
  applyGravityToGrid();
}

function processTurnEnd() {
  if (mode === 'infection') applyInfection(currentPlayer);
  if (mode === 'conveyor') applyConveyorShift();
  if (mode === 'tetris') {
    for (let b = 0; b < numBoards; b++) {
      for (let r = ROWS - 1; r >= 0; r--) {
        if (boards[b][r].every((c) => c !== EMPTY)) {
          for (let tr = r; tr > 0; tr--) boards[b][tr] = [...boards[b][tr - 1]];
          boards[b][0] = Array(COLS).fill(EMPTY);
          r++;
        }
      }
    }
  }

  if (mode !== 'memory' && mode !== 'fogofwar') {
    const p1Win = evaluateGlobalWinState(P1, mode);
    const p2Win = evaluateGlobalWinState(P2, mode);
    if (p1Win || p2Win) {
      gameOver = true;
      if (p1Win && p2Win) {
        winningCells = currentPlayer === P1 ? p1Win : p2Win;
        statusMessage = `Player ${currentPlayer} Wins! (Press + to Reset)`;
      } else if (p1Win) {
        winningCells = p1Win;
        statusMessage = 'Player 1 Wins! (Press + to Reset)';
      } else {
        winningCells = p2Win!;
        statusMessage = (vsCpu ? 'CPU' : 'Player 2') + ' Wins! (Press + to Reset)';
      }
      return;
    }
    if (isDraw()) {
      gameOver = true;
      statusMessage = "It's a Draw! (Press + to Reset)";
      return;
    }
  }

  if (extraTurnPending) extraTurnPending = false;
  else currentPlayer = currentPlayer === P1 ? P2 : P1;

  selectedChipColor = currentPlayer;
  if (mode === 'schrodinger') rollSchrodingerChip();
  timeLeft = blitzSeconds;
  timerAcc = 0;
  updateStatusMessage();

  if (vsCpu && currentPlayer === P2 && !gameOver) {
    isCpuThinking = true;
    cpuDelay = 0.35;
  }
}

function isDraw(): boolean {
  if (mode === 'torus') return boards.every((bs) => bs.every((r) => r.every((c) => c !== EMPTY)));
  return boards.every((bs) => bs[0].every((c) => c !== EMPTY));
}

// --- Win Evaluators ---
function evaluateGlobalWinState(player: number, m: string): number[][] | null {
  if (m === 'colonies') return checkColoniesWin(player);
  const reqLen = m === 'connect3' ? 3 : 4;
  const allowDiag = m !== 'gridded';
  const wrapX = m === 'cylinder' || m === 'torus';
  const wrapY = m === 'torus';

  for (let b = 0; b < numBoards; b++) {
    const sw = checkWinUniversal(boards[b], player, reqLen, allowDiag, wrapX, wrapY);
    if (sw) return sw.map(([r, c]) => [b, r, c]);
  }
  if (m === 'mode4d' || m === 'hypercube' || m === 'doublo') {
    return checkInterBoardWin(player, m, reqLen, allowDiag);
  }
  return null;
}

function checkInterBoardWin(player: number, m: string, length: number, allowDiag: boolean): number[][] | null {
  if (m === 'doublo') {
    const getCell = (r: number, vCol: number) => {
      if (r < 0 || r >= ROWS || vCol < 0 || vCol > 12) return null;
      if (vCol < 6) return { b: 0, r, c: vCol, val: boards[0][r][vCol] };
      if (vCol === 6) {
        const vA = boards[0][r][6], vB = boards[1][r][0];
        const ok = vA === player || vB === player;
        return { b: vA === player ? 0 : 1, r, c: vA === player ? 6 : 0, val: ok ? player : EMPTY };
      }
      return { b: 1, r, c: vCol - 6, val: boards[1][r][vCol - 6] };
    };
    const dirs = [[0, 1]];
    if (allowDiag) dirs.push([1, 1], [-1, 1]);
    for (let r = 0; r < ROWS; r++) {
      for (let vCol = 0; vCol <= 13 - length; vCol++) {
        for (const [dr, dc] of dirs) {
          let ok = true; const path: number[][] = [];
          for (let i = 0; i < length; i++) {
            const cell = getCell(r + dr * i, vCol + dc * i);
            if (!cell || cell.val !== player) { ok = false; break; }
            path.push([cell.b, cell.r, cell.c]);
          }
          if (ok) return path;
        }
      }
    }
    return null;
  }

  const timelines = m === 'mode4d' ? [[0, 1, 2]] : [[0, 1, 2], [3, 4, 5]];
  for (const set of timelines) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (boards[set[0]][r][c] === player && boards[set[1]][r][c] === player && boards[set[2]][r][c] === player) {
          return [[set[0], r, c], [set[1], r, c], [set[2], r, c]];
        }
      }
    }
    if (allowDiag) {
      for (let r = 0; r <= ROWS - 3; r++) {
        for (let c = 0; c <= COLS - 3; c++) {
          if (boards[set[0]][r][c] === player && boards[set[1]][r + 1][c + 1] === player && boards[set[2]][r + 2][c + 2] === player) {
            return [[set[0], r, c], [set[1], r + 1, c + 1], [set[2], r + 2, c + 2]];
          }
        }
      }
    }
  }
  return null;
}

function checkColoniesWin(player: number): number[][] | null {
  const dirs = [[0, 1], [1, 0], [1, 1], [-1, 1]];
  const lines: number[][][] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      for (const [dr, dc] of dirs) {
        const cells: number[][] = []; let ok = true;
        for (let i = 0; i < 3; i++) {
          const nr = r + dr * i, nc = c + dc * i;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) { ok = false; break; }
          const v = boards[0][nr][nc];
          if (v !== player && v !== DUAL) { ok = false; break; }
          cells.push([nr, nc]);
        }
        if (ok) lines.push(cells);
      }
    }
  }
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const overlap = lines[i].some((a) => lines[j].some((b) => a[0] === b[0] && a[1] === b[1]));
      if (!overlap) return [...lines[i].map(([r, c]) => [0, r, c]), ...lines[j].map(([r, c]) => [0, r, c])];
    }
  }
  return null;
}

function checkWinUniversal(bs: number[][], player: number, length: number, allowDiag: boolean, wrapX: boolean, wrapY: boolean): number[][] | null {
  const dirs = [[0, 1], [1, 0]];
  if (allowDiag) dirs.push([1, 1], [-1, 1]);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      for (const [dr, dc] of dirs) {
        const cells: number[][] = []; let ok = true;
        for (let i = 0; i < length; i++) {
          let nr = r + dr * i, nc = c + dc * i;
          if (wrapX) nc = (nc % COLS + COLS) % COLS;
          if (wrapY) nr = (nr % ROWS + ROWS) % ROWS;
          if (!wrapX && (nc < 0 || nc >= COLS)) { ok = false; break; }
          if (!wrapY && (nr < 0 || nr >= ROWS)) { ok = false; break; }
          const v = bs[nr][nc];
          if (v !== player && v !== DUAL) { ok = false; break; }
          cells.push([nr, nc]);
        }
        if (ok) return cells;
      }
    }
  }
  return null;
}

// --- CPU AI ---
function executeCpuMove() {
  const choices: [number, number][] = [];
  for (let b = 0; b < numBoards; b++) {
    for (let c = 0; c < COLS; c++) {
      if (!isColumnBlockedByScale(c) && getOpenRow(boards[b], c) !== -1) choices.push([b, c]);
    }
  }
  if (choices.length === 0) return;

  const optimal = Math.random() < (cpuLevel - 1) / 99;
  if ((mode === 'memory' || mode === 'fogofwar') && optimal && evaluateGlobalWinState(P2, mode)) {
    handleMemoryClaimWin(); return;
  }
  selectedChipColor = (mode === 'sabotage' && sabotageRemaining > 0 && Math.random() < 0.25) ? SABOTAGE : P2;

  if (optimal) {
    for (const [b, c] of choices) {
      const r = getOpenRow(boards[b], c);
      boards[b][r][c] = mode === 'schrodinger' ? schrodingerCurrentChip : selectedChipColor;
      if (evaluateGlobalWinState(P2, mode)) { boards[b][r][c] = EMPTY; makeMove(b, c); return; }
      boards[b][r][c] = EMPTY;
    }
    for (const [b, c] of choices) {
      const r = getOpenRow(boards[b], c);
      boards[b][r][c] = P1;
      if (evaluateGlobalWinState(P1, mode)) { boards[b][r][c] = EMPTY; makeMove(b, c); return; }
      boards[b][r][c] = EMPTY;
    }
    let bestScore = -Infinity, best = choices[0];
    for (const [b, c] of choices) {
      const r = getOpenRow(boards[b], c);
      boards[b][r][c] = P2;
      let score = 0;
      for (let rr = 0; rr < ROWS; rr++) if (boards[b][rr][3] === P2) score += 4;
      boards[b][r][c] = EMPTY;
      if (score > bestScore) { bestScore = score; best = [b, c]; }
    }
    makeMove(best[0], best[1]);
  } else {
    const [rb, rc] = choices[Math.floor(Math.random() * choices.length)];
    makeMove(rb, rc);
  }
}

// --- Rendering ---
function draw() {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = COLORS.card;
  ctx.fillRect(24, 16, W - 48, 72);

  ctx.fillStyle = COLORS.text;
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('CONNECT FOUR', 44, 52);

  ctx.fillStyle = COLORS.sub;
  ctx.font = '18px sans-serif';
  ctx.fillText(`Mode: ${MODE_LABELS[mode]}  |  ${vsCpu ? `VS CPU (Lv ${cpuLevel})` : '2P Local'}`, 44, 76);

  // Status Center
  ctx.textAlign = 'center';
  ctx.fillStyle = currentPlayer === P1 ? COLORS.p1 : COLORS.p2;
  ctx.beginPath();
  ctx.arc(W / 2 - 140, 52, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = COLORS.text;
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(statusMessage, W / 2 + 10, 59);

  if (mode === 'blitz' && !gameOver) {
    ctx.fillStyle = timeLeft <= 2 ? COLORS.p1 : COLORS.accent;
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.ceil(timeLeft)}s`, W - 48, 59);
  } else if (mode === 'sabotage') {
    ctx.fillStyle = COLORS.sub;
    ctx.font = '18px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`Sabotage: ${sabotageRemaining} | Active: ${selectedChipColor === SABOTAGE ? 'GREY' : 'OWN'}`, W - 48, 59);
  } else if (mode === 'powerup') {
    const inv = powerInventory[currentPlayer];
    ctx.fillStyle = COLORS.accent;
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`Power: ${selectedPowerUp || 'None'} | W:${inv.wall} P2:${inv.play2} B:${inv.bomb} A:${inv.anvil}`, W - 48, 59);
  } else if (mode === 'schrodinger') {
    ctx.fillStyle = schrodingerCurrentChip === P1 ? COLORS.p1 : COLORS.p2;
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`Chip: ${schrodingerCurrentChip === P1 ? 'RED' : 'YELLOW'}`, W - 48, 59);
  } else if (mode === 'gravity') {
    ctx.fillStyle = COLORS.accent;
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`Gravity: ${gravityDir}`, W - 48, 59);
  }

  // Board Layout
  boardRects = [];
  const areaTop = 110;
  const areaH = H - 180;
  const colsLayout = numBoards === 1 ? 1 : (numBoards === 2 ? 2 : 3);
  const rowsLayout = numBoards <= 3 ? 1 : 2;
  const slotW = (W - 80) / colsLayout;
  const slotH = areaH / rowsLayout;

  const scaleTilt = mode === 'scale' ? (() => {
    const { left, right } = getScaleCounts();
    return Math.max(-0.26, Math.min(0.26, (right - left) * 0.052));
  })() : 0;

  for (let b = 0; b < numBoards; b++) {
    const lx = b % colsLayout;
    const ly = Math.floor(b / colsLayout);
    const maxW = slotW - 36;
    const maxH = slotH - (numBoards > 1 ? 44 : 20);
    const cellSize = Math.floor(Math.min((maxW - 32) / COLS, (maxH - 32) / ROWS) * 0.88);
    const gap = Math.max(4, Math.floor(cellSize * 0.12));
    const pad = 12;
    const bw = COLS * cellSize + (COLS - 1) * gap + pad * 2;
    const bh = ROWS * cellSize + (ROWS - 1) * gap + pad * 2;
    const bx = 40 + lx * slotW + (slotW - bw) / 2;
    const by = areaTop + ly * slotH + (slotH - bh) / 2 + (numBoards > 1 ? 12 : 0);

    boardRects.push({ b, x: bx, y: by, w: bw, h: bh, cellSize, gap, pad });

    ctx.save();
    if (mode === 'scale' && b === 0) {
      ctx.translate(bx + bw / 2, by + bh / 2);
      ctx.rotate(scaleTilt);
      ctx.translate(-(bx + bw / 2), -(by + bh / 2));
    }

    if (numBoards > 1) {
      ctx.fillStyle = b === cursorB ? COLORS.accent : COLORS.sub;
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      const title = mode === 'mode4d' ? BOARD_NAMES_4D[b] : mode === 'hypercube' ? BOARD_NAMES_HYPERCUBE[b] : BOARD_NAMES_DOUBLO[b];
      ctx.fillText(title, bx + bw / 2, by - 10);
    }

    // Board frame
    ctx.fillStyle = COLORS.boardBorder;
    ctx.fillRect(bx - 4, by - 4, bw + 8, bh + 8);
    ctx.fillStyle = COLORS.board;
    ctx.fillRect(bx, by, bw, bh);

    // Highlight active board
    if (numBoards > 1 && b === cursorB && !gameOver) {
      ctx.strokeStyle = COLORS.accent;
      ctx.lineWidth = 3;
      ctx.strokeRect(bx - 6, by - 6, bw + 12, bh + 12);
    }

    const hideMemory = mode === 'memory' && !isBoardRevealed && !gameOver;
    const isFog = mode === 'fogofwar' && !isBoardRevealed && !gameOver;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cx = bx + pad + c * (cellSize + gap) + cellSize / 2;
        const cy = by + pad + r * (cellSize + gap) + cellSize / 2;
        const rad = cellSize / 2;
        const val = boards[b][r][c];
        const fogHidden = isFog && ((currentPlayer === P1 && c >= 3) || (currentPlayer === P2 && c <= 3));

        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        if (hideMemory) ctx.fillStyle = COLORS.empty;
        else if (fogHidden) ctx.fillStyle = '#020617';
        else if (val === P1) ctx.fillStyle = COLORS.p1;
        else if (val === P2) ctx.fillStyle = COLORS.p2;
        else if (val === SABOTAGE) ctx.fillStyle = COLORS.sabotage;
        else if (val === WALL) ctx.fillStyle = COLORS.wall;
        else if (val === ANVIL) ctx.fillStyle = COLORS.anvil;
        else ctx.fillStyle = COLORS.empty;
        ctx.fill();

        if (hideMemory && lastDropBoard === b && lastDropRow === r && lastDropCol === c) {
          ctx.fillStyle = COLORS.accent;
          ctx.beginPath(); ctx.arc(cx, cy, Math.max(4, rad * 0.3), 0, Math.PI * 2); ctx.fill();
        }
        if (val === WALL && !hideMemory && !fogHidden) {
          ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2; ctx.stroke();
        }

        // Win highlight
        if (winningCells.some(([wb, wr, wc]) => wb === b && wr === r && wc === c)) {
          ctx.strokeStyle = COLORS.win; ctx.lineWidth = 4; ctx.stroke();
        }

        // Cursor / preview
        if (!gameOver && b === cursorB && c === cursorC) {
          if (mode === 'torus' ? r === cursorR : r === getOpenRow(boards[b], c)) {
            ctx.fillStyle = currentPlayer === P1 ? COLORS.p1Hover : COLORS.p2Hover;
            ctx.beginPath(); ctx.arc(cx, cy, rad * 0.85, 0, Math.PI * 2); ctx.fill();
          }
          if (r === 0 && mode !== 'torus') {
            ctx.fillStyle = currentPlayer === P1 ? COLORS.p1 : COLORS.p2;
            ctx.beginPath();
            ctx.moveTo(cx, by - 8);
            ctx.lineTo(cx - 8, by - 20);
            ctx.lineTo(cx + 8, by - 20);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
    }
    ctx.restore();
  }

  // Footer Controls Legend
  ctx.fillStyle = COLORS.card;
  ctx.fillRect(24, H - 56, W - 48, 42);
  ctx.fillStyle = COLORS.sub;
  ctx.font = '15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    'D-Pad: Move  |  A: Drop  |  B: Cancel  |  X: PopOut/Claim  |  Y: Special  |  L/R: Mode  |  ZL/ZR: Shift/Gravity  |  -: CPU/2P  |  +: Reset',
    W / 2, H - 30
  );
}

// --- Input Loop ---
function update() {
  const now = Date.now();
  const dt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;

  if (mode === 'blitz' && !gameOver && !isCpuThinking) {
    timerAcc += dt;
    if (timerAcc >= 1) {
      timeLeft -= timerAcc;
      timerAcc = 0;
      if (timeLeft <= 0) {
        currentPlayer = currentPlayer === P1 ? P2 : P1;
        timeLeft = blitzSeconds;
        updateStatusMessage();
        if (vsCpu && currentPlayer === P2) { isCpuThinking = true; cpuDelay = 0.35; }
      }
    }
  }

  if (isCpuThinking && !gameOver) {
    cpuDelay -= dt;
    if (cpuDelay <= 0) {
      isCpuThinking = false;
      executeCpuMove();
    }
  }

  const pads = navigator.getGamepads?.() || [];
  const pad = pads[0];
  if (pad) {
    // Standard Switch button mapping in nx.js:
    // 0:A, 1:B, 2:X, 3:Y, 4:L, 5:R, 6:ZL, 7:ZR, 8:Minus, 9:Plus
    // 12:Up, 13:Down, 14:Left, 15:Right
    if (isJustPressed(pad, 14)) cursorC = (cursorC - 1 + COLS) % COLS;
    if (isJustPressed(pad, 15)) cursorC = (cursorC + 1) % COLS;
    if (isJustPressed(pad, 12)) {
      if (mode === 'torus') cursorR = (cursorR - 1 + ROWS) % ROWS;
      else if (numBoards > 1) cursorB = (cursorB - 1 + numBoards) % numBoards;
    }
    if (isJustPressed(pad, 13)) {
      if (mode === 'torus') cursorR = (cursorR + 1) % ROWS;
      else if (numBoards > 1) cursorB = (cursorB + 1) % numBoards;
    }

    if (isJustPressed(pad, 0) && !isCpuThinking) makeMove(cursorB, cursorC, mode === 'torus' ? cursorR : null);
    if (isJustPressed(pad, 1)) selectedPowerUp = null;
    if (isJustPressed(pad, 2) && !isCpuThinking) {
      if (mode === 'popout') handlePopout(cursorB, cursorC);
      else if (mode === 'memory' || mode === 'fogofwar') handleMemoryClaimWin();
    }
    if (isJustPressed(pad, 3) && !isCpuThinking) {
      if (mode === 'powerup') {
        const list = [null, 'wall', 'play2', 'bomb', 'anvil'];
        selectedPowerUp = list[(list.indexOf(selectedPowerUp) + 1) % list.length];
      } else if (mode === 'sabotage' && sabotageRemaining > 0) {
        selectedChipColor = selectedChipColor === SABOTAGE ? currentPlayer : SABOTAGE;
      } else if (mode === 'origami') {
        handleOrigamiFold();
      }
    }
    if (isJustPressed(pad, 4)) { modeIdx = (modeIdx - 1 + MODES.length) % MODES.length; resetGame(); }
    if (isJustPressed(pad, 5)) { modeIdx = (modeIdx + 1) % MODES.length; resetGame(); }
    if (isJustPressed(pad, 6) && !isCpuThinking) {
      if (mode === 'gravity') {
        const dirs: ('DOWN' | 'UP' | 'LEFT' | 'RIGHT')[] = ['DOWN', 'LEFT', 'UP', 'RIGHT'];
        gravityDir = dirs[(dirs.indexOf(gravityDir) + 1) % 4];
        applyGravityToGrid(); processTurnEnd();
      } else if (mode === 'rowshift' || mode === 'matrixshift') {
        handleShiftRow(cursorB, Math.min(ROWS - 1, cursorR), -1);
      } else if (mode === 'columnshift') {
        handleShiftCol(cursorB, cursorC, -1);
      }
    }
    if (isJustPressed(pad, 7) && !isCpuThinking) {
      if (mode === 'rowshift' || mode === 'matrixshift') handleShiftRow(cursorB, Math.min(ROWS - 1, cursorR), 1);
      else if (mode === 'columnshift') handleShiftCol(cursorB, cursorC, 1);
    }
    if (isJustPressed(pad, 8)) { vsCpu = !vsCpu; resetGame(); }
    if (isJustPressed(pad, 9)) resetGame();

    snapshotButtons(pad);
  }

  draw();
  requestAnimationFrame(update);
}

// Optional Touch Support
screen.addEventListener?.('touchstart', (e: any) => {
  if (gameOver || isCpuThinking || !e.changedTouches?.[0]) return;
  const t = e.changedTouches[0];
  for (const br of boardRects) {
    if (t.clientX >= br.x && t.clientX <= br.x + br.w && t.clientY >= br.y && t.clientY <= br.y + br.h) {
      const col = Math.floor((t.clientX - br.x - br.pad) / (br.cellSize + br.gap));
      const row = Math.floor((t.clientY - br.y - br.pad) / (br.cellSize + br.gap));
      if (col >= 0 && col < COLS && row >= 0 && row < ROWS) {
        cursorB = br.b; cursorC = col; cursorR = row;
        makeMove(br.b, col, mode === 'torus' ? row : null);
        break;
      }
    }
  }
});

resetGame();
requestAnimationFrame(update);
```[cite: 1]
