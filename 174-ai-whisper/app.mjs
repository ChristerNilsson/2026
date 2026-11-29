import {Chess, DEFAULT_POSITION} from './vendor/chess.mjs';
import {connectEngine} from './engine.mjs';

const chess = new Chess();
const board = document.querySelector('#board');
const previewArrow = document.querySelector('#preview-arrow');
const pieces = document.querySelector('#pieces');
const list = document.querySelector('#moves');
const count = document.querySelector('#count');
const strength = document.querySelector('#strength');
const fenForm = document.querySelector('#fen-form');
const fenInput = document.querySelector('#fen');
const fenError = document.querySelector('#fen-error');
const status = document.querySelector('#status');
const history = document.querySelector('#history');
const promotion = document.querySelector('#promotion');
const names = {k: 'kung', q: 'dam', r: 'torn', b: 'löpare', n: 'springare', p: 'bonde'};
const pieceOrder = ['p', 'k', 'q', 'r', 'b', 'n'];
const actions = {undo: 'Undo', retry: 'Försök igen', restart: 'Nytt parti'};
const coordinates = 'abcdefgh';
const numberFormat = new Intl.NumberFormat('sv-SE', {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});
let engine;
let phase = 'loading';
let legalMoves = [];
let visibleMoves = [];
let activeList = pieces;
let lastMove;
let pendingScore;
const scoreRows = [];
let played = [];
let startFen = DEFAULT_POSITION;
let playerColor;
let drag;
let promotionMoves = [];

const strengthKey = '174-ai-whisper.stockfish-strength';
strength.replaceChildren(...Array.from({length: 21}, (_, level) => new Option(level, level)));
strength.value = '20';
try {
  const savedStrength = localStorage.getItem(strengthKey);
  if ([...strength.options].some(option => option.value === savedStrength)) strength.value = savedStrength;
} catch {
  // The control still works when local storage is unavailable.
}
strength.addEventListener('change', () => {
  try {
    localStorage.setItem(strengthKey, strength.value);
  } catch {
    // The current selection remains usable for this session.
  }
});

function drawBoard() {
  const descriptions = [];
  const squares = chess.board().flatMap((row, rank) => row.map((piece, file) => {
    const square = document.createElement('div');
    const coordinate = coordinates[file] + (8 - rank);
    square.className = 'square';
    square.dataset.square = coordinate;
    if ((rank + file) % 2) square.classList.add('dark');
    if (coordinate === lastMove?.from || coordinate === lastMove?.to) square.classList.add('last');
    if (piece) {
      const img = document.createElement('img');
      img.src = `vendor/maestro/${piece.color}${piece.type.toUpperCase()}.svg`;
      img.alt = '';
      img.draggable = false;
      square.append(img);
      descriptions.push(`${coordinate} ${piece.color === 'w' ? 'vit' : 'svart'} ${names[piece.type]}`);
    }
    if (file === 0) addCoordinate(square, 'rank', 8 - rank);
    if (rank === 7) addCoordinate(square, 'file', coordinates[file]);
    return square;
  }));
  board.replaceChildren(...squares);
  board.setAttribute('aria-label', `Schackbräde. ${descriptions.join(', ')}.`);
}

function addCoordinate(square, className, text) {
  const label = document.createElement('small');
  label.className = className;
  label.textContent = text;
  square.append(label);
}

function setPhase(next, message) {
  clearDrag();
  phase = next;
  status.textContent = `Du spelar ${playerColor === 'w' ? 'vit' : 'svart'}. ${message}`;
  fenInput.disabled = !['player', 'finished', 'error'].includes(phase);
  showMoves();
  const movable = new Set(phase === 'player' ? legalMoves.map(move => move.from) : []);
  for (const square of board.children) square.classList.toggle('movable', movable.has(square.dataset.square));
}

function showMoves() {
  legalMoves = chess.turn() !== playerColor || chess.isGameOver() ? [] : chess.moves({verbose: true})
    .sort((a, b) => a.san.localeCompare(b.san, 'sv', {numeric: true}));
  const types = new Set(legalMoves.map(move => move.piece));
  const groups = [new Option(actions.undo, 'undo')];
  if (phase === 'error') groups.push(new Option(actions.retry, 'retry'));
  if (phase === 'finished') groups.push(new Option(actions.restart, 'restart'));
  if (phase === 'player') {
    groups.push(...pieceOrder.filter(type => types.has(type))
      .map(type => new Option(names[type][0].toUpperCase() + names[type].slice(1), type)));
  }
  pieces.replaceChildren(...groups);
  pieces.selectedIndex = 0;
  pieces.disabled = !['player', 'finished', 'error'].includes(phase);
  setActiveList(pieces, !pieces.disabled && document.activeElement === list);
  showGroup();
}

function showGroup() {
  const group = pieces.value;
  visibleMoves = legalMoves.filter(move => move.piece === group);
  const options = visibleMoves.map(move => new Option(move.san, 'move'));
  if (Object.hasOwn(actions, group)) {
    const option = new Option(actions[group], group);
    option.disabled = group === 'undo' && !scoreRows.length;
    options.push(option);
  }
  list.replaceChildren(...options);
  list.selectedIndex = options.length ? 0 : -1;
  list.disabled = pieces.disabled;
  list.scrollTop = 0;
  count.textContent = visibleMoves.length ? `(${visibleMoves.length})` : '';
  showMovePreview();
}

