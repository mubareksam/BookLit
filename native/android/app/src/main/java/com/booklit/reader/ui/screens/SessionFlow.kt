package com.booklit.reader.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.booklit.reader.LiveSession
import com.booklit.reader.data.EreaderSeal
import com.booklit.reader.data.SessionVerdict
import com.booklit.reader.ui.components.Chip
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.HandNote
import com.booklit.reader.ui.components.InkDivider
import com.booklit.reader.ui.components.InkField
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.InkIcon
import com.booklit.reader.ui.components.InkIconButton
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.MarkerHeading
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.rememberPageScan
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.components.SpacerW
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk

/**
 * Logging a session, honestly.
 *
 * Three steps, because a session is three things: you opened a book at a page,
 * you read for a measured stretch of time, and you closed it somewhere else
 * having seen certain lines. The clock is monotonic and the engine on the server
 * decides the trust — the app never awards itself a score. The camera is the
 * system camera, the frame is read on the device and deleted, and what travels
 * is the words plus five measurements of the paper: the same evidence, judged by
 * the same rules, as the website.
 */
@Composable
fun SessionFlowSheet(
    session: LiveSession,
    onStartLine: (String) -> Unit,
    onStartPage: (String) -> Unit,
    onEndPage: (String) -> Unit,
    onEndLine: (String) -> Unit,
    onEndScan: (com.booklit.reader.data.PageScanPayload) -> Unit,
    onRequestChallenge: () -> Unit,
    onChallengeScan: (com.booklit.reader.data.PageScanPayload) -> Unit,
    onStartScan: (com.booklit.reader.data.PageScanPayload) -> Unit,
    onStartClock: () -> Unit,
    onPause: () -> Unit,
    onResume: () -> Unit,
    onFinishReading: () -> Unit,
    onSubmit: () -> Unit,
    onCancel: () -> Unit,
    onMedium: (String) -> Unit,
    onTurnPage: () -> Unit,
    onAnchorDraft: (String) -> Unit,
    onSaveAnchor: () -> Unit,
    onForeground: (Boolean) -> Unit,
    onCheckChoice: (Int) -> Unit,
    onVoice: (String, Int) -> Unit
) {
    val colors = paperInk

    // The phone's own speech recogniser does the listening, so Booklit never holds
    // a microphone stream and never needs the audio: the words come back as text,
    // and the server does the judging.
    val context = LocalContext.current
    var voiceSeconds by remember { mutableIntStateOf(8) }
    val recognizer = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode != android.app.Activity.RESULT_OK) return@rememberLauncherForActivityResult
        val spoken = result.data
            ?.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS)
            ?.firstOrNull()
            .orEmpty()
        onVoice(spoken, voiceSeconds)
    }

    // The seal needs to know when the app is actually in front. Background time
    // is not reading time, and the phone is the only thing that knows.
    LifecycleEventEffect(Lifecycle.Event.ON_START) { onForeground(true) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { onForeground(true) }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { onForeground(false) }
    LifecycleEventEffect(Lifecycle.Event.ON_PAUSE) { onForeground(false) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(topStart = Radius.sheet, topEnd = Radius.sheet))
            .background(colors.paper)
            .verticalScroll(rememberScrollState())
            .padding(Space.gutter)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            MarkerHeading(text = "Session", hand = session.book.title)
            Spacer(Modifier.weight(1f))
            InkIconButton(glyph = InkGlyph.Close, label = "Close session", onClick = onCancel)
        }
        SpacerH(Space.sm)
        InkDivider()
        SpacerH(Space.md)

        when (session.step) {
            0 -> {
                SectionLabel("Step 1 · open the book")
                SpacerH(Space.xs)
                Text(
                    text = "Write the page you are opening and the first line you can see. " +
                        "It is the closest this build gets to a page scan — and it is yours to keep.",
                    style = BooklitType.prose,
                    color = colors.inkSoft
                )
                SpacerH(Space.md)
                InkField(
                    value = session.startPage.toString(),
                    onValueChange = onStartPage,
                    label = "Page you are opening",
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number)
                )
                SpacerH(Space.sm)
                InkField(
                    value = session.startLine,
                    onValueChange = onStartLine,
                    label = "First line on that page",
                    placeholder = "Type the opening words…"
                )
                SpacerH(Space.md)
                SectionLabel("What are you reading on?")
                SpacerH(Space.xs)
                Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
                    MediumChoice(
                        label = "Paper book",
                        selected = !session.isEreader,
                        onClick = { onMedium("physical") }
                    )
                    MediumChoice(
                        label = "E-reader",
                        selected = session.isEreader,
                        onClick = { onMedium("ebook") }
                    )
                }
                SpacerH(Space.sm)
                if (!session.isEreader) {
                    ScanButton(
                        scanned = session.startScan,
                        onScanned = onStartScan,
                        idleLabel = "Scan the page you are opening"
                    )
                } else {
                    HandNote(
                        "An e-reader cannot be photographed. Booklit seals these sessions " +
                            "with pages turned while the app is in front — nothing else."
                    )
                }
                SpacerH(Space.md)
                LetterpressButton(
                    label = "Start the clock",
                    onClick = onStartClock,
                    glyph = InkGlyph.Clock
                )
                SpacerH(Space.xs)
                HandNote("Opening a book is the whole trick. The clock does the rest.")
            }

            1 -> {
                SectionLabel("Step 2 · read")
                SpacerH(Space.sm)
                PaperCard {
                    Text(
                        text = formatClock(session.elapsedSeconds),
                        style = BooklitType.numeral,
                        color = colors.ink,
                        modifier = Modifier.fillMaxWidth(),
                        textAlign = TextAlign.Center
                    )
                    SpacerH(2.dp)
                    Text(
                        text = if (session.isEreader) {
                            "p.${session.pageNow} · ${session.creditedMinutes}m credited · " +
                                "${session.pageTurns.size} pages turned"
                        } else {
                            "on page ${session.startPage} of ${session.book.title}"
                        },
                        style = BooklitType.small,
                        color = colors.inkMute,
                        modifier = Modifier.fillMaxWidth(),
                        textAlign = TextAlign.Center
                    )
                }
                if (session.isEreader) {
                    SpacerH(Space.sm)
                    if (session.probeOpen) {
                        HandNote("Turn the page within ${session.probeSecondsLeft}s to keep this session sealed.")
                        SpacerH(Space.xs)
                    }
                    LetterpressButton(
                        label = "Turned the page → p.${session.pageNow}",
                        onClick = onTurnPage,
                        glyph = InkGlyph.Book
                    )
                    if (session.anchorsDue) {
                        SpacerH(Space.xs)
                        Text(
                            text = "Type the first few words of page ${session.pageNow - 1}, from memory.",
                            style = BooklitType.small,
                            color = colors.inkSoft
                        )
                        SpacerH(2.dp)
                        InkField(
                            value = session.anchorDraft,
                            onValueChange = onAnchorDraft,
                            label = "First words on that page"
                        )
                        SpacerH(2.dp)
                        GhostButton(label = "Save the words", onClick = onSaveAnchor)
                    }
                    session.sealNote?.let { note ->
                        SpacerH(2.dp)
                        HandNote(note)
                    }
                }
                SpacerH(Space.sm)
                Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
                    if (session.running) {
                        GhostButton(
                            label = "Pause",
                            onClick = onPause,
                            modifier = Modifier.weight(1f),
                            glyph = InkGlyph.Clock
                        )
                    } else {
                        LetterpressButton(
                            label = "Resume",
                            onClick = onResume,
                            modifier = Modifier.weight(1f),
                            glyph = InkGlyph.Clock
                        )
                    }
                    SpacerW(Space.xs)
                    LetterpressButton(
                        label = "I'm done",
                        onClick = onFinishReading,
                        modifier = Modifier.weight(1f),
                        glyph = InkGlyph.Check
                    )
                }
                if (!session.isEreader) {
                    SpacerH(Space.sm)
                    ChallengeCard(
                        session = session,
                        onRequest = onRequestChallenge,
                        onScan = onChallengeScan
                    )
                }
                SpacerH(Space.sm)
                HandNote(
                    when {
                        session.isEreader && session.running ->
                            "Time only counts between pages you turn, while Booklit is in front."
                        session.isEreader -> "Paused. A paused session credits nothing."
                        session.running -> "Keep the phone face-down. The timer keeps counting."
                        else -> "Paused. Resuming continues the same session."
                    }
                )
                if (session.isEreader) {
                    // The same cadence test the server runs. A reader who has fallen
                    // into a perfect rhythm — or is turning pages with a timer — is
                    // told now, while the session can still be read honestly.
                    val metronome = EreaderSeal.metronomicCadence(session.pageTurns)
                    SpacerH(Space.xs)
                    HandNote(
                        text = if (metronome) {
                            "Your page turns are perfectly even. That reads like a timer, not a reader."
                        } else {
                            "Reading at a human pace."
                        },
                        tone = if (metronome) colors.warn else colors.brass
                    )
                }
            }

            else -> {
                SectionLabel("Step 3 · close it")
                SpacerH(Space.xs)
                Text(
                    text = if (session.isEreader) {
                        "${session.creditedMinutes} minutes credited across " +
                            "${session.pageTurns.size} pages turned. That — not the clock — is " +
                            "what the server credits."
                    } else {
                        "${session.minutes} minutes measured. Now the page you reached and the " +
                            "last line you read — that is the evidence the server scores."
                    },
                    style = BooklitType.prose,
                    color = colors.inkSoft
                )
                SpacerH(Space.md)
                InkField(
                    value = if (session.isEreader) session.pageNow.toString() else session.endPage,
                    onValueChange = onEndPage,
                    label = "Page you stopped on",
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number)
                )
                SpacerH(Space.sm)
                InkField(
                    value = session.endLine,
                    onValueChange = onEndLine,
                    label = "Last line you read",
                    placeholder = "Type the last words you saw…"
                )
                if (!session.isEreader) {
                    SpacerH(Space.md)
                    ScanButton(
                        scanned = session.endScan,
                        onScanned = onEndScan,
                        idleLabel = "Scan the page you closed on"
                    )
                }
                // Reading aloud: the one check a phone can make that a quiet room
                // cannot fake. The transcript goes to the server, which decides and
                // signs the receipt; nothing about the audio is kept.
                SpacerH(Space.md)
                PaperCard(padding = Space.sm) {
                    SectionLabel("Read it aloud")
                    SpacerH(4.dp)
                    Text(
                        text = "Say the last line you read, out loud, at your reading pace. " +
                            "This is the check that proves a voice, not a timer.",
                        style = BooklitType.prose,
                        color = colors.inkSoft
                    )
                    SpacerH(6.dp)
                    GhostButton(
                        label = if (session.voiceBusy) "Listening…" else "Read the line aloud",
                        onClick = {
                            voiceSeconds = 8
                            val intent = android.content.Intent(
                                android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH
                            ).apply {
                                putExtra(
                                    android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                                    android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                                )
                                putExtra(android.speech.RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                                putExtra(
                                    android.speech.RecognizerIntent.EXTRA_PROMPT,
                                    "Read the line aloud"
                                )
                            }
                            if (intent.resolveActivity(context.packageManager) != null) {
                                recognizer.launch(intent)
                            } else {
                                onVoice("", voiceSeconds)
                            }
                        }
                    )
                    session.voiceNote?.let { note ->
                        SpacerH(4.dp)
                        HandNote(note, tone = if (session.voiceReceipt != null) colors.accentDeep else colors.inkSoft)
                    }
                }
                SpacerH(Space.md)

                // The passage check the server set when this session opened. Leaving
                // it blank costs nothing; answering it from the page earns trust,
                // and only the server knows which choice is the word on the page.
                session.checkPrompt?.let { prompt ->
                    SpacerH(Space.md)
                    PaperCard(padding = Space.sm) {
                        SectionLabel("Passage check")
                        SpacerH(4.dp)
                        Text(text = prompt, style = BooklitType.prose, color = colors.ink)
                        SpacerH(6.dp)
                        session.checkOptions.forEachIndexed { index, option ->
                            val chosen = session.checkChoice == index
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(Radius.control))
                                    .background(if (chosen) colors.accentSoft else Color.Transparent)
                                    .border(
                                        1.dp,
                                        if (chosen) colors.accent else colors.line,
                                        RoundedCornerShape(Radius.control)
                                    )
                                    .clickable { onCheckChoice(index) }
                                    .padding(horizontal = Space.sm, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = option,
                                    style = BooklitType.body,
                                    color = if (chosen) colors.accentDeep else colors.ink,
                                    modifier = Modifier.weight(1f)
                                )
                                if (chosen) InkIcon(glyph = InkGlyph.Check, size = 14.dp, tint = colors.accentDeep)
                            }
                            SpacerH(4.dp)
                        }
                        HandNote(
                            if (session.checkChoice == null) {
                                "From page ${session.checkPage ?: 0}, which you scanned. Answer it or leave it."
                            } else {
                                "Your choice goes to the server with the signed token — it does the marking."
                            }
                        )
                    }
                }
                SpacerH(Space.md)
                LetterpressButton(
                    label = if (session.saving) "Scoring…" else "Log this session",
                    onClick = onSubmit,
                    loading = session.saving,
                    glyph = InkGlyph.Check
                )
                SpacerH(Space.xs)
                GhostButton(label = "Discard", onClick = onCancel)
                SpacerH(Space.xs)
                HandNote(
                    if (session.isEreader) "The seal decides what is credited. The server decides the score."
                    else "The server decides the honesty score, not the app."
                )
            }
        }

        SpacerH(Space.lg)
    }
}

