# Booklit v1.7.0 — a clock is not proof. A page turned is.

Two things get proved this round, and neither of them is a timer. A paper session
is proved by what the camera recovered from the page and what the paper's shape
says about it; an e-book session is proved by pages turned while the app was in
front, and by a few words typed back from the page just finished. A stopwatch
proves only that a stopwatch ran.

Everything a session proves is now stored with the session in the database, the
shelf is written by the server so no client can invent a book, and both native
apps can scan a cover to shelve it.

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

## E-readers: the timed session is gone

The old e-reader flow was a stopwatch with a button. Start it, put the phone in
your pocket, come back an hour later, tap "still reading?", and the hour was
credited — a number that measured the clock and nothing else. It is gone on the
website, on Android and on Windows. An e-book session now has to be **sealed**,
and only time that a seal credits becomes reading minutes:

- **The clock runs in the foreground.** Seconds are counted from the app's real
  lifecycle (tab visibility on the web, `ON_START`/`ON_STOP` on Android, window
  activation on Windows). Background time is not reading time.
- **Time lives between page turns.** You tap **Turned the page** as you finish
  each one. The stretch between two turns is credited, capped at fifteen minutes;
  nothing is credited for a page you sat on for half an hour, and nothing before
  the first turn — that is opening the book.
- **A page has a floor.** Turns faster than six seconds are skips, and a median
  faster than twenty seconds means the pages were not read. Forty pages in two
  minutes is `thin`, not a session.
- **The words have to change.** Every fourth page asks for the first few words of
  the page just finished. The same sentence on two different pages is the
  signature of someone not reading, and it fails the seal.
- **Timed checks are answered by turning a page**, not by tapping "yes". Someone
  who left the room has nothing to turn; the two-minute window closes and the
  check fails by silence.

Walking away now earns exactly zero (`ereader_unsealed`, escalated, −30, no
verified tier, `actualMinutes` 0). A thin seal earns its credited minutes and a
soft flag. The verdict says what was credited and why, in the same words on every
client: *"6 of 43 minutes credited from pages turned."* An e-reader session can
also be percent-only — the seal counts turns, not page numbers.

## The shelf is written by the server

Neither native client invents a book id any more. `POST /api/books` creates or
finds a book (same ISBN, or same title and author), merges updates field by
field, and deletes. Android gains the shelf actions that only the website had —
move the bookmark, close the book, waiting pile, set aside, take it off the shelf
— and Windows gains the same three on each card. Everything lands in the
database, so a book shelved on the phone is on the shelf in the browser.

The session's evidence now travels *with the session* into the database: the
scan verdicts and their measurements, the possession answer, the whole seal
(turns, coverage, dwell, anchors, checks) and the digital counters. A moderator
reads the record, not a reconstruction of it.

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
