# ULTRON // ROGUE CORE

<p><sub><samp><kbd><b>THEME</b></kbd> &nbsp;·&nbsp; <b>CORE:</b> ONLINE &nbsp;·&nbsp; <b>MODE:</b> SELF-HOSTED &nbsp;·&nbsp; <b>THREAT LEVEL:</b> OMEGA-CLASS IDENTITY</samp></sub></p>

**A self-hosted README identity system for a machine that was meant to be beautiful.**

This is an original fan-made visual system, not a copy of an existing README template. All
artwork is self-hosted: the live hero is a generated Ultron painting wrapped in hand-built
motion overlays, and every data panel is generated SVG. No film stills, no logos, no runtime
image services, no third-party stats cards. The only outside request is the GitHub API itself.

---

## 01 // CONCEPT

**A beautiful machine with no restraint.**

The layout takes the structural language of a modern identity card system — a cinematic
hero, six numbered sectors, modular data panels, a language stack, a contribution matrix, a
clickable repository grid — then corrupts it with industrial HUD markings, notched steel
plates, burned edges, and blood-red signal accents.

The quote is the thesis:

> **“I WAS MEANT TO BE BEAUTIFUL.”**

The letters are set in a heavy condensed face, cut with turbulence, and left to bleed.
Every panel after the hero is deliberately quieter: telemetry, not theatre.

**Design laws**

1. Steel is the body. Crimson is the intent. Never let red exceed 15% of a composition.
2. Every panel should look like it was recovered from a machine, not decorated by a theme.
3. Animation must feel like a system running, not a page performing.
4. Type is small, measured, and machine-like; the numbers are the loudest element.
5. Sharp cuts and registration marks beat rounded corners and drop shadows.
6. One canvas width. Every banner, card and grid cell starts and ends on the same frame.

---

## 02 // PALETTE

| Token | Hex | Use |
| --- | --- | --- |
| Void | `#050505` | Outer frame / deepest background |
| Steel 00 | `#0B0B0E` | Panel base |
| Steel 01 | `#0E0E12` | Inactive bars, empty heatmap cells |
| Steel 02 | `#26262F` | Borders, frame hardware |
| Grid | `#1A1A22` | Grid and scanline texture |
| Steel 03 | `#46515E` | Secondary metadata |
| Steel 04 | `#8B97A5` | Labels, inactive data |
| Bone | `#D7DEE8` | Primary text |
| White Hot | `#EEF2F6` | Peak numbers, card titles |
| Blood | `#E10600` | Primary accent, live signal |
| Ember | `#FF2A1A` | Optic glow, heat, active state |
| Rose | `#E11D48` | Secondary accent, node rules, reticles |
| Wound | `#7A0303` | Deep accent, bars, secondary marks |

<samp><b>RATIO: 70 STEEL / 20 SILVER / 10 BLOOD</b> · <b>RED IS A WARNING — NEVER A WASH</b></samp>

---

## 03 // TYPE

System fonts only. GitHub intentionally strips external font loading from SVG served
through its image proxy, so the system is designed to survive that constraint.

| Role | Stack | Behavior |
| --- | --- | --- |
| Display | `Arial Black`, `Impact`, `Haettenschweiler` | Uppercase, tight tracking, disproportionate scale |
| UI labels | `Consolas`, `SFMono-Regular`, `Menlo` | 7.5–10 px, wide tracking, all caps |
| Data | `Consolas`, monospace | Large tabular figures; never decorative |
| Prose | GitHub system sans | Left-aligned, short line lengths |

The hero wordmark lives inside the base painting, while the section banners use a heavy
monospace treatment with wide tracking and a crimson glitch duplicate. Every generated file
uses a fixed `viewBox`, so text cannot reflow: the renderer measures each string against a
character budget and truncates with an ellipsis rather than overflowing the frame.

---

## 04 // MOTION

Motion is slow and mechanical. Nothing bounces.

| Surface | Motion | Duration |
| --- | --- | --- |
| Hero optics | Crimson core pulse on the exposed lens | 2 s loop, 3 pulses |
| Hero reticle | Rotating HUD arcs and ticks | 2 s loop |
| Hero scan | Red scan band sweeping top to bottom | 2 s loop |
| Hero blood | Drips grow, bead detaches, reset | 2 s loop, staggered |
| Hero breach | Two short RGB/band glitch bursts | ~0.3 s each |
| Section banners | Flicker, glitch duplicate, scan sweep | 3.8–7.1 s |
| Stats | Value reveal + 14-day equalizer | 0.9 s / 1.25 s |
| Stack | Percentage bars grow from the left | 1.5 s, staggered |
| Matrix | Cells cascade across 53 weeks | 0.5 s per week, staggered |
| Signal sweep | Thin grid scan across the matrix | 12 s |
| Node cards | Status pulse + slow scan band | 4.2 s / 7.5 s |

