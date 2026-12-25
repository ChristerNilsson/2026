import { Chess, DEFAULT_POSITION } from './vendor/chess.js';
import { assessMove, afterMoveScore, progressAssessment, uci } from './engine.js';

const key = 'feedbackschack.games.v1';
export function setLichessLink(link, pgnText, chess) {
  const fen = chess.fen().split(' ');
  const ply = 2 * (Number(fen[5]) - 1) + (fen[1] === 'b' ? 1 : 0);
  const encoded = encodeURIComponent(pgnText).replaceAll('%20', '_');
  // Lichess truncates the path before decoding the PGN.
  const direct = encoded.length <= 5000;
  link.href = direct ? 'https://lichess.org/analysis/pgn/' + encoded + '#' + ply
    : 'https://lichess.org/analysis';
  link.onclick = direct ? null : event => {
    event.preventDefault();
    el('long-pgn').value = pgnText;
    el('pgn-transfer').showModal();
    el('long-pgn').select();
  };
}

export const results = new Map([
  ['1-0', '1-0'], ['1/2-1/2', '½-½'], ['0-1', '0-1'], ['*', '*'],
]);
const el = id => document.getElementById(id);
const read = () => JSON.parse(localStorage.getItem(key) ?? '[]');
const write = games => localStorage.setItem(key, JSON.stringify(games));

export function saveRecord(record) {
  try {
    const games = read().filter(g => g.id !== record.id);
    write([...games, record]);
    el('save-error').hidden = true;
  } catch {
    el('save-error').hidden = false;
  }
}

