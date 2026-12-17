from pathlib import Path

import chess

ROOT = Path(__file__).resolve().parents[1]
COURSE = ROOT / "data" / "course"
ARCHIVE = ROOT / "data" / "archive"


def audited_reply(audit, board, uci):
    verdict = audit.get(board.epd())
    if verdict is None or uci not in verdict["scores"]:
        raise ValueError(f"Missing course audit for {board.epd()} {uci}. Run python scripts/audit_course.py.")
    return verdict


def checked_lines(line, start, audit):
    board = chess.Board()
    first = line.get("drillAt", start)
    segment = line
    for ply, uci in enumerate(line["uci"]):
        if ply >= first and board.turn == color_for(line["group"]):
            verdict = audited_reply(audit, board, uci)
            if uci not in verdict["accepted"]:
                reply = verdict["best"]
                san = board.san(chess.Move.from_uci(reply))
                number = f"{(ply-1)//2+1}{'…' if ply % 2 == 0 else '.'}"
                position = f"After {number}{line['san'][ply-1]}" if ply else "Initial position"
                yield {**segment, "san": [*line["san"][:ply], san], "uci": [*line["uci"][:ply], reply],
                       "title": f"{line['title'].split(' · ')[0]} · {position} · {san}",
                       "note": f"В этой позиции Stockfish 19 выбрал {san}. Здесь заканчивается проверенное продолжение."}
                # Preserve the later position as a separate exercise with its opening moves already played.
                first = ply+2
                if first >= len(line["uci"]):
                    return
                segment = {**line, "source": "engine", "drillAt": first,
                           "title": f"{line['title']} · From move {first//2+1}",
                           "note": "Стартовая позиция уже выставлена. Твои ответы с этого момента проверены Stockfish 19."}
        board.push_uci(uci)
    yield segment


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
