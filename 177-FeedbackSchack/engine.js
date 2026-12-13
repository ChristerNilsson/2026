const workerUrl = new URL('./vendor/stockfish-17.1-lite-single-03e3232.js', import.meta.url);

export class Engine {
  constructor() {
    this.worker = new Worker(workerUrl);
    this.worker.onmessage = ({ data }) => {
      for (const line of String(data).split(/\r?\n/)) this.pending?.receive(line);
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
    if (chess960) this.worker.postMessage('setoption name UCI_Chess960 value true');
    await this.exchange(['isready'], line => line === 'readyok' || undefined);
  }

  async search(position, limit, { move } = {}) {
    await this.exchange([
      'setoption name Clear Hash',
      'isready',
    ], line => line === 'readyok' || undefined);
    let exact;
    let bound;
    return this.exchange([position, 'go ' + limit + (move ? ' searchmoves ' + move : '')], line => {
      const score = line.match(/^info .*\bscore (cp|mate) (-?\d+)/);
      if (score && !/\bmultipv [2-9]\d*\b/.test(line)) {
        const value = { type: score[1], value: Number(score[2]) };
        if (/\b(?:upperbound|lowerbound)\b/.test(line)) bound = { ...value, bound: true };
        else exact = value;
      }
      if (line.startsWith('bestmove ')) return { move: line.split(/\s+/)[1], score: exact ?? bound };
    });
  }

  close(error = new Error('Motorn stängdes.')) {
    this.failure = error;
    this.worker.terminate();
    this.pending?.reject(error);
  }
}

export const uci = move => move.from + move.to + (move.promotion ?? '');

export function loss(best, played) {
  if (!best || !played) throw new Error('Sökgränsen räckte inte för en CPL-bedömning.');
  const centipawns = score => score.type === 'mate'
    ? (score.value > 0 ? 10000 : -10000)
    : Math.max(-9999, Math.min(9999, score.value));
  return Math.max(0, centipawns(best) - centipawns(played));
}