export function download(name, content, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const start = g => new Chess(g.startFen, { chess960: g.chess960 });
function apply(chess, { move }) {
  return chess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
}

function requireValid(condition) {
  if (!condition) throw new Error('Ogiltigt parti');
}

function validateAttempt(m) {
  const validMove = s => typeof s === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(s);
  requireValid(validMove(m.move) && (m.best === null || validMove(m.best)));
  for (const score of [m.before, m.eval]) {
    requireValid(score === null || Number.isSafeInteger(score) ||
      (typeof score === 'string' && /^M-?\d+$/.test(score)));
  }
}

export function validate(g) {
  requireValid(g.version === 1 && new Date(g.id).toISOString() === g.id &&
    typeof g.startFen === 'string' && typeof g.chess960 === 'boolean' &&
    [g.white, g.black].every(s => typeof s === 'string' && !/[\r\n]/.test(s)) &&
    [g.eloW, g.eloB].every(n => n === null || (Number.isInteger(n) && n >= 0 && n <= 9999)) &&
    [g.limitW, g.limitB].every(s => s == null || (typeof s === 'string' && /^(?:Djup )?\d+(?:k|M|ms|s)?$/.test(s))) &&
    typeof g.date === 'string' && /^\d{4}\.\d\d\.\d\d(?: (?:[01]\d|2[0-3]):[0-5]\d)?$/.test(g.date) &&
    (g.startTime == null || (typeof g.startTime === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(g.startTime))) &&
    typeof g.timeControl === 'string' && /^\d+\+\d+$/.test(g.timeControl) &&
    results.has(g.result) &&
    Array.isArray(g.moves) && Array.isArray(g.undoHistory) && g.undos === g.undoHistory.length);
  const chess = start(g);
  let i = 0;
  for (let ply = 1; ply <= g.moves.length + 1; ply++) {
    while (g.undoHistory[i]?.ply === ply) {
      const attempt = g.undoHistory[i++];
      validateAttempt(attempt);
      apply(chess, attempt);
      chess.undo();
    }
    if (ply <= g.moves.length) {
      const m = g.moves[ply - 1];
      validateAttempt(m);
      apply(chess, m);
    }
  }
  requireValid(i === g.undos);
}

function scoreText(score) {
  if (score == null) return '–';
  return typeof score === 'number' ? (score / 100).toFixed(2) : score.replace('M', '#');
}

function displayScoreText(score, mover = null) {
  if (score == null) return '–';
  if (typeof score === 'number') return (score / 100).toFixed(2);
  const mate = Number(score.slice(1));
  if (mover == null) return (mate >= 0 ? 'W#' : 'B#') + Math.abs(mate);
  const projected = afterMoveScore({ type: 'mate',
    value: mate * (mover === 'w' ? 1 : -1) }, mover);
  return (projected.winner === 'w' ? 'W#' : 'B#') + Math.abs(projected.value);
}

export function pgn(g) {
  const chess = start(g);
  const [date, legacyTime] = g.date.split(' ');
  const headers = { Event: 'Feedbackschack', White: g.white, Black: g.black,
    Date: date, Time: g.startTime ?? legacyTime, TimeControl: g.timeControl, Result: g.result,
    WhiteElo: g.eloW, BlackElo: g.eloB };
  if (g.chess960) headers.Variant = 'Chess960';
  if (g.chess960 && Number.isInteger(g.number)) headers.Chess960Position = g.number;
  if (g.chess960 || g.startFen !== DEFAULT_POSITION) {
    headers.SetUp = '1';
    headers.FEN = g.startFen;
  }
  for (const [tag, value] of Object.entries(headers)) {
    if (value != null) chess.setHeader(tag, String(value).replace(/["\\]/g, '\\$&'));
  }
  for (const m of g.moves) {
    const mover = chess.turn();
    apply(chess, m);
    if (m.eval != null) {
      const mate = typeof m.eval === 'string';
      const score = { type: mate ? 'mate' : 'cp',
        value: (mate ? Number(m.eval.slice(1)) : m.eval) * (mover === 'w' ? 1 : -1) };
      const projected = afterMoveScore(score, mover);
      const whiteValue = projected.value * (mover === 'w' ? 1 : -1);
      chess.setComment('[%eval ' + scoreText(mate ? 'M' + whiteValue : whiteValue) + ']');
    }
  }
  return chess.pgn({ maxWidth: 78 });
}

function swedish(san) {
  const pieces = { K: 'K', Q: 'D', R: 'T', B: 'L', N: 'S' };
  return san.replace(/[KQRBN]/g, piece => pieces[piece]);
}

function recordScore(value) {
  return value == null ? null : typeof value === 'string'
    ? { type: 'mate', value: Number(value.slice(1)) }
    : { type: 'cp', value };
}

function firstMateReference(entries) {
  for (let index = 0; index < entries.length; index++) {
    const before = recordScore(entries[index].before);
    const played = recordScore(entries[index].eval);
    if (before?.type === 'mate' || played?.type === 'mate') {
      return { score: before ?? played, index: entries[index].ply ? entries[index].ply - 1 : index };
    }
  }
  return null;
}

function archivedAssessment(attempt, color, reference = null) {
  if (attempt.before == null || attempt.eval == null) {
    return { text: '–', label: 'Bedömning saknas', cpl: null };
  }
  const before = recordScore(attempt.before);
  const played = recordScore(attempt.eval);
  if (reference) return progressAssessment(reference, played, before, color);
  if (before.type === 'mate' || played.type === 'mate') {
    return progressAssessment(before, played, before, color);
  }
  // Archived scores use White's perspective; assessment expects the mover's.
  const score = value => {
    const mate = typeof value === 'string';
    return { type: mate ? 'mate' : 'cp',
      value: (mate ? Number(value.slice(1)) : value) * (color === 'w' ? 1 : -1) };
  };
  return assessMove(score(attempt.before), score(attempt.eval), color);
}

function undoAttempts(g) {
  const position = start(g);
  const reference = firstMateReference(g.moves) ?? firstMateReference(g.undoHistory);
  let ply = 1;
  return g.undoHistory.map(attempt => {
    while (ply < attempt.ply) {
      apply(position, g.moves[ply - 1]);
      ply++;
    }
    const best = position.moves({ verbose: true }).find(m => uci(m) === attempt.best);
    const move = apply(position, attempt);
    position.undo();
    const assessment = reference && attempt.ply - 1 >= reference.index
      ? archivedAssessment(attempt, move.color, reference.score)
      : archivedAssessment(attempt, move.color);
    return {
      move, number: move.before.split(' ')[5], side: move.color === 'w' ? 'Vit' : 'Svart',
      played: swedish(move.san), best: best ? swedish(best.san) : attempt.best ?? '–', assessment,
    };
  });
}

export function setupArchive(drawBoard, onDelete, changeResult, fillMoveList, lossColor) {
  const dialog = el('archive');
  const summary = el('summary');
  const columns = ['Tidpunkt', 'VIT', 'SVART', 'eloW', 'eloB', 'Drag', 'Resultat', 'Undos'];
  const values = g => [g.id, g.white, g.black, g.limitW ?? g.eloW, g.limitB ?? g.eloB,
    Math.ceil(g.moves.length / 2), g.result, g.undos];
  let column = 0, direction = -1;
  let selected, chess, line;
  let attempts, attemptIndex;
  let replayCells, replayPgn, reference;

  function list(message = '') {
    selected = null;
    attempts = null;
    el('undo-list').hidden = true;
    el('catalog').hidden = false;
    el('replay').hidden = true;
    const body = el('records');
    body.replaceChildren();
    let games;
    try {
      games = read();
    } catch {
      summary.textContent = 'Kunde inte läsa den lokala lagringen.';
      return;
    }
    summary.textContent = message || (games.length ? games.length + ' partier' : 'Inga sparade partier.');
    games.sort((a, b) => direction * String(values(a)[column] ?? '').localeCompare(
      String(values(b)[column] ?? ''), 'sv', { numeric: true }));
    for (const g of games) {
      const row = body.insertRow();
      row.onclick = () => openGame(g);
      const button = document.createElement('button');
      button.textContent = new Date(g.id).toLocaleString('sv-SE');
      row.insertCell().append(button);
      for (const value of values(g).slice(1, columns.indexOf('Resultat'))) row.insertCell().textContent = value ?? '–';
      const result = document.createElement('select');
      result.setAttribute('aria-label', 'Resultat för ' + g.white + ' – ' + g.black);
      for (const [value, label] of results) result.add(new Option(label, value));
      result.value = g.result;
      result.onclick = event => event.stopPropagation();
      result.onchange = () => {
        if (!changeResult(g, result.value)) {
          result.value = g.result;
          return;
        }
        list(el('save-error').hidden ? '' : 'Kunde inte spara resultatet.');
      };
      row.insertCell().append(result);
      const undos = row.insertCell();
      if (g.undos) {
        const link = document.createElement('button');
        link.className = 'undo-link';
        link.textContent = g.undos;
        link.title = 'Visa ångrade drag';
        link.onclick = event => {
          event.stopPropagation();
          openUndos(g);
        };
        undos.append(link);
      } else {
        undos.textContent = '0';
      }
      const remove = document.createElement('button');
      remove.textContent = 'Ta bort';
      remove.onclick = event => {
        event.stopPropagation();
        if (!confirm('Ta bort ' + g.white + ' – ' + g.black + ' ' + button.textContent + '?')) return;
        try {
          write(read().filter(item => item.id !== g.id));
          onDelete(g.id);
          list();
        } catch {
          summary.textContent = 'Kunde inte ta bort partiet.';
        }
      };
      row.insertCell().append(remove);
    }
  }

  columns.forEach((name, i) => {
    const th = document.createElement('th');
    const button = document.createElement('button');
    button.textContent = name;
    button.onclick = () => {
      direction = column === i ? -direction : 1;
      column = i;
      list();
    };
    th.append(button);
    el('columns').append(th);
  });
  const actions = document.createElement('th');
  actions.setAttribute('aria-label', 'Åtgärder');
  el('columns').append(actions);

  function openUndos(g) {
    selected = g;
    attempts = undoAttempts(g);
    el('catalog').hidden = true;
    el('undo-list').hidden = false;
    el('undo-title').textContent = 'Ångrade drag · ' + g.white + ' – ' + g.black;
    const body = el('attempts');
    body.replaceChildren();
    attempts.forEach((a, index) => {
      const row = body.insertRow();
      row.onclick = () => {
        el('undo-list').hidden = true;
        el('replay').hidden = false;
        el('save-pgn').hidden = true;
        el('replay-list').hidden = true;
        seek(index);
        el('back').focus();
      };
      row.insertCell().textContent = a.number;
      row.insertCell().textContent = a.side;
      const button = document.createElement('button');
      button.className = 'undo-link';
      button.textContent = a.played;
      row.insertCell().append(button);
      row.insertCell().textContent = a.best;
      const score = row.insertCell();
      score.textContent = a.assessment.text;
      score.title = a.assessment.label;
      score.className = Number.isFinite(a.assessment.cpl)
        ? lossColor(a.assessment.cpl) : a.assessment.className ?? '';
    });
    body.querySelector('button').focus();
  }

  function openGame(g) {
    selected = g;
    replayPgn = pgn(g);
    chess = start(g);
    line = [];
    const position = start(g);
    reference = firstMateReference(g.moves);
    const assessments = [];
    const moves = g.moves.map((entry, index) => {
      const assessment = reference && index >= reference.index
        ? archivedAssessment(entry, position.turn(), reference.score)
        : archivedAssessment(entry, position.turn());
      const best = entry.best && entry.best !== entry.move
        ? position.moves({ verbose: true }).find(m => uci(m) === entry.best)?.san : null;
      assessments.push({ ...assessment, best, className: Number.isFinite(assessment.cpl)
        ? lossColor(assessment.cpl) : assessment.className ?? '' });
      return apply(position, entry);
    });
    replayCells = fillMoveList(el('replay-moves'), moves, assessments);
    replayCells.forEach((cell, index) => {
      cell.onclick = () => seek(index + 1);
    });
    el('replay-list').hidden = !moves.length;
    el('catalog').hidden = true;
    el('replay').hidden = false;
    el('save-pgn').hidden = false;
    el('players').textContent = g.white + ' – ' + g.black + '   ' + results.get(g.result);
    seek(0);
    el('next').focus();
  }

  function seek(target) {
    if (attempts) {
      attemptIndex = Math.max(0, Math.min(target, attempts.length - 1));
      const a = attempts[attemptIndex];
      const board = new Chess(a.move.after, { chess960: selected.chess960 });
      drawBoard(el('saved-board'), board, a.move);
      const attempt = selected.undoHistory[attemptIndex];
      const moves = [...selected.moves.slice(0, attempt.ply - 1), attempt];
      setLichessLink(el('replay-lichess'), pgn({ ...selected, moves, result: '*' }), board);
      el('players').textContent = 'Ångrat drag · ' + a.number + (a.side === 'Vit' ? '. ' : '... ') + a.played;
      el('analysis').textContent = [attemptIndex + 1 + '/' + attempts.length, a.side,
        'Bästa drag ' + a.best, 'Bedömning ' + a.assessment.text].join(' · ');
      el('analysis').title = a.assessment.label;
      el('previous').disabled = attemptIndex === 0;
      el('next').disabled = attemptIndex === attempts.length - 1;
      return;
    }
    const moves = selected.moves;
    while (line.length < Math.min(target, moves.length)) line.push(apply(chess, moves[line.length]));
    while (line.length > Math.max(0, target)) {
      chess.undo();
      line.pop();
    }
    const i = line.length;
    const current = replayCells[i - 1];
    const list = el('replay-list');
    const row = current?.parentElement;
    if (row) {
      list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top
        - (list.clientHeight - row.offsetHeight) / 2;
    } else list.scrollTop = 0;
    el('replay-moves').querySelector('[aria-current]')?.removeAttribute('aria-current');
    current?.setAttribute('aria-current', 'step');
    const next = moves[i] ?? selected.undoHistory.findLast(m => m.ply === i + 1);
    const score = i ? moves[i - 1].eval : next?.before;
    drawBoard(el('saved-board'), chess, line.at(-1));
    setLichessLink(el('replay-lichess'), replayPgn, chess);
    const trajectory = reference && i > reference.index
      ? archivedAssessment(moves[i - 1], line.at(-1).color, reference.score).text
      : reference && i === reference.index && reference.score.type === 'mate' ? '0'
      : displayScoreText(score, line.at(-1)?.color);
    el('analysis').textContent = [i + '/' + moves.length, line.at(-1)?.san ?? 'Start',
      'Värde ' + trajectory,
      'Bästa drag ' + (next?.best ?? '–')].join(' · ');
    el('analysis').title = score == null ? 'Utvärdering saknas' : 'Utvärdering: ' + displayScoreText(score);
    el('previous').disabled = !i;
    el('next').disabled = i === moves.length;
  }

  el('games').onclick = () => { list(); dialog.showModal(); };
  el('dismiss').onclick = () => dialog.close();
  function back() {
    if (attempts && !el('replay').hidden) {
      el('replay').hidden = true;
      el('undo-list').hidden = false;
      el('attempts').rows[attemptIndex].querySelector('button').focus();
    } else list();
  }
  const currentIndex = () => attempts ? attemptIndex : line.length;
  el('undo-back').onclick = el('back').onclick = back;
  el('previous').onclick = () => seek(currentIndex() - 1);
  el('next').onclick = () => seek(currentIndex() + 1);
  dialog.oncancel = event => {
    if (selected) {
      event.preventDefault();
      back();
    }
  };
  document.addEventListener('keydown', event => {
    if (!dialog.open || el('replay').hidden) return;
    const target = { ArrowLeft: currentIndex() - 1, ArrowRight: currentIndex() + 1,
      Home: 0, End: attempts ? attempts.length - 1 : selected.moves.length }[event.key];
    if (target == null) return;
    event.preventDefault();
    seek(target);
  });
  el('save-pgn').onclick = () => download('parti.pgn', replayPgn, 'application/x-chess-pgn');
  el('backup').onclick = () => {
    try {
      download('feedbackschack.json', JSON.stringify(read(), null, 2), 'application/json');
    } catch {
      summary.textContent = 'Kunde inte exportera partierna.';
    }
  };
  el('restore').onclick = () => el('json-file').click();
  el('json-file').onchange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      const incoming = JSON.parse(await file.text());
      requireValid(Array.isArray(incoming));
      const games = read();
      const ids = new Set(games.map(g => g.id));
      let added = 0;
      for (const g of incoming) {
        validate(g);
        if (ids.has(g.id)) continue;
        games.push(g);
        ids.add(g.id);
        added++;
      }
      write(games);
      list('Importerade ' + added + ' partier. Dubbletter ' + (incoming.length - added) + '.');
    } catch {
      summary.textContent = 'Importen misslyckades. Kontrollera filen och lagringsutrymmet.';
    }
  };
}