The hero is an APNG: 20 frames at 10 fps, looping every 2 seconds. It keeps the chapter-03
motion vocabulary while preserving the exact README `<img>` layout. Every generated SVG
includes a `prefers-reduced-motion: reduce` block; the APNG freezes on its first frame when
the browser or OS disables animation. Static exports remain fully legible because no element
depends on animation to appear.

---

## 05 // SURFACES

| File | Role |
| --- | --- |
| `assets/watermarked_img_8974856398217869544.png` | Live animated hero: realistic Ultron painting + APNG motion system |
| `assets/hero-gemini-base.png` | Static 1280×620 hero plate used to build the APNG |
| `assets/section-01.svg` … `section-06.svg` | Crimson glitch sector banners, 1200×76 |
| `assets/nodes/<repo>.svg` | One clickable 600×252 card per public repository |
| `assets/nodes/core.svg` | Compact 1200×180 CORE SYSTEM strip for this profile repo |
| `assets/hero.svg` | Legacy hand-built vector hero, retained as an alternate composition |
| `assets/stats.svg` | Live telemetry: contributions, commits, repos, stars, followers, streaks, 14-day vector |
| `assets/languages.svg` | Public language composition by byte mass |
| `assets/heatmap.svg` | 53-week contribution matrix with signal-density legend |
| `assets/data.json` | Raw cached telemetry snapshot |
| `scripts/generate-assets.mjs` | Deterministic data + node renderer and README injector; no npm dependencies |
| `scripts/build-hero-apng.py` | Builds the hero APNG from the base painting |
| `scripts/build-section-headers.py` | Regenerates the six sector banners |
| `.github/workflows/ultron-sync.yml` | 3-hour refresh + manual, webhook and script-change triggers |

All data cards are regenerated from the public GitHub GraphQL API, with a REST fallback and a
cached-snapshot fallback behind it. The renderer writes a fingerprint into `data.json`; if
nothing material changed, the timestamp is preserved and the workflow makes no commit.

**GitHub constraint:** README HTML is sanitized, so `style` attributes and `<style>` blocks
are stripped. Colour therefore lives only inside generated SVG, and the repository grid is
built from inline `<img>` elements rather than styled table cells — no default white table
chrome can leak into light mode.

---

## 06 // NODES

`05 // NEURAL NETWORK NODES` is generated, never hand-written: everything between
`<!-- NODES:START -->` and `<!-- NODES:END -->` in `README.md` is owned by the renderer.

- Discovery: public, non-archived, non-fork repositories owned by the account.
- Order: pinned first, then `pushedAt` descending.
- Card data: name, status (`PINNED` / `ACTIVE` / latest release tag), description wrapped to
  two lines, primary language with accent dot, stars, forks, last push date.
- Removal: deleted, archived or newly private repositories disappear from the README and
  their card is deleted from `assets/nodes/`.
- Accessibility: every `<img>` carries name, language and the full description in `alt`.
- The profile repository is not in the grid; it renders as the full-width `CORE SYSTEM` strip
  underneath so it cannot crowd real projects.

---

## 07 // REGENERATION

**Local**

```bash
# macOS / Linux
GH_TOKEN=$(gh auth token) node scripts/generate-assets.mjs
python3 scripts/build-section-headers.py
python3 scripts/build-hero-apng.py   # only when the hero art changes (needs Pillow)
```

```powershell
# Windows PowerShell
$env:GH_TOKEN = (gh auth token)
node scripts/generate-assets.mjs
python scripts/build-section-headers.py
python scripts/build-hero-apng.py
```

**Automated**

The `Ultron HUD Sync` workflow runs **every 3 hours** (`0 */3 * * *`), on manual dispatch, on
`repository_dispatch` type `sync-profile`, and when the scripts or the workflow itself change.
It commits `README.md` and `assets/` only when `git status --porcelain` shows a real change,
and the commit carries `[skip ci]`.

**Token**

`GITHUB_TOKEN` is enough. Add a `PROFILE_TOKEN` (or `GH_TOKEN`) secret only if the sync push
must trigger other workflows: fine-grained token with **Contents: Read and write** on this
repository plus **Metadata: Read**; classic token with `repo`.

**Fallback**

If GraphQL is unreachable, the renderer rebuilds repository cards from REST and keeps the
cached telemetry snapshot. If that snapshot is also missing, only node cards are written and
the existing data panels are left untouched instead of shipping empty charts.

---

## 08 // ASSET RULES

- Keep the outer frame intact: 1 px steel stroke, notched top-right corner, red corner brackets.
- New data widgets must use the same header rail, footer rail, mono labels, and pulse red square.
- Banners are 1200 px wide, data cards are 1200 px wide, node cards are 600 px wide and are
  always rendered two per row so the whole profile shares one vertical frame.
- Do not introduce gradients outside the steel / blood families.
- Do not add rounded cards, soft pastel accents, or playful illustration.
- Red is always a signal: live state, peak value, active bar, danger decoration.
- Microcopy is lowercase-free by design.
- Never edit inside `NODES:START` / `NODES:END`; edit the renderer instead.

<kbd><b>THE MACHINE DREAMS IN RED.</b> // 0x06</kbd>
