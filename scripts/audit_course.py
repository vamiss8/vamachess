"""Compare opening exercises against full-strength Stockfish."""

import argparse
import json
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import chess
import chess.engine

from build import build
from course import COURSE, ROOT, color_for


MAX_LOSS = 35
SEARCH_NODES = 240_000
CONFIRM_NODES = 1_000_000
COURSE_SEARCH_NODES = 1_000_000
COURSE_CONFIRM_NODES = 3_000_000


def training_positions(data, course_only=False):
    positions = defaultdict(set)
    for group, routes in data["lines"].items():
        if course_only:
            lines = [line for line in routes if line["source"] == "course"]
        else:
            lines = [*routes, *(line for line in data["theory"] if line["group"] == group)]
        for line in lines:
            start = line.get("drillAt", data["starts"][group])
            for ply in range(start, len(line["u"])):
                if (ply % 2 == 0) == color_for(group):
                    positions[data["p"][line["p"][ply]]].add(line["u"][ply])
    return positions


def score(line):
    return line["score"].relative.score(mate_score=100_000)


def examine(engine, board, moves, nodes, confirm_nodes):
    limit = chess.engine.Limit(nodes=nodes)
    ranking = engine.analyse(board, limit, multipv=3)
    best = ranking[0]["pv"][0]
    candidates = {line["pv"][0]: score(line) for line in ranking}
    for move in moves:
        if move not in candidates:
            result = engine.analyse(board, limit, root_moves=[move])
            candidates[move] = score(result)

    close = sorted((move for move in moves if move != best and candidates[best] - candidates[move] <= 65),
                   key=chess.Move.uci)
    if close:
        # A forced search can reach a different depth. Compare the close calls in one search.
        result = engine.analyse(board, chess.engine.Limit(nodes=confirm_nodes),
                                root_moves=[best, *close], multipv=1+len(close))
        candidates.update({line["pv"][0]: score(line) for line in result})
        best = result[0]["pv"][0]

    scores = {move.uci(): candidates[move] for move in sorted({*moves, best}, key=chess.Move.uci)}
    return grade_replies(best.uci(), scores)


def grade_replies(preferred, scores):
    best = max(scores, key=lambda uci: (scores[uci], uci == preferred))
    accepted = sorted(uci for uci, cp in scores.items() if scores[best]-cp <= MAX_LOSS)
    return {"best": best, "accepted": accepted, "scores": scores}


def audit_batch(path, entries, course_positions):
    results = []
    with chess.engine.SimpleEngine.popen_uci(path) as engine:
        if engine.id["name"] != "Stockfish 19":
            raise RuntimeError(f"Expected Stockfish 19, got {engine.id['name']}")
        engine.configure({"Threads": 1, "Hash": 32})
        for epd, ucis in entries:
            board = chess.Board(epd)
            moves = {board.parse_uci(uci) for uci in ucis}
            limits = (COURSE_SEARCH_NODES, COURSE_CONFIRM_NODES) if epd in course_positions else (SEARCH_NODES, CONFIRM_NODES)
            results.append((epd, examine(engine, board, moves, *limits)))
    return results


def write_audit(output, checked):
    output.parent.mkdir(parents=True, exist_ok=True)
    rows = (json.dumps(epd) + ":" + json.dumps(row, separators=(",", ":")) for epd, row in checked.items())
    output.write_text("{\n" + ",\n".join(rows) + "\n}\n", encoding="utf-8")


def run_batches(engine, positions, workers, course_positions, batch_size):
    groups = [positions[i:i+batch_size] for i in range(0, len(positions), batch_size)]
    results = {}
    print(f"Checking {len(positions)} positions", flush=True)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for batch in pool.map(lambda entries: audit_batch(engine, entries, course_positions), groups):
            results.update(batch)
            print(f"Checked {len(results)}/{len(positions)}", flush=True)
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine", type=Path, default=ROOT / "native-engine" / "stockfish.exe")
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--output", type=Path, default=COURSE / "reply-audit.json")
    args = parser.parse_args()
    if args.workers < 1:
        parser.error("--workers must be positive")
    repertoire = build(verified=False)
    positions = list(training_positions(repertoire).items())
    course_positions = training_positions(repertoire, course_only=True)
    engine = str(args.engine.resolve())
    checked = run_batches(engine, positions, args.workers, set(), 48)
    authored = [(epd, moves) for epd, moves in positions if epd in course_positions]
    checked.update(run_batches(engine, authored, args.workers, course_positions, 12))
    write_audit(args.output, checked)


if __name__ == "__main__":
    main()
