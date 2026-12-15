using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

using System.Text.Json.Nodes;

namespace Booklit.Windows;

/// <summary>
/// The honest session on Windows: open the book, read, come back.
///
/// Nothing here asks how long you read — the stopwatch started when you entered
/// the page you opened on. When you finish, the pages and the two lines you
/// typed go to the server, which decides the tier and the Honest Rate. A session
/// can be clean, credited, and still unverified: only a live page scan makes it
/// verified, and a typed line can never settle a duel.
/// </summary>
public static class SessionDialog
{
    private const long MinimumSeconds = 60;

    /// <summary>Step one: the page you are opening on, and its first line.</summary>
    public static async Task StartAsync(XamlRoot root, Book book)
    {
        if (!App.Api.IsSignedIn)
        {
            MainWindow.Shell?.ShowAuth();
            return;
        }
        if (SessionRunner.Active)
        {
            MainWindow.Shell?.ShowSessionBar();
            return;
        }

        var startPage = new TextBox
        {
            Text = Math.Max(1, book.CurrentPage + 1).ToString(),
            Style = (Style)Application.Current.Resources["InkTextBox"],
            Header = "Page you are opening on",
        };
        var firstLine = new TextBox
        {
            Style = (Style)Application.Current.Resources["InkTextBox"],
            Header = "First line on that page",
            PlaceholderText = "Type what you can see — this is evidence, not a scan",
            TextWrapping = TextWrapping.Wrap,
            AcceptsReturn = false,
        };

        var medium = new ComboBox { Header = "What are you reading on?", MinWidth = 220 };
        medium.Items.Add("Paper book");
        medium.Items.Add("E-reader");
        // The book already knows. Starting an e-book in paper mode asks for a
        // photograph of a screen, which is the one thing the seal exists to avoid.
        medium.SelectedIndex = book.IsEbookByDefault ? 1 : 0;

        var body = new StackPanel { Spacing = 8, MinWidth = 380 };
        body.Children.Add(new TextBlock
        {
            Text = book.Title,
            FontFamily = new FontFamily("Georgia"),
            FontSize = 15,
            Foreground = TodayPage.Brush("InkBrush"),
            TextWrapping = TextWrapping.Wrap,
        });
        body.Children.Add(startPage);
        body.Children.Add(firstLine);
        body.Children.Add(medium);

        PageScan? startScan = null;
        var startScanButton = new Button
        {
            Content = "Scan the page you are opening",
            HorizontalAlignment = HorizontalAlignment.Left,
        };
        var startScanNote = new TextBlock
        {
            FontSize = 10,
            Foreground = TodayPage.Brush("InkMuteBrush"),
            TextWrapping = TextWrapping.Wrap,
            Text = "A scan is what makes this session verifiable. The photo is read here and deleted.",
        };
        startScanButton.Click += async (_, _) =>
        {
            startScanButton.IsEnabled = false;
            startScanNote.Text = "Reading the page…";
            startScan = await PageScan.CaptureAsync();
            startScanButton.IsEnabled = true;
            startScanButton.Content = startScan is null ? "Scan the page you are opening" : "Scan again";
            startScanNote.Text = startScan is null
                ? PageScan.UnavailableMessage
                : $"Scanned page {startScan.DetectedPage?.ToString() ?? "—"} · {(startScan.Text.Length > 40 ? startScan.Text[..40] + "…" : startScan.Text)}";
        };
        body.Children.Add(startScanButton);
        body.Children.Add(startScanNote);

        // An e-reader cannot be photographed, and this dialog will not pretend it can.
        void ApplyMedium()
        {
            var ereader = medium.SelectedIndex == 1;
            startScanButton.Visibility = ereader ? Visibility.Collapsed : Visibility.Visible;
            startScanNote.Text = ereader
                ? "An e-reader is sealed by pages turned in the app while the window is in front."
                : "A scan is what makes this session verifiable. The photo is read here and deleted.";
        }
        medium.SelectionChanged += (_, _) => ApplyMedium();
        // The book's own medium is preselected, so apply it before the reader
        // touches anything — otherwise an e-book opens with a camera prompt on it.
        ApplyMedium();
        body.Children.Add(new TextBlock
        {
            Text = "The clock starts now. Come back and finish when you stop reading.",
            FontSize = 10,
            Foreground = TodayPage.Brush("InkMuteBrush"),
            TextWrapping = TextWrapping.Wrap,
        });

        var dialog = new ContentDialog
        {
            Title = "Open the book",
            Content = body,
            PrimaryButtonText = "Start reading",
            CloseButtonText = "Not now",
            DefaultButton = ContentDialogButton.Primary,
            XamlRoot = root,
        };

        if (await dialog.ShowAsync() != ContentDialogResult.Primary) return;

        var page = int.TryParse(startPage.Text, out var parsed) ? Math.Max(1, parsed) : Math.Max(1, book.CurrentPage + 1);
        SessionRunner.Begin(book, page, firstLine.Text.Trim());
        var live = SessionRunner.Current!;
        live.Medium = medium.SelectedIndex == 1 ? "ebook" : "physical";
        live.StartScan = live.IsEreader ? null : startScan;

        // Ask for the passage check now, while the reader is still holding the
        // book: the question comes from a page they photographed, and the answer
        // expires, so it cannot be looked up after the reading is done.
        var check = await App.Api.ComprehensionChallengeAsync(book.Id, page + 1);
        if (check is not null)
        {
            var prompt = check["prompt"]?.GetValue<string>();
            var token = check["token"]?.GetValue<string>();
            var options = check["options"]?.AsArray();
            if (!string.IsNullOrWhiteSpace(prompt) && !string.IsNullOrWhiteSpace(token) && options is not null)
            {
                live.CheckPrompt = prompt;
                live.CheckToken = token;
                live.CheckPage = check["page"]?.GetValue<int>();
                foreach (var option in options)
                {
                    if (option is not null) live.CheckOptions.Add(option.GetValue<string>());
                }
                if (live.CheckOptions.Count < 2)
                {
                    live.CheckPrompt = null;
                    live.CheckToken = null;
                    live.CheckOptions.Clear();
                }
            }
        }

        MainWindow.Shell?.ShowSessionBar();
    }

