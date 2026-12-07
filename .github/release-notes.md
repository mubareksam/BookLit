# Booklit v1.6.0 — a photograph of a page is not proof. These are.

Booklit already asked for a live camera frame at both ends of a session. This
round it starts *reading* those frames instead of trusting the client's word for
them, adds the checks that a screenshot cannot pass, and gives the phone the
things it was missing: a real desk for stickies, a shelf instead of a streak
number, and duels.

## What a scan is judged on now

Three independent things, because each one alone is easy to fake:

- **The words.** Text recovered on the device is compared with the words Booklit
  already has for that page from *this reader's own* earlier scans. Recall, not
  matching: phone cameras drop letters. About 22% recall passes, under 8% is a
  different page.
- **The paper.** An open book has two planes meeting at a curved gutter, and the
  lines of text fan across it when photographed at an angle. Measured on the
  device and reported as five numbers — planes, gutter curve, edge evenness,
  glare, baseline skew. A monitor or a screenshot is one flat plane with level
  baselines, and is rejected as `flat_screen_scan` (−40).
- **Possession over time.** Booklit may name an *earlier* page — one you already
  turned — and ask you to photograph it. The page number arrives inside a signed
  token, so the app cannot pick an easy one, and the answer is checked against the
  transcript from your own reading. Failing costs 34 points; passing earns 5.

Nothing was thrown away in the process: a partial pass goes to a human queue
(`scan_under_review`, soft) instead of being silently credited or discarded.

## Digital reading

- Only pages actually on screen count: below 60% visibility over a session with
  at least three eligible pages costs 18 points; above 90% earns 3.
- Chunks that were scrolled past faster than reading allows are not progress
  (`chunk_skipped`, −12).
- Two or more timed comprehension probes per session: under half right costs 14.
- Pace is compared against what other verified readers of the *same book*
  actually manage, once at least three exist: more than 2.2× that base costs 16.

## One engine, three clients

The verdicts come from the same TypeScript rules everywhere. The website scores
on its own shelf (it works offline) but now sends its measurements to
`/api/verify/scan-evidence` and scores with the verdicts that come back; the
phone and the desktop app post to `/api/sessions/score`. Same constants, same
deductions. A session only reaches the *active* tier when the judge says both
ends were paper.

The owners of the server need two new environment values to get the full
behaviour — `BOOKLIT_CHALLENGE_SECRET` and `BOOKLIT_REVIEW_KEY`; see
`docs/DEPLOYMENT.md`.

## The phone stops being the small version

**The desk.** Stickies were a list on Android; they are now a sheet. Pinch to
zoom, drag bare desk to pan, drag a scrap to move it, drop it on the bin, tap the
desk to start one where your thumb landed. Eight paper tints, handwriting by
default, and the position is stored as board coordinates — drag a note on the
phone and it is in the same place in the browser.

**The habit engine.** A streak is no longer a number with a flame next to it. It
is a shelf: one book per day you actually read, a gap where a day was missed, and
a second shelf when the first fills. Under it, the Reader's Journey — First
Chapter, Dog-eared, Marginalia, Well-Read, Spine-Cracker, Grand Librarian — moved
only by verified sessions (1 point) and finished books (5). The same six titles
at the same points on the phone, the desktop and the web, and a test that fails
the build if the numbers ever drift apart.

**Duels.** The arena had challenges and no duels on the phone. Now: open duels to
take on, invited ones named for you, and running ones with two progress rules
facing each other, counting verified minutes or pages on both sides.

**Sparks mean something.** A spark is an endorsement, so it now requires a
verified session on the *same book*, and nobody can spark their own reading.

**The feed shows reading.** A verified session appears in the feed once, when it
first arrives, from any client — not only arena events.

**The library browses like a shelf.** Filter by length and by how far in, beside
the status filter, on the phone and the web.

## Smaller things

- The session screen shows the possession challenge inline, while you read, with
  the challenge page named.
- Scan verdicts show their own copy in the result sheet: what was wrong, and what
  to do differently, in the same place as pace and presence flags.
- Store schema 6 carries the review queue and per-reader page transcripts, with
  tests that they survive splitting, joining and diffing the database.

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

---

## Previous: Booklit v1.5.0 — the desk you can actually sit at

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