/**
 * Paper or e-reader, chosen plainly. The two are different kinds of evidence and
 * the app says so before the clock starts, not after.
 */
@Composable
private fun MediumChoice(label: String, selected: Boolean, onClick: () -> Unit) {
    val colors = paperInk
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(Radius.chip))
            .background(if (selected) colors.accentSoft else colors.surfaceAlt)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 7.dp)
    ) {
        Text(
            text = label,
            style = BooklitType.small,
            color = if (selected) colors.ink else colors.inkMute
        )
    }
}

/**
 * Scan a page, or say what the last scan found.
 *
 * The button is deliberately plain: the camera is the system camera, the frame
 * is deleted after it is read, and what comes back is a handful of numbers the
 * reader can see for themselves.
 */
@Composable
private fun ScanButton(
    scanned: com.booklit.reader.data.PageScanPayload?,
    onScanned: (com.booklit.reader.data.PageScanPayload) -> Unit,
    idleLabel: String
) {
    val colors = paperInk
    var failure by remember { mutableStateOf<String?>(null) }
    val scan = rememberPageScan(
        onScanned = { payload ->
            failure = null
            onScanned(payload)
        },
        onFailed = { message -> failure = message }
    )

    Column(modifier = Modifier.fillMaxWidth()) {
        GhostButton(
            label = if (scanned != null) "Scan again" else idleLabel,
            onClick = scan,
            glyph = InkGlyph.Camera
        )
        if (scanned != null) {
            SpacerH(2.dp)
            Text(
                text = "Pages curve like paper · ${scanned.text.take(48)}…",
                style = BooklitType.small,
                color = colors.inkMute
            )
        }
        failure?.let { message ->
            SpacerH(2.dp)
            Text(text = message, style = BooklitType.small, color = colors.danger)
        }
    }
}

