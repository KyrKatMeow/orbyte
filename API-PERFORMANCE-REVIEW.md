# Orbyte API performance review

This is a source review, not a claim that every possible optimization is safe without traffic and query measurements. Items marked **Applied** were changed in this pass; **Present** were already part of the current code; **Measure** need real latency/query data before changing behavior.

## Request size and client loading

1. **Applied** Fetch 30 newest messages first on mobile instead of 48.
2. **Applied** Keep older history behind scroll pagination instead of fetching a whole channel.
3. **Present** Use timestamp cursors for live message deltas instead of refetching channel history.
4. **Applied** Persist the account shell and latest conversation page locally, then refresh in the background.
5. **Applied** Keep the cached UI visible after startup refresh exceeds three seconds.
6. **Applied** Save the local shell and open conversation every ten seconds; do not upload cache data.
7. **Applied** Show the last successful response time while reconnecting.
8. **Present** Load DMs, friends, billing, and other feature data only when those views open.
9. **Measure** Trim response fields that no web, desktop, or mobile client actually reads.
10. **Measure** Use a compact message DTO for history pages while keeping rich detail on message open.

## Worker request path

11. **Applied** Route common message/channel GET requests before optional runtime-compatibility checks.
12. **Present** Keep authentication and account restrictions ahead of protected reads.
13. **Applied** Return channel-role presentation data from the batched hydrator instead of three per-message scalar subqueries.
14. **Applied** Run independent message hydration queries concurrently.
15. **Applied** Batch poll headers and options by pages rather than querying options once per poll.
16. **Applied** Read channel, account age, and membership together for permission checks.
17. **Applied** Fetch independent role and overwrite rows concurrently.
18. **Applied** Combine the common DM legacy-repair metadata and membership probe into one query.
19. **Present** Memoize optional schema feature flags within a Worker isolate.
20. **Present** Move notification, presence, and other non-response work to `waitUntil` where supported.

## D1 query design

21. **Present** Use the partial `(channel_id, created_at)` index for active channel messages.
22. **Present** Use the partial `(conversation_id, created_at)` index for active DM messages.
23. **Present** Index reactions by message type and message ID.
24. **Present** Index poll votes by option and user.
25. **Measure** Capture `EXPLAIN QUERY PLAN` for the slowest production query shapes.
26. **Measure** Add composite indexes only when plans and query metrics show a scan or sort bottleneck.
27. **Measure** Add a role-membership composite index if role hydration is still a top D1 read.
28. **Measure** Add a notification unread index shaped around the actual read filters and sort.
29. **Measure** Replace channel unread `EXISTS` checks with an aggregate only if the indexed probes dominate latency.
30. **Measure** Replace reaction `GROUP_CONCAT` user lists with counts plus a separate current-user membership lookup if payload size dominates.
31. **Present** Use bounded `LIMIT` clauses for message history and delta reads.
32. **Present** Use batched D1 writes for multi-row message, poll, and read-state mutations.
33. **Measure** Remove redundant reads from writes only after verifying permission and notification semantics.
34. **Measure** Add a normalized server/channel summary table only if live aggregates remain expensive.
35. **Measure** Use keyset cursors `(created_at, id)` throughout if timestamp ties cause repeated delta work.

## Caching and payload delivery

36. **Present** Keep authenticated user responses `private, no-store` so one user’s data cannot leak through shared cache.
37. **Present** Use short stale-while-revalidate caching for public server pages.
38. **Measure** Cache public server metadata at the edge where it is safe and reused.
39. **Present** Serve uploaded media from the CDN/R2 path instead of embedding file bytes in API JSON.
40. **Measure** Verify Brotli/gzip response compression and actual wire-size savings at the deployed edge.
41. **Measure** Add ETags only to stable, cacheable public resources; avoid them on private per-user data.
42. **Measure** Avoid repeated profile metadata in each message if payload measurements justify a separate user map.

## Reliability and latency control

43. **Applied** Surface a visible reconnect state with the timestamp of the most recent response.
44. **Present** Keep retry and retry-after handling for transient rate limits and server errors.
45. **Measure** Add jitter to retries and background polling to avoid synchronized client bursts.
46. **Measure** Set per-endpoint response-size and row-count budgets and log budget violations.
47. **Present** Bound channel message delta reads and avoid polling while realtime is connected.
48. **Measure** Sample route latency, D1 time, hydration time, and serialized response bytes by endpoint.
49. **Measure** Add a queue for long-running work that must outlive a single Worker response.
50. **Measure** Benchmark on real beta traffic before applying broad changes to concurrency, caching, or database indexes.

Cloudflare’s guidance supports indexing real filter/order patterns, batching D1 work, profiling slow queries, and caching only responses whose privacy semantics allow it. See [D1 index guidance](https://developers.cloudflare.com/d1/best-practices/use-indexes/), [D1 query and batch guidance](https://developers.cloudflare.com/d1/observability/find-expensive-queries/), and [Workers cache behavior](https://developers.cloudflare.com/workers/cache/).
