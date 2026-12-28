---
name: herdr-showcase
description: Build an annotated showcase image (real captures, violet callouts, dark background) of one Herdr mod with all its features and states, or of the whole Herdr setup. Use when asked for an image, visual, overview, screenshot board or "comme l'image du setup" for a Herdr mod or setup.
---

# Herdr showcase image

Output: one PNG in the style of `~/Downloads/herdr-setup.png`: real captures on `#141824`, titles in violet
`#a9a3ff` monospace, grey descriptions, a line from each label to a ringed point on the capture.
Copy from an earlier showcase in `~/.config/herdr-app/showcase/` (spec.json + crops), if there is one.

Scripts (in this skill's `scripts/`):
- `scene.sh <mod> <out.png> [w h json]`: shoot the window; with w/h/json, open the mod as a centered overlay
  of that size with `mods/<mod>/demo.json` = json, then restore its `mod.json`.
- `crop.sh in.png out.png x y w h`: crop (window pixels).
- `render.sh spec.json out.png`: spec -> HTML (`compose.py`, format documented at its top) -> PNG (headless Chrome).

## Steps

1. **Scope.** One mod (`~/.config/herdr-app/mods/<mod>`) or the full setup. Never edit a shipped mod
   (listed in `installed.json`: Herdr restores it); a mod in `upstream.json` is a patched copy: keep demo edits out
   of commits. Commit the herdr-app repo before touching anything (its CLAUDE.md asks for it).
2. **Inventory.** Read the mod's code and list every feature and every visual state (each color, banner, empty,
   error, locked, open dropdown, hover card, dialog, notification). That list is the image's checklist.
3. **Real data first.** `scene.sh <mod> shots/full.png` shows the live window. Use it for the full setup and for
   states the real data already shows.
4. **Demo scenes for the other states.** Add a temporary demo path, every line marked `// DEMO`:
   - `demo.js` next to `main.js`: fixture data shaped like the mod's real data, plus a `DEMO` object of overrides
     (fixed "today", config, selected item…).
   - In `init`: `if (props()?.overlay && !props()?.popup) return this.initDemo(cx);` — `initDemo` reads
     `demo.json` (`readTextFile(`${appHome()}/mods/<mod>/demo.json`)`), installs the fixture, then calls the same
     init/render paths the real views use, and sets UI flags (open dropdown, hover card shown, spinner…).
   - In `render`: route to the demo scene; render an empty `div()` until `demo.json` is read.
   - Data accessors read `DEMO` first; `loadConfig()` returns early while a demo runs, or the real config
     overrides the demo's.
   - Never `setShared` from the demo path: other views of the mod read it.
   - Then one `scene.sh` per state, e.g. `scene.sh agenda shots/editor.png 680 600 '{"kind":"editor","day":"2026-12-16"}'`.
5. **Crop and check every capture.** The overlay's top-left is `((winW - w) / 2, (winH - h) / 2)`; the window
   size is `bounds` in `window.json` (shots are 1:1 with it). Crop 2 px wider than the dialog. Popups and hover
   cards paint outside the dialog: crop them on their own. Look at each crop before using it.
6. **Remove the demo.** Restore the edited files from a copy taken before step 4 (or revert the `// DEMO` lines
   when the file got real fixes meanwhile), delete `demo.js` and `demo.json`, then `grep -rn DEMO` is empty,
   `herdr-app check mods/<mod>` passes and `git diff` shows only intended changes.
7. **Lay out the spec** (`showcase/<name>/spec.json`, crops in `showcase/<name>/crops/`). Proven layout:
   - Title + one-line subtitle at the top; small grey section headings (`heads`).
   - The main capture scaled 1.5–1.6x, labels on both sides (`notes`, `align: "right"` on the left side),
     one label per feature, ~120 px apart, never over a capture.
   - Variants of one element (banners, chips) in a grid with `captions` under each.
   - Dialogs at 1x, each with a `stack` of 2–4 labels on its right (auto-spaced, no overlap).
   - Titles are 25 px monospace, ~15 px per character: size `w` so they don't wrap or touch.
8. **Render and iterate**: `render.sh showcase/<name>/spec.json ~/Downloads/<name>.png`, look at the PNG, fix
   overlaps, empty bands or cut edges in the spec, render again. Deliver to `~/Downloads/<name>.png`.

## Full setup

`scene.sh any shots/full.png` (no size): the whole window. Put it at 1x in the middle of a canvas ~400 px wider
and taller on each side, and place one note per block around it (sidebar panels, panes, tab bar, status bar…),
titles describing what each block does, like `herdr-setup.png`.

## Gotchas

- `cp` is aliased to `cp -i`: use `/bin/cp -f`. No PIL here: crop with `sips` (crop.sh), compose with Chrome.
- A mod's views can share module state: demo overrides on module objects may leak into the real panel until its
  next reload; keep demo sessions short and check the real panel afterwards.
- State such as `TextareaState`/`InputState` can't be created in `render()`: build demo rows in `initDemo`.
- Mixins assigned onto a View class (`Object.assign(Cls.prototype, A, B)`) overwrite same-named methods silently.
