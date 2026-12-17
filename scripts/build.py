import base64
import collections as co
import json
import re
import shutil
import html as markup
import zipfile
from pathlib import Path

from course import ARCHIVE, COURSE, ROOT, audited_reply, bucket, checked_lines, color_for, prefix
import chess

SOURCE = ROOT / "src"
DIST = ROOT / "dist"
RELEASE = DIST / "vamachess"
OUT = RELEASE / "vamachess.html"


def bundled_sounds():
    directory = ROOT / "assets" / "sounds"
    filenames = {
        "white": "white-move.mp3",
        "black": "black-move.mp3",
        "wrong": "error.mp3",
        "done": "exercise-complete.mp3",
        "check": "check-with-capture.mp3",
    }
    return {
        event: base64.b64encode(sample.read_bytes()).decode("ascii")
        for event, filename in filenames.items()
        if (sample := directory / filename).is_file()
    }


def compact(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")


def count(games):
    scores = co.Counter(g["outcome"] for g in games)
    return [scores[1], scores[.5], scores[0]]


def valid_url(url):
    return bool(re.fullmatch(r"https://www\.chess\.com/game/(?:live|daily)/\d+", url))


def parse_lines():
    lines = []
    for row in (COURSE / "repertoire.txt").read_text(encoding="utf-8").splitlines():
        group, title, moves, note, *flags = row.split("|")
        if flags not in ([], ["alternative"]):
            raise ValueError(f"Unknown repertoire flag for {title}")
        board = chess.Board()
        san, uci = [], []
        for token in moves.split():
            move = board.parse_san(token)
            san.append(board.san(move))
            uci.append(move.uci())
            board.push(move)
        line = dict(group=group, title=title, san=san, uci=uci, note=note, source="course")
        if flags:
            line["alternative"] = True
        lines.append(line)
    return lines


def build(verified=True):
    audit = json.loads((COURSE / "reply-audit.json").read_text(encoding="utf-8")) if verified else None
    raw = json.loads((ARCHIVE / "games.json").read_text(encoding="utf-8"))
    games = raw["games"]
    puzzles = json.loads((ARCHIVE / "puzzles.json").read_text(encoding="utf-8"))
    rare_replies = json.loads((COURSE / "rare-replies.json").read_text(encoding="utf-8"))
    screen = [json.loads(row) for row in (ARCHIVE / "screen.jsonl").read_text().splitlines()]
    line_counter = co.Counter()

    def dataset_tally(sample, limits):
        tallies = co.defaultdict(co.Counter)
        for g in sample:
            for guide, side, root, depth in limits:
                root = root.split()
                if g["white"] == side and g["san"][:len(root)] == root and len(g["san"]) > len(root):
                    tallies[guide][" ".join(g["san"][:depth])] += 1
        return {guid: dict(result) for guid, result in tallies.items()}

    limits = [
        ("whiteFirst", True, "e4", 2), ("blackFirst", False, "", 1),
        ("viennaBlack", True, "e4 e5 Nc3", 4), ("gambit", True, "e4 e5 Nc3 Nf6 f4", 6),
        ("frenchWhite", False, "e4 e6", 3), ("scandi", True, "e4 d5 exd5", 4),
    ]
    for game in games:
        for i, uci in enumerate(game["uci"][:26]):
            line_counter[(game["white"], tuple(game["uci"][:i+1]))] += 1
    core = parse_lines()
    titles = (COURSE / "course-titles-en.txt").read_text(encoding="utf-8").splitlines()
    assert len(titles) == len(core), (len(titles), len(core))
    for line, title in zip(core, titles, strict=True):
        line["title"] = title
    for line in rare_replies:
        line["title"] = "Reply to " + line["title"].split()[-1]
    nodes = co.defaultdict(dict)
    positions = {position: i for i, position in enumerate(json.loads((COURSE / "position-ids.json").read_text(encoding="utf-8")))}
    legal = {}
    initial = chess.Board()

    def register(board, need_legal=False):
        key = board.epd()
        if key not in positions:
            positions[key] = len(positions)
        i = positions[key]
        if need_legal and i not in legal:
            legal[i] = {m.uci(): board.san(m) for m in board.legal_moves}
        return i

    root = register(initial)
    selected = co.defaultdict(list)
    seen = co.Counter()
    labels = {"opening": "Opening", "middle": "Middlegame", "end": "Endgame"}
    error_notes = dict(row.split("|", 1) for row in (ARCHIVE / "error_notes.txt").read_text(encoding="utf-8").splitlines())
    ranked = lambda entries: sorted(entries, key=lambda item: item["weight"], reverse=True)
    supplemental = json.loads((ARCHIVE / "other-control-exercises.json").read_text(encoding="utf-8"))
    candidates = [(case, False) for case in ranked(puzzles)] + [(case, True) for case in ranked(supplemental)]
    extra_families = set()
    for case, extra in candidates:
        game = games[case["row"]]
        family = bucket(game, case["phase"])
        if (family in extra_families if extra else seen[family] >= 3) or not valid_url(game["url"]):
            continue
        board = chess.Board()
        plies = [root]
        for uci in game["uci"][:case["ply"]]:
            board.push_uci(uci)
            plies.append(register(board))
        pid = register(board, True)
        if any(pid == e["p"][-1] for candidates in selected.values() for e in candidates):
            continue
        alternatives = {}
        for item in case["answers"]:
            board.push_uci(item["uci"])
            alternatives[item["uci"]] = {**item, "to": register(board)}
            board.pop()
        i = case["ply"]
        record = {"p": plies, "s": game["san"][:i], "u": game["uci"][:i], "date": game["date"],
                  "actual": game["san"][i], "best": case["best"], "after": case["after"], "reply": case["reply"],
                  "answers": alternatives, "white": game["white"], "url": game["url"],
                  "phase": labels[case["phase"]], "family": family, "time": game["time"], "clock": game["clock"][i-2] if i >= 2 else None,
                  "index": case["row"], "note": error_notes.get(game["url"].split("/")[-1], "")}
        selected[family].append(record)
        seen[family] += 1
        if extra:
            extra_families.add(family)

    start = dict(vienna=3, scandi=2, french=2, white=1, dutch=2, black=0, gambits=2, defenses=1)
    routes = co.defaultdict(list)
    route_keys = set()
    all_lines = [*core, *rare_replies]
    if verified:
        all_lines = [checked for line in all_lines for checked in checked_lines(line, start[line["group"]], audit)]
        all_lines.sort(key=lambda line: line["source"]!="course")
    for line in all_lines:
        group = line["group"]
        color = color_for(group)
        start_at = line.get("drillAt", start[group])
        route_key = group, tuple(line["uci"]), start_at
        if route_key in route_keys:
            continue
        route_keys.add(route_key)
        board = chess.Board()
        frames = []
        is_course = line["source"] == "course"
        for i, uci in enumerate(line["uci"]):
            own_move = board.turn == color and i >= start_at
            pos = register(board, own_move)
            frames.append(pos)
            if own_move:
                moves = nodes[group].setdefault(pos, {})
                if is_course or uci not in moves:
                    moves[uci] = [line["san"][i], is_course]
                if verified:
                    best = audited_reply(audit, board, uci)["best"]
                    if best not in moves:
                        san = board.san(chess.Move.from_uci(best))
                        board.push_uci(best)
                        moves[best] = [san, False, register(board)]
                        board.pop()
            board.push_uci(uci)
        frames.append(register(board))
        actual = line_counter[(color, tuple(line["uci"]))]
        counts = [min(150, line_counter[(color, tuple(line["uci"][:i+1]))])
                  for i in range(start[group], len(line["uci"])) if i % 2 != (0 if color else 1)]
        weight = 1 + (min(counts, default=0) ** .65) * 2
        key_plies = {"vienna": 6, "french": 5, "white": 2, "black": 1, "dutch": 3, "scandi": 4, "gambits":4, "defenses":3}
        early = min(len(line["uci"]), key_plies[group])
        weight += line_counter[(color, tuple(line["uci"][:early]))] ** .5
        route = {"title": line["title"], "s": line["san"], "u": line["uci"], "p": frames,
                 "note": line["note"], "source": line["source"], "actual": actual, "weight": round(weight, 2)}
        if line.get("alternative"):
            route["alternative"] = True
        if "drillAt" in line:
            ply = line["drillAt"]
            assert start[group] <= ply < len(line["uci"]) and (ply % 2 == 0) == color
            route["drillAt"] = ply
        routes[group].append(route)

    theory = []
    variants = json.loads((COURSE / "openings.json").read_text(encoding="utf-8"))
    for eco, name, moves, _ in variants:
        group = None
        if name.startswith(("Vienna Game", "Vienna Gambit,")):
            group = "vienna"
        elif name.startswith("French Defense"):
            group = "french"
        elif name.startswith("Dutch Defense"):
            group = "dutch"
        elif name.startswith("Scandinavian Defense"):
            group = "scandi"
        elif name.startswith(("King's Gambit", "Italian Game: Evans Gambit", "Danish Gambit",
                              "Scotch Game", "Scotch Gambit", "Sicilian Defense: Smith-Morra Gambit")):
            group = "gambits"
        elif name.startswith(("Caro-Kann Defense", "Slav Defense", "King's Indian Defense",
                              "Queen's Gambit Declined", "Sicilian Defense: Dragon Variation")):
            group = "defenses"
        if not group:
            continue
        board = chess.Board()
        frames = [root]
        ucis = []
        study_moves = list(moves)
        reference_only = False
        for i, move in enumerate(study_moves):
            uci = board.parse_san(move).uci()
            if board.turn == color_for(group) and i >= start[group]:
                register(board, True)
                if verified and uci not in audited_reply(audit, board, uci)["accepted"]:
                    reference_only = True
            ucis.append(uci)
            board.push_uci(uci)
            frames.append(register(board))
        actual = line_counter[(color_for(group), tuple(ucis))]
        has_practice = any(i >= start[group] and (i % 2 == 0) == color_for(group) for i in range(len(ucis)))
        extension = False
        if not has_practice and board.turn == color_for(group) and len(ucis) >= start[group]:
            choices = nodes[group].get(frames[-1], {})
            if choices:
                uci, reply = max(choices.items(), key=lambda entry: entry[1][1])
                register(board, True)
                board.push_uci(uci)
                frames.append(register(board))
                study_moves.append(reply[0])
                ucis.append(uci)
                extension = True
        theory.append({"group": group, "title": name, "eco": eco, "s": study_moves, "u": ucis, "p": frames,
                       "actual": actual, "extended": extension, "referenceOnly": reference_only})

    targets = [
        ("White · 1.e4", True, "e4"), ("Vienna Game", True, "e4 e5 Nc3"),
        ("Vienna Gambit · 3.f4 after …Nf6", True, "e4 e5 Nc3 Nf6 f4"),
        ("Vienna Gambit · 3…exf4", True, "e4 e5 Nc3 Nf6 f4 exf4"),
        ("Vienna Gambit · 3…d5", True, "e4 e5 Nc3 Nf6 f4 d5"),
        ("Scandinavian Defense as White", True, "e4 d5"), ("Caro–Kann Defense as White", True, "e4 c6"),
        ("French Defense as White", True, "e4 e6"), ("Sicilian Defense as White", True, "e4 c5"),
        ("Black · 1…e6 against 1.e4", False, "e4 e6"),
        ("French Defense · 2.d4 d5 3.e5", False, "e4 e6 d4 d5 e5"),
        ("French Defense · 2.Nf3 d5 3.exd5", False, "e4 e6 Nf3 d5 exd5"),
        ("French Defense · 2.d4 d5 3.Nc3", False, "e4 e6 d4 d5 Nc3"),
        ("Against 1.d4 as Black", False, "d4"), ("1…Nf6 against 1.d4", False, "d4 Nf6"),
        ("1…f5 against 1.d4", False, "d4 f5"), ("Against 1.Nf3 as Black", False, "Nf3"),
        ("Against 1.c4 as Black", False, "c4"), ("Against 1.b4 as Black", False, "b4"),
    ]
    filters = [{"name": title, "white": color, "prefix": seq, "result": count([g for g in games if g["white"]==color and prefix(g, seq)])}
               for title, color, seq in targets]
    phase = co.Counter()
    opening_decisive = co.Counter()
    for i, n, first, _ in screen:
        phase.update(n)
        if first and games[i]["outcome"] == 0:
            opening_decisive[first[1]] += 1
    stats = {"count": len(games), "date": [games[0]["date"], games[-1]["date"]],
             "results": count(games), "filters": filters, "phaseMoves": dict(phase),
             "firstDrop": dict(opening_decisive), "evalGames": sum(bool(n) for _, n, _, _ in screen),
             "white": count([g for g in games if g["white"]]), "black": count([g for g in games if not g["white"]]),
             "timeout": sum(g["outcome"]==0 and g["end"]=="timeout" for g in games),
             "starts": dataset_tally(games, limits)}
    game_log = [{"date":g["date"], "white":g["white"], "time":g["time"], "score":g["outcome"], "rating":g["rating"],
                 "eco":g["eco"].replace("-", " "), "s":g["san"][:22], "url":g["url"] if valid_url(g["url"]) else ""}
                for g in reversed(games)]
    return dict(p=list(positions), legal=legal, choices=nodes, lines=routes, theory=theory, errors=dict(selected),
                stats=stats, games=game_log, archives=raw["months"], excluded=raw["skipped"], starts=start)


def main():
    data = build()
    pieces = {}
    for symbol in "KQRBNPkqrbnp":
        color = "w" if symbol.isupper() else "b"
        image = (ROOT / "assets" / "pieces" / f"{color}{symbol.lower()}.png").read_bytes()
        pieces[symbol] = "data:image/png;base64," + base64.b64encode(image).decode("ascii")
    html = (SOURCE / "index.html").read_text(encoding="utf-8")
    styles = ["style.css", "training-navigation.css"]
    css = "\n".join((SOURCE / style).read_text(encoding="utf-8") for style in styles)
    scripts = [
        "app.js", "storage/local.js", "board/arrows.js", "engine.js", "practice/play.js",
        "practice/exam.js", "practice/review.js", "analysis/report.js", "analysis/repertoire.js",
        "analysis/import.js", "storage/backup.js", "storage/companion.js", "board/input.js",
        "audio.js", "training-navigation.js", "init.js",
    ]
    js = "\n".join((SOURCE / script).read_text(encoding="utf-8") for script in scripts)
    runtime = ROOT / "node_modules"
    chess_runtime = (runtime / "chess.js" / "dist" / "cjs" / "chess.js").read_text(encoding="utf-8")
    wrapped = "(function(){const exports={};\n" + chess_runtime + "\nwindow.Chess=exports.Chess;})();"
    sf = runtime / "stockfish"
    wasm = base64.b64encode((sf / "bin" / "stockfish-19-lite-single.wasm").read_bytes()).decode("ascii")
    engine = {"js": (sf / "bin" / "stockfish-19-lite-single.js").read_text(encoding="utf-8"), "wasm": wasm}
    html = (html.replace("/* CSS */", css).replace("/* APP */", js)
            .replace("/* CHESS */", wrapped.replace("</script", "<\\/script"))
            .replace("DATA_JSON", compact(data)).replace("PIECES_JSON", compact(pieces))
            .replace("ENGINE_JSON", compact(engine))
            .replace("SOUNDS_JSON", compact(bundled_sounds()))
            .replace("ENGINE_LICENSE", markup.escape((sf / "Copying.txt").read_text(encoding="utf-8").lstrip("\ufeff")))
            .replace("CHESS_LICENSE", markup.escape((runtime / "chess.js" / "LICENSE").read_text(encoding="utf-8"))))
    RELEASE.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    files = ("Start vamachess.cmd", "trainer_server.py", "native_engine.py", "START HERE.txt")
    for name in files:
        shutil.copyfile(ROOT / name, RELEASE / name)
    package = DIST / "vamachess.zip"
    with zipfile.ZipFile(package, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for name in (OUT.name, *files):
            archive.write(RELEASE / name, f"vamachess/{name}")
    print(OUT, OUT.stat().st_size)
    print(package, package.stat().st_size)
    print("counts", {g: co.Counter(r["source"] for r in lines) for g,lines in data["lines"].items()})
    print("theory", co.Counter(t["group"] for t in data["theory"]))
    print("errors", {g:len(v) for g,v in data["errors"].items()})
    print("stats", data["stats"]["results"], data["stats"]["evalGames"], data["stats"]["firstDrop"])


if __name__ == "__main__":
    main()
