# ConakryGo — Design system

Modern African fintech: clean white surfaces, confident emerald green, deep forest-green "trust" surfaces, big
tabular numbers for money, and small Guinea-flag accents (red · yellow · green). Inspired by the referenced Dribbble
rideshare shot (light map, green route, forest match toast, rounded bottom sheets, avatar grid with green check).

Implemented once per platform: `web/shared/styles.css` and `mobile/packages/conakrygo_core/lib/src/theme.dart`.

## Colour

| Token | Hex | Use |
|---|---|---|
| green-500 | `#23A35E` | primary buttons, route, selected states |
| green-600 / 700 | `#1D8D50` / `#167241` | pressed, links, text on green-50 |
| green-50 / 100 | `#EAF7EF` / `#D3EFDD` | selected cards, PIN card |
| forest | `#12362A` | match toast, sidebar, promo card, dark CTA |
| ink / muted / line / bg | `#0E1A14` / `#6E7C74` / `#E6ECE8` / `#F5F7F4` | text & surfaces |
| amber | `#F2A93B` | traffic, pending, warnings |
| flag red / yellow | `#CE1126` / `#FCD116` | SOS, flag bar, promo CTA |
| Orange Money | black + `#FF7900` | payment chips |
| MTN MoMo | `#FFCB05` + black | payment chips |

## Type & shape

- Plus Jakarta Sans (web, skipped in data-saver mode) / system font (Flutter); weights 400–800, headings −0.02em tracking.
- Money: 30–36 px, weight 800, tabular numerals, `1 250 000 GNF` (FR) / `1,250,000 GNF` (EN).
- Radii: 28 px sheets, 20 px cards, 14 px inputs, pills for buttons/chips. Touch targets ≥ 44 px.
- Shadows: soft (`0 4px 16px rgba(14,26,20,.06)`), elevated sheets only.

## Components

Search pill with "Plus tard" chip · service tiles (illustrated) · ride option rows · payment method tiles (OM / MoMo / cash / wallet) ·
wallet card (green radial gradient + flag bar) · safety PIN card · "It's a match!" toast · round actions (driver · chat badge · safety) ·
plate pill · offer card with countdown ring · reservation day chips + time select · kanban order cards · KPI cards (hero variant) ·
permission matrix · status badges (green / amber / red / blue / gray).

## Accessibility & inclusion

- Contrast ≥ 4.5:1 for text; status never conveyed by colour alone (labels on every badge).
- French first, English second; numbers formatted per locale; landmarks over street addresses.
- Data-saver mode removes map tiles, fonts and images.
