import { setupArchive, saveRecord, download, results, setLichessLink } from './archive.js';
import { Chess, DEFAULT_POSITION } from './vendor/chess.js';
import { Engine, assessMove, progressAssessment, uci } from './engine.js';
import { startFen960 } from './chess960.js';

const el = id => document.getElementById(id);
const form = el('settings');
form.reset();
const names = { k: 'kung', q: 'dam', r: 'torn', b: 'löpare', n: 'springare', p: 'bonde' };


const colors = ['w', 'b'];
const singleBoard = () => form.elements.boards.value === '1';
const activePlayer = () => game.review?.color ?? game.chess.turn();
const computer = color => game.computers?.includes(color);
const viewColor = () => singleBoard() && game.computers?.length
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

function renderControls() {
  el('results').disabled = ['idle', 'loading'].includes(game.phase);
  el('results').value = game.record?.result ?? '*';
  const facing = viewColor();
  const fixed = singleBoard() && game.computers?.length > 0;
  el('table').classList.toggle('single', singleBoard());
  el('table').classList.toggle('black-turn', !fixed && facing === 'b');
  el('table').classList.toggle('black-view', fixed && facing === 'b');
  const { undoBalance } = game;
  const allowed = colors.filter(hasUndoRight);
  const rights = allowed.length === 2 ? 'Båda får ångra' :
    allowed.length === 1 ? side(allowed[0]) + ' får ångra' : 'Ingen får ångra';
  const settings = el('toggle-settings');
  settings.textContent = String(undoBalance);
  settings.dataset.priority = undoBalance > 0 ? 'white' : undoBalance < 0 ? 'black' : '=';
  settings.title = 'Inställningar. Ångersaldo ' + undoBalance + '. ' + rights;
  settings.setAttribute('aria-label', settings.title);
  const opposite = singleBoard() && !fixed && game.lastAssessment[other(facing)];
  el('opponent-name').hidden = !singleBoard() || !!opposite;
  showDamage(el('opponent-damage'), opposite, true);
  for (const color of colors) {
    el('board-' + color).parentElement.hidden = singleBoard() && color !== facing;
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
    const visible = !singleBoard() || color === facing;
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
  const reversed = color === 'b' && (!singleBoard() || computer('w'));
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
  const opponent = el('opponent-name');
  for (const color of colors) {
    const tag = color === 'w' ? 'White' : 'Black';
    const name = game.record?.[tag.toLowerCase()] ?? playerName(color);
    el('player-' + color).textContent = name || side(color);
    // chess.js writes header values verbatim.
    if (game.phase !== 'idle') game.chess.setHeader(tag, (name || side(color)).replace(/["\\]/g, '\\$&'));
    if (color === other(viewColor())) opponent.textContent = name || side(color);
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
  game.engine?.close();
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
  for (const color of singleBoard() ? [viewColor()] : colors) renderBoard(color);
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
  if (!computer(game.chess.turn())) flashMove(game.chess.turn());
}

function flashMove(color) {
  const area = singleBoard() ? el('table') : el('board-' + color).parentElement;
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

function updateLimit() {
  for (const option of form.elements.limit.options) {
    const field = form.elements[option.value];
    field.disabled = !option.selected;
    field.closest('label').hidden = !option.selected;
  }
}
const playerKey = color => color === 'w' ? 'white' : 'black';
const engineName = name => /^(sf|stockfish)$/i.test(name.trim());
function playerName(color) {
  const key = playerKey(color);
  return form.elements[key].value.trim() || (form.elements[key + 'Type'].value === 'computer' ? 'Stockfish' : side(color));
}
for (const color of colors) {
  const key = playerKey(color);
  const field = form.elements[key];
  const type = form.elements[key + 'Type'];
  field.addEventListener('change', () => {
    if (engineName(field.value)) type.value = 'computer';
  });
  type.addEventListener('change', () => {
    if (type.value === 'human' && engineName(field.value)) field.value = '';
    renderExport();
  });
  field.addEventListener('input', renderExport);
}
form.addEventListener('change', event => {
  if (event.target.name !== 'boards') return;
  render();
});
form.elements.limit.addEventListener('change', updateLimit);
updateLimit();

function showSettings(show) {
  if (show && !checkTimeout()) stopClock();
  el('table').hidden = show;
  el('settings-panel').hidden = !show;
  if (!show) {
    resumeClock();
    if (game.phase === 'computer') computerTurn();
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

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (event.submitter !== el('start')) {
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

  const minutes = Number(values.get('minutes'));
  const seconds = Number(values.get('seconds'));
  const time = (minutes * 60 + seconds) * 1000;
  const kind = values.get('limit');
  const amount = Number(values.get(kind));
  game.engine?.close();
  const current = {
    chess,
    computers: colors.filter(color => values.get(playerKey(color) + 'Type') === 'computer' || engineName(playerName(color))),
    chess960,
    startFen: chess.fen(),
    undoBalance: 0,
    undoLimit: Number(values.get('undoLimit')),
    feedback: {},
    lastAssessment: {},
    assessments: [],
    clocks: { w: time, b: time },
    increment: seconds * 1000,
    limit: kind + ' ' + amount,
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
  chess.setHeader('TimeControl', minutes * 60 + '+' + seconds);
  if (chess960 || game.startFen !== DEFAULT_POSITION) {
    chess.setHeader('SetUp', '1');
    chess.setHeader('FEN', game.startFen);
  }
  current.record = {
    version: 1, id: today.toISOString(), startFen: current.startFen, chess960, number,
    date: chess.getHeaders().Date, startTime, timeControl: chess.getHeaders().TimeControl,
    white: playerName('w'), black: playerName('b'),
    eloW: Number(values.get('eloW')) || null, eloB: Number(values.get('eloB')) || null,
    result: '*', moves: [], undos: 0, undoHistory: [],
  };
  el('start').textContent = 'Starta nytt parti';
  showSettings(false);
  status('Laddar Stockfish …');
  render();
  try {
    game.engine = new Engine();
    await game.engine.init(chess960);
    if (current === game) startTurn();
  } catch (error) {
    if (current === game) finish('*', error.message);
  }
});



el('download').addEventListener('click', () => {
  download('parti.pgn', el('pgn').value, 'application/x-chess-pgn');
});

setupArchive(drawBoard, id => {
  if (game.record?.id === id) game.deleted = true;
}, changeResult, fillMoveList, lossColor);
form.requestSubmit(el('start'));
