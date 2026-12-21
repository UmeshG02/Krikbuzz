# Krikbuzz Live — UI Design System

## 1. Brand Identity

- **Name**: Krikbuzz Live
- **Tagline**: *Every Ball. Every Moment. Live.*
- **Visual Direction**: Premium sports broadcasting control centre inspired by FotMob, OneFootball, Linear, and Vercel — high contrast, crisp data density, tabular numerals, minimal purposeful gradients.
- **Default Theme**: Dark mode (`class="dark"`), with full light mode toggle and proper contrast in both themes.

## 2. Colour Tokens

### Dark Mode (Default)
| Token | Hex | Usage |
|---|---|---|
| `--bg-main` | `#080D16` | Page canvas |
| `--bg-secondary` | `#0F172A` | Header, nav rail, sticky bars, secondary surfaces |
| `--bg-card` | `#131D2E` | Primary cards, scorecard panels |
| `--accent-primary` | `#10B981` | Emerald — primary actions, positive states, Krikbuzz brand mark |
| `--accent-secondary` | `#38BDF8` | Sky — active highlights, links, chase/RRR info |
| `--text-main` | `#F8FAFC` | Primary copy & scores |
| `--text-muted` | `#94A3B8` | Labels, metadata, timestamps |
| `--live` | `#EF4444` | Pulsing LIVE indicator |
| `--wicket` | `#F43F5E` | Wicket badges & alerts |
| `--boundary` | `#F59E0B` | FOUR (4) badge & celebrations |
| `--six` | `#8B5CF6` | SIX (6) badge & celebrations |

### Light Mode
- Main background: `#F8FAFC`
- Secondary background: `#F1F5F9`
- Card background: `#FFFFFF`
- Border: `#E2E8F0`
- Main text: `#0F172A`
- Muted text: `#475569`
- Accents retain strong contrast variants (`#059669`, `#0284C7`, `#DC2626`, `#E11D48`, `#D97706`, `#7C3AED`).

## 3. Typography

- **UI Font**: `Inter` (Google Font via `next/font/google`).
- **Score / Heading Font**: `Barlow Condensed` (weights 600, 700, 800) for large scoreboard totals, team codes, and match titles.
- **Numbers**: `tabular-nums` (`font-variant-numeric: tabular-nums`) on all scores, overs, run rates, strike rates, timers, ranks, and chart axes.

## 4. Ball Event Chips

| Outcome | Background | Text | Border |
|---|---|---|---|
| Dot (`0`) | `#1E293B` | `#94A3B8` | `#334155` |
| Runs (`1`, `2`, `3`) | `#0F172A` | `#F8FAFC` | `#334155` |
| Four (`4`) | `#F59E0B/15` | `#FBBF24` | `#F59E0B/40` |
| Six (`6`) | `#8B5CF6/20` | `#C4B5FD` | `#8B5CF6/50` |
| Wicket (`W`) | `#F43F5E/20` | `#FB7185` | `#F43F5E/60` |
| Wide / No-Ball (`Wd`, `Nb`) | `#38BDF8/15` | `#7DD3FC` | `#38BDF8/40` |

## 5. Layout System

- **Desktop (≥1280px)**: 3-column Match Centre grid (`280px` left info/scorecard rail | `1fr` centre scoreboard/commentary/analytics | `360px` right predictions/leaderboard/chat rail).
- **Tablet (768px–1279px)**: Compact 2-column layout with collapsible tabs.
- **Mobile (320px–767px)**: Sticky compact scoreboard bar + horizontally scrollable tab pills + full-width ball feed + fixed bottom navigation bar (`Live`, `Predict`, `Board`, `Chat`, `Ask AI`). Zero horizontal page overflow.

## 6. Motion & Accessibility

- Use Framer Motion `AnimatePresence` and `layoutId` for scoreboard updates, tab pills, boundary/six/wicket banner pulses, leaderboard rank swaps, and chat entrances.
- Wrap app in `<MotionConfig reducedMotion="user">` so `prefers-reduced-motion` is respected globally.
- Screen reader live region announces wickets, overs, and match results — not every rapid tick animation.
- Visible keyboard focus rings (`focus-visible:ring-2 focus-visible:ring-emerald-400`).
- Minimum touch target `40px × 40px` on interactive mobile controls.
