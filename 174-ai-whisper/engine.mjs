export function connectEngine(worker) {
  let operation;

  function finish(error, value) {
    if (!operation) return;
    const {resolve, reject, timer} = operation;
    operation = undefined;
    clearTimeout(timer);
    if (error) reject(error);
    else resolve(value);
  }

  function request(commands, receive) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error('Stockfish hann inte svara.')), 25000);
      operation = {resolve, reject, receive, timer};
      try {
        commands.forEach(command => worker.postMessage(command));
      } catch (error) {
        finish(error);
      }
    });
  }

  worker.addEventListener('message', event => {
    if (typeof event.data !== 'string') return;
    for (const line of event.data.trim().split(/\r?\n/)) {
      const value = operation?.receive(line);
      if (value !== undefined) finish(null, value);
    }
  });
  worker.addEventListener('error', event => {
    finish(new Error(event.message || 'Stockfish kunde inte starta.'));
  });

  return {
    async ready() {
      await request(['uci'], line => line === 'uciok' || undefined);
      await request(['isready'], line => line === 'readyok' || undefined);
    },
    search(fen, moves, {skill = 20, onlyMove} = {}) {
      let evaluation = null;
      const position = `position fen ${fen}${moves.length ? ` moves ${moves.join(' ')}` : ''}`;
      const search = `go depth 12${onlyMove ? ` searchmoves ${onlyMove}` : ''}`;
      return request([`setoption name Skill Level value ${skill}`, position, search], line => {
        const score = line.match(/^info .*\bscore (cp|mate) (-?\d+)\b/);
        if (score && !/\b(lowerbound|upperbound)\b/.test(line)) {
          evaluation = {type: score[1], value: Number(score[2])};
        }
        const best = line.match(/^bestmove (\S+)/);
        if (best) return {move: best[1], evaluation};
      });
    },
    close() { worker.terminate(); },
  };
}