/**
 * Possession, asked while the reader is still holding the book.
 *
 * Booklit names an earlier page — one it remembers from this reader's own scans —
 * and asks for a photograph of it. A screenshot of the page in front of you
 * cannot answer that. Passing is worth five points; failing costs thirty-four,
 * and both are shown plainly rather than hidden in a score.
 */
@Composable
private fun ChallengeCard(
    session: LiveSession,
    onRequest: () -> Unit,
    onScan: (com.booklit.reader.data.PageScanPayload) -> Unit
) {
    val colors = paperInk
    var failure by remember { mutableStateOf<String?>(null) }
    val scan = rememberPageScan(
        onScanned = { payload ->
            failure = null
            onScan(payload)
        },
        onFailed = { message -> failure = message }
    )

    Column(modifier = Modifier.fillMaxWidth()) {
        if (session.challengeReceipt != null) {
            Text(
                text = "Possession answered · this book is yours",
                style = BooklitType.small,
                color = colors.accentDeep
            )
            return@Column
        }

        Text(
            text = "Possession challenge",
            style = BooklitType.small,
            color = colors.ink
        )
        SpacerH(2.dp)
        Text(
            text = session.challengeNote
                ?: "Booklit may ask for a page you already turned. Paper remembers; a borrowed summary does not.",
            style = BooklitType.small,
            color = colors.inkMute
        )
        SpacerH(Space.xs)
        if (session.challengeReady) {
            GhostButton(
                label = "Scan page ${session.challengePage ?: ""}",
                onClick = scan,
                glyph = InkGlyph.Camera
            )
        } else {
            GhostButton(
                label = if (session.challengeBusy) "Checking…" else "Prove it",
                onClick = onRequest,
                glyph = InkGlyph.Camera,
                enabled = !session.challengeBusy
            )
        }
        failure?.let { message ->
            SpacerH(2.dp)
            Text(text = message, style = BooklitType.small, color = colors.danger)
        }
    }
}

