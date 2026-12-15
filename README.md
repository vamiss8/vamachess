# vamachess

vamachess is a personal chess training workspace built around **vamiss8**'s completed Chess.com games. It brings opening drills, a searchable theory library, engine practice, and a review queue into one local application. Controls and opening names are in English. Course notes and position explanations are in Russian.

The bundled archive contains **962 standard games** across all time controls, with **957 games screened by Stockfish**. The initial result was 437 wins, 45 draws, and 480 losses. The course contains **155 authored lines**, **408 rare replies analyzed by Stockfish**, **1,250 named variations**, and **36 positions** selected from the archive. Newly synced games extend the Analysis report and can generate additional review positions.

## Quick start

If you have the Windows ZIP, extract the `vamachess` folder into a writable location. Open **Start vamachess.cmd** and leave its window running while you train. The launcher requires Python 3.9 or newer and opens the app at `http://127.0.0.1:43817`.

To use the app offline, open **vamachess.html** directly in a modern browser. The board, course, opening library, and Stockfish are embedded in the HTML. Chess.com sync and the launcher's automatic JSON save are available when you use the launcher.

## The workspace

| Section | What you can do |
| --- | --- |
| **Training** | Drill common replies, include rare branches, and revisit positions scheduled for review. |
| **Theory** | Search by variation name, move, or ECO code. Step through a line and replay it from your side. |
| **Practice** | Continue from an opening or a game position against Stockfish. Take a mixed move-and-plan exam. |
| **Repertoire** | Inspect opening coverage and opponent replies, see how often a branch appeared, and jump into a drill. |
| **Analysis** | Inspect results across time controls, browse games, and analyze completed games from Chess.com or PGN. |
| **Progress** | Review mastery and exam results, open due positions, and manage JSON save files. |

### Opening repertoire

| Side | Module | Focus |
| --- | --- | --- |
| White | Vienna Game | Vienna Gambit after `1.e4 e5 2.Nc3 Nf6 3.f4`, accepted and declined branches, and other Black replies. |
| White | Scandinavian Defense | Recapture and development after `1.e4 d5 2.exd5`, including `2...Qxd5` and `2...Nf6`. |
| White | Other replies to `1.e4` | Caro–Kann, French, Sicilian, Alekhine, and other defenses. |
| White | Gambits and the Scotch Game | King's, Evans, Danish, and Smith–Morra gambits, plus the Scotch Game. |
| Black | French Defense | Advance, Exchange, Classical, Tarrasch, and alternatives to `2.d4`. |
| Black | Dutch Defense | Classical setups with coverage of early gambits, `Bg5`, and London-style setups. |
| Black | English, Réti, and flank openings | Responses to `1.c4`, `1.Nf3`, `1.b4`, and other starts. |
| Black | Additional defenses | Caro–Kann, Sicilian Dragon, Queen's Gambit Declined, Slav, and King's Indian. |

### Drills, automatic advancement, and review

- **Main lines** samples the authored repertoire. **Include rare replies** also includes computer-checked branches. **Due for review** serves scheduled positions. Board feedback gives move prompts, hints, and an explanation at the end of the line.
- Use **Next line** to skip or start another exercise. In game-position drills the button reads **Next position**. On a phone, both controls sit directly below the board.
- **Auto-next** advances after three seconds on completed opening lines and seven seconds on game positions. You can turn it off to read the explanation or play from the final position. It pauses outside Training and while the page is hidden. The setting is remembered in the current browser.
- A clean result increases the interval before the next review. Hints, reveals, and mistakes make the position available for further review. A freshly synced game puzzle appears in the review queue before your first attempt.
- Move pieces by tapping the origin and destination or by dragging. Queue one premove during the opponent's turn and cancel it with **Esc**. Right-drag between squares to draw an arrow. A two-by-one arrow bends at a right angle. Left-click the board to clear annotations.
- **Sound** includes short marble-style move and capture sounds, with distinct feedback for checks, errors, and completion. Use the volume slider, mute setting, and **Test sound** to adjust it.

### Practice and exams

**Play from here** starts a continuation from the chosen opening or position. Set the number of moves and choose **Coach mode** or **Free play**. Coach mode rolls back a serious error so you can try again, inspect an engine continuation, or play the suggested move.

During engine practice and game review, the eval bar shows the position from White's perspective. Move grades appear on the board and in move history. The grades use vamachess's own rules and Stockfish scores.

**Mixed exam** serves ten positions with a move task and a question about the plan. Choose Vienna and French or the full repertoire. Completed exams and retake schedules appear in **Progress**.

## Importing games and making puzzles

