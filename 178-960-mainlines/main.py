import json
import os
import shutil
import sys
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from pathlib import Path
from threading import local

import chess
import chess.engine

ROOT = Path(__file__).resolve().parent
NODES = 100_000
COUNT = 960
worker = local()


def analyse(number):
    if not hasattr(worker, "engine"):
        worker.engine = engines.enter_context(chess.engine.SimpleEngine.popen_uci(command))
    engine = worker.engine
    board = chess.Board.from_chess960_pos(number)
    moves = []
    positions = [board.board_fen()]
    for _ in range(16):
        result = engine.play(board, chess.engine.Limit(nodes=NODES),
                             game=number, info=chess.engine.INFO_BASIC)
        if result.info.get("nodes", 0) < NODES:
            raise RuntimeError(f"Short search in {number}: {result.info}")
        moves.append(board.san(result.move))
        board.push(result.move)
        positions.append(board.board_fen())
    return dict(engine=engine.id["name"], moves=moves, positions=positions)


if __name__ == "__main__":
    bundled = ROOT.parent / "171-5334-anki/assets/stockfish/stockfish-19-lite-single.js"
    command = sys.argv[1:] or (["node", str(bundled)] if bundled.exists() else
                               [shutil.which("stockfish") or "stockfish"])
    checkpoint = ROOT / ".analysis.jsonl"
    settings = dict(command=command, nodes=NODES, count=COUNT)
    lines = []
    if checkpoint.exists():
        with checkpoint.open(encoding="utf-8") as saved:
            if json.loads(next(saved)) != settings:
                sys.exit("Different analysis settings. Rename .analysis.jsonl to start over.")
            lines = [json.loads(row) for row in saved]
    else:
        checkpoint.write_text(json.dumps(settings) + "\n", encoding="utf-8")

    with checkpoint.open("a", encoding="utf-8") as saved, ExitStack() as engines:
        with ThreadPoolExecutor(max_workers=min(16, os.cpu_count() or 1)) as pool:
            for line in pool.map(analyse, range(len(lines), COUNT)):
                saved.write(json.dumps(line) + "\n")
                saved.flush()
                lines.append(line)
                if len(lines) % 50 == 0:
                    print(f"{len(lines)}/{COUNT}", file=sys.stderr, flush=True)

    for i, line in enumerate(lines):
        moves = line["moves"]
        print(f"{i:03}", *(f"{j//2+1} {moves[j]} {moves[j+1]}" for j in range(0, 16, 2)))
    output = ROOT / "lines.js"
    temp = output.with_suffix(".tmp")
    temp.write_text("const lines = " + json.dumps(lines, indent=2) + ";\n", encoding="utf-8")
    temp.replace(output)
    checkpoint.unlink()
