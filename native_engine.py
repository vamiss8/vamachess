"""Optional native Stockfish backend for the local launcher."""

import os
import subprocess
import threading

try:
    import chess
    import chess.engine
except ImportError:
    chess = None


def engine_line(info):
    score = info.get("score")
    score = score.relative if score else None
    cp = score.score(mate_score=1500) if score is not None else 0
    pv = [move.uci() for move in info.get("pv", ())]
    wdl = info.get("wdl")
    return {
        "cp": max(-1500, min(1500, cp)),
        "mate": score.mate() if score is not None else None,
        "expected": wdl.relative.expectation() if wdl is not None else None,
        "depth": info.get("depth", 0),
        "pv": pv,
        "move": pv[0] if pv else None,
    }


class NativeEngine:
    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self.process = None

    @property
    def available(self):
        return chess is not None and self.path.is_file()

    def analyze(self, request):
        if not isinstance(request, dict):
            raise ValueError("Invalid engine request.")
        fen = request.get("fen")
        if not isinstance(fen, str) or not 1 <= len(fen) <= 120 or len(fen.split()) != 6:
            raise ValueError("Invalid position.")
        board = chess.Board(fen)
        if not board.is_valid():
            raise ValueError("Invalid position.")

        nodes = request.get("nodes")
        skill = request.get("skill")
        multipv = request.get("multipv")
        opponent = request.get("opponent")
        root = request.get("root")
        if (type(nodes) is not int or not 1 <= nodes <= 300000 or
                type(skill) is not int or not 0 <= skill <= 20 or
                type(multipv) is not int or not 1 <= multipv <= 3 or
                not isinstance(root, str) or type(opponent) is not bool):
            raise ValueError("Invalid engine settings.")
        root_moves = [board.parse_uci(root)] if root else None
        if root_moves and not board.is_legal(root_moves[0]):
            raise ValueError("Illegal engine move.")

        limit = chess.engine.Limit(nodes=min(nodes * 6, 750000), time=2.5)
        options = {"Skill Level": skill, "UCI_ShowWDL": True}
        with self.lock:
            try:
                if self.process is None:
                    self.process = chess.engine.SimpleEngine.popen_uci(
                        str(self.path), timeout=5,
                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    )
                    self.process.configure({"Threads": min(2, os.cpu_count() or 1), "Hash": 64})
                if opponent:
                    played = self.process.play(board, limit, options=options, info=chess.engine.INFO_ALL)
                    candidates = [engine_line(played.info)]
                    response = played.move.uci() if played.move else None
                else:
                    results = self.process.analyse(board, limit, multipv=multipv, root_moves=root_moves, options=options)
                    candidates = [engine_line(info) for info in results]
                    response = candidates[0]["move"] if candidates else None
            except (chess.engine.EngineError, OSError, TimeoutError) as error:
                self.close()
                raise RuntimeError("The native Stockfish engine could not finish the search.") from error

        best = candidates[0] if candidates else engine_line({})
        return {**best, "move": response, "white": board.turn == chess.WHITE, "candidates": candidates}

    def close(self):
        if self.process:
            self.process.close()
            self.process = None
