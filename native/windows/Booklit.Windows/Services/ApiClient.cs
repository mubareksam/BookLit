using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Booklit.Windows;

/// <summary>Where the session lives: DPAPI, per user, never a plain file.</summary>
public sealed class SessionStore
{
    private readonly string _path;

    public SessionStore()
    {
        var folder = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Booklit");
        Directory.CreateDirectory(folder);
        _path = Path.Combine(folder, "session.bin");
    }

    public string DefaultBaseUrl =>
        Environment.GetEnvironmentVariable("BOOKLIT_APP_URL")?.TrimEnd('/') is { Length: > 0 } url
            ? url
            : "https://booklit-ozp0.onrender.com";

    public (string? Token, string? UserId, string BaseUrl) Load()
    {
        if (!File.Exists(_path)) return (null, null, DefaultBaseUrl);
        try
        {
            var protectedBytes = File.ReadAllBytes(_path);
            var raw = ProtectedData.Unprotect(protectedBytes, null, DataProtectionScope.CurrentUser);
            var json = JsonNode.Parse(Encoding.UTF8.GetString(raw))!.AsObject();
            return (
                json["token"]?.GetValue<string>(),
                json["userId"]?.GetValue<string>(),
                json["baseUrl"]?.GetValue<string>() ?? DefaultBaseUrl);
        }
        catch
        {
            // Corrupt or from another Windows account: treat as signed out.
            return (null, null, DefaultBaseUrl);
        }
    }

    public void Save(string? token, string? userId, string baseUrl)
    {
        var payload = new JsonObject
        {
            ["token"] = token,
            ["userId"] = userId,
            ["baseUrl"] = baseUrl,
        };
        var bytes = Encoding.UTF8.GetBytes(payload.ToJsonString());
        var protectedBytes = ProtectedData.Protect(bytes, null, DataProtectionScope.CurrentUser);
        File.WriteAllBytes(_path, protectedBytes);
    }

    public void Clear()
    {
        if (File.Exists(_path)) File.Delete(_path);
    }
}

public sealed class ApiClient
{
    private static readonly HttpClient Http = new()
    {
        Timeout = TimeSpan.FromSeconds(25),
    };

    public string BaseUrl { get; set; } = "https://booklit-ozp0.onrender.com";
    public string? Token { get; private set; }
    public string? UserId { get; private set; }

    public void UseSession(string? token, string? userId)
    {
        Token = token;
        UserId = userId;
    }

    public bool IsSignedIn => !string.IsNullOrWhiteSpace(Token);

    public async Task<AuthResult> SignInAsync(string identifier, string password)
    {
        var json = await PostAsync("/api/auth/token", new JsonObject
        {
            ["identifier"] = identifier,
            ["password"] = password,
        });
        return ParseAuth(json);
    }

    public async Task<AuthResult> RecoverAsync(string email, string code, string newPassword)
    {
        var json = await PostAsync("/api/auth/token/recover", new JsonObject
        {
            ["email"] = email,
            ["code"] = code,
            ["password"] = newPassword,
        });
        return ParseAuth(json);
    }

    public async Task<AuthResult> RegisterAsync(string email, string username, string displayName, string password)
    {
        await PostAsync("/api/auth/register", new JsonObject
        {
            ["email"] = email,
            ["username"] = username,
            ["displayName"] = displayName,
            ["password"] = password,
            ["goalType"] = "minutes_day",
            ["goalTarget"] = 30,
            ["preferredGenres"] = new JsonArray("general_nonfiction", "literary_fiction"),
        });
        // Registration answers with a cookie the desktop app never uses; exchange
        // the same credentials for a bearer token instead.
        return await SignInAsync(email, password);
    }

    public async Task<Snapshot> GetSnapshotAsync()
    {
        var json = await GetAsync("/api/sync");
        return Snapshot.From(JsonNodeToElement(json["syncedSnapshot"]));
    }

