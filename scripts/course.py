from pathlib import Path

import chess

ROOT = Path(__file__).resolve().parents[1]
COURSE = ROOT / "data" / "course"
ARCHIVE = ROOT / "data" / "archive"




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
