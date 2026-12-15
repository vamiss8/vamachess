from pathlib import Path

import chess

ROOT = Path(__file__).resolve().parents[1]
COURSE = ROOT / "data" / "course"
ARCHIVE = ROOT / "data" / "archive"


def parse_lines():
    lines = []
    for row in (COURSE / "repertoire.txt").read_text(encoding="utf-8").splitlines():
        group, title, moves, note = row.split("|")
        board = chess.Board()
        san, uci = [], []
        for token in moves.split():
            move = board.parse_san(token)
            san.append(board.san(move))
            uci.append(move.uci())
            board.push(move)
        lines.append(dict(group=group, title=title, san=san, uci=uci, note=note, source="course"))
    return lines


def color_for(group):
    return group in ("vienna", "scandi", "white", "gambits")


def prefix(game, moves):
    moves = moves.split()
    return game["san"][:len(moves)] == moves


def bucket(game, phase):
    if phase != "opening":
        return phase
    if game["white"]:
        if prefix(game, "e4 e5 Nc3"):
            return "vienna"
        if prefix(game, "e4 d5"):
            return "scandi"
        return "white"
    if prefix(game, "e4 e6"):
        if prefix(game, "e4 e6 d4 d5 e5") or prefix(game, "e4 e6 Nf3 d5 e5"):
            return "advance"
        return "french"
    if prefix(game, "d4"):
        return "d4"
    return "black"