/** The receipt. It says what happened, what it cost, and what it did not prove. */
@Composable
fun VerdictSheet(verdict: SessionVerdict, onDismiss: () -> Unit) {
    val colors = paperInk
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(topStart = Radius.sheet, topEnd = Radius.sheet))
            .background(colors.paper)
            .verticalScroll(rememberScrollState())
            .padding(Space.gutter)
    ) {
        SectionLabel(if (verdict.verified) "Verified" else "Logged")
        SpacerH(Space.xs)
        Text(
            text = if (verdict.strikeIssued) "That one raised a flag." else "$verdict.pages pages, ${verdict.minutes} minutes.",
            style = BooklitType.heading,
            color = colors.ink
        )
        SpacerH(Space.xs)
        HandNote(verdict.message.ifBlank { "Session recorded." })
        verdict.sealVerdict?.let { seal ->
            SpacerH(Space.xs)
            HandNote(
                "E-reader seal: $seal · " +
                    "${Math.round(verdict.sealCreditedSeconds / 60.0)} of ${verdict.minutes} " +
                    "minutes credited from pages turned."
            )
            // Every reason, not just the first: a reader who is told only half of
            // why a session lost its seal cannot fix the other half.
            verdict.sealReasons.take(3).forEach { reason ->
                SpacerH(2.dp)
                HandNote(reason)
            }
        }
        SpacerH(Space.md)

        Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
            StatPlate("Honest", "${verdict.trustScore}", Modifier.weight(1f))
            StatPlate(
                "Change",
                if (verdict.honestyDelta >= 0) "+${verdict.honestyDelta}" else "${verdict.honestyDelta}",
                Modifier.weight(1f)
            )
            StatPlate("Tier", verdict.tier.replaceFirstChar { it.uppercase() }, Modifier.weight(1f))
        }
        SpacerH(Space.md)

        PaperCard(eyebrow = "How it was judged") {
            Row(modifier = Modifier.fillMaxWidth()) {
                Text("Measured", style = BooklitType.small, color = colors.inkMute, modifier = Modifier.weight(1f))
                Text("${verdict.minutes} min", style = BooklitType.small, color = colors.ink)
            }
            SpacerH(4.dp)
            Row(modifier = Modifier.fillMaxWidth()) {
                Text("Expected", style = BooklitType.small, color = colors.inkMute, modifier = Modifier.weight(1f))
                Text("~${verdict.expectedMinutes} min", style = BooklitType.small, color = colors.ink)
            }
            SpacerH(4.dp)
            Row(modifier = Modifier.fillMaxWidth()) {
                Text("Observed pace", style = BooklitType.small, color = colors.inkMute, modifier = Modifier.weight(1f))
                Text("${verdict.wpm} wpm", style = BooklitType.small, color = colors.ink)
            }
            SpacerH(4.dp)
            Row(modifier = Modifier.fillMaxWidth()) {
                Text("Page evidence", style = BooklitType.small, color = colors.inkMute, modifier = Modifier.weight(1f))
                Text(if (verdict.hasLineEvidence) "typed lines" else "none", style = BooklitType.small, color = colors.ink)
            }
        }

        // What went wrong, in the server's own words: the label, the sentence that
        // explains it, and the one thing that would have avoided it.
        if (verdict.flags.isNotEmpty()) {
            SpacerH(Space.sm)
            PaperCard(eyebrow = "What the server saw") {
                verdict.flags.forEach { flag ->
                    Text(
                        text = flag.label,
                        style = BooklitType.body.copy(fontWeight = FontWeight.SemiBold),
                        color = if (flag.severity == "escalated") colors.danger else colors.warn
                    )
                    if (flag.explanation.isNotBlank()) {
                        SpacerH(2.dp)
                        Text(text = flag.explanation, style = BooklitType.small, color = colors.inkSoft)
                    }
                    if (flag.cureHint.isNotBlank()) {
                        SpacerH(2.dp)
                        Text(text = flag.cureHint, style = BooklitType.small, color = colors.accentDeep)
                    }
                    SpacerH(Space.xs)
                }
            }
        }

        SpacerH(Space.sm)
        if (!verdict.verified) {
            Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
                Chip("Unverified")
                Chip(if (verdict.challengeEligible) "Arena eligible (no)" else "Not duel-eligible")
            }
            SpacerH(Space.xs)
            Text(
                text = "A typed line is not a camera scan, so this session cannot settle a duel. " +
                    "It still counts toward your habit, your streak page and your pile.",
                style = BooklitType.small,
                color = colors.inkMute
            )
        } else {
            Chip("Verified · counts for duels", accent = true)
        }

        SpacerH(Space.md)
        LetterpressButton(label = "Done", onClick = onDismiss, glyph = InkGlyph.Check)
        SpacerH(Space.lg)
    }
}

@Composable
private fun StatPlate(label: String, value: String, modifier: Modifier = Modifier) {
    val colors = paperInk
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(Radius.control))
            .background(colors.surfaceAlt)
            .padding(vertical = Space.sm, horizontal = Space.xs),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(text = value, style = BooklitType.heading, color = colors.ink)
        SpacerH(2.dp)
        Text(text = label.uppercase(), style = BooklitType.label, color = colors.inkMute)
    }
}

private fun formatClock(seconds: Long): String {
    val minutes = seconds / 60
    val rest = seconds % 60
    return "%02d:%02d".format(minutes, rest)
}
