import { setupArchive, saveRecord, download, results, setLichessLink } from './archive.js';
import { Chess, DEFAULT_POSITION } from './vendor/chess.js';
import { Engine, engineLabel, assessMove, progressAssessment, uci } from './engine.js';
import { startFen960 } from './chess960.js';

const el = id => document.getElementById(id);
// iPadOS can request the desktop site and identify itself as a Mac.
if (/iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
  document.documentElement.classList.add('ipad');
  document.querySelector('meta[name="viewport"]').content =
    'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no';

  // Safari also reports pinch gestures independently of touch events.
  const prevent = event => {
    if (event.cancelable) event.preventDefault();
  };
  const options = { passive: false, capture: true };
  for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, prevent, options);
  document.addEventListener('touchstart', event => {
    if (event.touches.length > 1) prevent(event);
  }, options);
  document.addEventListener('touchmove', event => {
    if (event.touches.length > 1 || !event.target.closest('dialog, #settings-panel, input, textarea')) prevent(event);
  }, options);
  document.addEventListener('wheel', event => {
    if (event.ctrlKey) prevent(event);
  }, options);
}
const form = el('settings');
form.reset();
const names = { k: 'kung', q: 'dam', r: 'torn', b: 'löpare', n: 'springare', p: 'bonde' };


const colors = ['w', 'b'];
const activePlayer = () => game.review?.color ?? game.chess.turn();
const computer = color => game.computers?.includes(color);
const viewColor = () => game.computers?.length
  ? (computer('w') && !computer('b') ? 'b' : 'w')
  : activePlayer();
let game = {
  chess: new Chess(),
  phase: 'idle',
  clocks: { w: 910000, b: 910000 },
  undoBalance: 0,
  undoLimit: Number(form.elements.undoLimit.value),
  feedback: {},
  lastAssessment: {},
  assessments: [],
};


const other = color => color === 'w' ? 'b' : 'w';
const side = color => color === 'w' ? 'Vit' : 'Svart';
const status = text => { el('status').textContent = text; };
function lossColor(value) {
  if (value === 0) return 'perfect';
  if (value < 30) return 'good';
  if (value < 60) return 'medium';
  if (value < 100) return 'inaccuracy';
  return 'bad';
}



function remaining(color) {
  return Math.max(0, game.clocks[color] - (game.running === color ? performance.now() - game.started : 0));
}

function stopClock() {
  if (game.running) game.clocks[game.running] = remaining(game.running);
  game.running = null;
}

function resumeClock() {
  if (!el('settings-panel').hidden || game.running) return;
  if (!['play', 'computer', 'evaluating', 'review'].includes(game.phase)) return;
  game.running = activePlayer();
  game.started = performance.now();
}



function renderClocks() {
  for (const color of colors) {
    const clock = el('clock-' + color);
    const seconds = Math.ceil(remaining(color) / 1000);
    clock.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    clock.classList.toggle('active', game.running === color);
  }
}

// Positive values favor White. Undoing a move spends one step in that direction.
const undoStep = color => color === 'w' ? -1 : 1;
const hasUndoRight = color => !computer(color) && Math.abs(game.undoBalance + undoStep(color)) <= game.undoLimit;

function renderUndoBalance() {
  const { undoBalance, undoLimit } = game;
  const settings = el('toggle-settings');
  const count = 2 * undoLimit + 1;
  if (settings.childElementCount !== count) {
    settings.style.setProperty('--steps', count);
    settings.replaceChildren();
    for (let step = undoLimit; step >= -undoLimit; step--) {
      const dot = document.createElement('span');
      dot.className = step > 0 ? 'white' : step < 0 ? 'black' : 'neutral';
      dot.setAttribute('aria-hidden', 'true');
      settings.append(dot);
    }
  }
  // A lower limit can leave an existing balance outside the new scale.
  const index = Math.max(0, Math.min(count - 1, undoLimit - undoBalance));
  settings.querySelector('.current')?.classList.remove('current');
  settings.children[index].classList.add('current');
  const allowed = colors.filter(hasUndoRight);
  const rights = allowed.length === 2 ? 'Båda får ångra' :
    allowed.length === 1 ? side(allowed[0]) + ' får ångra' : 'Ingen får ångra';
  settings.setAttribute('aria-label', 'Inställningar. Ångersaldo ' + undoBalance + '. ' + rights);
}

