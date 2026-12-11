# Booklit design system — "the reading ledger"

Booklit is a desk for verified reading, so the interface is built like a ledger
rather than a dashboard: a flat sheet, ruled in ink, with numbered index tabs,
stamped verification marks and figures set in tabular numerals.

Everything lives in two files: `src/app/globals.css` (tokens + components) and
`tailwind.config.ts` (ramps mapped to those tokens). Views use the component
classes; almost no screen carries its own colours.

## Materials

Three materials only:

| Token | Role |
| --- | --- |
| `--paper` | the desk behind the page |
| `--sheet` / `--sheet-2` | the page itself and its recessed strips |
| `--ink`, `--ink-soft`, `--ink-mute` | type and rules, in three measured strengths |
| `--accent` (+ deep / soft) | spruce — the one action colour |
| `--danger`, `--warn` | signal only, never decoration |

Contrast floors: body ink 16:1, secondary 7.5:1, muted 5.4:1 on paper. Muted ink
was previously 4.3:1 at 10px, which failed WCAG AA wherever it was used.

## Type

- **Fraunces** — display and page titles, optical size 64–96, slight wonk.
- **Instrument Sans** — UI, body, forms.
- **Caveat** — marginalia only: one handwritten line per screen, never body
  copy and never a label.
- **Mono** — indices, folio lines, figures; `font-variant-numeric: tabular-nums`
  wherever numbers are compared.

## Form

- 1px rules do the work that shadows used to. A panel is `.card-paper`: flat
  sheet, one rule, a 2–3px hard offset shadow.
- Corners are 3–6px. Nothing is pill-shaped except status dots and avatars.
- Navigation is a single folio bar: the five rooms you use daily sit in the bar,
  and **Contents** opens the full index as a book's table of contents — every
  destination numbered `01`–`11`, grouped, with one line on what it is for.
- Pages begin with a folio line and a title, not a toolbar; the number follows
  the reader through the bar, the index and the footer.
- A `.ledger-head` is a small-caps label followed by a rule — it opens a panel
  without adding a second heading level.
- `.ledger-row` uses a dotted leader between label and value, like a table of
  contents.
- Lists that compare numbers are registers: a ruled table header, one row per
  item, columns for shelf, progress, pages and action — not a grid of cards.
  The library, sessions and reader directory all use this form.
- `.stamp` is a rubber stamp: double rule, letterspaced caps, −1.4° rotation.
  It appears only where something is verified or at risk.

## State

Every interactive component defines hover, active, focus-visible, disabled and
loading. Focus is a 2px accent outline with a 2px offset on every focusable
element, globally. Empty states are `.empty-sheet` (a dashed paste-in) with a
single handwritten line and, where useful, one action. Skeletons use `.skeleton`.

## The four themes

`light`, `dark`, `sepia` (Eye-Care) and `eink` (Paper / E-Ink) are the same
design in four temperatures: the identical token set is redefined, including the
legacy `zinc` / `emerald` ramps, so screens written earlier follow the theme too.

The Eye-Care class is `.eye-care`, not `.sepia`: Tailwind ships a `.sepia` filter
utility, and using that name applied a second sepia filter to the whole page.

## Motion — ink, thread, stamp, leaf

The motion language is drawn from bookbinding, not from dashboards. Four motifs
carry the whole app (`components/motion/Ink.tsx`):

- **Ink** — a ruled progress line fills, nib first, in 900ms. Used on the
  cover's book scale, today's goal in a session, and every register row.
- **Thread** — a streak is a stitched spine: one knot per day, tied on a
  dashed thread, the current day an open loop. Never tally marks. Hovering a
  knot names the day and its minutes. Today shows the last seven; Sessions
  shows four stitched rows of seven.
- **Stamp** — verification lands as a rubber seal pressing onto the page, with
  one faint ink bloom. Used when a session is verified or struck, and as the
  mark on recap cards.
- **Leaf** — views enter like a page turning from the fore-edge (320ms), and
  the Contents index opens with a slight cover turn.

Numbers that change (goal, streak, honest rate) turn like page numbers rather
than ticking. Rows darken their fore-edge under the pointer — a two-pixel
peel, not a hover card. Everything is CSS, nothing repeats information the
static page does not state, and `prefers-reduced-motion` reduces all of it to
an instant state change.

## Dialogs

Any sheet that covers the page uses `useDialog` (`src/lib/useDialog.ts`): focus
moves in, Tab is trapped, Escape and the backdrop close it, focus returns to the
opener, and the body cannot scroll behind it.
