# Briefings

Briefings combines reporting about one specific subject from at least two subscribed
feeds. The AI produces a title, a compact 30–40-word intro paragraph and three
complementary bullets of 15–20 words each. Each bullet cites an original publisher article. Three distinct feeds are cited when
available; with two feeds, both appear and one repeats.

## Settings and charges

The account preference defaults on, but generation requires a successful structured
connection test against the selected provider/model. Custom server-accessible endpoints
qualify; Apple on-device AI does not. Connection tests and generation can incur provider
charges. A saved opt-out persists when credentials or providers change.

Generation runs on the persistent six-hour schedule, when enabled/configured, and through
Generate now. A successful explicit connection test also begins generation when enabled.
Turning the feature off stops subsequent calls and retains all saved history; a request
already sent may finish and save its result. Refresh only reads saved data.

A provider/key/model/endpoint revision invalidates the cached connection test. Rejected
credentials or model settings pause generation until changed or explicitly retested;
transient errors may be attempted on the next run. No account silently falls back to
another provider.

## Inputs and outcomes

Each run freezes its receipt-time window at the start. It considers unread, undismissed
articles whose `createdAt` is within the previous 24 hours, irrespective of publication
time. Any read receipt for the account excludes an article, regardless of the feed view
where it was read. Read state is checked again before sending each title batch; titles
already sent may finish processing. Missing legacy `briefedAt` fields count as unbriefed.

Classification receives IDs and titles only, in batches of at most 40 records and
8,000 serialized characters. Request-local short IDs replace Mongo IDs on the wire and
are strictly validated and mapped back before persistence. Singletons return only IDs;
their original titles supply the labels for reconciliation. This avoids generating a
subject label for every unmatched article. Classification has a 2,048-token response
limit and a two-minute deadline; generation and connection tests retain their one-minute
deadlines.

If needed, topic reconciliation compares bounded blocks across batches, including
singleton topics (at most 100 labels / 12,000 characters, with a 4,096-token response
limit and a two-minute deadline). It returns only matches; unmatched groups are preserved
locally. More batches mean more classification calls. Failed classification batches stay
unbriefed for a later run while successful batches can finish. Failed merge requests
preserve previously validated groups. Neither request is immediately retried; credential,
configuration, and rate-limit errors still stop further requests.
Vague and Promotional are browsable article buckets, not generated summaries. They stay
in the ordinary feed as well.

A qualifying topic needs at least two distinct feed IDs. Every member must have fetched
or summarized content that yields at least 200 extracted characters. Otherwise the whole
group waits. Text is capped at 12,000 characters per article and 60,000 total with a fair
allocation; no member is silently omitted. An oversized group that cannot retain 200
characters per member also waits. Deferred articles may age out of the 24-hour window.

Each Briefing attempt makes one LLM generation request: no automatic application or SDK
retry, no correction call, no individual-article summarization call. Failed or invalid
results remain unbriefed for a later scheduled or manual run. Published Briefings are
immutable: later matching coverage can create a separate Briefing.

## Persistence and API

`BriefingRun` persists the candidate snapshot, classification, per-group outcomes, counts,
errors and lease. One active run per account is enforced by a partial unique index.
Workers renew their account lease every 30 seconds, expiring after 120 seconds. Restart
resumes queued work but never replays an interrupted paid call.

`Briefing` snapshots titles, source names and URLs and has independent read state. A
unique compound multikey index on account/member article prevents duplicate membership.
Briefings are saved before article markers; subsequent runs repair missing publication
and classification markers. This works with standalone MongoDB, without transactions.
Removing a feed does not remove published Briefing snapshots.

All routes below require account authentication:

| Route | Purpose |
| --- | --- |
| `GET /me` | Adds preference, availability and connection-validation state |
| `PUT /me/briefings` | `{enabled: boolean}`; preserves saved history |
| `POST /me/llm/test` | Queues a connection test; returns `{runId}` |
| `GET /briefings` | Newest-first cursor pagination; optional `unread=1` |
| `GET /briefings/:id` | One immutable saved Briefing |
| `GET /briefings/articles?bucket=vague\|promotional` | Classified article rows |
| `PUT /briefings/:id/read` | `{isRead: boolean}`; never changes article read state |
| `POST /briefings/generate` | Queues or coalesces a run; returns `{runId}` |
| `GET /briefings/status` | Latest run, counts, error, unread count, next scheduled time |

List routes default to 30 items and cap requests at 100. Cursors include the sort timestamp
and ID. Clients poll active runs every three seconds and read idle status every minute.
Publisher links open externally. Classified article rows do not invoke summarization.

## Verification and rollout

Deploy the additive API and indexes before clients. No backfill of historical articles is
required. Existing configured accounts are connection-tested before their first run;
the normal 24-hour window applies. Native `MeResponse.briefings` is optional while servers
are upgraded. The independent 30-minute feed-fetch schedule is unchanged.

Run `pnpm build`, `pnpm --filter @a-rss/api test`, and `pnpm --filter @a-rss/web test`.
For Mongo integration coverage, point `BRIEFINGS_TEST_MONGO_URL` at an isolated test Mongo
server and run the API tests. The suite creates/drops a uniquely named database and mocks
all LLM calls. Never supply credentials for a live LLM to exercise automated tests.

Native checks: regenerate the Xcode project after adding files, then run only the
`aRSSTests` unit-test target. See `CLAUDE.md` for the supported commands and the prohibition
on agent-driven UI testing.

Developer manual checks: web, iPhone, iPad and Catalyst navigation; account toggle and
validation/error copy; Generate now progress; all three buckets; publisher source pills;
expand/collapse and explicit unread; independent feed/Briefings counts; disabled-history
access; Catalyst controls acting on the current section. Review real-provider output for
citation support, complementary bullets and sensible topic boundaries.

Run logs include account/run IDs, provider/model, duration, counts and classified error
codes. Request logs also include the phase, input count/character count, token limit and
duration, without titles, credentials or article bodies. Search, notifications, classification
overrides, audio and CarPlay are outside this version.
