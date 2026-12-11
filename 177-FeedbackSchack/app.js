import { Chess, DEFAULT_POSITION } from './vendor/chess.js';
import { Engine, loss, uci } from './engine.js';

const el = id => document.getElementById(id);
const form = el('settings');
const names = { k: 'kung', q: 'dam', r: 'torn', b: 'löpare', n: 'springare', p: 'bonde' };
const limits = {
  nodes: { label: 'Antal noder', min: 100, max: 10000000, value: 1000000, step: 1 },
  movetime: { label: 'Antal sekunder', min: 0.1, max: 30, value: 1, step: 0.1 },
  depth: { label: 'Antal nivåer', min: 1, max: 20, value: 20, step: 1 },
};


const colors = ['w', 'b'];
let game = {
  chess: new Chess(),
  phase: 'idle',
  clocks: { w: 900000, b: 900000 },
  undoCount: { w: 0, b: 0 },
  feedback: {},
};


const other = color => color === 'w' ? 'b' : 'w';
const side = color => color === 'w' ? 'Vit' : 'Svart';
const status = text => { el('status').textContent = text; };
const lossColor = value => value < 30 ? 'good' : value < 100 ? 'medium' : 'bad';



function remaining(color) {
  return Math.max(0, game.clocks[color] - (game.running === color ? performance.now() - game.started : 0));
}

function stopClock() {
  if (game.running) game.clocks[game.running] = remaining(game.running);
  game.running = null;
}

function resumeClock() {
  if (!el('settings-panel').hidden || game.running) return;
  if (game.phase !== 'play' && game.phase !== 'evaluating' && game.phase !== 'review') return;
  game.running = game.review?.color ?? game.chess.turn();
  game.started = performance.now();
}



function renderClocks() {
  for (const color of colors) {
    const clock = el('clock-' + color);
    const seconds = Math.ceil(remaining(color) / 1000);
    clock.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    clock.parentElement.classList.toggle('active', game.running === color);
  }
}

function undoPriority() {
  const { w, b } = game.undoCount;
  return w === b ? '=' : w < b ? 'white' : 'black';
}

function renderControls() {
  const facing = game.review?.color ?? game.chess.turn();
  el('control-strip').classList.toggle('face-black', facing === 'b');
  const priority = undoPriority();
  const rights = priority === '=' ? 'Båda får ångra' : (priority === 'white' ? 'Vit' : 'Svart') + ' får ångra';
  const settings = el('toggle-settings');
  settings.dataset.priority = priority;
  settings.setAttribute('aria-label', 'Inställningar. ' + rights);
  for (const color of colors) {
    const reviewing = game.phase === 'review' && game.review.color === color;
    const available = priority === '=' || priority === (color === 'w' ? 'white' : 'black');
    const accept = el('accept-' + color);
    const undo = el('undo-' + color);
    accept.hidden = accept.disabled = !reviewing;
    undo.hidden = undo.disabled = !reviewing || !available;
    const output = el('evaluation-' + color);
    const feedback = game.feedback[color];
    output.hidden = !feedback;
    output.textContent = feedback?.text ?? '';
    output.className = feedback?.className ?? '';
    output.setAttribute('aria-label', feedback?.label ?? (feedback ? 'Dragbedömning ' + feedback.text : 'Dragbedömning'));
    el('promotion-' + color).hidden = !(game.phase === 'play' && game.chess.turn() === color && game.promotion);
  }
}


function renderBoard(color) {
  const board = el('board-' + color);
  const focus = board.contains(document.activeElement) ? document.activeElement.dataset.square : null;
  const pending = game.phase !== 'over' && game.review?.color === color ? game.review : null;
  const rows = pending ? new Chess(pending.after).board() : game.chess.board();
  if (color === 'b') {
    rows.reverse();
    for (const row of rows) row.reverse();
  }
  const files = color === 'w' ? 'abcdefgh' : 'hgfedcba';
  const targets = new Set(game.phase === 'play' && game.chess.turn() === color && game.selected ? game.chess.moves({ square: game.selected, verbose: true }).map(move => move.to) : []);
  const facing = game.review?.color ?? game.chess.turn();
  const last = color === facing
    ? pending ?? game.chess.history({ verbose: true }).at(-1)
    : null;
  board.replaceChildren();
  rows.forEach((row, y) => row.forEach((piece, x) => {
    const rank = color === 'w' ? 8 - y : y + 1;
    const square = files[x] + rank;
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.square = square;
    button.className = 'square';
    button.classList.toggle('last', [last?.from, last?.to].includes(square));
    button.classList.toggle('selected', targets.size > 0 && game.selected === square);
    button.classList.toggle('target', targets.has(square));
    button.classList.toggle('occupied', Boolean(piece));
    button.setAttribute('aria-label', piece ? square + ', ' + side(piece.color).toLowerCase() + ' ' + names[piece.type] : square);
    if (piece) {
      const icon = document.createElement('img');
      icon.className = 'piece';
      icon.src = './vendor/maestro/' + piece.color + piece.type.toUpperCase() + '.svg';
      icon.alt = '';
      icon.draggable = false;
      button.append(icon);
    }
    board.append(button);
  }));
  if (focus) board.querySelector('[data-square="' + focus + '"]')?.focus();
}



