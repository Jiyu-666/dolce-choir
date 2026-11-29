# Red Choir

[中文](README.md) | **English**

> An open-source SATB choral rehearsal workbench and WeChat mini program for mixed jianpu + staff score preparation, isolated piano part tracks, and on-device voice-part practice. Scores and vocal audio stay strictly local; no recordings are uploaded.

![Red Choir SATB mixed jianpu + staff score preview: Farewell](docs/screenshot-choir.png)

<sub>Live-rendered by Red Choir from a single `ScoreDoc` (*Farewell / 送别*, public-domain words & tune, CC0 SATB arrangement): four SATB groups with synchronized jianpu, staff notation, and aligned lyrics.</sub>

## Built for Choir Rehearsal

**1. Score Preparation & Explicit SATB Mapping (Desktop / Web)**
- **Multi-format import & offline OMR**: Open MusicXML, 123 jianpu, ABC, JP-Word (`.jpwabc`), Fanqie / Shigeben text scores, Muse (`.jcx`), or run local offline recognition on staff PDFs/scans and jianpu images with side-by-side proofing.
- **Explicit voice binding**: Enumerates source `part / staff / voice` lanes and binds Soprano (S), Alto (A), Tenor (T), and Bass (B) explicitly. Conflicting tempos, unsupported repeat jumps, or ambiguous chord splits fail closed for maintainer resolution rather than silently guessing melodies.
- **Shared `PerformancePlan`**: Playback, solo audio export, and singing practice all consume one repeat-expanded timeline and piecewise `TempoClock`.

**2. Mixed Notation & Isolated Part Tracks**
- **Four-group SATB jianpu + staff layout**: Independently adjust staff height (mm), jianpu font size (pt), and layer/group gaps with measured ink clearances, exporting print-ready **PDF / PNG**.
- **Isolated piano MP3 + MIDI bundle**: Renders four single-role piano **MP3 + MIDI** tracks locally from bundled piano samples into a ZIP archive with full license attribution.
- **Projects & shareable practice packages**: Save editable `.dolcechoir` rehearsal projects or immutable `.dolcepractice` packages, with an optional Supabase backend for revocable anonymous practice links.

**3. Mobile Web & WeChat Mini Program Practice**
- **Focused part practice**: Choose a voice part for starting pitch → count-in transport, independent piano guide and metronome toggles, tempo scaling, and measure loops. Singing along without pitch scoring is always supported.
- **On-device pitch feedback (experimental)**: Microphone audio is analyzed locally with MPM pitch detection; coverage and pitch accuracy are reported separately, and no audio or results are uploaded.
- **WeChat mini program**: Lives in `miniprogram/` and shares the TypeScript score and performance core; see the [WeChat mini program guide](docs/wechat/README.md).

## Four-Part SATB Example (123 Format)

123 is a plain-text jianpu dialect of ABC notation supported natively by Red Choir. Paste this public-domain SATB excerpt of *Farewell (送别)* into the editor to preview jianpu, staff, or four-part mixed layout and hear all four voices:

```text
X:1
T:送别（四声部合唱节选）
T:Farewell (SATB Excerpt)
C:词：李叔同 · 曲：J. P. Ordway（公有领域）
C:四声部编配：Red Choir（CC0）
K:1=D
M:4/4
Q:1/4=76
%%score [1 2 3 4]
V:1 name="女高" subname="S" clef=treble
5 (3_ 5_) 1' - | 6 1' 5 - | 5 (1_ 2_) 3 (2_ 1_) | 2 - - - | $
w:长亭_外，古道边，芳草_碧连_天。
V:2 name="女低" subname="A" clef=treble
3 1 3 - | 4 4 3 - | 3 1 1 6, | 7, - - - | $
w:长亭外，古道边，芳草碧连天。
V:3 name="男高" subname="T" clef=treble-8
1' 5 1' - | 1' 6 1' - | 1' 5 5 4 | 5 - - - | $
w:长亭外，古道边，芳草碧连天。
V:4 name="男低" subname="B" clef=bass
1, 1, 1, - | 4,, 4,, 1, - | 1, 3, 1, 2, | 5,, - - - | $
w:长亭外，古道边，芳草碧连天。
V:1
5 (3_ 5_) 1'. 7_ | 6 1' 5 - | 5 (2_ 3_) 4. 7,_ | 1 - - - |]
w:晚风_拂柳笛声残，夕阳_山外山。
V:2
3 1 3. 3_ | 4 4 3 - | 3 6, 2. 5,_ | 5, - - - |]
w:晚风拂柳笛声残，夕阳山外山。
V:3
1' 5 1'. 5_ | 1' 6 1' - | 1' 4 5. 4_ | 3 - - - |]
w:晚风拂柳笛声残，夕阳山外山。
V:4
1, 1, 1,. 3,_ | 4,, 4,, 1, - | 1, 2, 5,,. 5,,_ | 1, - - - |]
w:晚风拂柳笛声残，夕阳山外山。
```

See the full 123 specification (Chinese) in [docs/格式/123格式.md](docs/格式/123格式.md).

## Core Functional Modules