function setActiveList(column, focus = false) {
  activeList = column;
  pieces.toggleAttribute('data-active', column === pieces);
  list.toggleAttribute('data-active', column === list);
  if (focus) column.focus({preventScroll: true});
  showMovePreview();
}

function showMovePreview() {
  const move = activeList === list && !list.disabled ? visibleMoves[list.selectedIndex] : null;
  previewArrow.toggleAttribute('hidden', !move);
  if (!move) return;
  for (const [index, square] of [move.from, move.to].entries()) {
    previewArrow.setAttribute(`x${index + 1}`, coordinates.indexOf(square[0]) + 0.5);
    previewArrow.setAttribute(`y${index + 1}`, 8.5 - Number(square[1]));
  }
}

function navigate(step) {
  const column = activeList;
  column.selectedIndex = Math.max(0, Math.min(column.options.length - 1, column.selectedIndex + step));
  if (column === pieces) showGroup();
  else showMovePreview();
  column.focus({preventScroll: true});
  const rowHeight = column.options[column.selectedIndex].getBoundingClientRect().height;
  const rowTop = column.selectedIndex * rowHeight;
  if (rowTop < column.scrollTop) column.scrollTop = rowTop;
  if (rowTop + rowHeight > column.scrollTop + column.clientHeight) {
    column.scrollTop = rowTop + rowHeight - column.clientHeight;
  }
}

function startDrag(event) {
  if (phase !== 'player' || event.button !== 0 || drag) return;
  const source = event.target.closest('.movable');
  if (!source) return;
  const moves = legalMoves.filter(move => move.from === source.dataset.square);
  const destinations = new Set(moves.map(move => move.to));
  const targets = [...board.children].filter(square => destinations.has(square.dataset.square));
  const piece = source.querySelector('img');
  const ghost = piece.cloneNode();
  ghost.className = 'drag-piece';
  ghost.style.width = `${piece.getBoundingClientRect().width}px`;
  ghost.setAttribute('aria-hidden', 'true');
  board.setPointerCapture(event.pointerId);
  drag = {pointerId: event.pointerId, moves, source, targets, ghost};
  source.classList.add('drag-origin');
  targets.forEach(square => square.classList.add('drop-target'));
  moveDrag(event);
  document.body.append(ghost);
}

function moveDrag(event) {
  if (drag?.pointerId !== event.pointerId) return;
  drag.ghost.style.left = `${event.clientX}px`;
  drag.ghost.style.top = `${event.clientY}px`;
}

function clearDrag() {
  if (!drag) return;
  const {pointerId, source, targets, ghost} = drag;
  drag = undefined;
  source.classList.remove('drag-origin');
  targets.forEach(square => square.classList.remove('drop-target'));
  ghost.remove();
  if (board.hasPointerCapture(pointerId)) board.releasePointerCapture(pointerId);
}

function dropPiece(event) {
  if (drag?.pointerId !== event.pointerId) return;
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-square]');
  const moves = drag.moves.filter(move => move.to === target?.dataset.square);
  clearDrag();
  if (moves.length === 1) playMove(moves[0]);
  else if (moves.length > 1) {
    promotionMoves = moves;
    promotion.returnValue = '';
    promotion.showModal();
  }
}

function playMove(move) {
  if (phase !== 'player') return;
  clearDrag();
  addMove(move);
  advance().catch(engineError);
}

function addMove(move) {
  const moveNumber = chess.moveNumber();
  lastMove = chess.move(move);
  played.push(lastMove.from + lastMove.to + (lastMove.promotion || ''));
  if (lastMove.color === playerColor) {
    const row = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = `${moveNumber}${playerColor === 'w' ? '.' : '…'} ${lastMove.san}`;
    pendingScore = document.createElement('span');
    pendingScore.className = 'score';
    pendingScore.textContent = 'Beräknar…';
    row.append(label, pendingScore);
    scoreRows.push(row);
    history.replaceChildren(row);
  }
  drawBoard();
}

function showLoss(best, actual, sameMove) {
  let loss = 0;
  let message;
  if (!sameMove && (!best || !actual)) {
    message = 'Ingen värdering';
  } else if (!sameMove && best.type === 'cp' && actual.type === 'cp') {
    loss = Math.max(0, best.value - actual.value);
  } else if (!sameMove) {
    const bestMate = best.type === 'mate' ? best.value : 0;
    const actualMate = actual.type === 'mate' ? actual.value : 0;
    if (actualMate < 0 && bestMate >= 0) message = 'Tillåter matt';
    else if (bestMate > 0 && actualMate <= 0) message = 'Missar matt';
    else if (bestMate > 0 && actualMate > bestMate) message = 'Längre väg till matt';
    else if (bestMate < 0 && actualMate < 0 && actualMate > bestMate) message = 'Blir matt tidigare';
    if (message) loss = Infinity;
  }
  pendingScore.textContent = message ?? numberFormat.format(loss / 100);
  pendingScore.classList.add(loss >= 100 ? 'negative' : loss || message ? 'neutral' : 'positive');
  pendingScore = undefined;
}