function renderExport() {
  const active = game.phase !== 'idle';
  const pgn = el('pgn');
  pgn.value = active ? game.chess.pgn({ maxWidth: 78 }) : '';
  el('download').disabled = !active;
  const link = el('lichess');
  link.hidden = !active;
  el('lichess-hint').hidden = !active;
  link.href = 'https://lichess.org/analysis/standard/' + game.chess.fen().replaceAll(' ', '_');
}

function renderMoveHistory() {
  const body = el('move-history');
  const previousCount = body.rows.length;
  const rows = new Map();
  const moves = game.chess.history({ verbose: true });
  body.replaceChildren();
  moves.forEach(move => {
    const number = move.before.split(' ')[5];
    if (!rows.has(number)) {
      const row = body.insertRow();
      const heading = document.createElement('th');
      heading.scope = 'row';
      heading.textContent = number;
      row.append(heading);
      row.insertCell();
      row.insertCell();
      rows.set(number, row);
    }
    const cell = rows.get(number).cells[move.color === 'w' ? 1 : 2];
    cell.textContent = move.san;
  });
  if (body.rows.length > previousCount) body.parentElement.parentElement.scrollTop = body.scrollHeight;
}



function finish(result, message) {
  stopClock();
  if (game.review) delete game.feedback[game.review.color];
  game.phase = 'over';
  game.engine?.close();
  game.selected = null;
  game.chess.setHeader('Result', result);
  status(message);
  render();
}



function checkTimeout() {
  const color = game.running;
  if (!color || remaining(color) > 0) return false;
  const opponent = other(color);
  const pieces = game.chess.board().flat().filter(Boolean);
  const onlyKing = pieces.filter(piece => piece.color === opponent).length === 1;
  const result = onlyKing || game.chess.isInsufficientMaterial() ? '1/2-1/2' : opponent === 'w' ? '1-0' : '0-1';
  finish(result, side(color) + 's tid tog slut.' + (result === '1/2-1/2' ? ' Remi.' : ' ' + side(opponent) + ' vann.'));
  return true;
}

setInterval(() => {
  if (game.running && !checkTimeout()) renderClocks();
}, 100);

function position(moves) {
  return 'position fen ' + game.startFen + (moves.length ? ' moves ' + moves.map(uci).join(' ') : '');
}



function render() {
  for (const color of colors) renderBoard(color);
  renderClocks();
  renderControls();
  renderExport();
  renderMoveHistory();
}

function startTurn() {
  game.review = null;
  if (game.chess.isCheckmate()) {
    const winner = other(game.chess.turn());
    finish(winner === 'w' ? '1-0' : '0-1', side(winner) + ' vann med schackmatt.');
    return;
  }
  if (game.chess.isDraw()) {
    finish('1/2-1/2', game.chess.isStalemate() ? 'Patt. Remi.' : 'Partiet slutade remi.');
    return;
  }
  game.phase = 'play';
  resumeClock();
  status(game.chess.inCheck() ? 'Schack' : '');
  render();
}

async function play(choice) {
  if (checkTimeout()) return;
  const current = game;
  const history = game.chess.history({ verbose: true });
  const move = game.chess.move(choice);
  game.chess.undo();
  const color = move.color;
  game.review = move;
  game.selected = null;
  game.promotion = null;
  game.phase = 'evaluating';
  game.feedback[color] = { text: '…', label: 'Stockfish analyserar draget' };
  status('');
  render();
  try {
    const root = position(history);
    const best = await current.engine.search(root, current.limit);
    if (current !== game || game.phase !== 'evaluating') return;
    const played = best.move === uci(move) ? best : await current.engine.search(root, current.limit, { move: uci(move) });
    if (current !== game || game.phase !== 'evaluating' || checkTimeout()) return;
    const value = loss(best.score, played.score);
    current.feedback[color] = { text: (value / 100).toFixed(2), className: lossColor(value) };
  } catch (error) {
    if (current !== game || game.phase !== 'evaluating' || checkTimeout()) return;
    current.feedback[color] = { text: '–' };
    status(error.message);
  }
  current.phase = 'review';
  renderControls();
}