    /// <summary>
    /// The server's shortlist of readers and books for this reader.
    /// Ranked server-side from their own shelf, so the desktop gets the same
    /// answers as the browser and the phone.
    /// </summary>
    public async Task<Discovery> GetDiscoveryAsync(int limit = 8)
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in to see who reads like you.");
        var json = await GetAsync($"/api/discover?limit={limit}");
        var element = JsonNodeToElement(json)
            ?? throw new ApiException(500, "The server did not return a shortlist.");
        return Discovery.From(element);
    }

    /// <summary>The challenges the server is keeping score for, with my own share of each.</summary>
    public async Task<IReadOnlyList<ChallengeRow>> GetChallengesAsync()
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in to enter the arena.");
        var json = await GetAsync("/api/challenges");
        var element = JsonNodeToElement(json)
            ?? throw new ApiException(500, "The server did not return the arena.");
        var rows = new List<ChallengeRow>();
        if (element.TryGetProperty("challenges", out var items) && items.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in items.EnumerateArray().Where(one => one.ValueKind == JsonValueKind.Object))
            {
                rows.Add(ChallengeRow.From(item, UserId));
            }
        }
        return rows;
    }

    /// <summary>Enter a challenge. The server records the membership; the app only asks.</summary>
    public async Task<bool> JoinChallengeAsync(string challengeId)
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in to enter the arena.");
        var json = await PostAsync("/api/challenges", new JsonObject
        {
            ["action"] = "join",
            ["challengeId"] = challengeId,
        });
        return json["joined"]?.GetValue<bool>() ?? false;
    }

    /// <summary>The duels I am in, was invited to, or could take up.</summary>
    public async Task<IReadOnlyList<DuelRow>> GetDuelsAsync()
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in to see your duels.");
        var json = await GetAsync("/api/duels");
        var element = JsonNodeToElement(json)
            ?? throw new ApiException(500, "The server did not return your duels.");
        var rows = new List<DuelRow>();
        if (element.TryGetProperty("duels", out var items) && items.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in items.EnumerateArray().Where(one => one.ValueKind == JsonValueKind.Object))
            {
                rows.Add(DuelRow.From(item, UserId));
            }
        }
        return rows;
    }

    /// <summary>Accept or decline an invitation. Guards live on the server.</summary>
    public async Task<bool> AnswerDuelAsync(string duelId, bool accept)
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in to answer a duel.");
        var json = await PostAsync("/api/duels", new JsonObject
        {
            ["action"] = accept ? "accept" : "decline",
            ["duelId"] = duelId,
        });
        return json["ok"]?.GetValue<bool>() ?? true;
    }

    public async Task<IReadOnlyList<FeedEntry>> GetFeedAsync()
    {
        try
        {
            var json = await GetAsync("/api/social");
            var items = json["activityFeed"] as JsonArray ?? new JsonArray();
            return items
                .Select(item => new FeedEntry(
                    item?["actorUsername"]?.GetValue<string>() ?? "reader",
                    item?["summary"]?.GetValue<string>() ?? "",
                    item?["createdAt"]?.GetValue<string>()?.Split('T').FirstOrDefault() ?? ""))
                .ToList();
        }
        catch
        {
            return Array.Empty<FeedEntry>();
        }
    }

    public async Task<IReadOnlyList<SearchHit>> SearchAsync(string query)
    {
        var json = await GetAsync($"/api/books/search?q={Uri.EscapeDataString(query)}");
        var results = json["results"] as JsonArray ?? new JsonArray();
        return results
            .Where(r => r is not null)
            .Select(r =>
            {
                var element = JsonNodeToElement(r)!.Value;
                var genres = element.TryGetProperty("genre", out var g) && g.ValueKind == JsonValueKind.Array
                    ? g.EnumerateArray().Select(x => x.GetString() ?? "").Where(x => x.Length > 0).ToArray()
                    : new[] { "general_nonfiction" };
                return new SearchHit(
                    Reader.Text(element, "title", "Untitled"),
                    Reader.Text(element, "author", "Unknown"),
                    Reader.Text(element, "isbn"),
                    Reader.Int(element, "page_count", 300),
                    genres,
                    Math.Clamp(Reader.Int(element, "difficulty_band", 3), 1, 5),
                    Reader.Text(element, "description"));
            })
            .ToList();
    }

    public async Task<string?> MintRecoveryCodeAsync()
    {
        var json = await PostAsync("/api/auth/recovery-code", new JsonObject());
        return json["recoveryCode"]?.GetValue<string>();
    }

    /// <summary>
    /// Shelves a book. The server creates the row (and finds the existing one if
    /// this reader already has the book), so no id is invented here and the same
    /// book cannot be shelved twice under two names.
    /// </summary>
    public async Task<Snapshot> AddBookAsync(SearchHit hit, string status = "reading")
    {
        var json = await PostAsync("/api/books", new JsonObject
        {
            ["action"] = "add",
            ["title"] = hit.Title,
            ["author"] = hit.Author,
            ["isbn"] = string.IsNullOrWhiteSpace(hit.Isbn) ? null : hit.Isbn,
            ["pageCount"] = hit.PageCount,
            ["genre"] = new JsonArray(hit.Genre.Select(g => (JsonNode?)g).ToArray()),
            ["difficulty"] = hit.Difficulty,
            ["description"] = hit.Description,
            ["status"] = status,
        });
        if (json?["book"] is null) throw new ApiException(500, "The server did not return the book.");
        return await GetSnapshotAsync();
    }

    /// <summary>
    /// Changes a book's status, page or rating. Only the fields sent are merged,
    /// so the word count the pace model reads is never overwritten with nothing.
    /// </summary>
    public async Task<Snapshot> UpdateBookAsync(
        string bookId,
        string? status = null,
        int? currentPage = null,
        int? rating = null)
    {
        var body = new JsonObject { ["action"] = "update", ["bookId"] = bookId };
        if (status is not null) body["status"] = status;
        if (currentPage is not null) body["currentPage"] = currentPage.Value;
        if (rating is not null) body["rating"] = rating.Value;
        await PostAsync("/api/books", body);
        return await GetSnapshotAsync();
    }

    /// <summary>Takes a book off the shelf, and off the waiting pile with it.</summary>
    public async Task<Snapshot> RemoveBookAsync(string bookId)
    {
        await PostAsync("/api/books", new JsonObject { ["action"] = "remove", ["bookId"] = bookId });
        return await GetSnapshotAsync();
    }

    /// <summary>
    /// Which earlier page does Booklit want proved?
    ///
    /// The page is chosen server-side from this reader's own transcripts, inside a
    /// signed token, so the app cannot pick a page it happens to have open.
    /// Returns null when there is nothing to check yet.
    /// </summary>
    public async Task<(string Token, int? Page)?> RequestChallengeAsync(Book book)
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in first.");
        var json = await GetAsync($"/api/verify/scan-challenge?bookId={Uri.EscapeDataString(book.Id)}");
        if (!(json?["available"]?.GetValue<bool>() ?? false)) return null;
        var token = json?["token"]?.GetValue<string>();
        if (string.IsNullOrWhiteSpace(token)) return null;
        int? page = json?["page"] is JsonNode node && int.TryParse(node.ToString(), out var parsed)
            ? parsed
            : null;
        return (token!, page);
    }

    /// <summary>Send the photograph's numbers as an answer.</summary>
    public async Task<(bool Passed, string? Message)> AnswerChallengeAsync(
        string challengeToken,
        PageScan scan)
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in first.");
        var json = await PostAsync("/api/verify/scan-challenge", new JsonObject
        {
            ["token"] = challengeToken,
            ["detectedPage"] = scan.DetectedPage is int page ? JsonValue.Create(page) : null,
            ["observedText"] = scan.Text,
            ["ocrConfidence"] = scan.Confidence,
            ["geometry"] = new JsonObject
            {
                ["pagePlanes"] = scan.PagePlanes,
                ["spineCurvature"] = scan.SpineCurvature,
                ["edgeFlatness"] = scan.EdgeFlatness,
                ["glareRatio"] = scan.GlareRatio,
                ["textLineSkew"] = scan.TextLineSkew,
            },
        });
        var passed = json?["passed"]?.GetValue<bool>() ?? false;
        var message = json?["message"]?.GetValue<string>()
            ?? json?["receipt"]?.GetValue<string>();
        return (passed, message);
    }

    /// <summary>
    /// The scan, as the shared route expects it: a page (or nothing), the words,
    /// and the five measurements of the paper.
    /// </summary>
    private static JsonObject ScanJson(PageScan scan) => new()
    {
        ["detectedPage"] = scan.DetectedPage is int page ? JsonValue.Create(page) : null,
        ["observedText"] = scan.Text,
        ["ocrConfidence"] = scan.Confidence,
        ["geometry"] = new JsonObject
        {
            ["pagePlanes"] = scan.PagePlanes,
            ["spineCurvature"] = scan.SpineCurvature,
            ["edgeFlatness"] = scan.EdgeFlatness,
            ["glareRatio"] = scan.GlareRatio,
            ["textLineSkew"] = scan.TextLineSkew,
        },
    };

    /// <summary>
    /// Score a session on the server, then store what it returned.
    ///
    /// The desktop client used to build its own session row with
    /// `verified: false, trust_score: 740` — a placeholder dressed as a score.
    /// Now it sends evidence (pages, the stopwatch it kept, the two lines the
    /// reader typed) to `/api/sessions/score`, and the same engine the website
    /// runs decides the tier and the Honest Rate. A typed line is not a camera
    /// scan: the session can be clean, credited and still unverified.
    /// </summary>
    /// <summary>
    /// The voice check.
    ///
    /// Windows listens through its own speech recogniser — the transcript is what
    /// leaves this machine, never the audio — and the server compares it with the
    /// line the reader says they read, measures the rate, and signs a receipt that
    /// session scoring will believe. No receipt means no check, and no check means
    /// no credit and no penalty.
    /// </summary>
    public async Task<JsonObject?> VoiceCheckAsync(
        string bookId,
        string expectedText,
        string transcript,
        int durationSeconds)
    {
        if (!IsSignedIn) return null;
        try
        {
            using var form = new MultipartFormDataContent();
            form.Add(new StringContent(bookId), "bookId");
            form.Add(new StringContent(expectedText), "expectedText");
            form.Add(new StringContent(transcript), "transcript");
            form.Add(new StringContent(durationSeconds.ToString()), "durationSeconds");
            using var request = new HttpRequestMessage(HttpMethod.Post, BaseUrl + "/api/verify-speech")
            {
                Content = form,
            };
            Authenticate(request);
            using var response = await Http.SendAsync(request);
            if (!response.IsSuccessStatusCode) return null;
            var text = await response.Content.ReadAsStringAsync();
            return JsonNode.Parse(text) as JsonObject;
        }
        catch
        {
            // No microphone, no speech pack, no server: the check simply did not
            // happen, which is not the reader's fault and costs nothing.
            return null;
        }
    }

    /// <summary>
    /// The passage check: one sentence from a page this reader scanned, three
    /// choices, and a signed token holding the answer. Null means the server had
    /// nothing to ask about, which is not a miss.
    /// </summary>
    public async Task<JsonObject?> ComprehensionChallengeAsync(string bookId, int page)
    {
        if (!IsSignedIn) return null;
        try
        {
            var json = await PostAsync("/api/verify/comprehension-challenge", new JsonObject
            {
                ["bookId"] = bookId,
                ["page"] = page,
            });
            return json as JsonObject;
        }
        catch
        {
            // 409 no reference, 404 no book, offline: no question either way.
            return null;
        }
    }

    public async Task<(Snapshot Snapshot, SessionVerdict Verdict)> ScoreSessionAsync(
        Book book,
        int startPage,
        int endPage,
        string startLine,
        string endLine,
        DateTimeOffset startedAt,
        long monotonicSeconds,
        PageScan? startScan = null,
        PageScan? endScan = null,
        string? challengeReceipt = null,
        string medium = "physical",
        JsonObject? ereader = null,
        JsonObject? comprehension = null,
        string? voiceReceipt = null)
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in to log a session.");
        if (endPage <= startPage)
        {
            throw new ApiException(400, "An end page past the start page is what proves you moved.");
        }

        var json = await PostAsync("/api/sessions/score", new JsonObject
        {
            ["bookId"] = book.Id,
            ["medium"] = medium,
            ["startPage"] = startPage,
            ["endPage"] = endPage,
            ["startedAt"] = startedAt.ToString("o"),
            ["endedAt"] = DateTimeOffset.UtcNow.ToString("o"),
            ["monotonicSeconds"] = monotonicSeconds,
            ["startLine"] = startLine,
            ["endLine"] = endLine,
            ["notes"] = "",
        });

        // A typed line is evidence; a scan is more. When the reader scanned, the
        // words and the five geometry numbers travel with the session and the
        // same engine that grades the website grades this desktop app.
        if (startScan is not null) json["startScan"] = ScanJson(startScan);
        if (endScan is not null) json["endScan"] = ScanJson(endScan);
        if (!string.IsNullOrWhiteSpace(challengeReceipt)) json["challengeReceipt"] = challengeReceipt;
        // An e-reader session travels with its page turns and foreground seconds;
        // the server seals it, this app never scores itself.
        if (ereader is not null) json["ereader"] = ereader;
        // The token, not a verdict: the server decides whether the choice was the
        // word on the page, and this app never marks its own homework.
        if (comprehension is not null) json["comprehension"] = comprehension;
        // The signed receipt from the voice check, if one was taken. The server
        // reads the verdict out of it; this app never says "I passed".
        if (!string.IsNullOrWhiteSpace(voiceReceipt)) json["voiceReceipt"] = voiceReceipt;

        var session = json["session"] as JsonObject
            ?? throw new ApiException(500, "The server did not return a session.");
        var scoredBook = json["book"] as JsonObject
            ?? throw new ApiException(500, "The server did not return the book.");

        var now = DateTimeOffset.UtcNow.ToString("o");
        var items = new JsonArray(
            SyncItem(Text(session, "id"), "session", (JsonObject)session.DeepClone(), now),
            SyncItem(Text(scoredBook, "id"), "book", (JsonObject)scoredBook.DeepClone(), now));

        if (json["verificationEvents"] is JsonArray events)
        {
            foreach (var node in events)
            {
                if (node is JsonObject evt)
                {
                    items.Add(SyncItem(Text(evt, "id"), "verification_event", (JsonObject)evt.DeepClone(), now));
                }
            }
        }

        await PushAsync(items);

        var verdictJson = json["verdict"] as JsonObject ?? new JsonObject();
        var flags = new List<VerdictFlag>();
        if (verdictJson["flags"] is JsonArray flagArray)
        {
            foreach (var flag in flagArray)
            {
                if (flag is not JsonObject entry) continue;
                var code = Text(entry, "code");
                var label = Text(entry, "label");
                flags.Add(new VerdictFlag(
                    code,
                    string.IsNullOrWhiteSpace(label) ? code : label,
                    Text(entry, "explanation"),
                    Text(entry, "cureHint"),
                    Text(entry, "severity") is { Length: > 0 } severity ? severity : "soft"));
            }
        }

        var verdict = new SessionVerdict(
            Verified: Flag(verdictJson, "verified"),
            Tier: Text(verdictJson, "tier") is { Length: > 0 } tier ? tier : "none",
            TrustScore: Number(verdictJson, "trustScore"),
            Message: Text(verdictJson, "message"),
            HonestyBefore: Number(verdictJson, "honestyBefore"),
            HonestyAfter: Number(verdictJson, "honestyAfter"),
            HonestyDelta: Number(verdictJson, "honestyDelta"),
            MinutesLogged: Decimal(verdictJson, "minutesLogged"),
            WordsPerMinute: Number(verdictJson, "wordsPerMinute"),
            ExpectedMinutes: Decimal(verdictJson, "expectedMinutes"),
            ChallengeEligible: Flag(verdictJson, "challengeEligible"),
            StrikeIssued: Flag(verdictJson, "strikeIssued"),
            HasLineEvidence: Flag(verdictJson, "hasLineEvidence"),
            Flags: flags);

        return (await GetSnapshotAsync(), verdict);
    }

    /// <summary>A sticky or a page note, pushed through the same sync queue as the web desk.</summary>
    public async Task SaveNoteAsync(Note note)
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in to keep notes.");
        var now = DateTimeOffset.UtcNow.ToString("o");
        var payload = new JsonObject
        {
            ["id"] = note.Id,
            ["user_id"] = UserId,
            ["kind"] = note.Kind,
            ["title"] = note.Title,
            ["body"] = note.Body,
            ["color"] = note.Color,
            ["book_id"] = note.BookId is { Length: > 0 } bookId ? JsonValue.Create(bookId) : null,
            ["page"] = note.Page is { } page ? JsonValue.Create(page) : null,
            ["pinned"] = note.Pinned,
            ["created_at"] = note.CreatedAt,
            ["updated_at"] = now,
        };
        await PushAsync(new JsonArray(SyncItem(note.Id, "note", payload, now)));
    }

    /// <summary>
    /// Write this reader's own page: name, a few words, who may see it, and the
    /// daily goal. One `profile` upsert through `/api/sync` — the same route the
    /// website writes, so a change here is a change there and on the phone.
    /// </summary>
    public async Task SaveProfileAsync(Reader reader, string displayName, string bio, string visibility, int goalTarget)
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in to edit your page.");
        var now = DateTimeOffset.UtcNow.ToString("o");
        var payload = reader.ToPatch(displayName, bio, visibility, goalTarget);
        await PushAsync(new JsonArray(SyncItem(reader.Id, "profile", payload, now)));
    }

    public async Task DeleteNoteAsync(string noteId)
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in to delete a note.");
        var now = DateTimeOffset.UtcNow.ToString("o");
        var payload = new JsonObject { ["id"] = noteId };
        await PushAsync(new JsonArray(SyncItem(noteId, "note", payload, now, delete: true)));
    }

    private static string Text(JsonObject json, string key) =>
        json[key] is JsonValue value && value.TryGetValue<string>(out var text) ? text : "";

    private static int Number(JsonObject json, string key) =>
        json[key] is JsonValue value && value.TryGetValue<double>(out var number)
            ? (int)Math.Round(number)
            : 0;

    private static double Decimal(JsonObject json, string key) =>
        json[key] is JsonValue value && value.TryGetValue<double>(out var number) ? number : 0;

    private static bool Flag(JsonObject json, string key) =>
        json[key] is JsonValue value && value.TryGetValue<bool>(out var flag) && flag;

    private JsonObject SyncItem(string id, string entity, JsonObject payload, string now, bool delete = false) => new()
    {
        ["id"] = id,
        ["user_id"] = UserId,
        ["entity"] = entity,
        ["operation"] = delete ? "delete" : "upsert",
        ["payload"] = payload,
        ["created_at"] = now,
        ["attempts"] = 0,
    };

    private async Task PushAsync(JsonArray items)
    {
        await PostAsync("/api/sync", new JsonObject { ["items"] = items });
    }

    private AuthResult ParseAuth(JsonNode json)
    {
        var token = json["token"]?.GetValue<string>()
            ?? throw new ApiException(500, "No session token in the response.");
        var reader = Reader.From(JsonNodeToElement(json["user"]))
            ?? throw new ApiException(500, "The server did not return your account.");
        var snapshot = Snapshot.From(JsonNodeToElement(json["snapshot"]));
        var recoveryCode = json["recoveryCode"]?.GetValue<string>();

        Token = token;
        UserId = reader.Id;
        return new AuthResult(token, reader, snapshot, recoveryCode);
    }

    private static JsonElement? JsonNodeToElement(JsonNode? node)
    {
        if (node is null) return null;
        var document = JsonDocument.Parse(node.ToJsonString());
        return document.RootElement.Clone();
    }

    /// <summary>
    /// Everything the database holds for this reader, exactly as the server sends
    /// it — the same file `/api/account/export` hands the browser and the phone.
    /// No reshaping here: an archive that the client edits is not an archive.
    /// </summary>
    public async Task<string> ExportArchiveAsync(string format = "json")
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in to export your archive.");
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, BaseUrl + $"/api/account/export?format={format}");
            Authenticate(request);
            using var response = await Http.SendAsync(request);
            var text = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode)
            {
                throw new ApiException(
                    (int)response.StatusCode,
                    "The server would not hand back your archive. Signing out and in usually means the session expired.");
            }
            return text;
        }
        catch (ApiException)
        {
            throw;
        }
        catch (Exception err)
        {
            throw new ApiException(0, $"Can't reach {Host}. Check the server address, or your connection. ({err.GetType().Name})");
        }
    }

    /// <summary>
    /// Load an archive back in. The server merges it into the signed-in account —
    /// it is the only place that knows the whole record — and answers with what
    /// it wrote, so the app can say what came back instead of "done".
    /// </summary>
    public async Task<JsonNode> ImportArchiveAsync(string archiveJson)
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in to restore an archive.");
        JsonObject? body;
        try
        {
            body = JsonNode.Parse(archiveJson) as JsonObject;
        }
        catch
        {
            throw new ApiException(400, "That file is not JSON. Choose the archive export, not a spreadsheet.");
        }
        if (body is null) throw new ApiException(400, "That file is not an archive: it has to be a JSON object.");
        return await PostAsync("/api/account/import", body);
    }

    /// <summary>
    /// Delete the account and every row attached to it. Permanent, on the server
    /// first: the shell clears its own copy only after the database has let go.
    /// </summary>
    public async Task DeleteAccountAsync()
    {
        if (!IsSignedIn) throw new ApiException(401, "Sign in first.");
        using var request = new HttpRequestMessage(HttpMethod.Delete, BaseUrl + "/api/sync");
        Authenticate(request);
        using var response = await Http.SendAsync(request);
        if (!response.IsSuccessStatusCode)
        {
            var text = await response.Content.ReadAsStringAsync();
            var message = $"The server answered {(int)response.StatusCode}.";
            try
            {
                message = JsonNode.Parse(text)?["error"]?.GetValue<string>() ?? message;
            }
            catch
            {
                // Non-JSON body: keep the status message.
            }
            throw new ApiException((int)response.StatusCode, message);
        }
        Token = null;
        UserId = null;
    }

    /// <summary>True when something answers at BaseUrl — even a 500 means a server is there.</summary>
    public async Task<bool> ProbeAsync()
    {
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, BaseUrl + "/api/auth/providers");
            Authenticate(request);
            using var response = await Http.SendAsync(request);
            return true;
        }
        catch
        {
            return false;
        }
    }

    private string Host =>
        Uri.TryCreate(BaseUrl, UriKind.Absolute, out var uri) ? uri.Host : BaseUrl;

    /// <summary>The host, without scheme or path — what a reader recognises.</summary>
    public string HostLabel => Host;

    /// <summary>
    /// A dead host used to surface as a raw HttpRequestException. Say which host
    /// failed and where to fix it, because that is the only useful next step.
    /// </summary>
    private async Task<JsonNode> GuardAsync(Func<Task<JsonNode>> call)
    {
        try
        {
            return await call();
        }
        catch (ApiException)
        {
            throw;
        }
        catch (Exception err)
        {
            throw new ApiException(0, $"Can't reach {Host}. Check the server address, or your connection. ({err.GetType().Name})");
        }
    }

    private async Task<JsonNode> GetAsync(string path) => await GuardAsync(async () =>
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, BaseUrl + path);
        Authenticate(request);
        return await SendAsync(request);
    });

    private async Task<JsonNode> PostAsync(string path, JsonObject body) => await GuardAsync(async () =>
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, BaseUrl + path)
        {
            Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json"),
        };
        Authenticate(request);
        return await SendAsync(request);
    });

    private void Authenticate(HttpRequestMessage request)
    {
        if (!string.IsNullOrWhiteSpace(Token))
        {
            request.Headers.Authorization = new("Bearer", Token);
        }
        request.Headers.Add("X-Booklit-Client", "windows");
    }

    private static async Task<JsonNode> SendAsync(HttpRequestMessage request)
    {
        using var response = await Http.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();

        if (!response.IsSuccessStatusCode)
        {
            string message = $"The server answered {(int)response.StatusCode}.";
            try
            {
                var error = JsonNode.Parse(text);
                message = error?["error"]?.GetValue<string>() ?? message;
            }
            catch
            {
                // Non-JSON error page: keep the status message.
            }
            throw new ApiException((int)response.StatusCode, message);
        }

        return string.IsNullOrWhiteSpace(text) ? new JsonObject() : JsonNode.Parse(text)!;
    }
}

public sealed class ApiException : Exception
{
    public ApiException(int status, string message) : base(message)
    {
        Status = status;
    }

    public int Status { get; }
}
