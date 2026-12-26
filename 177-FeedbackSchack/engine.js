const workerUrl = new URL('./vendor/stockfish-17.1-lite-single-03e3232.js', import.meta.url);

export const engineLabel = 'Stockfish ' + workerUrl.pathname.match(/stockfish-([\d.]+)-/)[1];

export class Engine {
  constructor() {
    this.worker = new Worker(workerUrl);
    this.worker.onmessage = ({ data }) => {
      for (const line of String(data).split(/\r?\n/)) {
        if (this.pending) this.pending.receive(line);
        else console.log(engineLabel, line);
      }
    };
    this.worker.onerror = () => {
      this.failure = new Error('Stockfish kunde inte laddas.');
      this.pending?.reject(this.failure);
    };
  }

  exchange(commands, receive, title) {
    return new Promise((resolve, reject) => {
      if (this.failure) return reject(this.failure);
      const lines = [];
      const finish = (callback, value) => {
        clearTimeout(timer);
        this.pending = null;
        if (title || lines.some(line => line !== 'readyok')) {
          console.groupCollapsed(engineLabel + ' · ' + (title ?? 'UCI'));
          console.log(commands.join('\n'));
          // Keep the entire search trace without a console call per worker message.
          for (let i = 0; i < lines.length; i += 50) console.log(lines.slice(i, i + 50).join('\n'));
          console.groupEnd();
        }
        callback(value);
      };
      const timer = setTimeout(() => {
        this.close(new Error('Stockfish svarade inte i tid.'));
      }, 90000);
      this.pending = {
        receive: line => {
          lines.push(line);
          const value = receive(line);
          if (value !== undefined) finish(resolve, value);
        },
        reject: error => finish(reject, error),
      };
      for (const cmd of commands) this.worker.postMessage(cmd);
    });
  }

  async init(chess960 = false) {
    await this.exchange(['uci'], line => line === 'uciok' || undefined, 'Motor och inställningar');
    await this.exchange([
      'setoption name UCI_ShowWDL value true',
      'setoption name UCI_Chess960 value ' + chess960,
      'isready',
    ], line => line === 'readyok' || undefined, 'Aktiva inställningar');
  }

  reportPosition(position) {
    if (this.reportedPosition === position) return;
    this.reportedPosition = position;
    this.report = this.exchange([position, 'd', 'eval', 'isready'],
      line => line === 'readyok' || undefined, 'Ställning och NNUE')
      .catch(error => console.log(engineLabel, error.message))
      .finally(() => { this.report = null; });
  }

  async search(position, limit, { move, multiPV = 1 } = {}) {
    if (this.report) await this.report;
    await this.exchange([
      'setoption name MultiPV value ' + multiPV,
      'setoption name Clear Hash',
      'isready',
    ], line => line === 'readyok' || undefined);
    const candidates = new Map();
    return this.exchange([position, 'go ' + limit + (move ? ' searchmoves ' + move : '')], line => {
      const score = line.match(/^info .*\bscore (cp|mate) (-?\d+)/);
      if (score) {
        const depth = Number(line.match(/\bdepth (\d+)/)?.[1] ?? 0);
        const index = Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1);
        const pvMove = line.match(/\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?)/)?.[1];
        const bound = /\b(?:upperbound|lowerbound)\b/.test(line);
        const previous = candidates.get(index);
        if (pvMove && (!previous || depth > previous.depth ||
          (depth === previous.depth && previous.bound && !bound))) {
          candidates.set(index, {
            index, move: pvMove, score: { type: score[1], value: Number(score[2]) }, depth, bound,
          });
        }
      }
      if (line.startsWith('bestmove ')) {
        const bestMove = line.split(/\s+/)[1];
        const best = candidates.get(1);
        return {
          move: bestMove,
          score: best?.score,
          candidates: [...candidates.values()].sort((a, b) => a.index - b.index),
        };
      }
    }, 'Sökning · ' + limit + ' · MultiPV ' + multiPV);
  }

  async finish() {
    // Let the final board and evaluation reach the console before stopping the worker.
    if (this.report) await this.report;
    this.close();
  }

  close(error = new Error('Motorn stängdes.')) {
    this.failure = error;
    this.worker.terminate();
    this.pending?.reject(error);
  }
}

export const uci = move => move.from + move.to + (move.promotion ?? '');

export function loss(best, played) {
  if (!best || !played || best.type !== 'cp' || played.type !== 'cp') {
    throw new Error('CPL kräver två centibondevärden.');
  }
  return Math.max(0, best.value - played.value);
}

