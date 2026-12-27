const workerUrl = new URL('./vendor/stockfish-17.1-lite-single-03e3232.js', import.meta.url);

export const engineLabel = 'Stockfish ' + workerUrl.pathname.match(/stockfish-([\d.]+)-/)[1];

export class Engine {
  constructor() {
    this.worker = new Worker(workerUrl);
    this.worker.onmessage = ({ data }) => {
      for (const line of String(data).split(/\r?\n/)) {
        if (this.pending) this.pending.receive(line);
      }
    };
    this.worker.onerror = () => {
      this.failure = new Error('Stockfish kunde inte laddas.');
      this.pending?.reject(this.failure);
    };
  }

  exchange(commands, receive) {
    return new Promise((resolve, reject) => {
      if (this.failure) return reject(this.failure);
      const finish = (callback, value) => {
        clearTimeout(timer);
        this.pending = null;
        callback(value);
      };
      const timer = setTimeout(() => {
        this.close(new Error('Stockfish svarade inte i tid.'));
      }, 90000);
      this.pending = {
        receive: line => {
          const value = receive(line);
          if (value !== undefined) finish(resolve, value);
        },
        reject: error => finish(reject, error),
      };
      for (const cmd of commands) this.worker.postMessage(cmd);
    });
  }

  async init(chess960 = false) {
    await this.exchange(['uci'], line => line === 'uciok' || undefined);
    await this.exchange([
      'setoption name UCI_Chess960 value ' + chess960,
      'isready',
    ], line => line === 'readyok' || undefined);
  }

  async search(position, limit, { move, multiPV = 1 } = {}) {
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
    });
  }

  close(error = new Error('Motorn stängdes.')) {
    this.failure = error;
    this.worker.terminate();
    this.pending?.reject(error);
  }
}

export const uci = move => move.from + move.to + (move.promotion ?? '');

const other = color => color === 'w' ? 'b' : 'w';
const mateWinner = (score, mover) => score.winner ?? (score.value > 0 ? mover : other(mover));
export function afterMoveScore(score, mover) {
  if (score.type !== 'mate') return score;
  const winner = mateWinner(score, mover);
  const distance = Math.max(0, Math.abs(score.value) - (winner === mover ? 1 : 0));
  return { ...score, value: score.value < 0 ? -distance : distance, winner };
}

const mateBase = 10000;
const mateWeight = 10;

// Both scores come from the same root, from the mover's perspective.
function moveValue(score) {
  if (score.type === 'mate') {
    return (score.value > 0 ? 1 : -1) * (mateBase - mateWeight * Math.abs(score.value));
  }
  return Math.max(1 - mateBase, Math.min(mateBase - 1, score.value));
}

export function assessMove(best, played) {
  if (!best || !played) throw new Error('Sökgränsen räckte inte för en bedömning.');
  const cpl = Math.max(0, moveValue(best) - moveValue(played));
  return { text: String(cpl), label: 'Dragvärde ' + cpl, cpl };
}
