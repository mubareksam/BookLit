# Booklit v1.5.0 — the desk you can actually sit at

Four things this round: the delete button works, the front door has one door, a
cold start tells the truth, and the notes have become a real desk. The identity
also gained its two missing stocks — **Eye-Care** and **Paper / E-Ink** — on web,
Android and Windows.

## The delete button

Typing `DELETE` used to leave the button looking dead. It now unlocks exactly on
the word, states that it is unlocked, and opens a **second page** that lists what
will be lost: account, verified sessions and grace days, shelf and TBR, the
sticky-note board, tethers and sparks, Honest Score history. The final action is
drawn as a **torn page** — `Tear out the page` — and a failed request says
*"Nothing was deleted"* instead of leaving you guessing. Export sits one card
above it.

## One front door

- Primary call to action: **Start your honest shelf**, next to a quiet
  *Look around first — no account*.
- The vague *"or use email"* divider now reads *"or create an account with email"*.
- The camera promise is stated where the camera is promised: *"Scans are read on
  your device and never uploaded or stored."*
- The landing copy is now **server-rendered**, so the tagline, the promise and the
  way in exist in the first byte, for crawlers and for a cold start.

## An honest cold start

After three seconds the page says *"waking up your desk…"* and explains why; after
twenty-five it offers a retry. New `/api/ping` route for an uptime monitor:
it answers instantly and touches neither the store nor the database, so a
keep-alive can never cost a write.

## The sticky-note desk

Notes used to be a grid. They are now **objects on a 3000 × 2000 sheet**:

- drag to move (snapped to 8 px), pan the sheet, wheel or pinch to zoom (35–190%);
- a **bin** that appears while dragging — drop a scrap on it and it is gone;
- **any colour** (colour picker plus hex), endless swatches in no fixed palette;
- **handwriting by default**, with serif and sans as choices;
- **viewport culling**: only notes inside the frame are rendered, and a drag
  updates one transform and writes once on drop — so a board of 100+ scraps stays
  smooth on a mid-range phone;
- double-click to write, `Bring to front` to layer, `Edit text` for the page.

Page notes stay as ruled pages underneath, because a quotation with a page number
is a document, not a scrap.

## Four stocks, every platform

| Stock | What it is |
| --- | --- |
| **Warm Paper** | cream stock, ink text — the default |
| **Night Reading** | ink charcoal, warm amber text, texture turned down |
| **Eye-Care** | lower contrast, warmer amber, for long sessions |
| **Paper / E-Ink** | no shadows, no gradients, no texture; hierarchy from rules and type |

Web ships them as CSS tokens with a real theme picker (not a one-button cycle);
Android and Windows ship the same values — Windows also drops its paper texture in
e-ink. `scripts/verify-native-apps.ts` now fails if any client is missing one, so
the three apps cannot drift apart quietly.

## Still to come

The verification engine's shared pieces are already one service across the three
clients (same scoring, same trust deductions). The deeper layers from the spec —
page-curvature geometry, challenge-response scans on a second page, the human
review queue for ambiguous scans — are the next round; they are engine work, not
UI, and they deserve their own tests rather than being bolted on here.