| Module | Paths | Responsibility |
| --- | --- | --- |
| Web choir & practice | `src/choir/`, `public/choir/` | SATB role mapping, shared `PerformancePlan`, solo piano MP3/MIDI export, mobile practice and pitch/rhythm comparison |
| WeChat mini program | `miniprogram/`, `src/wechat/` | Native mini-program pages and runtime adapters sharing TS core via `scripts/build-wechat-vendor.mjs` |
| Score model & timing | `src/model/`, `src/score/` | Authoritative `ScoreDoc`, MusicXML read/write, repeat expansion and piecewise `TempoClock` |
| OMR recognition engines | `src/staffomr/`, `src/outlineomr/`, `src/rasteromr/`, `src/omr/`, `src/omrkit/` | Vector/outlined/raster staff PDF recognition and numbered-notation image OMR |
| Engraving & mixed layout | `src/mixed/`, `src/layout/`, `src/pdflayout/`, `src/jianpu/`, `src/engrave/` | Staff, jianpu and SATB mixed layout, SVG rendering and PDF/PNG/PPTX export |
| Editor & notation formats | `src/editor/`, `src/abcfamily/`, `src/fanqie/`, `src/jpword/`, `src/jly/`, `src/convert/` | 123 / ABC / JP-Word / text-score / jianpu-ly editing and conversion |
| Sharing backend | `supabase/` | Practice-package anonymous link resolution, auth checks and revocation (Edge Function + migrations) |
| Desktop shell & native tools | `src-tauri/`, `native/`, `tools/` | Tauri 2 desktop wrapper and local text-measurement/OCR utilities |
| Tests & verification | `tests/choir/`, `tests/wechat/`, `tests/browser/`, `tests/integration/`, `scripts/` | Music-semantics unit tests, mini-program host tests and static verifier, browser and sharing integration checks |

## Quick Start

Requires Node.js 22+:

```bash
# Install dependencies
npm ci

# Start local web dev server (standalone mobile demo at #/practice/demo)
npm run dev

# Type-check, run web unit tests, and build
npm run typecheck
npm test
npm run build

# Run WeChat mini-program tests & static checks (import miniprogram/ in WeChat DevTools)
npm test --prefix miniprogram
npm run verify --prefix miniprogram
```

Rebuild the WeChat vendor bundles whenever shared TypeScript core modules or the built-in demo score change:

```bash
node scripts/build-wechat-vendor.mjs
```

Documentation pointers:
- Choir web & desktop: [Setup & Deployment](docs/choir/RUNNING.md) · [Data Contracts](docs/choir/CONTRACTS.md) · [Status](docs/choir/STATUS.md) · [Device Acceptance](docs/choir/DEVICE-ACCEPTANCE.md)
- WeChat mini program: [Overview](docs/wechat/README.md) · [Plan](docs/wechat/PLAN.md) · [Architecture](docs/wechat/ARCHITECTURE.md) · [Status](docs/wechat/STATUS.md) · [Running](docs/wechat/RUNNING.md)
- Core engine architecture (Chinese): [docs/架构.md](docs/架构.md) · [docs/模块/](docs/模块/)

## Current Status & Scope

- **Web choir workflow**: SATB mapping, mixed PDF/PNG export, isolated piano MP3/MIDI export, 360px mobile practice UI, and local Supabase sharing E2E pass automated checks. Production cloud setup and physical-phone / human singing validation remain pending ([STATUS.md](docs/choir/STATUS.md)).
- **WeChat mini program**: Shared performance planning, MusicXML / `.dolcechoir` / scanned jianpu PDF import, SATB preview, and practice flow are connected; vector staff PDF recognition/proofing, high-fidelity PDF score export, and physical WeChat device checks are in progress ([docs/wechat/STATUS.md](docs/wechat/STATUS.md)).

## Acknowledgements & License

Licensed under the **MIT License** (see [LICENSE](LICENSE)). Built upon the open-source project **[Dolce (悦谱)](https://github.com/lodebar2026/dolce)** (MIT License, Copyright (c) 2026 lodebar2026), with thanks to the upstream author and the following projects and assets:

- **[Dolce](https://github.com/lodebar2026/dolce)** (MIT) — core score model, 123 / multi-format parsers, offline OMR, and engraving engines
- **[Bravura / SMuFL](https://github.com/steinbergmedia/bravura)** (Steinberg, SIL OFL 1.1) — music font and glyph metadata (not covered by MIT; see [LICENSE](LICENSE))
- **FluidR3 GM Piano Samples** (Frank Wen / midi-js-soundfonts, CC BY 3.0) — bundled offline piano samples
- **[Pitchy](https://github.com/ianprime0509/pitchy)** (0BSD) — MPM fundamental-frequency detection
- **[lamejs](https://github.com/zhuker/lamejs)** (LGPL-3.0) — local browser MP3 encoder worker
- **[fflate](https://github.com/101arrowz/fflate)** (MIT), **[PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR)** (Apache-2.0), **[onnxruntime-web](https://github.com/microsoft/onnxruntime)**, **[pdf.js](https://mozilla.github.io/pdf.js/)**, **[CodeMirror 6](https://codemirror.net/)**, **[Tauri 2](https://tauri.app/)**, **[Vite](https://vite.dev/)**, and **[TypeScript](https://www.typescriptlang.org/)**

Full dependency and WeChat package license inventories are maintained in [docs/choir/DEPENDENCIES.md](docs/choir/DEPENDENCIES.md) and [docs/wechat/LICENSES.md](docs/wechat/LICENSES.md).