    /// <summary>Step two: the page you closed on, its last line, then the server's verdict.</summary>
    public static async Task FinishAsync(XamlRoot root, Func<Task>? onSaved = null)
    {
        var live = SessionRunner.Current;
        if (live is null) return;

        if (!App.Api.IsSignedIn)
        {
            MainWindow.Shell?.ShowAuth();
            return;
        }

        var endPage = new TextBox
        {
            Text = live.IsEreader
                ? live.PageNow.ToString()
                : Math.Min(live.StartPage + 12, Math.Max(live.Book.PageCount, live.StartPage + 1)).ToString(),
            Style = (Style)Application.Current.Resources["InkTextBox"],
            Header = "Page you stopped on",
        };
        var lastLine = new TextBox
        {
            Style = (Style)Application.Current.Resources["InkTextBox"],
            Header = "Last line on that page",
            PlaceholderText = "The last sentence you read",
            TextWrapping = TextWrapping.Wrap,
        };
        var clock = new TextBlock
        {
            Text = live.IsEreader
                ? $"{live.CreditedMinutes:0.0} minutes credited · {live.PageTurns.Count} pages turned · {live.ProbesPassed}/{live.ProbesAsked} timed checks"
                : $"{live.ClockLabel} on the clock · {live.Minutes:0.0} minutes",
            FontFamily = new FontFamily("Consolas"),
            FontSize = 11,
            Foreground = TodayPage.Brush("InkSoftBrush"),
        };

        var body = new StackPanel { Spacing = 8, MinWidth = 380 };
        body.Children.Add(new TextBlock
        {
            Text = live.Book.Title,
            FontFamily = new FontFamily("Georgia"),
            FontSize = 15,
            Foreground = TodayPage.Brush("InkBrush"),
            TextWrapping = TextWrapping.Wrap,
        });
        body.Children.Add(clock);

        PageScan? endScan = null;
        var endScanButton = new Button
        {
            Content = "Scan the page you closed on",
            HorizontalAlignment = HorizontalAlignment.Left,
        };
        var endScanNote = new TextBlock
        {
            FontSize = 10,
            Foreground = TodayPage.Brush("InkMuteBrush"),
            TextWrapping = TextWrapping.Wrap,
            Text = "Scanning both ends is what earns the verified tier.",
        };
        endScanButton.Click += async (_, _) =>
        {
            endScanButton.IsEnabled = false;
            endScanNote.Text = "Reading the page…";
            endScan = await PageScan.CaptureAsync();
            endScanButton.IsEnabled = true;
            endScanButton.Content = endScan is null ? "Scan the page you closed on" : "Scan again";
            if (endScan is not null && endScan.DetectedPage is int detected)
            {
                endPage.Text = detected.ToString();
            }
            endScanNote.Text = endScan is null
                ? PageScan.UnavailableMessage
                : $"Scanned page {endScan.DetectedPage?.ToString() ?? "—"} · {(endScan.Text.Length > 40 ? endScan.Text[..40] + "…" : endScan.Text)}";
        };
        body.Children.Add(endPage);
        body.Children.Add(lastLine);
        if (!live.IsEreader)
        {
            body.Children.Add(endScanButton);
            body.Children.Add(endScanNote);
        }

        // An e-reader closes with recall anchors, not with a photograph.
        var anchorBox = new TextBox
        {
            Style = (Style)Application.Current.Resources["InkTextBox"],
            Header = "Opening words of a page you finished",
            PlaceholderText = "A few words, from memory",
        };
        var anchorButton = new Button { Content = "Save the words", HorizontalAlignment = HorizontalAlignment.Left };
        var anchorNote = new TextBlock
        {
            FontSize = 10,
            Foreground = TodayPage.Brush("InkMuteBrush"),
            TextWrapping = TextWrapping.Wrap,
            Text = "The same words cannot come from two different pages. Say what you read, not what you see.",
        };
        anchorButton.Click += (_, _) =>
        {
            var typed = anchorBox.Text;
            if (live.RecordAnchor(typed))
            {
                anchorBox.Text = string.Empty;
                anchorNote.Text = $"Saved · {live.Anchors.Count} page(s) recalled.";
            }
            else
            {
                anchorNote.Text = live.SealNote ?? "A few words, not one.";
            }
        };
        if (live.IsEreader)
        {
            body.Children.Add(anchorBox);
            body.Children.Add(anchorButton);
            body.Children.Add(anchorNote);
        }

        // Reading aloud. Windows listens with its own recogniser, so the words —
        // not the audio — are what reach the server, and the server signs the
        // verdict. If this machine has no speech pack, the check simply does not
        // happen: no receipt, no penalty.
        var voiceButton = new Button
        {
            Content = "Read the line aloud",
            HorizontalAlignment = HorizontalAlignment.Left,
        };
        var voiceNote = new TextBlock
        {
            FontSize = 10,
            Foreground = TodayPage.Brush("InkMuteBrush"),
            TextWrapping = TextWrapping.Wrap,
            Text = "Say the last line you read, out loud, at your reading pace. That is a voice, not a timer.",
        };
        voiceButton.Click += async (_, _) =>
        {
            voiceButton.IsEnabled = false;
            voiceNote.Text = "Listening…";
            try
            {
                var spoken = await ListenAsync();
                if (string.IsNullOrWhiteSpace(spoken))
                {
                    voiceNote.Text = "Nothing was heard. Check the microphone and read again.";
                    return;
                }
                var expected = string.IsNullOrWhiteSpace(lastLine.Text) ? live.StartLine : lastLine.Text.Trim();
                var result = await App.Api.VoiceCheckAsync(live.Book.Id, expected, spoken, 8);
                var verdict = result?["result"]?.GetValue<string>();
                var receipt = result?["receipt"]?.GetValue<string>();
                live.VoiceReceipt = string.IsNullOrWhiteSpace(receipt) ? null : receipt;
                live.VoiceNote = verdict switch
                {
                    "pass" => "Heard, at a reading pace. The server signed the check.",
                    "fail" => "That did not match the line you typed.",
                    _ => result is null
                        ? "This machine could not judge the check, so it will not count against you."
                        : "Heard you, but could not match the words. Read the whole line.",
                };
                voiceNote.Text = live.VoiceNote;
            }
            catch (Exception ex)
            {
                voiceNote.Text = ex.Message;
            }
            finally
            {
                voiceButton.IsEnabled = true;
            }
        };
        body.Children.Add(voiceButton);
        body.Children.Add(voiceNote);

        // The passage check the server set at the start. Leaving it alone costs
        // nothing; answering from the page earns trust, and only the server knows
        // which choice is the word that was on it.
        if (live.CheckPrompt is not null)
        {
            var checkCard = new StackPanel { Spacing = 6 };
            checkCard.Children.Add(new TextBlock
            {
                Text = "PASSAGE CHECK",
                FontSize = 9,
                CharacterSpacing = 60,
                Foreground = TodayPage.Brush("BrassBrush"),
            });
            checkCard.Children.Add(new TextBlock
            {
                Text = live.CheckPrompt,
                FontSize = 12,
                Foreground = TodayPage.Brush("InkBrush"),
                TextWrapping = TextWrapping.Wrap,
            });
            for (var index = 0; index < live.CheckOptions.Count; index += 1)
            {
                var choiceIndex = index;
                var option = new RadioButton
                {
                    Content = live.CheckOptions[index],
                    GroupName = "passage-check",
                    FontSize = 12,
                };
                option.Checked += (_, _) => live.CheckChoice = choiceIndex;
                checkCard.Children.Add(option);
            }
            checkCard.Children.Add(new TextBlock
            {
                Text = $"From page {live.CheckPage?.ToString() ?? "—"}, which you scanned. Answer it or leave it — the server marks it.",
                FontSize = 10,
                Foreground = TodayPage.Brush("InkMuteBrush"),
                TextWrapping = TextWrapping.Wrap,
            });
            body.Children.Add(checkCard);
        }

        // Possession: a page Booklit remembers, not a page you are holding.
        string? challengeReceipt = null;
        string? challengeToken = null;
        var challengeButton = new Button
        {
            Content = "Prove possession",
            HorizontalAlignment = HorizontalAlignment.Left,
        };
        var challengeNote = new TextBlock
        {
            FontSize = 10,
            Foreground = TodayPage.Brush("InkMuteBrush"),
            TextWrapping = TextWrapping.Wrap,
            Text = "Booklit may ask for a page you already turned. Photograph the page it names.",
        };
        challengeButton.Click += async (_, _) =>
        {
            challengeButton.IsEnabled = false;
            try
            {
                if (challengeToken is null)
                {
                    challengeNote.Text = "Asking which page to prove…";
                    var challenge = await App.Api.RequestChallengeAsync(live.Book);
                    if (challenge is null)
                    {
                        challengeNote.Text = "Read a little further first — there is no recorded page to check yet.";
                        return;
                    }
                    challengeToken = challenge.Value.Token;
                    challengeButton.Content = $"Scan page {challenge.Value.Page?.ToString() ?? "already turned"}";
                    challengeNote.Text = "Hold the book up to the camera and press the button again.";
                    return;
                }

                challengeNote.Text = "Reading the page…";
                var scan = await PageScan.CaptureAsync();
                if (scan is null)
                {
                    challengeNote.Text = PageScan.UnavailableMessage;
                    return;
                }
                var (passed, message) = await App.Api.AnswerChallengeAsync(challengeToken, scan);
                if (passed)
                {
                    challengeReceipt = message;
                    challengeButton.Content = "Possession answered";
                    challengeButton.IsEnabled = false;
                    challengeNote.Text = "Answered — this book is provably yours. +5 trust.";
                }
                else
                {
                    challengeNote.Text = message ?? "That page did not match what you read earlier.";
                    challengeToken = null;
                    challengeButton.Content = "Prove possession";
                }
            }
            catch (Exception ex)
            {
                challengeNote.Text = ex.Message;
            }
            finally
            {
                if (challengeReceipt is null) challengeButton.IsEnabled = true;
            }
        };
        if (!live.IsEreader)
        {
            body.Children.Add(challengeButton);
            body.Children.Add(challengeNote);
        }
        body.Children.Add(new TextBlock
        {
            Text = $"Started on page {live.StartPage}. Nothing is saved until the server scores it.",
            FontSize = 10,
            Foreground = TodayPage.Brush("InkMuteBrush"),
            TextWrapping = TextWrapping.Wrap,
        });

        var dialog = new ContentDialog
        {
            Title = "Close the book",
            Content = body,
            PrimaryButtonText = "Save this session",
            SecondaryButtonText = "Throw it away",
            DefaultButton = ContentDialogButton.Primary,
            XamlRoot = root,
        };

        SessionVerdict? verdict = null;
        Snapshot? snapshot = null;

        dialog.PrimaryButtonClick += async (_, args) =>
        {
            var deferral = args.GetDeferral();
            try
            {
                var target = live.IsEreader ? live.PageNow : int.TryParse(endPage.Text, out var parsed) ? parsed : 0;
                if (live.IsEreader && live.PageTurns.Count == 0)
                {
                    args.Cancel = true;
                    ShowError(body, "No page was turned, so nothing was read. Turn the page as you finish each one.");
                    return;
                }
                if (live.IsEreader && live.AnchorsDue)
                {
                    args.Cancel = true;
                    ShowError(body, "Save the opening words of the page you just finished first.");
                    return;
                }
                if (target <= live.StartPage)
                {
                    args.Cancel = true;
                    ShowError(body, "The end page has to be past the start page — that is what proves you moved.");
                    return;
                }
                if (live.ElapsedSeconds < MinimumSeconds)
                {
                    args.Cancel = true;
                    ShowError(body, $"A session has to run at least a minute. You are at {live.ElapsedSeconds}s.");
                    return;
                }

                var result = await App.Api.ScoreSessionAsync(
                    live.Book,
                    live.StartPage,
                    target,
                    live.StartLine,
                    lastLine.Text.Trim(),
                    live.StartedAt,
                    live.ElapsedSeconds,
                    live.StartScan,
                    live.IsEreader ? null : endScan,
                    challengeReceipt,
                    live.Medium,
                    live.IsEreader ? EreaderPayload(live) : null,
                    live.CheckToken is not null && live.CheckChoice is int picked
                        ? new JsonObject { ["token"] = live.CheckToken, ["chosenIndex"] = picked }
                        : null,
                    live.VoiceReceipt);

                verdict = result.Verdict;
                snapshot = result.Snapshot;
                SessionRunner.Cancel();
            }
            catch (Exception ex)
            {
                // Keep the session alive: a network failure must not eat the reading.
                args.Cancel = true;
                ShowError(body, ex.Message);
            }
            finally
            {
                deferral.Complete();
            }
        };

        var choice = await dialog.ShowAsync();
        if (choice == ContentDialogResult.Secondary)
        {
            SessionRunner.Cancel();
            MainWindow.Shell?.ShowSessionBar();
            return;
        }

        MainWindow.Shell?.ShowSessionBar();

        if (verdict is not null)
        {
            if (onSaved is not null) await onSaved();
            await ShowVerdictAsync(root, verdict, snapshot);
        }
        // Otherwise the dialog is still open with the clock running: nothing was lost.
    }