function renderControls() {
  el('results').disabled = ['idle', 'loading'].includes(game.phase);
  el('results').value = game.record?.result ?? '*';
  const facing = viewColor();
  const fixed = game.computers?.length > 0;
  const clock = el('clock-' + facing);
  if (clock.parentElement !== el('player-strip')) {
    el('opponent-elo').before(el('clock-' + other(facing)));
    el('own-elo').before(clock);
  }
  el('table').classList.toggle('black-turn', !fixed && facing === 'b');
  el('table').classList.toggle('black-view', fixed && facing === 'b');
  renderUndoBalance();
  const opponent = other(facing);
  showDamage(el('opponent-damage'), opponent !== activePlayer() && game.lastAssessment[opponent], true);
  for (const color of colors) {
    el('board-' + color).parentElement.hidden = color !== facing;
    const reviewing = game.phase === 'review' && game.review.color === color;
    if (reviewing) {
      const target = el('board-' + color).querySelector('[data-square="' + game.review.to + '"]');
      target.classList.add('confirm');
      target.title = 'Godkänn draget';
      target.setAttribute('aria-label', 'Godkänn draget ' + game.review.san);
      if (canUndo(color)) {
        const source = el('board-' + color).querySelector('[data-square="' + game.review.from + '"]');
        source.classList.add('undo');
        source.title = 'Ångra draget';
        source.setAttribute('aria-label', 'Ångra draget ' + game.review.san);
      }
    }
    const visible = color === facing;
    const passive = color !== activePlayer();
    const feedback = passive ? game.lastAssessment[color] : game.feedback[color];
    showDamage(el('evaluation-' + color), visible && feedback, passive);
    el('promotion-' + color).hidden = !(game.phase === 'play' && game.chess.turn() === color && game.promotion);
  }
}

function showDamage(output, feedback, passive) {
  output.hidden = !feedback;
  if (!feedback) {
    output.textContent = '';
    return;
  }
  output.textContent = feedback.text;
  output.className = (passive ? 'passive ' : '') + (feedback.className ?? '');
  output.setAttribute('aria-label', feedback.label ?? 'Dragbedömning ' + feedback.text);
  output.title = feedback.label ?? 'Dragbedömning ' + feedback.text;
}


function renderBoard(color) {
  const board = el('board-' + color);
  const focus = board.contains(document.activeElement) ? document.activeElement.dataset.square : null;
  const pending = game.phase !== 'over' && game.review?.color === color ? game.review : null;
  const position = pending ? new Chess(pending.after, { chess960: game.chess960 }) : game.chess;
  const reversed = color === 'b' && computer('w');
  const targets = new Set(game.phase === 'play' && game.chess.turn() === color && game.selected ? game.chess.moves({ square: game.selected, verbose: true }).map(move => move.to) : []);
  const facing = viewColor();
  const last = color === facing
    ? pending ?? game.chess.history({ verbose: true }).at(-1)
    : null;
  drawBoard(board, position, last, reversed, targets, game.selected);
  if (focus) board.querySelector('[data-square="' + focus + '"]')?.focus();
}

