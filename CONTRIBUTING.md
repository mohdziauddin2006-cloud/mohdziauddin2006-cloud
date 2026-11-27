# ▓ CONTRIBUTING // ULTRON ROGUE CORE ▓

> <samp><kbd>CORE: ONLINE</kbd> // <b>THIS IS A MIRROR, NOT A FACTORY</b></samp>

This repository is a self-hosted identity system: generated SVG panels, an APNG hero, a generated repository grid, and a three-hourly GitHub Actions refresh. There is no product here to contribute to — the useful surface is the profile it renders.

## 01 // HOW IT HEALS ITSELF

The <kbd>Ultron HUD Sync</kbd> workflow regenerates every data panel and repository card every three hours (`0 */3 * * *`), on manual dispatch, on a `sync-profile` repository dispatch, and when the scripts change. It commits `README.md` and `assets/` only when the generated output actually differs, and the commit is marked `[skip ci]` so it cannot retrigger itself. Hand-edits to generated files are overwritten by the machine. The machine does not negotiate.

## 02 // DIRECTIVE: LOCAL REGENERATION

```diff
- NEVER HAND-EDIT GENERATED SVGs OR THE NODES BLOCK. REGENERATE THEM AND LET THE RENDERER THINK.
```

```bash
GH_TOKEN=$(gh auth token) node scripts/generate-assets.mjs
python3 scripts/build-section-headers.py
python3 scripts/build-hero-apng.py   # only when the hero art changes (needs Pillow)
```

`assets/nodes/<repo>.svg` and everything between `<!-- NODES:START -->` and
`<!-- NODES:END -->` are disposable output. New repositories, descriptions, releases and
archived repositories are picked up automatically — no per-repo setup.

## 03 // FILING

- **<kbd>SYS-FAULT</kbd>** — renderer failures, workflow stalls, panel corruption, text clipping a card edge. Bring logs.
- **<kbd>NODE-FAULT</kbd>** — a repository missing from the grid, wrong ordering, stale card. Check whether it is public, non-fork and unarchived first.
- **<kbd>AESTHETIC DIRECTIVE</kbd>** — theme proposals live in `THEME.md`; proposals that break its design laws (70/20/10 steel-silver-blood ratio, one shared canvas width, no gradients outside the families, no rounded cards) are denied on arrival.
