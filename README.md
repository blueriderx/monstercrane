# Monster Crane (몬스터 뽑기)

**English** | [한국어](README.ko.md)

**Play now: [English](https://blueriderx.github.io/monstercrane/?lang=en) | [한국어](https://blueriderx.github.io/monstercrane/?lang=ko)**

![The 20 plush monsters of Monster Crane, from Toasthorn to Fizzlestar](doc/monsters.jpg)

A 3D claw machine game that runs in the browser. Grab one of 20 plush monsters with the claw and drop it into the chute. Wins are never decided by random numbers, only by contact and friction between the claw and the plush.

## How to play
- Move: the on-screen lever, the red lever on the machine, arrow keys or WASD
- Drop: the Drop button, the red button on the machine, or Space
- Shake: the Shake button or `X`, twice per turn (set in the admin page; 0 turns it off). Which way and how hard is random each time, and shaking starts the clock.
- Camera: drag to turn, pinch or scroll to zoom, `C` for the top view
- The claw drops by itself 30 seconds after your first move.

There are three machines (small, medium and king-size plush), each worth different points. The admin page sets which machine opens first and whether players can switch; right now it is fixed to the medium one. Scores and the collection book are stored only in your browser.

## Run it locally
No install or build step. Opening the file directly does not work, so serve the folder with any static server.

```sh
python3 -m http.server 5178
```

- http://localhost:5178/ the game
- http://localhost:5178/blender/ the version with machines and plush made in Blender (models that are not ready yet fall back to the ones built in code)
- http://localhost:5178/admin/ the admin page (also at the public address + `admin/`). Anyone can change monsters, machines, backdrops and game settings and add GLB models or backdrop pictures. Saving keeps the changes in that browser only (IndexedDB), and the game in that browser uses them right away. "처음으로" (reset; the admin page is in Korean only) goes back to the original settings; scores and the collection book stay. To publish changes for everyone, download the settings files from the Game tab and commit them. How to prepare your own model: [doc/GLB_만들기.md](doc/GLB_만들기.md) (in Korean).

## Tests
```sh
node test/sim.mjs            # success rate per machine, plus invariants
node test/sim.mjs species    # success rate per monster
node admin/test.mjs          # admin page: merging saved changes, broken saves, file checks
```

Notes on code structure and pitfalls are in [CLAUDE.md](CLAUDE.md) (Korean).

## Made with Claude Code
This game was built with [Claude Code](https://claude.com/claude-code), Anthropic's coding agent. A person set the direction in conversation, made the design decisions and reviewed the results; Claude Code did the hands-on work:

- **Code**: the claw physics, rendering, admin page and tests
- **Monsters and machines**: modeled in code, or with Python scripts that run Blender in the background ([tools/blender](tools/blender)). No image or 3D model generator was used.
- **Music**: synthesized in code. The sound effects are Kenney's.
- **Checking**: separate agents built and reviewed the game, playing it in a real browser and running hundreds of simulated grabs to tune the success rate

## Support
[Buy me a coffee](https://buymeacoffee.com/blueriderxm)

## Credits and licenses
| What | License |
|---|---|
| [Three.js](https://threejs.org) 0.188.0 | MIT, `lib/three/LICENSE` |
| [Rapier](https://rapier.rs) 0.21.0 | Apache 2.0, `lib/rapier/LICENSE` |
| [Jua](https://fonts.google.com/specimen/Jua) font | SIL OFL 1.1, `lib/font/OFL.txt` |
| [Kenney](https://www.kenney.nl) sound effects | CC0 1.0, `assets/sfx/CREDITS.md` |

The game code is under [0BSD](LICENSE): use, change, sell or redistribute it for any purpose, with no credit required. The libraries, font and sound effects above keep their own licenses.

The monsters, machines, backdrops and music were made for this game. The backdrops and music are under [CC0 1.0](LICENSE-ASSETS).

**Not free to reuse:** the monster characters (names, designs, descriptions) and the 3D models in `models/`. All rights reserved. The 0BSD license does not cover the characters even where their shapes are written in code or data (`js/dolls.js`, `tools/blender/`, `data/monsters.json`), so replace them with your own if you publish something based on this code.