    /// <summary>The receipt. It says what the server decided, in the server's words.</summary>
    public static async Task ShowVerdictAsync(XamlRoot root, SessionVerdict verdict, Snapshot? snapshot = null)
    {
        var body = new StackPanel { Spacing = 8, MinWidth = 380 };

        var stamp = new Border
        {
            CornerRadius = new CornerRadius(6),
            BorderThickness = new Thickness(1),
            BorderBrush = TodayPage.Brush(verdict.Verified ? "AccentBrush" : "WarnBrush"),
            Padding = new Thickness(8, 3, 8, 3),
            HorizontalAlignment = HorizontalAlignment.Left,
            Child = new TextBlock
            {
                Text = verdict.TierLabel.ToUpperInvariant(),
                FontSize = 9,
                FontWeight = Microsoft.UI.Text.FontWeights.Bold,
                CharacterSpacing = 90,
                Foreground = TodayPage.Brush(verdict.Verified ? "AccentBrush" : "WarnBrush"),
            },
        };
        body.Children.Add(stamp);

        body.Children.Add(new TextBlock
        {
            Text = verdict.HonestyLabel,
            FontFamily = new FontFamily("Georgia"),
            FontSize = 20,
            Foreground = TodayPage.Brush("InkBrush"),
        });
        body.Children.Add(new TextBlock
        {
            Text = $"Honest Rate {verdict.HonestyBefore} → {verdict.HonestyAfter}",
            FontSize = 11,
            FontFamily = new FontFamily("Consolas"),
            Foreground = TodayPage.Brush("InkSoftBrush"),
        });

        body.Children.Add(new TextBlock
        {
            Text = $"{verdict.MinutesLogged:0.0} min logged · {verdict.WordsPerMinute} wpm observed · {verdict.ExpectedMinutes:0} min expected",
            FontSize = 11,
            Foreground = TodayPage.Brush("InkSoftBrush"),
            TextWrapping = TextWrapping.Wrap,
        });

        if (!string.IsNullOrWhiteSpace(verdict.Message))
        {
            body.Children.Add(new TextBlock
            {
                Text = verdict.Message,
                Style = (Style)Application.Current.Resources["ProseText"],
                TextWrapping = TextWrapping.Wrap,
            });
        }

        // What the server saw, in its own words: label, explanation, cure. A
        // refused session that explains itself is a coaching note, not a scolding.
        foreach (var flag in verdict.Flags)
        {
            var escalated = flag.Severity == "escalated";
            body.Children.Add(new TextBlock
            {
                Text = flag.Label,
                FontSize = 12,
                FontFamily = new FontFamily("Georgia"),
                Foreground = TodayPage.Brush(escalated ? "DangerBrush" : "WarnBrush"),
                TextWrapping = TextWrapping.Wrap,
                Margin = new Thickness(0, 6, 0, 0),
            });
            if (!string.IsNullOrWhiteSpace(flag.Explanation))
            {
                body.Children.Add(new TextBlock
                {
                    Text = flag.Explanation,
                    FontSize = 11,
                    Foreground = TodayPage.Brush("InkSoftBrush"),
                    TextWrapping = TextWrapping.Wrap,
                });
            }
            if (!string.IsNullOrWhiteSpace(flag.CureHint))
            {
                body.Children.Add(new TextBlock
                {
                    Text = flag.CureHint,
                    FontSize = 11,
                    Foreground = TodayPage.Brush("AccentBrush"),
                    TextWrapping = TextWrapping.Wrap,
                });
            }
        }

        if (verdict.StrikeIssued)
        {
            body.Children.Add(new TextBlock
            {
                Text = "A strike was recorded. Ten clean sessions take one back.",
                FontSize = 11,
                Foreground = TodayPage.Brush("DangerBrush"),
                TextWrapping = TextWrapping.Wrap,
            });
        }

        body.Children.Add(new TextBlock
        {
            Text = verdict.HasLineEvidence
                ? "The lines you typed are recorded as evidence. They cannot make this verified, and they cannot settle a duel — a duel needs a live page scan at both ends."
                : "No lines were typed, so this session has no page evidence. Scan the pages in the web app to have a session verified.",
            FontSize = 10,
            Foreground = TodayPage.Brush("InkMuteBrush"),
            TextWrapping = TextWrapping.Wrap,
        });

        if (snapshot is not null)
        {
            body.Children.Add(new TextBlock
            {
                Text = $"{snapshot.Books.Count} books · {snapshot.Sessions.Count} sessions · {snapshot.VerifiedSessions} verified",
                FontSize = 10,
                FontFamily = new FontFamily("Consolas"),
                Foreground = TodayPage.Brush("InkMuteBrush"),
                TextWrapping = TextWrapping.Wrap,
            });
        }

        var dialog = new ContentDialog
        {
            Title = "Your session",
            Content = new ScrollViewer { Content = body, MaxHeight = 460 },
            CloseButtonText = "Done",
            XamlRoot = root,
        };
        await dialog.ShowAsync();
    }