function finishGame() {
  if (chess.isCheckmate()) {
    const whiteWon = chess.turn() === 'b';
    setPhase('finished', `${whiteWon ? 'Vit' : 'Svart'} vinner med schackmatt.`);
  } else {
    setPhase('finished', 'Partiet slutade remi.');
  }
}

async function advance() {
  if (pendingScore) {
    setPhase('evaluation', 'Stockfish värderar ditt drag…');
    const before = played.slice(0, -1);
    const ownMove = played.at(-1);
    const best = await engine.search(startFen, before);
    const sameMove = best.move === ownMove;
    const actual = sameMove ? best : await engine.search(startFen, before, {onlyMove: ownMove});
    showLoss(best.evaluation, actual.evaluation, sameMove);
  }
  if (chess.isGameOver()) {
    finishGame();
    return;
  }
  if (chess.turn() !== playerColor) {
    setPhase('opponent', 'Stockfish tänker…');
    const {move} = await engine.search(startFen, played, {skill: Number(strength.value)});
    addMove({from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4]});
    if (chess.isGameOver()) {
      finishGame();
      return;
    }
  }
  setPhase('player', chess.isCheck() ? 'Ditt drag. Schack!' : 'Ditt drag.');
}

function engineError(error) {
  console.error(error);
  engine?.close();
  setPhase('error', 'Stockfish svarade inte. Välj Försök igen i listan.');
}

async function startEngine() {
  setPhase('loading', 'Startar Stockfish…');
  try {
    engine = connectEngine(new Worker(new URL('./vendor/stockfish-18-lite-single.js', import.meta.url)));
    await engine.ready();
    await advance();
  } catch (error) {
    engineError(error);
  }
}

function undoTurn() {
  const count = lastMove.color === playerColor ? 1 : 2;
  for (let index = 0; index < count; index++) {
    chess.undo();
    played.pop();
  }
  lastMove = chess.history({verbose: true}).at(-1);
  scoreRows.pop();
  if (scoreRows.length) history.replaceChildren(scoreRows.at(-1));
  else history.replaceChildren();
  pendingScore = undefined;
  drawBoard();
  if (phase === 'error') startEngine();
  else advance().catch(engineError);
}

function loadPosition(fen) {
  chess.load(fen);
  clearDrag();
  startFen = chess.fen();
  playerColor = Math.random() < 0.5 ? 'w' : 'b';
  played = [];
  lastMove = undefined;
  pendingScore = undefined;
  scoreRows.length = 0;
  history.replaceChildren();
  drawBoard();
}

function selectMove() {
  if (list.disabled || list.selectedIndex < 0) return;
  const option = list.options[list.selectedIndex];
  if (option.disabled) return;
  if (option.value === 'undo') undoTurn();
  else if (option.value === 'retry') startEngine();
  else if (option.value === 'restart') {
    loadPosition(startFen);
    advance().catch(engineError);
  } else if (option.value === 'move') {
    playMove(visibleMoves[list.selectedIndex]);
  }
}

fenForm.addEventListener('submit', event => {
  event.preventDefault();
  if (fenInput.disabled) return;
  try {
    loadPosition(fenInput.value.trim() || DEFAULT_POSITION);
  } catch {
    fenInput.setAttribute('aria-invalid', 'true');
    fenError.textContent = 'Ogiltig FEN. Rätta ställningen och försök igen.';
    fenError.hidden = false;
    return;
  }
  fenInput.removeAttribute('aria-invalid');
  fenError.hidden = true;
  fenInput.blur();
  if (phase === 'error') startEngine();
  else advance().catch(engineError);
});

pieces.addEventListener('focus', () => setActiveList(pieces));
pieces.addEventListener('change', showGroup);
list.addEventListener('focus', () => setActiveList(list));
list.addEventListener('change', showMovePreview);
list.addEventListener('dblclick', selectMove);
board.addEventListener('pointerdown', startDrag);
board.addEventListener('pointermove', moveDrag);
board.addEventListener('pointerup', dropPiece);
for (const eventName of ['pointercancel', 'lostpointercapture']) {
  board.addEventListener(eventName, event => {
    if (drag?.pointerId === event.pointerId) clearDrag();
  });
}
promotion.addEventListener('close', () => {
  const move = promotionMoves.find(candidate => candidate.promotion === promotion.returnValue);
  promotionMoves = [];
  if (move) playMove(move);
});
document.addEventListener('keydown', event => {
  if (promotion.open || event.target === strength || event.target === fenInput || event.altKey || event.ctrlKey || event.metaKey) return;
  if (activeList.disabled) return;
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    navigate(event.key === 'ArrowUp' ? -1 : 1);
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    if (event.repeat) return;
    if (event.key === 'ArrowLeft') setActiveList(pieces, true);
    else if (activeList === pieces) setActiveList(list, true);
    else selectMove();
  }
});

loadPosition(DEFAULT_POSITION);
startEngine();