export function progressAssessment(reference, current, before, mover) {
  if (!reference || !current) throw new Error('Sökgränsen räckte inte för en bedömning.');
  // Compare with the best move in this position before using the earlier mate reference.
  if (before?.type === current.type && before.value === current.value) {
    return { text: '0', label: 'Samma värde som bästa draget.', cpl: 0 };
  }
  const referenceSign = Math.sign(reference.value);
  const side = mover === 'w' ? 1 : -1;
  let text = current.value * side > 0 ? 'M!' : 'M?';
  let label;
  if (current.type === 'mate') {
    if (before?.type === 'mate' && before.value * current.value < 0) {
      const winning = current.value * side > 0;
      text = winning ? 'M!!' : 'M??';
      label = winning ? 'Spelaren har nu forcerad matt.' : 'Motståndaren har nu forcerad matt.';
    } else if (reference.type === 'mate' && Math.sign(current.value) === referenceSign) {
      const difference = current.value - reference.value;
      text = difference === 0 ? '0' : 'M' + (difference > 0 ? '+' : '') + difference;
      label = difference === 0 ? 'Samma mattavstånd som referensen.'
        : 'Mattavståndets förändring från referensen: ' + difference + ' drag.';
    } else {
      label = 'Forcerad matt för ' + (current.value > 0 ? 'vit' : 'svart') + '.';
    }
  } else {
    const sign = Math.sign(current.value);
    if (sign === 0) text = 'M=';
    label = 'Ställning jämfört med mattsekvensens referens: ' +
      (sign > 0 ? 'vit har fördel' : sign < 0 ? 'svart har fördel' : 'jämnt');
  }
  return { text, label, cpl: null, className: 'mate' };
}

const other = color => color === 'w' ? 'b' : 'w';
const mateWinner = (score, mover) => score.winner ?? (score.value > 0 ? mover : other(mover));
const mateText = (score, mover) => (mateWinner(score, mover) === 'w' ? 'W' : 'B') + '#' + Math.abs(score.value);
const pawnText = score => (score.value > 0 ? '+' : '') + (score.value / 100).toFixed(2);

export function afterMoveScore(score, mover) {
  if (score.type !== 'mate') return score;
  const winner = mateWinner(score, mover);
  const distance = Math.max(0, Math.abs(score.value) - (winner === mover ? 1 : 0));
  return { ...score, value: score.value < 0 ? -distance : distance, winner };
}

export function assessMove(best, played, mover) {
  if (!best || !played) throw new Error('Sökgränsen räckte inte för en bedömning.');
  if (best.type === 'cp' && played.type === 'cp') {
    const cpl = loss(best, played);
    return { text: String(cpl), label: 'Förlust i centibönder: ' + cpl, cpl };
  }

  const bestAfter = afterMoveScore(best, mover);
  const playedAfter = afterMoveScore(played, mover);
  const bestText = bestAfter.type === 'mate' ? mateText(bestAfter, mover) : pawnText(bestAfter);
  const playedText = playedAfter.type === 'mate' ? mateText(playedAfter, mover) : pawnText(playedAfter);
  if (playedAfter.type === 'mate') {
    const winner = mateWinner(playedAfter, mover);
    let detail = winner === mover ? 'Spelaren har matt' : 'Spelaren blir matt';
    if (bestAfter.type === 'mate') {
      const bestWinner = mateWinner(bestAfter, mover);
      if (winner !== bestWinner) {
        detail += '; mattbilden vänder från ' + bestText;
      } else {
        const difference = Math.abs(playedAfter.value) - Math.abs(bestAfter.value);
        if (difference > 0) detail += ', ' + difference + ' drag senare än bästa draget';
        else if (difference < 0) detail += ', ' + -difference + ' drag snabbare än bästa draget';
        else detail += ', samma mattavstånd som bästa draget';
      }
    } else {
      detail += ' efter draget';
    }
    return { text: playedText, label: playedText + '. ' + detail, cpl: null, className: 'mate' };
  }

  const bestWinner = mateWinner(bestAfter, mover);
  const detail = bestWinner === mover ? 'Mattchans missad' : 'Undvek matt';
  return {
    text: playedText,
    label: detail + '. Efter draget ' + playedText + '; bästa draget ger ' + bestText + '.',
    cpl: null,
    className: 'mate',
  };
}