function drawBoard(board, position, last, reversed = false, targets = new Set(), selected = null) {
  const rows = position.board();
  const checkedColor = position.inCheck() ? position.turn() : null;
  if (reversed) {
    rows.reverse();
    for (const row of rows) row.reverse();
  }
  const files = reversed ? 'hgfedcba' : 'abcdefgh';
  board.replaceChildren();
  rows.forEach((row, y) => row.forEach((piece, x) => {
    const rank = reversed ? y + 1 : 8 - y;
    const square = files[x] + rank;
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.square = square;
    button.className = 'square';
    button.classList.toggle('last', [last?.from, last?.to].includes(square));
    button.classList.toggle('selected', targets.size > 0 && selected === square);
    button.classList.toggle('target', targets.has(square));
    button.classList.toggle('occupied', Boolean(piece));
    button.classList.toggle('in-check', piece?.type === 'k' && piece.color === checkedColor);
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

}



function renderPlayerNames() {
  for (const color of colors) {
    const tag = color === 'w' ? 'White' : 'Black';
    const name = game.record?.[tag.toLowerCase()] ?? playerName(color);
    el('player-' + color).textContent = name || side(color);
    // chess.js writes header values verbatim.
    if (game.phase !== 'idle') game.chess.setHeader(tag, (name || side(color)).replace(/["\\]/g, '\\$&'));
    const panel = color === viewColor() ? 'own' : 'opponent';
    el(panel + '-name').textContent = name || side(color);
    const suffix = color.toUpperCase();
    const elo = game.record?.['elo' + suffix];
    if (elo) game.chess.setHeader(tag + 'Elo', String(elo));
    else game.chess.removeHeader(tag + 'Elo');
    el(panel + '-name').classList.toggle('engine-name', !!computer(color));
    el(panel + '-elo').textContent = elo ?? '';
  }
}

function renderExport() {
  renderPlayerNames();
  const active = game.phase !== 'idle';
  const pgn = el('pgn');
  pgn.value = active ? game.chess.pgn({ maxWidth: 78 }) : '';
  el('download').disabled = !active;
  const link = el('lichess');
  link.hidden = !active;
  if (active) setLichessLink(link, pgn.value, game.chess);
}

function renderMoveHistory() {
  const body = el('move-history');
  const previousCount = body.rows.length;
  const moves = game.chess.history({ verbose: true });
  fillMoveList(body, moves, game.assessments);
  if (body.rows.length > previousCount) body.parentElement.parentElement.scrollTop = body.scrollHeight;
}

function fillMoveList(body, moves, assessments) {
  const rows = new Map();
  body.replaceChildren();
  return moves.map((move, index) => {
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
    const assessment = assessments[index];
    const score = document.createElement('span');
    score.className = assessment.className ?? '';
    score.textContent = assessment.text;
    score.title = assessment.label ?? 'Dragbedömning ' + assessment.text;
    score.setAttribute('aria-label', assessment.label ?? 'Dragbedömning ' + assessment.text);
    cell.append(' ', score);
    if (assessment.text === 'M??') {
      const reversal = document.createElement('small');
      reversal.textContent = side(other(move.color)) + ' M!!';
      reversal.title = 'Motståndaren har nu forcerad matt.';
      cell.append(reversal);
    }
    if (assessment.best) {
      const suggestion = document.createElement('small');
      suggestion.textContent = '(' + assessment.best + ')';
      cell.append(suggestion);
    }
    return cell;
  });
}



function changeResult(record, result) {
  if (record.result === result) return false;
  const current = record === game.record || (!game.deleted && record.id === game.record?.id);
  const playing = current && game.phase !== 'over';
  const label = results.get(result);
  const question = playing
    ? 'Avsluta partiet med resultatet ' + label + '?' +
      (game.review ? ' Det obekräftade draget räknas inte.' : '')
    : 'Ändra resultatet för ' + record.white + ' – ' + record.black + ' till ' + label + '?';
  if (!confirm(question)) return false;
  if (current) {
    finish(result, result === '*' ? 'Partiet är avbrutet.' : 'Slutresultat ' + label);
  } else {
    saveRecord({ ...record, result });
  }
  return true;
}

el('results').addEventListener('change', event => {
  const select = event.target;
  if (!changeResult(game.record, select.value)) select.value = game.record.result;
});

function finish(result, message) {
  stopClock();
  if (game.review) delete game.feedback[game.review.color];
  game.review = null;
  game.phase = 'over';
  game.engine?.finish();
  game.selected = null;
  game.chess.setHeader('Result', result);
  game.record.result = result;
  persist();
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
  renderBoard(viewColor());
  renderClocks();
  renderControls();
  renderExport();
  renderMoveHistory();
}

function startTurn() {
  game.review = null;
  game.engine.reportPosition(position(game.chess.history({ verbose: true })));
  if (game.chess.isCheckmate()) {
    const winner = other(game.chess.turn());
    finish(winner === 'w' ? '1-0' : '0-1', side(winner) + ' vann med schackmatt.');
    return;
  }
  if (game.chess.isDraw()) {
    finish('1/2-1/2', game.chess.isStalemate() ? 'Patt. Remi.' : 'Partiet slutade remi.');
    return;
  }
  game.phase = computer(activePlayer()) ? 'computer' : 'play';
  resumeClock();
  status(game.phase === 'computer' ? 'Stockfish tänker …' : game.chess.inCheck() ? 'Schack' : '');
  render();
  if (game.phase === 'computer') computerTurn();
}

async function computerTurn() {
  const current = game;
  if (current.thinking || !current.running) return;
  current.thinking = true;
  try {
    const root = position(current.chess.history({ verbose: true }));
    const legalMoves = current.chess.moves({ verbose: true });
    const best = current.pendingBest ?? await current.engine.search(root, current.limit,
      { multiPV: legalMoves.length });
    current.thinking = false;
    if (current !== game || current.phase !== 'computer' || checkTimeout()) return;
    if (!current.running) {
      current.pendingBest = best;
      return;
    }
    current.pendingBest = null;
    const bestCandidate = best.candidates.find(candidate => candidate.move === best.move) ?? best.candidates[0];
    const bestScore = bestCandidate?.score ?? best.score;
    logCandidateScores(legalMoves, best, current.chess.turn(), bestScore);
    const move = legalMoves.find(m => uci(m) === best.move);
    if (!move) throw new Error('Stockfish gav inget giltigt drag.');
    const score = whiteScore(bestScore, move.color);
    commitMove(move, { move: best.move, best: best.move, before: score, eval: score },
      { text: '0', className: lossColor(0) });
  } catch (error) {
    if (current === game && current.phase === 'computer') finish('*', error.message);
  }
}

function whiteScore(score, color) {
  if (!score) return null;
  const value = color === 'w' ? score.value : -score.value;
  return score.type === 'mate' ? 'M' + value : value;
}

function displayEngineScore(value) {
  if (value == null) return '–';
  if (typeof value === 'string') return value;
  return (value > 0 ? '+' : '') + (value / 100).toFixed(2);
}

function candidateAssessment(best, played, color, reference) {
  const asWhite = score => ({ type: score.type, value: color === 'w' ? score.value : -score.value });
  if (!reference && (best.type === 'mate' || played.type === 'mate')) reference = asWhite(best);
  return reference ? progressAssessment(reference, asWhite(played), asWhite(best), color) : assessMove(best, played, color);
}

function logCandidateScores(legalMoves, analysis, color, bestScore, reference = firstMateReference(game.record)) {
  if (game.lastLoggedColor && game.lastLoggedColor !== color) console.log('');
  game.lastLoggedColor = color;
  // Stockfish returns candidates in MultiPV order, best first for the side to move.
  const remaining = new Map(legalMoves.map(move => [uci(move), move]));
  for (const candidate of analysis.candidates) {
    const move = remaining.get(candidate.move);
    if (!move) continue;
    const damage = candidate.move === analysis.move ? '0'
      : bestScore && candidate.score ? candidateAssessment(bestScore, candidate.score, color, reference).text : '–';
    console.log(move.san, displayEngineScore(whiteScore(candidate.score, color)), damage);
    remaining.delete(candidate.move);
  }
  for (const move of remaining.values()) {
    console.log(move.san, '–', uci(move) === analysis.move ? '0' : '–');
  }
}

function scoreFromRecord(value) {
  return value == null ? null : typeof value === 'string'
    ? { type: 'mate', value: Number(value.slice(1)) }
    : { type: 'cp', value };
}

function firstMateReference(record) {
  for (const attempt of record.moves) {
    const before = scoreFromRecord(attempt.before);
    const played = scoreFromRecord(attempt.eval);
    if (before?.type === 'mate') return before;
    if (played?.type === 'mate') return before ?? played;
  }
  return null;
}

function persist() {
  if (!game.deleted) saveRecord(game.record);
}

async function play(choice) {
  if (checkTimeout()) return;
  const current = game;
  const history = game.chess.history({ verbose: true });
  const move = game.chess.move(choice);
  game.chess.undo();
  const color = move.color;
  game.review = move;
  game.attempt = { move: uci(move), best: null, before: null, eval: null };
  game.selected = null;
  game.promotion = null;
  game.phase = 'evaluating';
  game.feedback[color] = { text: '…', label: 'Stockfish analyserar draget' };
  status('');
  render();
  try {
    const root = position(history);
    const legalMoves = current.chess.moves({ verbose: true });
    const best = await current.engine.search(root, current.limit, { multiPV: legalMoves.length });
    if (current !== game || game.phase !== 'evaluating') return;
    const bestCandidate = best.candidates.find(candidate => candidate.move === best.move) ?? best.candidates[0];
    const bestScore = bestCandidate?.score ?? best.score;
    game.attempt.best = best.move;
    game.attempt.before = whiteScore(bestScore, color);
    const sameMove = best.move === uci(move);
    if (!sameMove) {
      current.feedback[color].best = current.chess.moves({ verbose: true })
        .find(candidate => uci(candidate) === best.move)?.san;
    }
    const playedCandidate = best.candidates.find(candidate => candidate.move === uci(move));
    const played = sameMove ? { ...best, score: bestScore }
      : playedCandidate ? { ...best, score: playedCandidate.score }
      : await current.engine.search(root, current.limit, { move: uci(move) });
    if (current !== game || game.phase !== 'evaluating' || checkTimeout()) return;
    if (!sameMove && !playedCandidate) best.candidates.push({ move: uci(move), score: played.score });
    const reference = firstMateReference(current.record);
    logCandidateScores(legalMoves, best, color, bestScore, reference);
    game.attempt.eval = whiteScore(played.score, color);
    const assessment = candidateAssessment(bestScore, played.score, color, reference);
    assessment.className = Number.isFinite(assessment.cpl)
      ? lossColor(assessment.cpl) : assessment.className;
    Object.assign(current.feedback[color], assessment);
  } catch (error) {
    if (current !== game || game.phase !== 'evaluating' || checkTimeout()) return;
    current.feedback[color].text = '–';
    current.feedback[color].label = 'Bedömning saknas';
    status(error.message);
  }
  current.phase = 'review';
  if (!hasUndoRight(color) || current.feedback[color].cpl === 0) {
    acceptMove(color);
    return;
  }
  renderControls();
}

function acceptMove(color) {
  if (game.phase !== 'review' || game.review.color !== color || checkTimeout()) return;
  commitMove(game.review, game.attempt, game.feedback[color]);
}

function commitMove(move, attempt, assessment) {
  const color = move.color;
  stopClock();
  game.chess.move(move);
  game.record.moves.push(attempt);
  persist();
  game.assessments.push(assessment);
  game.lastAssessment[color] = assessment;
  delete game.feedback[color];
  game.clocks[color] += game.increment;
  startTurn();
  if (!computer(game.chess.turn())) flashMove();
}

function flashMove() {
  const area = el('table');
  const flash = document.createElement('div');
  flash.className = 'move-flash';
  flash.setAttribute('aria-hidden', 'true');
  area.append(flash);
  flash.addEventListener('animationend', () => flash.remove(), { once: true });
  flash.addEventListener('animationcancel', () => flash.remove(), { once: true });
}

function canUndo(color) {
  return game.phase === 'review' && game.review.color === color && hasUndoRight(color);
}

function undoMove(color) {
  if (!canUndo(color) || checkTimeout()) return;
  stopClock();
  delete game.feedback[color];
  game.record.undoHistory.push({ ...game.attempt, ply: game.record.moves.length + 1 });
  game.record.undos++;
  persist();
  game.undoBalance += undoStep(color);
  startTurn();
}

for (const color of colors) {
  el('board-' + color).addEventListener('click', event => {
    const square = event.target.closest('.square')?.dataset.square;
    if (game.phase === 'review') {
      if (square === game.review.to) acceptMove(color);
      else if (square === game.review.from) undoMove(color);
      return;
    }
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

}


function updateStartPosition() {
  const type = form.elements.startType.value;
  const field = form.elements.startPosition;
  field.disabled = type === 'classic' || type === 'random';
  field.inputMode = type === 'number' ? 'numeric' : 'text';
  field.placeholder = { classic: '', number: '0–959', random: 'Lottas', fen: 'Klistra in FEN' }[type];
  if (field.disabled) field.value = '';
  el('settings-error').hidden = true;
}
form.elements.startType.addEventListener('change', () => {
  const field = form.elements.startPosition;
  field.value = form.elements.startType.value === 'fen' ? field.defaultValue : '';
  updateStartPosition();
});
updateStartPosition();

function stockfishName() {
  const kind = form.elements.limit.value;
  return engineLabel + ' ' + form.elements[kind].selectedOptions[0].textContent;
}
function updateLimit() {
  for (const option of form.elements.limit.options) {
    const field = form.elements[option.value];
    field.disabled = !option.selected;
    field.closest('label').hidden = !option.selected;
  }
  for (const color of colors) {
    const field = form.elements[playerKey(color)];
    if (field.readOnly) field.value = stockfishName();
  }
}
const playerKey = color => color === 'w' ? 'white' : 'black';
const engineName = name => /^(sf|stockfish)$/i.test(name.trim());
const settingsKey = 'feedbackschack.settings.v1';
const savedFields = [
  'whiteType', 'blackType', 'white', 'black', 'eloW', 'eloB',
  'undoLimit', 'minutes', 'seconds', 'limit', 'nodes', 'movetime', 'depth',
];

function restoreSettings() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(settingsKey));
  } catch {
    return; // Keep the form defaults if storage is unavailable or malformed.
  }
  for (const key of savedFields) {
    const value = saved?.[key];
    if (typeof value !== 'string') continue;
    const field = form.elements[key];
    if (field.options && !Array.from(field.options).some(option => option.value === value)) continue;
    if (field.type === 'number' && !/^\d{0,4}$/.test(value)) continue;
    field.value = value;
  }
}

function saveSettings() {
  const saved = {};
  for (const key of savedFields) {
    const field = form.elements[key];
    saved[key] = field.readOnly ? field.dataset.humanValue : field.value;
  }
  try {
    localStorage.setItem(settingsKey, JSON.stringify(saved));
  } catch {
    el('save-error').hidden = false;
  }
}

restoreSettings();
function playerName(color) {
  const key = playerKey(color);
  return form.elements[key + 'Type'].value === 'computer' ? stockfishName() : form.elements[key].value.trim() || side(color);
}
const playerControls = {};
for (const color of colors) {
  const key = playerKey(color);
  const field = form.elements[key];
  const type = form.elements[key + 'Type'];
  const elo = form.elements['elo' + color.toUpperCase()];
  field.dataset.humanValue = field.value;
  function updatePlayer(rememberHuman = true) {
    const isEngine = type.value === 'computer';
    if (rememberHuman && isEngine && !field.readOnly) {
      if (!engineName(field.value)) field.dataset.humanValue = field.value;
      elo.dataset.humanValue = elo.value;
    }
    field.readOnly = elo.readOnly = isEngine;
    elo.placeholder = isEngine ? '' : 'Elo';
    field.value = isEngine ? stockfishName() : field.dataset.humanValue;
    elo.value = isEngine ? '' : elo.dataset.humanValue;
  }
  if (type.value === 'computer') updatePlayer();
  playerControls[color] = {
    read: () => ({
      type: type.value,
      name: field.readOnly ? field.dataset.humanValue : field.value,
      elo: elo.readOnly ? elo.dataset.humanValue : elo.value,
    }),
    write(player) {
      type.value = player.type;
      field.dataset.humanValue = player.name;
      elo.dataset.humanValue = player.elo;
      updatePlayer(false);
    },
  };
  field.addEventListener('change', () => {
    if (engineName(field.value)) {
      type.value = 'computer';
      updatePlayer();
    } else field.dataset.humanValue = field.value;
  });
  type.addEventListener('change', () => updatePlayer());
  for (const input of [field, elo]) {
    input.addEventListener('input', () => {
      if (!game.record || game.phase === 'over' || !input.validity.valid) return;
      game.record[key] = playerName(color);
      game.record[elo.name] = Number(elo.value) || null;
      renderExport();
    });
  }
}
el('flip-players').addEventListener('click', () => {
  if (!form.reportValidity()) return;
  const white = playerControls.w.read();
  playerControls.w.write(playerControls.b.read());
  playerControls.b.write(white);
  applySettings();
  saveSettings();
});
for (const key of ['limit', 'nodes', 'movetime', 'depth']) form.elements[key].addEventListener('change', updateLimit);
updateLimit();

function readSettings(values) {
  const kind = values.get('limit');
  const base = Number(values.get('minutes')) * 60;
  const seconds = Number(values.get('seconds'));
  const computers = colors.filter(color => values.get(playerKey(color) + 'Type') === 'computer');
  const players = { white: playerName('w'), black: playerName('b'), timeControl: base + '+' + seconds };
  for (const color of colors) {
    const suffix = color.toUpperCase();
    const engine = computers.includes(color);
    players['elo' + suffix] = engine ? null : Number(values.get('elo' + suffix)) || null;
  }
  return {
    players, computers, baseTime: base * 1000, increment: seconds * 1000,
    undoLimit: Number(values.get('undoLimit')), limit: kind + ' ' + values.get(kind),
  };
}

function applySettings() {
  if (!game.record || game.phase === 'over' || !form.checkValidity()) return;
  const { players, ...settings } = readSettings(new FormData(form));
  const changedLimit = settings.limit !== game.limit;
  const changedPlayer = !!computer(activePlayer()) !== settings.computers.includes(activePlayer());
  for (const color of colors) {
    game.clocks[color] += settings.baseTime - game.baseTime + settings.increment - game.increment;
  }
  Object.assign(game, settings);
  Object.assign(game.record, players);
  game.chess.setHeader('TimeControl', players.timeControl);
  if (game.record.moves.length || game.record.undos) persist();

  if (changedLimit || changedPlayer) game.pendingBest = null;
  if (changedLimit && game.review) game.recheck = true;
  if ((changedLimit && game.phase === 'evaluating') || ((changedLimit || changedPlayer) && game.thinking)) {
    // Invalidate the old search before terminating its worker.
    const previous = game;
    game = { ...previous, phase: 'loading', thinking: false };
    previous.engine.close();
    loadEngine(game);
  } else if (changedPlayer && ['play', 'computer'].includes(game.phase)) {
    game.selected = game.promotion = null;
    startTurn();
  } else render();
}

form.addEventListener('change', event => {
  if (!savedFields.includes(event.target.name)) return;
  applySettings();
  if (form.checkValidity()) saveSettings();
});

function showSettings(show) {
  if (show && !checkTimeout()) stopClock();
  el('table').hidden = show;
  el('settings-panel').hidden = !show;
  if (!show) {
    resumeClock();
    if (game.phase === 'review' && game.recheck) recheckMove();
    else if (game.phase === 'review' && !canUndo(activePlayer())) acceptMove(activePlayer());
    else if (game.phase === 'computer') computerTurn();
  }
  renderClocks();
  el(show ? 'close-settings' : 'toggle-settings').focus();
  window.scrollTo(0, 0);
}

el('toggle-settings').addEventListener('click', () => {
  showSettings(true);
});

el('current-game').addEventListener('click', () => {
  el('game-info').showModal();
  const scroll = el('current-moves').querySelector('.move-list-scroll');
  scroll.scrollTop = scroll.scrollHeight;
});
el('close-game-info').addEventListener('click', () => el('game-info').close());

form.addEventListener('submit', event => {
  event.preventDefault();
  if (form.checkValidity()) saveSettings();
  if (event.submitter !== el('start')) {
    if (!form.reportValidity()) return;
    showSettings(false);
    return;
  }
  const errorOutput = el('settings-error');
  errorOutput.hidden = true;
  const values = new FormData(form);
  const type = values.get('startType');
  const input = values.get('startPosition')?.trim() ?? '';
  const chess960 = type === 'number' || type === 'random';
  const number = type === 'random' ? Math.floor(Math.random() * 960) : chess960 ? Number(input) : null;
  let chess;
  try {
    if (type === 'number' && !/^\d{1,3}$/.test(input)) throw new Error();
    if (type === 'fen' && !input) throw new Error();
    const fen = chess960 ? startFen960(number) : type === 'fen' ? input : undefined;
    chess = new Chess(fen, { chess960 });
    if (chess.isGameOver()) throw new Error();
  } catch {
    errorOutput.textContent = chess960 ? 'Ange ett heltal mellan 0 och 959.'
      : 'Ange en giltig FEN där partiet kan fortsätta.';
    errorOutput.hidden = false;
    form.elements.startPosition.focus();
    return;
  }

  const { players, ...settings } = readSettings(values);
  const time = settings.baseTime + settings.increment;
  game.engine?.close();
  const current = {
    chess,
    ...settings,
    chess960,
    startFen: chess.fen(),
    undoBalance: 0,
    feedback: {},
    lastAssessment: {},
    assessments: [],
    clocks: { w: time, b: time },
    phase: 'loading',
  };
  game = current;
  if (chess960) {
    chess.setHeader('Variant', 'Chess960');
    chess.setHeader('Chess960Position', String(number));
  }
  chess.setHeader('Event', 'Schack med draganalys');
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  const startTime = today.toTimeString().slice(0, 5);
  chess.setHeader('Date', `${today.getFullYear()}.${month}.${day}`);
  chess.setHeader('Time', startTime);
  chess.setHeader('TimeControl', players.timeControl);
  if (chess960 || game.startFen !== DEFAULT_POSITION) {
    chess.setHeader('SetUp', '1');
    chess.setHeader('FEN', game.startFen);
  }
  current.record = {
    version: 1, id: today.toISOString(), startFen: current.startFen, chess960, number,
    date: chess.getHeaders().Date, startTime, ...players,
    result: '*', moves: [], undos: 0, undoHistory: [],
  };
  el('start').textContent = 'Starta nytt parti';
  showSettings(false);
  loadEngine(current);
});

function recheckMove() {
  game.recheck = false;
  resumeClock();
  play(game.review);
}

async function loadEngine(current) {
  status('Laddar Stockfish …');
  render();
  try {
    current.engine = new Engine();
    await current.engine.init(current.chess960);
    if (current !== game || current.phase !== 'loading') return;
    if (current.recheck) {
      current.phase = 'review';
      if (el('settings-panel').hidden) recheckMove();
    } else startTurn();
  } catch (error) {
    if (current === game) finish('*', error.message);
  }
}



el('download').addEventListener('click', () => {
  download('parti.pgn', el('pgn').value, 'application/x-chess-pgn');
});

setupArchive(drawBoard, id => {
  if (game.record?.id === id) game.deleted = true;
}, changeResult, fillMoveList, lossColor);
form.requestSubmit(el('start'));
