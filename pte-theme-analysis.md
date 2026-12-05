# PTE Theme Analysis — design system replicated into IELTS Mastery (2026-12-05)

Sources analysed:
1. `pte-academic-2026-mastery.html` (cloned PTE HTML book, 142,395 bytes) — exact CSS palette, lines, typography.
2. `app-build-prompt-stage8-themes.md` — the PTE AI Studio app's 4-theme system (modelled on the AutoCAD 2D Mastery app).
3. `app-build-prompt-stage1.md` — original PTE app look (dark navy + teal/cyan).

## 1. Exact palette from the PTE HTML book

| Token | Hex | Used for |
|---|---|---|
| ink | `#1f2430` | body text |
| muted | `#5b6472` | secondary text, TOC links |
| accent | `#1d4ed8` | links, blockquote line |
| accent-dark | `#173a8f` | headings (Georgia), brand |
| line | `#d9dee7` | ALL hairlines/dividers |
| soft | `#f4f6fb` | sidebar bg, blockquote bg |
| stripe | `#f8fafc` | table zebra rows |
| table-head | `#1e3a8a` | `thead th` background (white text) |
| nav bg / hover | `#e7edf9` / `#d7e2f6` | sidebar main links |
| toc hover | `#eef2fb` | TOC link + table row hover |
| code bg | `#eef1f6` | inline code |
| pre bg / text | `#0f172a` / `#e2e8f0` | code blocks |
| quote text | `#334155` | blockquote body |
| risky bg / border / ink | `#fdf3e7` / `#d97706` / `#7c2d12` | risky-technique boxes |
| risky h-line | `#f0d9b5` | heading underline inside risky box |
| good bg / border / ink | `#eef6f0` / `#2f7d4f` / `#14532d` | "bad vs good" boxes |
| good h-line | `#c4e3cf` | heading underline inside good box |

Priority badges (pill, radius 999px, 700 weight):
- critical `#fee2e2` bg / `#991b1b` text · high `#ffedd5` / `#9a3412` · med-high `#fef9c3` / `#854d0e` · low `#e0e7ff` / `#3730a3` · skip `#e5e7eb` / `#4b5563`

## 2. The "lines" (signature dividers)

- **H2 underline:** `border-bottom:2px solid var(--line)` + `padding-bottom:.3rem`
- **Section separator:** `border-top:3px solid var(--line)`, `margin-top:3rem` between course sections
- **Blockquote:** `border-left:4px solid var(--accent)`, bg soft, padding `.4rem 1rem`
- **Risky / good boxes:** `border:1.5px solid` + **`border-left:6px solid`** (thick left line), radius 8px, padding `.8rem 1.2rem 1rem`
- **HR:** `border-top:1px solid var(--line)`, margin 2rem
- **Sidebar:** `border-right:1px solid var(--line)`, bg soft; mobile flips to `border-bottom`
- **Tables:** `td border-bottom:1px solid var(--line)`, zebra stripe, hover `#eef2fb`
- **Footer:** `border-top:1px solid var(--line)`, muted, centred

## 3. Typography

- Body: `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`, 16px, line-height 1.65, white bg
- Headings + brand: **Georgia, "Times New Roman", serif**, colour accent-dark `#173a8f`, line-height 1.25
- H1 2rem · H2 1.5rem · H3 1.2rem · H4 1.05rem
- Code: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
- Layout: flex, max-width 1280px; sticky 300px sidebar; main max-width 920px, padding `2rem 2.4rem 4rem`
- Mobile ≤860px: column layout, sticky top bar, TOC hidden, nav pills wrap

## 4. PTE app theme system (Stage 8 — the 4 themes)

Header theme switcher, saved in localStorage, applies instantly everywhere:
1. **Vibrant** (default) — bold saturated colours, colourful gradient header/hero, **each module its own vibrant accent: Speaking coral/red, Writing violet, Reading teal/blue, Listening amber/orange**
2. **Vibrant Dark** — dark background, same saturated accents glowing
3. **Light** — clean bright (= the HTML book look above)
4. **Calm** — soft muted

Cards, buttons, progress rings, badges, tables all pick up the palette; priority badges stay colour-coded and readable in every theme; strong text contrast; phone + laptop layouts work in every theme.

## 5. How it maps into IELTS Mastery

- Global switcher (topbar): Vibrant / Vibrant Dark / Light / Calm → `body[data-apptheme]`, saved as `S.appTheme` in the existing `ielts_mastery_v1` localStorage object (all other keys untouched).
- Per-module accents follow the PTE skill mapping: Listening amber/orange `#d97706→#f59e0b`, Reading teal/blue `#0d9488→#0284c7`, Writing violet `#7c3aed→#a855f7`, Speaking coral/red `#dc2626→#f97316`; Foundation = book blue `#1d4ed8→#173a8f`, Learn How to Learn = leaf green `#2f7d4f→#14532d`, Mock Tests = deep navy `#1e3a8a→#173a8f`, + Slate `#5b6472→#1f2430`. Per-module swatch picker kept (same `S.themes` index format; out-of-range indices fall back to defaults).
- Book "lines" applied throughout: Georgia headings in accent-dark, 2px H2 underlines, 3px section separators, 4px blockquote lines, 6px left-line risky/good boxes, `#1e3a8a` table headers with zebra stripes, pill badges, 1px hairline footer.
- Risky Techniques tab uses the book's risky box treatment (`#fdf3e7` / `#d97706` / `#7c2d12`).