for (const color of colors) {
  el('board-' + color).addEventListener('click', event => {
    const square = event.target.closest('.square')?.dataset.square;
    if (game.phase !== 'play' || game.chess.turn() !== color || !square || checkTimeout()) return;
    const moves = game.selected
      ? game.chess.moves({ square: game.selected, verbose: true }).filter(move => move.to === square)
      : [];
    game.promotion = null;
    if (moves.length === 1) {
      play(moves[0]);
      return;
    }
    if (moves.length > 1) {
      game.promotion = moves;
      const promotion = el('promotion-' + color);
      promotion.replaceChildren();
      for (const move of moves) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = names[move.promotion];
        button.addEventListener('click', () => {
          if (game.phase === 'play' && game.promotion === moves) play(move);
        });
        promotion.append(button);
      }
      renderControls();
      promotion.firstChild.focus();
      return;
    }
    game.selected = game.chess.get(square)?.color === color && game.selected !== square ? square : null;
    renderBoard(color);
    renderControls();
  });

  el('undo-' + color).addEventListener('click', () => {
    if (game.phase !== 'review' || game.review.color !== color || game.undoCount[color] > game.undoCount[other(color)]) return;
    if (checkTimeout()) return;
    stopClock();
    delete game.feedback[color];
    game.undoCount[color]++;
    startTurn();
  });

  el('accept-' + color).addEventListener('click', () => {
    if (game.phase !== 'review' || game.review.color !== color) return;
    if (checkTimeout()) return;
    stopClock();
    game.chess.move(game.review);
    delete game.feedback[color];
    game.clocks[color] += game.increment;
    startTurn();
  });
}


form.elements.limit.addEventListener('change', () => {
  const { label, ...constraints } = limits[form.elements.limit.value];
  el('limit-label').firstElementChild.textContent = label;
  Object.assign(form.elements.amount, constraints);
});

function showSettings(show) {
  if (show && !checkTimeout()) stopClock();
  el('table').hidden = show;
  el('settings-panel').hidden = !show;
  if (!show) resumeClock();
  renderClocks();
  el(show ? 'close-settings' : 'toggle-settings').focus();
  window.scrollTo(0, 0);
}

el('toggle-settings').addEventListener('click', () => {
  showSettings(true);
});

el('close-settings').addEventListener('click', () => showSettings(false));

form.addEventListener('submit', async event => {
  event.preventDefault();
  const errorOutput = el('settings-error');
  errorOutput.hidden = true;
  const values = new FormData(form);
  let chess;
  try {
    const fen = values.get('fen').trim();
    chess = new Chess(fen || undefined);
    if (chess.isGameOver()) throw new Error();
  } catch {
    errorOutput.textContent = 'Ange en giltig FEN för en position där partiet kan fortsätta.';
    errorOutput.hidden = false;
    return;
  }

  const [minutes, seconds] = values.get('time').split('+').map(Number);
  if (!minutes && !seconds) {
    errorOutput.textContent = 'Ange en betänketid större än 0+0.';
    errorOutput.hidden = false;
    return;
  }
  const time = (minutes * 60 || seconds) * 1000;
  const kind = values.get('limit');
  const amount = Number(values.get('amount'));
  game.engine?.close();
  const current = {
    chess,
    startFen: chess.fen(),
    undoCount: { w: 0, b: 0 },
    feedback: {},
    clocks: { w: time, b: time },
    increment: seconds * 1000,
    limit: kind + ' ' + (kind === 'movetime' ? Math.round(amount * 1000) : amount),
    phase: 'loading',
  };
  game = current;
  chess.setHeader('Event', 'Schack med draganalys');
  chess.setHeader('White', 'Vit');
  chess.setHeader('Black', 'Svart');
  chess.setHeader('TimeControl', minutes * 60 + '+' + seconds);
  if (game.startFen !== DEFAULT_POSITION) {
    chess.setHeader('SetUp', '1');
    chess.setHeader('FEN', game.startFen);
  }
  el('start').textContent = 'Starta nytt parti';
  showSettings(false);
  status('Laddar Stockfish …');
  render();
  try {
    game.engine = new Engine();
    await game.engine.init();
    if (current === game) startTurn();
  } catch (error) {
    if (current === game) finish('*', error.message);
  }
});



el('download').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([el('pgn').value], { type: 'application/x-chess-pgn' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'parti.pgn';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

render();

