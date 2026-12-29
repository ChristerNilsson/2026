import { Chess, DEFAULT_POSITION } from './vendor/chess.js';
import { assessMove, afterMoveScore, uci } from './engine.js';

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
  ['1-0', 'Vit'], ['1/2-1/2', 'Remi'], ['0-1', 'Svart'], ['*', '*'],
]);

export function fillResults(select, current) {
  for (const [value, label] of results) {
    if (value !== '*') select.add(new Option(label, value));
  }
  select.value = current;
}
const el = id => document.getElementById(id);
function read() {
  const games = JSON.parse(localStorage.getItem(key) ?? '[]');
  // Older records stored the engine limit separately from the name.
  for (const g of games) {
    for (const [side, limit] of [['white', g.limitW], ['black', g.limitB]]) {
      if (limit && /^Stockfish [\d.]+$/.test(g[side])) g[side] += ' ' + limit.replace(/^Djup /, '');
    }
  }
  return games;
}
const write = games => localStorage.setItem(key, JSON.stringify(games));

export const canArchive = record => record.moves.length >= 3;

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
    [g.eloW, g.eloB].every(n => n == null || (Number.isInteger(n) && n >= 0 && n <= 9999)) &&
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

function archivedAssessment(attempt, color) {
  if (attempt.before == null || attempt.eval == null) {
    return { text: '–', label: 'Bedömning saknas', cpl: null };
  }
  // Archived scores use White's perspective; assessment expects the mover's.
  const score = value => {
    const mate = typeof value === 'string';
    return { type: mate ? 'mate' : 'cp',
      value: (mate ? Number(value.slice(1)) : value) * (color === 'w' ? 1 : -1) };
  };
  return assessMove(score(attempt.before), score(attempt.eval));
}

export function setupArchive(drawBoard, onDelete, changeResult, fillMoveList, lossColor) {
  const dialog = el('archive');
  const summary = el('summary');
  const columns = ['Tidpunkt', 'VIT', 'SVART', 'Drag', 'Resultat'];
  const values = g => [g.id, g.white, g.black,
    Math.ceil(g.moves.length / 2), g.result];
  let column = 0, direction = -1;
  let selected, chess, line;
  let replayCells, replayPgn;

  function list(message = '') {
    selected = null;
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
      fillResults(result, g.result);
      result.onclick = event => event.stopPropagation();
      result.onchange = () => {
        if (!changeResult(g, result.value)) {
          result.value = g.result;
          return;
        }
        list(el('save-error').hidden ? '' : 'Kunde inte spara resultatet.');
      };
      row.insertCell().append(result);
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
    return games[0];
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

  function openGame(g) {
    selected = g;
    replayPgn = pgn(g);
    chess = start(g);
    line = [];
    const position = start(g);
    const assessments = [];
    const moves = g.moves.map((entry, index) => {
      const assessment = archivedAssessment(entry, position.turn());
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
    seek(moves.length);
    el(moves.length ? 'previous' : 'back').focus();
  }

  function seek(target) {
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
    drawBoard(el('saved-board'), chess, line.at(-1));
    setLichessLink(el('replay-lichess'), replayPgn, chess);
    el('previous').disabled = !i;
    el('next').disabled = i === moves.length;
  }

  el('games').onclick = () => { list(); dialog.showModal(); };
  el('current-game').onclick = () => {
    const first = list();
    dialog.showModal();
    if (first) openGame(first);
  };
  el('dismiss').onclick = () => dialog.close();
  el('back').onclick = () => list();
  el('previous').onclick = () => seek(line.length - 1);
  el('next').onclick = () => seek(line.length + 1);
  dialog.oncancel = event => {
    if (selected) {
      event.preventDefault();
      list();
    }
  };
  document.addEventListener('keydown', event => {
    if (!dialog.open || el('replay').hidden) return;
    const target = { ArrowLeft: line.length - 1, ArrowRight: line.length + 1,
      Home: 0, End: selected.moves.length }[event.key];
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
      let added = 0, short = 0;
      for (const g of incoming) {
        validate(g);
        if (ids.has(g.id)) continue;
        if (!canArchive(g)) {
          short++;
          continue;
        }
        games.push(g);
        ids.add(g.id);
        added++;
      }
      write(games);
      list('Importerade ' + added + ' partier. Dubbletter ' + (incoming.length - added - short) +
        '. För korta partier ' + short + '.');
    } catch {
      summary.textContent = 'Importen misslyckades. Kontrollera filen och lagringsutrymmet.';
    }
  };
}