**Analysis → Chess.com Sync** checks the public archive for the `vamiss8` account while the launcher is open. It checks at startup when a sync is due, then roughly every 15 minutes. **Sync now** lets you request a check. Chess.com can take time to publish a completed game.

1. The app reads completed standard games and skips games already present in the bundled archive or previously imported.
2. Stockfish screens the player's moves from move three onward. It checks promising candidates again with a larger search budget and saves at most one confirmed error per synced game.
3. For each confirmed error, the position before the played move becomes a one-move exercise. Open **Training → Positions from your games → New games** and set **Mode** to **Due for review**.
4. Use **Practice this position** in **Analysis** to play multiple moves from the same position against the engine.

When you paste PGN or import a PGN file manually, run the analysis and use **Add to review** on a selected position. The local browser runs the engine.

## Saves and phones

| Mode | Saves |
| --- | --- |
| Windows launcher | Browser storage plus automatic writes to `trainer-progress.json` beside the launcher. |
| Standalone HTML | Browser storage. **Progress** can download and restore a JSON backup. Supported browsers also offer a connected auto-save file. |

A restore merges due dates, attempts, exams, and imported games with the current progress. Use **Progress → Download backup** before moving to a new device. Transfer the HTML and backup JSON to the other device, then open **Progress → Restore from file**. Export again if you want to bring the new results back.

The layout supports phones. A static copy served over HTTPS can run the embedded trainer, with a separate browser save and JSON transfer. The Windows launcher listens only on the current computer, so two devices do not share live progress in this version.

## Build from source

Requirements for building are Python 3.10 or newer and Node.js 20 or newer with npm. The Windows launcher itself uses Python's standard library. The dependency lockfile pins chess.js and Stockfish.js. The Python dependency is used to parse openings and assemble the training data.

```powershell
git clone https://github.com/vamiss8/vamachess.git
cd vamachess
npm ci
python -m pip install -r scripts/requirements.txt
python scripts/build.py
```

| Output | Use |
| --- | --- |
| `dist/vamachess/vamachess.html` | Single-file offline trainer. |
| `dist/vamachess/` | Unpacked Windows distribution, including the launcher. |
| `dist/vamachess.zip` | ZIP for installation or distribution. |

From the repository, open **Start vamachess.cmd** or run `python trainer_server.py`. The launcher finds the built page under `dist/vamachess` and saves next to the repository launcher. To open another local instance, use `python trainer_server.py --port 0 --no-browser` with a separate copy of the package.

### Source layout

| Path | Contents |
| --- | --- |
| `src/` | Page shell, Training and Theory, browser styling, engine worker, audio, mobile navigation. |
| `src/board/` | Pointer handling, arrows, dragging, and premoves. |
| `src/practice/` | Engine continuation, coach feedback, move grades, and exams. |
| `src/analysis/` | Archive report, repertoire map, PGN parsing, and review-card generation. |
| `src/storage/` | Browser storage, save schema and merging, and launcher integration. |
| `data/course/` | Authored lines, English titles, named lines, rare replies, and stable position identifiers. |
| `data/archive/` | Normalized snapshot of public games, engine screening, and preselected position data. |
| `assets/pieces/` | Grayscale piece source and PNGs plus the artwork license. |
| `scripts/` | Course validation, sample synthesis, and Windows packaging. |
| `tests/` | Browser regression checks. |

The build validates the move sequences with python-chess, keeps the archived position IDs stable, and embeds the course and browser engine in one page. If you expand the repertoire, keep the line and title files aligned and preserve the existing order in `position-ids.json` so old progress maps to the same positions. Generated builds, raw archives, local PGNs, and player save files are ignored by Git.

### Browser checks

Build first and make sure Google Chrome is installed. The sync check uses an isolated server and a synthetic archive response. It creates its own temporary save under `test-results/`.

```powershell
node tests/navigation.cjs
node tests/training.cjs
node tests/move-review.cjs
node tests/backup.cjs
node tests/sync.cjs
```

## Credits

- Public completed games come from the [Chess.com archive for vamiss8](https://api.chess.com/pub/player/vamiss8/games/archives). vamachess is independent of Chess.com.
- Opening names and ECO data come from [Lichess chess-openings](https://github.com/lichess-org/chess-openings), CC0 1.0.
- The browser engine is [Stockfish.js 19 Lite Single](https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2), GPLv3. Legal move handling uses [chess.js](https://github.com/jhlywa/chess.js), BSD-2-Clause. The generated trainer includes their license texts.
- The grayscale pieces adapt Colin M. L. Burnett's Cburnett set under BSD-3-Clause. See the [artwork license](assets/pieces/LICENSE.txt).
- The stone contact sounds are synthesized by [the marble sample generator](scripts/marble.py).