    /// <summary>
    /// What an e-reader session can prove: foreground seconds, the pages turned,
    /// the words recalled from them, and how the timed checks went. The server
    /// judges these with the same rules as the phone and the website.
    /// </summary>
    private static JsonObject EreaderPayload(LiveSession live)
    {
        var turns = new JsonArray();
        foreach (var turn in live.PageTurns)
        {
            turns.Add(new JsonObject { ["at"] = turn.At, ["page"] = turn.Page });
        }
        var anchors = new JsonArray();
        foreach (var anchor in live.Anchors)
        {
            anchors.Add(new JsonObject { ["page"] = anchor.Page, ["at"] = anchor.At, ["text"] = anchor.Text });
        }
        return new JsonObject
        {
            ["wallSeconds"] = live.ElapsedSeconds,
            ["foregroundSeconds"] = live.ForegroundSeconds,
            ["pageTurns"] = turns,
            ["anchors"] = anchors,
            ["probes"] = new JsonObject { ["asked"] = live.ProbesAsked, ["passed"] = live.ProbesPassed },
        };
    }

    /// <summary>
    /// Listen for one line, using Windows' own dictation engine. Returns null when
    /// the machine has no speech recogniser for the reader's language — an honest
    /// "this device cannot listen", not a failed check.
    /// </summary>
    private static async Task<string?> ListenAsync()
    {
        try
        {
            var recognizer = new global::Windows.Media.SpeechRecognition.SpeechRecognizer();
            try
            {
                await recognizer.CompileConstraintsAsync();
                var result = await recognizer.RecognizeAsync();
                return result.Status == global::Windows.Media.SpeechRecognition.SpeechRecognitionResultStatus.Success
                    ? result.Text
                    : null;
            }
            finally
            {
                recognizer.Dispose();
            }
        }
        catch
        {
            return null;
        }
    }

    private static void ShowError(Panel host, string message)
    {
        host.Children.Add(new TextBlock
        {
            Text = message,
            FontSize = 11,
            Foreground = TodayPage.Brush("DangerBrush"),
            TextWrapping = TextWrapping.Wrap,
        });
    }
}
