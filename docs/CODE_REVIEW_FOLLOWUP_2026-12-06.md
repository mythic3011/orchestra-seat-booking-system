# Code review follow-up — 2026-12-06

This review validates the page/component splits and a bounded set of audit fixes.
It does not establish that every earlier uncommitted change is ready to ship.

## Confirmed defects addressed

| Area | Finding and correction | Evidence |
| --- | --- | --- |
| Layout editor | Extracted handlers referenced an out-of-scope `VenueLayoutEditor`. Capture the composed receiver for delegated callbacks and pass it to SVG interactions. | DOM click and SVG integration tests. |
| Performance wizard | Extracted module referenced `admin` without importing it. Restore the import. | ESLint unresolved-reference check and production build. |
| Legacy rendering | An unused method referenced missing `venue` and `ticketTypes`. Remove the method after checking callers. | Source search and AST comparison. |
| Venue form | Saved section, numbering, aisle, and pricing values could break out of HTML attributes. Escape data at rendering boundaries using the existing helper. | Reproduced attribute breakout; DOM tests cover malicious tags, quotes, and ordinary punctuation. |
| Booking details | Cleanup cleared the controller while pending callbacks still dereferenced it or wrote stale state. Capture each request's controller and ignore aborted or superseded callbacks. | Resolve/reject-after-cleanup tests for both page and component. |
| Booking fetch | Details component called an array-filter helper with a performance ID. Use the existing API-fetch method. | Booking lifecycle tests. |
| User reads | User details and booking-list routes lacked owner/admin authorization. Bind the existing guard to both GET routes. | HTTP tests: another user denied, owner allowed, admin allowed. |
| User statistics | Controller read unset `req.user`; use authenticated session identity. | Controller test without `req.user`, including a conflicting query identity. |
| Request normalization | Global escaping changed password bytes and search punctuation. Preserve credential fields exactly and trim search fields only. | Nested credential, search, and ordinary-field controls; native dependency check. |
| Seat numbering | Earlier while-loop fix generated duplicate labels after exclusions. Sort/deduplicate exclusions within the starting range before adjusting the candidate. | Four regression tests covering uniqueness, consecutive/repeated skips, starting range, and reversed direction. |
| Startup | Nested startup code swallowed migration failures and depended on shell/caller directory. Extract ordered initialization; execute the installed migration CLI with argv and backend-owned cwd; propagate failures. | Six tests cover order, failures, production policy, and explicit configuration. |
| Multi-showtime inventory | Summary counts mixed physical hall capacity with bookings across showtimes. Derive summaries from seat/showtime pairs, and derive each showtime's capacity from the seat map. | Pure calculation, service, and PostgreSQL checks. |
| Occupancy consistency | Specific-showtime checks omitted unassigned legacy claims and some blocking checks omitted occupancy-table claims. Union both sources and include legacy claims in every showtime. Count booked/blocked overlaps once. | Legacy, table-only, review-exclusion, and transaction tests. |
| Seat blocking | Blocking did not share the booking row lock. Lock the performance, reject malformed batches and unknown showtimes, and invalidate availability after commit. | Real booking-versus-blocking race; service transaction tests. |
| Broken seats | Rebuilding a venue map lost broken-seat metadata. Propagate conditions into both seat-map views; reject reservations for permanent or global blocks. | Builder test and PostgreSQL booking rejection. |
| Availability cache | Entries could exceed the nominal limit, callers could mutate cached values, and old in-flight reads could repopulate invalidated entries. Bound entries, clone results, and guard insertion with an invalidation generation. | Fresh-entry eviction, mutation, key-collision, and delayed-read tests. |
| Listing complexity | Performance listing fetched bookings separately for every performance. Batch booking and occupancy queries and group claims before calculating inventories. | Two claim queries for a multi-performance list. |
| Pagination | Partial integer parsing accepted malformed input and permitted unsafe offsets. Validate positive safe integers, cap page size at 100, and reject offset overflow. | Eleven input and boundary tests. |
| Map lifecycle | Layout propagation, reassignment, and rebuilds could discard blocks or booked seats, partially commit linked maps, and publish stale layouts during creation. Use venue-before-performance lock ordering, preserve manual blocks, reject removal of claimed seats/showtimes, and propagate all linked maps in one transaction. | Pure guard tests and PostgreSQL rollback, rebuild, reassignment, and concurrent creation/layout checks. |
| Showtime identity | The edit wizard removed existing IDs when parsing and saving showtimes. Preserve IDs through the edit payload and generate IDs only for new entries. | Two wizard tests plus PostgreSQL showtime-removal controls. |
| Seed counters | Seeds counted `seatCount` across incompatible statuses and showtimes, ignored broken seats, and used a validator that treated blocks as corruption. Reuse runtime inventory/status rules and compare stored counters with actual seed claims. | Nine calculation/generation tests and a real PostgreSQL seed with every summary cross-checked against runtime availability. |
| Seed termination | Regular booking generation could loop indefinitely on a full catalogue; an earlier cap still preferred exhausted candidates over usable alternatives. Bound attempts, remove exhausted candidates from selection, validate counts, and report failure. | Full-catalogue and mixed-status regression cases. |
| Seed identity and failure | Auto-setup passed uninserted user fixtures without database UUIDs into booking generation and swallowed the resulting failure. Pass inserted records, propagate generation/inspection errors, and reject inconsistent inventories. | Five startup safety tests; reproduced PostgreSQL `userId` constraint failure, then successful seed rerun. |

## Inventory contract

For a hall with 100 seats and three showtimes, the performance summary has
`totalSeats: 300`, while each showtime has `totalSeats: 100`.
`capacityPerShowtime` and `seatMap.total` describe physical capacity. Summary
booked, blocked, and available counts sum the showtimes. A seat used in two
showtimes counts twice in the summary. Counts are server-derived; client
showtime counters do not override them. Booked seats take precedence over
blocked seats when both describe the same seat/showtime pair.

Listing, filtering, details, creation, edits, map rebuilds, venue propagation,
availability, booking status refresh, and administrative blocking use the shared inventory calculation. Records
without showtimes retain one inventory. Legacy records without a seat map use
their existing capacity until a map is created. An unassigned legacy claim
protects its seat in every showtime. Cancelled/completed performance statuses
are not reopened by availability updates.

Layout updates must run in a transaction. The venue service and both seed
entrypoints supply it; direct model callers must also pass one. Removing an
active claimed seat, manually blocked seat, or claimed/blocked showtime fails
with a conflict. Changing venues while active claims or manual blocks exist
also fails. Rebuilds preserve manual blocks. Layout propagation locks linked
performances in ID order and invalidates caches only after commit. Creation,
editing, and rebuilds lock the venue before locking a performance; a concurrent
venue reassignment detected during a rebuild requires reload/retry.
Both seed entrypoints use the same aggregate counters. Availability-derived
status transitions have one owner; explicit terminal statuses remain unchanged.

## Structural review

- Nine page/component objects were compared against `origin/main` using Espree ASTs, recursively expanding imported mixins.
- No duplicate members or missing members except the unused legacy method described above.
- ESLint checked 37 extracted modules for unresolved references after correction: zero unresolved references.
- Each page/component split has its own commit. Startup, account access, request normalization, seat numbering, and regression tests are separate changes.

## Verification

Validate committed code independently of the dirty workspace using a clean `git archive` export and the installed dependency directories.

```sh
cd backend
rtk npm test -- --runInBand
cd ../frontend
rtk proxy node node_modules/vitest/vitest.mjs run --pool=threads --maxWorkers=1
rtk npm run build
```

- Latest isolated staged-source backend: 234 tests passed across 38 suites.
- Latest isolated staged-source frontend: 616 tests passed across 72 suites; production build passed.
- Default frontend worker startup timed out during initial dependency installation. The explicit single-worker run completed.
- The sanitizer unit test isolates the unused HTML parser because Jest 29 cannot load the installed parser's ESM dependency through CommonJS. A separate native Node run exercised credential/search normalization with real dependencies.
- The clean-export build emitted existing mixed static/dynamic import warnings. Webfonts require the normal frontend postinstall copy step when exporting source without installing dependencies.
- The PostgreSQL inventory check passed against both the workspace and isolated staged-source exports, using ephemeral containers pinned to `postgres@sha256:e18480a22d6e48f4d816a6696769b1ec09ac73a824c5649e49c7d8b684913f3d`. It covers persisted summaries, independent showtimes, concurrent duplicate booking, booking/blocking races, legacy claims, broken seats, cancellation, safe rebuilds, showtime protection, venue propagation rollback, and three concurrent creation/layout rounds. All test containers were stopped and removed afterward.
- One disposable-container attempt reached the temporary bootstrap server before PostgreSQL restarted its final listener. The harness was corrected to wait for TCP readiness; the subsequent full database check passed.
- A separate isolated PostgreSQL seed run with `MOCK_DATA_MODE=minimal` passed after fixing the missing inserted-user IDs: 20 users, 8 venues, 12 performances, 7 ticket types, 84 bookings, and 40 broken venue seats. Every stored performance total/booked/available count matched a fresh runtime availability calculation.
- The inventory and seed checks create model tables with `sync`. A later security-store check qualifies the full delivered migration chain on a fresh PostgreSQL database. Upgrade/rollback with representative existing data, the standalone destructive seed CLI, browser E2E, and deployment acceptance remain unverified.

To repeat the destructive database check, supply connection variables for a
**new disposable database** whose name starts with `orchestra_inventory_test_`:

```sh
cd backend
NODE_ENV=test ORCHESTRA_TEST_DATABASE_RESET="$DB_NAME" rtk proxy node scripts/check-performance-inventory.mjs
```

The script requires the explicit reset variable and rejects other database names.

## PRs and worktree cleanup

- GitHub returned no open PRs. PRs #3–#7 were already merged on 2026-11-30.
- `orchestra-pr-4`, `orchestra-pr-5`, `orchestra-pr-6`, and `orchestra-pr-demo` had dirty files despite their merged branches.
- Before removal, each worktree was archived with its HEAD, status, binary diff, and files other than `.git` and dependency directories. Every regular file was SHA-256 checked against both the archive and source.
- Backups are under the sibling `orchestra-worktree-backups/20261206T165542Z/` directory. They remain local; branches were retained. All four worktrees were removed.

## Still outside the delivered slice

The workspace retains earlier MFA/audit, deployment, database/seed,
image-reference handling, and other audit edits. They were not bulk-staged.
Their ownership, dependencies, migrations, and runtime behavior need separate
review before delivery. Full consolidation of the duplicate seed entrypoints
and a repository-wide remediation claim remain open.

Administrative UI booking-based maps now align legacy claims and permanent/global blocks. Table-only occupancy rows are not included in the booking-list response, so a separate authoritative availability refresh is still needed for that exceptional state. Browser acceptance remains open.

The seed run also confirmed that `minimal` mode does not constrain all fixture
collections to the advertised preset volumes. The shared seed entrypoints still
need consolidation, coherent fixture-volume handling, and migration-based
verification. The observed counts above describe the run, not preset compliance.

## Booking query follow-up

- Requested booking pages now use database limit/offset and a separate matching-row count. Unpaged callers retain the complete result. Equal booking dates use ID as a stable ordering tie-breaker.
- Session ownership stays in the query; query-string actor fields cannot elevate access.
- Ticket-type JSON containment now uses Sequelize structured operators instead of interpolated SQL. The helper has no current HTTP caller; this is a latent unsafe-query fix, not a reproduced remote exploit.
- Eight focused service/controller tests cover paging, bounds, owner scope, response metadata, and quoted ticket IDs. Full isolated backend verification passes; focused ESLint passes.

## Seat-view loading follow-up

- Seat management and performance polling now call the implemented booking fetch methods. Showtime fetching reuses the supported performance query rather than sending the rejected comma-separated status filter. It keeps active legacy bookings without a showtime assignment.
- Availability fetch failures and malformed responses propagate to the caller. Seat management keeps actions hidden and displays a retry message instead of rendering an empty, available hall.
- Seven service/page regressions pass, including numeric zero showtime IDs, retries, client rejection, malformed data, and failed-load rendering. The full isolated frontend suite and build pass. Focused lint has existing console/unused warnings; no new lint errors remain.

## Seat display inventory follow-up

- Both administrative performance detail views and seat management apply permanent map exclusions, global blocks, and showtime blocks. Pending/confirmed bookings consume seats; completed/cancelled bookings do not. Legacy unassigned bookings appear at every showtime.
- Legacy seats and seat-ticket arrays are unioned by normalized ID. Booked/blocked overlap is counted once, with booking details retained. Removed duplicate booked/blocked counting methods and the unused allocation hint.
- Showtime cards retain physical capacity and use server inventory before detailed bookings load. They derive one status map per card refresh afterward. Zero showtime IDs and physical map totals are preserved.
- Six additional utility/DOM regressions pass. The isolated delivered frontend passes 66 tests in 14 suites and a production build. Lint on the changed display modules passes with existing warnings.
- Building one showtime status map is O(B + C + S + K), with B bookings, C booking seat entries, S physical seats and K block entries. Rendering T showtime cards still repeats that work T times; this pass removes duplicate counting passes but does not claim all-showtime batching.
- The backend remains the authority for table-only claims and admission. These browser utilities consume booking rows and map blocks; they cannot reconstruct a claim whose booking row is absent.

## Business user ID allocation follow-up

- Confirmed the delivered count-plus-one allocator fails with a uniqueness error after a deletion gap (`000001`, `000003`). Both public registration and admin creation now use one shared allocator.
- A PostgreSQL transaction advisory lock covers reading the numeric high-water ID and inserting the account. Concurrent requests wait for the committed allocation rather than competing through five retries. Legacy nonnumeric IDs remain valid. Out-of-range six-digit allocation fails explicitly with `USER_ID_EXHAUSTED`; unrelated insert errors are not retried.
- Five allocator unit cases pass. The complete isolated backend passes 144 tests in 26 suites. A disposable pinned PostgreSQL run passes gaps, legacy IDs, 20 concurrent mixed registrations/admin creates, uniqueness handling, and exhaustion. The baseline export fails the gap case. All containers are removed after the runs.
- The high-water query scans numeric IDs, O(U) per account creation. Allocation correctness is fixed; replacing the scan with a migrated persistent counter remains a measured-performance follow-up. IDs above the current maximum can be reused after the highest account is deleted; the existing schema does not promise never-reused business IDs.
- Account deletion currently differs between committed source and pending edits. The retention choice is awaiting the user's lifecycle decision; it is not included in this allocation commit.

## Profile password follow-up

- Confirmed through baseline service regressions that self updates accepted missing/incorrect current-password proof. Password changes now require the current password for regular users, administrator self changes, and calls lacking an administrator actor ID. A session-identified administrator can still reset another account. The proof field is removed before persistence.
- Profile edits now send the new password directly to the server's hashing owner. The browser previously hashed it first, making the stored value a hash of a hash. Password bytes and the current-password proof are preserved, and the browser no longer writes the server-owned update timestamp.
- The profile form passes its current-password input. The controller already derives actor ID/role from the session; its regression test confirms body data cannot substitute an actor.
- Seven backend and two frontend focused regressions pass. The isolated source passes 151 backend tests, 68 frontend tests, and the frontend build. A separate disposable PostgreSQL run proves rejected missing/wrong proof, a normal profile edit, successful login with the changed password, rejection of the old password, administrator self protection, and an authorized reset.
- The change was separately re-read against the controller, route ownership guard, model hooks, and client call sites. Arbitrary account-field assignment, concurrent administrator membership changes, session revocation after password reset, and the pending deletion lifecycle remain separate review items. No full account-security closure is claimed.

## Shared security-state foundation

- Production sessions now use PostgreSQL rather than per-process memory. Session IDs are SHA-256 digests in storage. Destroyed-session tombstones prevent late set/touch calls from restoring a logged-out session during its lifetime. Existing memory sessions end when switching to the shared store.
- Production rate limits share atomic counters; limiter subjects are HMAC digests under the shared session secret. Development keeps its existing bypass and nonproduction tests use the library's in-memory store.
- A migration owns the session, rate-limit, MFA, and audit tables. Production startup checks those tables before listening. Expired session/rate rows are pruned in indexed batches of at most 5,000 each; the cleanup timer stops during shutdown.
- Six unit cases verify database-error propagation and key privacy. The isolated delivered backend passes 157 tests in 29 suites. Focused lint passes.
- The fresh-database PostgreSQL check runs the complete delivered migrations (rather than `sync`) and verifies cross-instance session reads, revocation before late writes/touches, unknown-session tombstones, expiry, 20 atomic shared counter increments, decrement/reset, and pruning. The disposable container is removed afterward.
- Run migrations before production startup: `cd backend && rtk npm run db:migrate`. Every replica needs the same session secret. Missing tables stop startup. Full application/proxy/browser acceptance and the pending MFA feature remain separate gates.

## Optional authentication follow-up

- Public routes using optional authentication now refresh an existing session's account role and status. Missing/inactive accounts lose their cached identity and privilege fields while retaining access to the public route. Anonymous requests do not query accounts.
- Database failures propagate rather than being treated as an anonymous request. Request-local account caching is shared with stacked authorization middleware.
- Four regressions cover stale identity removal, administrator demotion, anonymous requests, and database failures. Three fail against the previous implementation. The isolated delivered backend passes 161 tests in 29 suites; focused lint passes.

## Pending MFA qualification

- The uncommitted MFA feature passed fresh-migration PostgreSQL checks in staged and required modes: enrollment, challenge expiry, encrypted secrets, hashed recovery codes, concurrent TOTP/recovery reuse rejection, reset invalidation, required reenrollment, and inactive-account rejection.
- Real HTTP routes with session cookies also passed pending-challenge authorization denial, no-store responses, malformed-code rejection, session-cookie rotation after verification, deferred last-login recording, and denial after reset. This harness uses a test HTTP server and memory session storage; production PostgreSQL session storage is separately qualified above.
- Reproduce with `backend/scripts/check-admin-mfa.mjs` only against a disposable database whose name starts with `orchestra_inventory_test_`, with `NODE_ENV=test` and `ORCHESTRA_TEST_DATABASE_RESET` equal to that database name. The harness runs migrations into an empty database and requires session and MFA secrets supplied through the environment.
- These checks do not deliver the MFA changes or qualify production proxy/browser behavior, operator deployment, existing-data upgrades, or audit retention. Related files remain unstaged for further review. The account-deletion lifecycle decision is still pending independently.

## Adjacent seed-seat selection follow-up

- Reproduced missed groups after a numbering gap: a row containing seats `1, 3, 4, 5` incorrectly returned no group of three. Selection now resets the current run at a numbering gap or an unavailable seat and continues scanning inside the same row.
- Replaced repeated whole-window validation and shifting in the pending fix with a single scan. For a row of R seats and requested group K, sorting remains O(R log R), followed by O(R) scanning and at most O(K) run storage. The earlier pending window fix could do O(RK) work when a numbering gap crossed a large window.
- Four regressions cover sorted input, numbering gaps, occupancy/broken/permanent exclusions, tier/section boundaries, and deterministic comparison counts on a 2,048-seat adversarial row. The committed baseline fails the gap case; the earlier pending window fix fails the work bound. The isolated delivered backend passes 165 tests in 30 suites; focused lint passes.

## Image upload bounds and content validation

- Reproduced an upload whose MIME header said PNG but whose bytes contained SVG: the committed route accepted it and reached storage. The shared validator now inspects content and accepts only JPEG, PNG, and WebP, rejects absent/nonbuffer inputs, checks the actual encoded byte length, and returns typed client errors for invalid input. All three validator call sites await it.
- The image operation owns the existing 5 MiB encoded-byte limit and the 40-million-pixel decoded limit. Multer imports its MIME check and byte limit. Every Sharp entry point in the utility uses the same pixel-bounded decoder; the single-image multipart parser accepts one file and no extra fields. Each upload endpoint applies the existing upload limiter before buffering the multipart body.
- Twelve utility/HTTP regressions cover normal raster conversion, MIME disguises, real/declarative size discrepancies, invalid buffers, oversized JPEG dimensions, auxiliary decoders, and multipart file/field/byte limits. The isolated delivered backend passes 177 tests in 32 suites. Changed image modules/routes, user service, and tests pass lint. The performance service retains three pre-existing lint errors outside its changed `await` line.
- HTTP tests use real multipart parsing and Sharp, with authorization/rate-limit middleware and storage mocked. They do not establish deployment throughput, file ownership, shared-reference cleanup, or complete upload authorization. Profile-file ownership and the incorrect legacy cleanup directory remain review items; they are not silently repaired in this commit.

## Booking ticket reassignment complexity

- Replaced repeated `Array.shift()` calls on the movable-ticket queue with an advancing index. Queue consumption is O(N) and avoids repeatedly compacting the remaining array. Retained seats keep their assigned ticket; moved tickets keep their original order; added seats use the existing default ticket type. This bounds queue consumption, not the complete database transaction or seat-resolution algorithm.
- Extended the real PostgreSQL inventory harness to move mixed child/adult tickets, retain one seat, add a seat, shrink the booking, and reject a move to a broken seat. It verifies server prices, preserved ticket types, occupancy counts, two payment-adjustment records, and rollback after rejection. It passes against the isolated staged source, together with the prior inventory/race checks.
- The isolated backend still passes 177 tests in 32 suites. Focused lint has no errors and one existing arrow-body-style warning in the booking service. Other pending booking permission edits remain unstaged.

## Required view initialization failures

- Schema initialization previously returned success after a required view failed to initialize. The view-creation owner now propagates the failure and stops before issuing later view statements. It does not drop or silently replace an incompatible existing view.
- A regression reproduces the old successful return after an injected view error. A normal-control test verifies all five required view statements. The isolated backend passes 179 tests in 32 suites; focused lint passes.
- A disposable PostgreSQL check verifies fresh model-schema initialization, all five required views, repeated initialization, and a real incompatible-view failure. This checks the legacy schema-sync entry point; it does not qualify upgrades or consolidate the remaining seed/reset entry points.

## Unbundled heat-map module syntax

- The all-file AST pass found object-style commas between class methods in the heat-map utility. The module could not be imported even though the active application bundle built successfully. Removed those commas and the unused color import; no application caller was found for the class.
- The new import/render regression fails on the original parser error. Availability, pricing, and revenue maps now import and render in three DOM tests. The isolated frontend passes 71 tests in 16 suites and its production build. Focused lint has no errors and two existing unused callback-parameter warnings.
- The legacy `utils/index.js` barrel also references missing modules and nonexistent exports, including obsolete heat-map names. It has no current application import identified in this pass and remains a separate direct-source review item. Passing the active bundle does not validate that barrel or every unused utility.

## Reproducible structural inventory

- The initial [source structure audit](SOURCE_STRUCTURE_AUDIT.md) covered 476 inventoried JavaScript/JSX/CJS/MJS files from the working tree, including tracked tests and unignored pending source. All parsed after the heat-map correction. Its linked JSON records each file's SHA-256 digest, function count, and maximum branch/explicit-loop scores.
- That initial scan enumerated 5,646 functions, 97 exact-body duplication groups above its size threshold, and 41 control-flow candidates. These are navigation candidates, not 97 confirmed refactoring defects or 41 proven performance problems. Callback work, database cost, runtime dispatch, and semantic equivalence require direct source/runtime checks. HTML, CSS, SQL, shell, dependencies, and ignored untracked files are excluded.
- Five scanner regressions cover parse failure reporting, CommonJS/JSX syntax, independent nested-function scoring, nested loops/switch cases, spacing/name differences, and preserved string/regex/BigInt distinctions. All source hashes were independently cross-checked and an unchanged rerun produced identical output. The isolated delivered backend passes 184 tests in 33 suites; scanner lint passes.
- Run `rtk proxy node backend/scripts/audit-source-structure.mjs` from the root after installing backend development dependencies. The inventory describes working-tree source and includes pending changes; it does not authorize or qualify shipping those changes. Full per-file semantic review remains open, with confirmed fixes and runtime limits documented above.

## Heat-map scoring complexity

- Pricing and revenue scoring repeated section-average calculation for every seat in both passes, O(SP) for S seats and P prices per section. They now share one implementation, cache each referenced section average, and normalize seats in O(S + sum(P)) work across referenced sections. Public method signatures, reserved-only revenue scoring, missing-section zero scores, and existing normalization anchors remain unchanged.
- Replaced `Math.min(...seatValues)`/`Math.max(...seatValues)` with running bounds, avoiding variadic argument limits and the extra seat-price array. The scoring path still uses O(S) memory for seat values and output.
- A 2,000-seat regression observes 8,000 price-property reads on the baseline versus two after the fix, for both pricing and revenue. Normalization controls and a 150,000-seat case pass. The isolated frontend passes 75 tests in 16 suites and its production build; focused lint passes.
- This utility has no current application caller identified. The result qualifies the exported scoring methods, not a measured improvement to an active browser workflow. Validation of malformed pricing data remains separate.

## Seat-map builder cache ownership

- The builder returned its cached map directly, and nested aisle/shape metadata could retain references into the input layout. A caller could mark returned seats unavailable or modify nested metadata and change later maps built from the same layout key.
- Cache insertion now owns a detached snapshot. Both first results and cache-hit results are detached from the stored value and from input metadata. Structured cloning preserves the map's internal shared seat references between `sections` and `indexMap`.
- All three mutation regressions fail against the baseline and pass with the scoped fix. The isolated backend passes 187 tests in 34 suites; focused lint passes. The full disposable PostgreSQL inventory/race/seat-move harness also passes against that isolated source.
- Cloning adds O(S) copy work and memory for S seats. Existing pending prefix-position and suffix-ID caches remain unstaged; their mutation/invalidation and identity semantics require separate review. This commit changes cache ownership, not those algorithms.
- Refreshed the structural snapshot after these changes: 477/477 files parse, 5,652 functions, 97 duplicate-body groups, and 41 control-flow candidates. The snapshot still includes pending working-tree source and establishes structural coverage only.

## Request origin and proxy trust

- CORS, the write guard, and Express proxy trust now consume one immutable configuration. Production requires explicit HTTPS browser origins. Origin configuration rejects wildcards, credentials, paths, queries, fragments, and control characters. `TRUST_PROXY` accepts comma-separated exact IPv4/IPv6 addresses; absent configuration trusts no proxy. Broad booleans, hop counts, names, CIDRs, and scoped IPv6 addresses fail startup.
- Every API write requires a configured Origin, or a matching Referer when Origin is absent. Production writes also require HTTPS, as determined through the configured proxy peers. A hostile Origin cannot be overridden by Referer. Safe GET/HEAD/OPTIONS requests retain their existing behavior. Rate limiting and the origin guard run before request-body parsing and session creation.
- Deployment: set `CORS_ORIGIN` to the actual HTTPS frontend origin(s), and `TRUST_PROXY` to the actual ingress peer IP(s) only when a reverse proxy is used. The trusted ingress must overwrite forwarded headers and direct untrusted access to that peer must be prevented. Do not substitute a client address or an arbitrary hop count. Requests from nonbrowser write clients must explicitly supply an approved Origin over HTTPS.
- Thirty-two regressions cover configuration validation, unsafe methods, Origin/Referer precedence, untrusted forwarding, intermediate proxy boundaries, and secure session cookies. Three import the actual application with isolated route/store fixtures; all three fail against the previous app wiring. The isolated delivered backend passes 219 tests in 37 suites; focused lint passes.
- These are HTTP integration checks with controlled proxy headers and a memory session fixture. PostgreSQL sessions are qualified separately above. Live ingress/TLS, browser acceptance, and operator deployment remain open; no production acceptance is claimed. GitHub has no open pull requests at this check.

## Public health response

- The health endpoint previously copied a raw database exception into its public JSON response. It now returns the existing unhealthy status and HTTP 503 without the exception text, and records a fixed diagnostic message without connection details. Successful checks still return HTTP 200.
- The outage regression fails against the previous implementation; outage and healthy controls pass with the fix. The isolated backend passes 221 tests in 37 suites. Focused lint has no errors and one existing unused route-import warning.
- Refreshed working-tree structural evidence: 480/480 files parse, 5,692 functions, 97 duplicate-body groups, and 41 control-flow candidates. Pending source is still included; semantic review remains incomplete.

## Account mutation field ownership

- User creation and updates previously passed arbitrary fields into model writes. Both service entry points now validate one shared field contract before reading or writing accounts. IDs, business IDs, creation/update/login timestamps, associations, and unknown fields fail with HTTP 422 / `INVALID_USER_FIELDS`, including when supplied by an administrator. A rejected payload cannot partially apply otherwise valid profile changes.
- Documented account/profile fields remain writable. Current-password proof is accepted only for updates and remains excluded from persistence. Existing non-admin role/status stripping and administrator role/status controls remain unchanged. This change does not decide the pending account-deletion lifecycle or close concurrent last-admin protection.
- Thirteen regressions cover unsupported fields, payload shape, and accepted fields. Seven service regressions fail against the baseline. The isolated backend passes 234 tests in 38 suites; focused lint passes.
- A disposable pinned PostgreSQL check verifies creation, owner/admin metadata rejection, unchanged persisted records after rejection, normal profile changes, administrator suspension/reactivation, and the existing password-proof/login controls. The container is removed afterward. Run the guarded `backend/scripts/check-profile-password.mjs` with the disposable-database environment described above.

## Migrated booking payment methods

- A database created solely through migrations rejected `debit_card`, which is accepted by the booking model, request validators, UI, and mock-data generator. An additive migration now adds that enum value without removing the historical `ailpay` or `wechat` values. Existing migrations are unchanged.
- `backend/scripts/check-booking-payment-schema.mjs` reproduces the old PostgreSQL enum rejection, applies the upgrade twice, persists a debit-card value alongside legacy values, and checks the documented rollback behavior. PostgreSQL cannot remove a single enum value safely without rebuilding its type, so this migration intentionally retains the additive value on downgrade.
- The enum check and the full fresh-migration/shared-security-state PostgreSQL harness pass against the isolated source. Focused lint passes. These checks do not qualify other possible model/migration drift.
- The final isolated delivered backend passes 234 tests in 38 suites. Refreshed working-tree structural evidence parses 484/484 files with 5,710 functions, 97 duplicate-body groups, and 41 control-flow candidates; all recorded source hashes were checked. This remains structural coverage, including pending source.

## Standalone seed/reset investigation — pending policy

- The standalone script force-synchronizes current models before running old migrations, causing a real duplicate-index failure; it then swallows migration errors and continues seeding. It also duplicates mock generation already owned by `seedMockData`.
- A draft using the existing migration undo/apply flow and shared mock-data seeder passes a fresh PostgreSQL run after the payment enum correction. Its second reset fails because migration `20261130000015-create-booking-review-workflows.cjs` intentionally refuses to undo booking history. Earlier undo steps may already have executed. Do not use `db:migrate:undo:all` as an atomic reset or bypass this protection silently.
- The draft is not committed or installed in runnable source. It is preserved under `/Users/mythic3014/project/orchestra-worktree-backups/20261206T225136Z-seed-refactor-draft/`. The user has been asked whether resets should be limited to explicitly named disposable databases, refused when retained booking history exists, or allowed through an explicit unrestricted reset flag. This is an unresolved data-loss policy under AGENTS.md.
- Full seed/reset consolidation remains open. The separate account-deletion lifecycle decision also remains pending. Fresh migration checks do not establish safe reset or existing-data upgrade acceptance.

## Booking card rendering

- The compact booking card used an undefined `seatCount`, crashing the dashboard's upcoming-bookings rendering. It now derives the count from the shared legacy/current ticket summary, including zero-seat and single-seat controls.
- Compact, grid, detailed, and summary cards now escape caller-controlled text and attributes with the existing HTML helper. This includes titles, venues, seat labels, ticket descriptions, booking references/IDs, and displayed raw prices. Grid cards also read the name from a nested venue record instead of rendering `[object Object]`.
- Seven DOM regressions all fail on the baseline and pass with the fix, covering both ticket representations, literal punctuation/markup, nested venues, and preserved calendar/action attributes. The isolated frontend passes 82 tests in 17 suites and its production build; focused lint passes. The export build retains the previously documented font/import warnings.
- This qualifies the card components and their direct dashboard caller. It does not establish safe rendering of every booking page, tooltip, exported ticket, or arbitrary image URL.

## Avatar and seat-tooltip rendering

- Avatar names, image attributes, IDs, CSS class attributes, upload labels, and initials now use the existing HTML escaping owner. The fixed image-error handler finds its sibling directly instead of interpolating a caller-controlled ID into JavaScript.
- Booking tooltips escape status, seat labels, references, customer names, and ticket names. Available/unavailable seat tooltips also escape their seat, section, and tier labels. Literal quotes and markup remain readable text.
- Five DOM regressions all fail against the baseline and pass after the fix. These include the two earlier uncommitted rendering checks, now delivered with three additional injection controls. The isolated frontend passes 87 tests in 18 suites and its production build. Focused lint has no errors and three existing console/unused-variable warnings.
- Attribute escaping does not define an image-URL allowlist or qualify upload ownership. Tooltip listener/timer lifecycle and formatted price input validation remain separate review items.

## Seat-detail pricing lookup complexity

- `buildSeatDetails` scanned the complete pricing list for each seat, O(SP) for S seats and P rules. It now indexes the earliest rule for each normalized section name and tier, then compares rule positions to retain the original first-name-or-tier match. Construction takes expected O(P + S) lookup work with O(P) temporary index space, in addition to the O(S) result. Indexes are rebuilt per call so subsequent pricing edits are reflected.
- Status lookup now reuses the existing seat-ID normalizer. Mixed-case seat-map IDs previously missed normalized booking claims and displayed an available seat instead of its booked status.
- Eight tests cover name/tier precedence, duplicate rules, unmatched controls, status identity, fresh pricing edits, and bounded rule reads. The work-bound and normalized-status regressions fail on the baseline; the other six preserve existing behavior. For 2,000 seats and 64 rules, name-property reads fall from 256,000 to 64; tier reads are also 64 after the fix.
- The isolated frontend passes 95 tests in 19 suites and its production build; focused lint passes. The utility is used by seat management and the seat-map viewer. These tests qualify lookup work and output, not measured browser frame rate or malformed pricing input.
- Refreshed structural evidence after the rendering/pricing changes: 486/486 files parse, 5,727 functions, 96 duplicate-body groups, and 41 control-flow candidates. All source hashes match. The snapshot still includes pending working-tree source and does not establish complete semantic review. GitHub has no open PRs at this check.

## Tooltip event and timer ownership

- Reattaching a seat tooltip added duplicate native listeners. Multiple hover timers could remain live after leave or destruction, opening a stale tooltip or throwing while writing to a removed element.
- Each attachment now owns an abortable listener group. Reattachment and destruction detach only that group's listeners, cancel pending work, and hide the old tooltip. Only one hover timer may remain pending; removed tooltip nodes are guarded.
- Four regressions fail against the prior source. A fifth control verifies ordinary hover rendering and that unrelated listeners survive. The isolated frontend passes 100 tests in 20 suites and its production build; focused lint has no errors and one existing unused-variable warning.

## Booking page loading and lookup ownership

- The committed page fetched bookings twice during mount. The pending optimization avoided the second fetch but left the booking list empty. One shared loader now owns bookings, performances, and their lookup; mount renders the loaded list directly. Explicit refresh reloads both datasets, and anonymous or rejected loads clear all three together.
- The performance index replaces repeated full-array scans in statistics and list rendering. Index construction and these performance joins require expected O(P + B) work for P performances and B bookings, plus O(P) index space. Per-booking showtime scans and card rendering remain additional work; modal/export lookup paths are not consolidated by this change.
- Four regressions fail against the pending implementation: blank initial list, stale anonymous lookup, stale performance refresh, and failed-load rendering. The isolated delivered source passes 104 tests in 21 suites and its production build. Focused lint has no errors and seven existing console/unused-import warnings.

## Booking page event cleanup

- Calendar actions accumulated delegated document listeners across visits, and the page had no cleanup hook. All page listeners now use owned namespaces, attachment replaces previous bindings, and the router's existing cleanup hook releases document and local listeners.
- Three regressions fail before the fix. They cover single action execution after repeated attachment, idempotent cleanup with unrelated listeners preserved, and rebinding on a later mount. The isolated frontend passes 107 tests in 22 suites and its production build. Focused lint has no errors and the seven existing warnings above. The build retains the previously documented font/import warnings.
- This qualifies page loading and event ownership, not browser navigation races or all detail/export markup. The modal interpolation and `booking.seats` assumption found here are addressed in the subsequent sections.
- Refreshed working-tree structural evidence: 489/489 files parse, 5,767 functions, 96 duplicate-body groups, and 41 complexity candidates. Every recorded source hash matches. Pending source remains included, so this is structural coverage rather than complete semantic review.

## Booking details modal and shared ticket rows

- The modal dereferenced deprecated `booking.seats` even when a valid current booking contained only `seatTickets`. It also inserted references, performance titles/venues/conductors, ticket metadata, and action IDs directly into HTML. Seven regressions fail against the old modal; the unknown-booking control passes before and after.
- `getBookingTicketRows` in the existing ticket-summary owner defines the display conversion once: current nonempty `seatTickets` take precedence, followed by nonempty legacy ticket mappings, then legacy string/object seats. Empty mappings no longer hide seats. Rows retain individual prices and metadata; legacy undifferentiated seats retain equal price division. This is a display conversion for supported persisted shapes, not new request validation or a repricing operation.
- The modal now uses one escaped row template, derives its count from those rows, reads the nested venue name, accepts showtime ID zero, and displays `bookingDate` before its legacy alias. A ninth control covers literal markup in current ticket metadata. The isolated frontend passes 116 tests in 23 suites and its production build; focused lint has no errors and six existing console warnings.
- The modal method shrinks from 256 to 188 lines. Its branch score rises from 20 to 22 because the scanner excludes nested callback branches and counts the explicit optional-ID/venue checks. This is not a claim of lower measured cyclomatic or asymptotic complexity. The substantive refinement is one row representation and one rendering template instead of separate current/legacy markup branches.

## Ticket and invoice export compatibility

- Both exporters ignored current `seatTickets`, producing documents without purchased-seat rows. Ticket QR payloads also omitted current seat IDs. Both exporters now consume the same row conversion as the modal, including label overrides, ticket names, individual prices, and legacy representations. The ticket column identifies ticket type and optional tier; nested venue objects resolve to their names rather than being passed as PDF text objects.
- Nine regressions fail before this correction. The twelve-test document suite includes those regressions, legacy mapping controls, and real generation of both PDF buffers with installed PDFMake/fonts and nested venue records. The isolated frontend passes 128 tests in 24 suites and its production build; focused lint has no errors and two existing ticket-generator warnings.
- Ticket definition construction shrinks from 587 to 542 lines, and invoice definition construction from 541 to 496. Their branch scores fall from 24 to 22 and 19 to 17 respectively. Row conversion and construction remain O(S) for S seats; removing duplicate display logic is not an asymptotic speedup. This verifies definition contents and PDF generation, not visual page layout or browser download/print acceptance.

## Invoice payment field ownership

- Invoice payment labels previously depended on booking status, so a confirmed booking with pending, failed, or refunded payment was printed as paid. A cancelled booking retaining a paid payment record was printed as pending. The invoice now uses `paymentStatus` through the existing frontend payment-status owner. Missing status is explicitly unknown; a missing method no longer invents a credit-card payment.
- Eight added checks cover independent booking/payment combinations and the absent-method case. Six fail against the previous implementation. The isolated frontend passes 136 tests in 24 suites, including actual PDF generation, and its production build. Focused lint passes without warnings for this slice. No backend source changed in these three delivery slices; the previous isolated backend result remains 234 tests in 38 suites.
- The QR failure-propagation issue found here is addressed below. The client-generated verification code is a deterministic noncryptographic display value, and no server-side verifier was found in the source search; PDF generation does not establish entry authenticity. No authentication protocol was introduced by these fixes.
- The bulk `downloadTickets` helper still performs O(B(P + C)) performance/customer joins for B bookings, P performances and C customers, plus PDF generation and an explicit 500 ms delay per booking. No active caller was found beyond the legacy utility re-export. This is an inactive-path optimization candidate, not a measured user-facing bottleneck or a reason to change download timing silently.
- Refreshed structural snapshot: 491/491 files parse, 5,809 functions, 96 duplicate-body groups, and 41 complexity candidates. All source hashes match. Pending working-tree source remains included; complete semantic review, browser acceptance, pending reset/deletion policy decisions, and deployment qualification remain open.

## QR failure propagation

- QR encoding exceptions were logged and converted to an empty image value. Ticket download, print, and open could then proceed with an unusable definition instead of exposing the encoding failure to their existing caller error handlers. The encoder now propagates rejection before loading PDFMake or starting output.
- Four regressions fail against the old implementation: a real oversized QR payload and controlled encoder failures through all three output methods. The isolated frontend passes 140 tests in 24 suites and its production build. Focused lint has no errors and one existing unused verification-code parameter warning. The real PDF controls continue to pass.

## Booking action context and showtime identity

- Booking cards, four document actions, and the bulk ticket helper ignored numeric showtime ID zero. `findBookingShowtime` now owns display/export lookup beside the existing inventory matching policy. Both use one assigned-ID accessor; unassigned legacy records still claim inventory broadly but do not select an arbitrary display showtime.
- A page context method replaces five repeated booking/performance/showtime lookup blocks used by the modal and document actions. Action lookup remains O(B + P + T) for B loaded bookings, P performances and T showtimes; this removes duplicated control flow without claiming an asymptotic improvement. The list retains its existing performance index.
- Nineteen added checks cover numeric/string identity, unassigned legacy records, unknown booking actions, controlled generator failures, and bulk output. Six fail against the old implementation. The isolated frontend passes 159 tests in 25 suites and its production build; focused lint has no errors and seven existing warnings. Bulk output timing and its previously documented joins are unchanged.

## Cancellation display consistency

- The cancellation confirmation inserted a caller-provided booking ID into HTML. It now uses the shared HTML escaping helper. A successful cancellation also refreshes confirmed/upcoming counts and total spent, which previously remained stale while the list changed.
- Refresh and cancellation share one statistics update method targeting a semantic container ID instead of CSS layout classes. Four regressions cover successful changes, literal confirmation text, declined confirmation and API rejection; the first two fail against the previous code. Failed or declined cancellation preserves booking state and statistics.
- The isolated frontend passes 163 tests in 26 suites and its production build. Focused lint has no errors and six existing console warnings. This qualifies controlled API/UI outcomes, not a live browser/server cancellation flow.

## Upcoming booking showtime dates

- Upcoming statistics used the performance's base date even when the booking selected a different showtime. They now resolve the assigned showtime before evaluating its date, using one captured current time for the calculation. Existing legacy base-date and cancelled-booking behavior is preserved.
- Five fixed-clock checks cover past/future base dates against past/future assigned showtimes, unassigned legacy bookings and cancellation. The two mismatched-date cases fail before the fix. The isolated frontend passes 168 tests in 27 suites and its production build; focused lint has no errors and six existing console warnings.
- Showtimes are still scanned per booking, so date/statistics and list joins can require O(BT) work in addition to the performance index. This remains a potential batching refinement, not a measured browser bottleneck. No unbounded cross-render cache was introduced.
- Latest structural evidence parses 494/494 files with 5,848 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending source is included; the all-code semantic review remains incomplete. Backend qualification remains at the previously recorded 234 tests in 38 suites because these slices change frontend source only.
- The next direct-source review target is `utils/calendar.js`: it has its own seat-label conversion, repeated download setup, a character-based line-folding loop, and an `alarmMinutes` argument that is not used in the trigger. These are investigation leads; interoperability and failure behavior still require reproduction and specification checks.


## Calendar serialization, reminders and dates

- Content folding previously counted UTF-16 code units, allowed oversized UTF-8 lines and split surrogate pairs. The serializer now folds all content lines in one pass over Unicode code points, including continuation-space bytes, and ends the file with CRLF. Processing requires O(N) work and O(N) output space for N serialized characters; each physical-line accumulator is bounded by 75 octets. This avoids repeatedly slicing a shrinking suffix.
- CR, LF and CRLF in text values are normalized to escaped text. Organizer names use quoted parameter encoding, including caret/newline/quote escapes. Raw URL whitespace/control characters are rejected before serialization. The encoding follows [RFC 5545 section 3.1](https://www.rfc-editor.org/rfc/rfc5545#section-3.1) and [RFC 6868 section 3](https://www.rfc-editor.org/rfc/rfc6868#section-3).
- Explicit reminder minutes were ignored. The configuration owner now accepts nonnegative safe-integer overrides, including zero, and rejects invalid values when an alarm is enabled. Missing/invalid starts, invalid explicit ends and non-increasing event ranges fail before output, following [RFC 5545 section 3.8.2.2](https://www.rfc-editor.org/rfc/rfc5545#section-3.8.2.2). Default duration and reminder behavior remain covered by controls.
- The 27-test format suite covers Unicode boundaries and round trips, parameter and newline escaping, raw URL injection, reminder overrides and date failures. Eight initial format regressions and twelve added reminder/date regressions fail against their respective prior sources. Native Date parsing remains in use; this is not a strict ISO input schema or qualification in Apple, Google or Outlook clients.

## Calendar download and seat-label ownership

- Generic and booking calendar exports duplicated blob/link setup and left attached links and object URLs behind if clicking failed. Both now delegate generated text to the existing file-download owner. That owner's blob output uses finalization to remove its link and schedule URL revocation, preserving the original error and existing delayed successful-download cleanup. Removing the link during click is also safe.
- Booking calendar descriptions now use the shared ticket-row conversion, retaining legacy mapping-only seats and object display-label overrides. The private calendar-only seat conversion is removed. This conversion remains O(S) for S tickets; consolidating the owners is not an asymptotic improvement.
- Eight added tests include click failure through both calendar paths, self-removing links, ordinary cleanup, owner routing, and three supported ticket representations. Six fail against the previous source. The isolated delivered frontend passes 203 tests in 29 suites and the production build. Scoped lint has no errors and two existing file-handler warnings. The build retains the documented font/import warnings; browser download acceptance remains unverified.
- Updated structural evidence parses 496/496 files with 5,881 functions, 96 duplicate-body groups and 40 complexity candidates. Every inventory source hash was verified. Pending working-tree source remains included; complete semantic review and deployment acceptance remain open. Backend qualification remains 234 tests in 38 suites from the previous backend slice.


## Admin booking-load error rendering

- Both the performance details page and the reusable details component interpolated booking-load error messages directly into HTML. Their request failure handlers pass `error.message` to those renderers. Both now escape the message at the rendering boundary using the existing HTML helper.
- Six DOM checks cover literal malicious/punctuated text, default messages, missing containers and retry state reset through both renderers. The two injection cases fail against the previous source. The isolated frontend passes 209 tests in 30 suites and the production build. The final test-only quote-style correction also passes the focused six-test rerun. Scoped lint has no errors and 20 existing console/unused-variable warnings in the page seat-map module.
- This qualifies those controlled DOM paths, not the full provenance of API error strings or browser/server error acceptance. Direct review of `seatStatusCalculator.js` confirms expected O(B + S + I + K) status-map work for B bookings, S booking-seat entries, I indexed seats and K applicable blocked-seat entries, with O(U) map space for U distinct IDs. Its nested loops iterate different entry collections rather than multiplying all bookings by all seats. Its tooltip reservation timeout and every other renderer remain subject to broader contract review.


## Admin showtime selection ownership

- Both admin showtime handlers located a generic check-circle icon as their selection indicator. On deselection this could remove the availability icon; selecting a new page showtime could also fail to create a visible selection indicator. Each template now owns a persistent, explicitly marked selection indicator, and handlers toggle only its visibility. This replaces duplicated icon creation/removal branches without changing the O(T) button update for T showtimes.
- Numeric IDs are compared consistently after DOM string conversion, showtime IDs are escaped in their data attributes, and numeric zero remains valid during content rendering and polling. The existing booking-inventory utility owns the empty-ID predicate; null, undefined and empty legacy IDs still do not select a single showtime. Legacy inventory wildcard behavior is unchanged.
- Nine tests cover both indicator paths, availability-icon preservation, selected numeric-zero rerenders, attribute boundaries, selected content, booking-load behavior and polling. Eight fail before the fix; the page-load preservation case is a control. The isolated frontend passes 218 tests in 31 suites and its production build. Scoped lint has no errors and 28 existing warnings. These are DOM/timer checks, not live keyboard or browser/server acceptance.

## Seat-map polling request ownership

- A slow booking request allowed every interval tick to start another fetch. Responses could overwrite state after cleanup or after a showtime/performance switch, and cleanup could be followed by a null-performance dereference. Each polling interval now permits one outstanding request, captures the target performance/showtime, and verifies both its interval ownership and target after awaiting. Finalization releases the request guard on success or failure. Superseded failures no longer log errors for the replacement view.
- Seven async timer tests cover overlap, cleanup, showtime changes, performance changes, restart, failure recovery and unchanged-data controls. Five fail against the previous implementation. The isolated frontend passes 225 tests in 32 suites and its production build; scoped lint has no errors and 20 existing page-module warnings. In-flight HTTP requests are ignored when stale rather than cancelled; this is a state-ownership fix, not proof of network cancellation or live navigation acceptance.
- Follow-up source leads remain: `detectBookingChanges` compares booking IDs/status only, so seat reassignment or metadata changes may stay invisible; tooltip expiry is calculated from a local 15-minute constant, and a search of backend source found no corresponding booking-expiration implementation. These leads require contract/source confirmation and regressions before correction. They are not covered by the passing lifecycle tests.

- Refreshed working-tree AST inventory parses 499/499 files, 5,911 functions, 96 duplicate-body groups and 40 complexity candidates. All recorded source hashes match. Pending source remains included; complete semantic review is still unproven.


## Polling seat changes and live interaction data

- Booking change detection compared only IDs and statuses. An assigned seat, showtime, customer or ticket-price/type change could remain invisible while the status stayed confirmed. The page now indexes previous records by ID and uses the installed Lodash deep comparator for complete JSON booking records. Booking-array order and object-property order alone do not force refresh. The index requires expected O(B) work and O(B) references for B bookings; comparisons now also traverse record content rather than only status strings. No claim of constant-cost comparison per booking is made.
- Refresh now updates normalized seat lookups, status attributes, colors and cursors. Click/context-menu listeners read the current status instead of their attachment-time value. Tooltip attachment is shared between initial setup and refresh, replacing listeners that retained an obsolete status map. Mixed-case/padded IDs use the existing normalization owner in tooltips and page joins.
- Shared `buildSeatDetails` replaces a pricing-section scan for each indexed seat during tooltip setup. For I indexed seats and P pricing entries, construction uses expected O(I + P) joins and O(I + P) temporary/index space, replacing O(IP) scans. It follows the existing name-or-tier matching policy. This is an analytical source bound, not a measured browser speedup.
- An empty status map no longer skips the statistics refresh, so an indexed map correctly returns to all seats available after the last booking is released. The complete capacity/statistics behavior of legacy maps without `indexMap` still requires separate qualification.
- Ten tests cover unchanged-status seat/showtime/customer/ticket changes, ordering controls, a real polling-to-DOM/tooltip update, current click/context-menu actions, last-release statistics and both tooltip ID attributes. Seven initial regressions and two added normalization regressions fail against their previous sources. The first test run exposed a Vitest matcher-formatting error for a DOM argument; the corrected primitive/identity assertions were rerun against the old source and demonstrated the action regression directly. The final isolated frontend passes 235 tests in 33 suites and the production build. Scoped lint has no errors and 21 existing warnings. Backend source is unchanged; its previously recorded qualification remains 234 tests in 38 suites.
- These checks do not establish live browser/server acceptance, selection reconciliation after a seat becomes occupied, or delayed setup/pan-zoom cleanup. The local tooltip expiry constant remains unresolved; no booking-expiration protocol was introduced.

- Refreshed AST evidence parses 500/500 files with 5,923 functions, 96 duplicate-body groups and 40 complexity candidates. Every source hash matches. Pending source remains included; complete semantic review remains unproven.


## Delayed seat-map setup and page resource disposal

- The page's delayed setup queried a global selector after rendering. Rapid showtime changes attached duplicate handlers to the newest map, and cleanup or removal could leave a callback that initialized an unrelated replacement map. The page also retained its pan/zoom instance after cleanup.
- One page-owned setup timer is now cancelled during replacement and cleanup. Setup captures the performance and exact rendered element and checks that it remains connected inside the original content container. The pan/zoom initializer receives that element directly. One cleanup method owns the timer, pan/zoom disposal and tooltip destruction, and clears their references. Resources are released before replacing the map.
- Seven tests fail against the previous implementation and pass after correction: cleanup before setup, rapid replacement, repeated cleanup, immediate resource release, removed containers, competing global selectors and changed performance identity. The isolated delivered frontend passes 242 tests in 34 suites and its production build. Scoped lint has no errors and 35 existing warnings across the page and seat-map module. The build retains the previously recorded font/import warnings.
- This qualifies page-level setup cancellation and disposal calls with a controlled pan/zoom initializer. The actual pan/zoom utility still uses a shared document event namespace, delayed fitting/hints and animation frames; full instance-local teardown requires its own review and regressions. Browser navigation and touch acceptance remain unverified. Backend source is unchanged and was not rerun for this slice.

- Refreshed working-tree AST inventory parses 501/501 files, 5,938 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. This includes pending source and does not establish complete semantic review.


## Pan/zoom instance teardown and queued work

- Every pan/zoom instance used the same jQuery document namespace. Disposing one removed other maps' keyboard/drag listeners. Repeated drag starts could also add duplicate move listeners. Each instance now owns a distinct namespace and replaces only its own drag listeners.
- Anonymous native wheel/touch propagation guards survived disposal. Those guards now have an instance-owned function reference and are removed with the gesture listeners. Both public controller disposal and direct instance destruction cancel delayed fit/hint callbacks, remove the owned hint, cancel transform/zoom frames and reset transient gesture/animation state. Destruction is idempotent.
- Repeated zoom actions previously scheduled independent animation chains. A new zoom replaces the pending animation; at most one transform frame and one zoom frame remain queued per instance. The internal timer collection removes completed callbacks and is cleared on destruction. The fit/hint call sites schedule only a constant number of timers. This bounds queued work for those paths; browser SVG geometry/layout costs and animation smoothness have not been profiled.
- Fourteen tests use real jQuery/DOM listeners with controlled timers and frame queues. Eleven regressions fail before correction; three controls cover live keyboard/fit behavior, an SVG zoom transform and ordinary hint expiry. The isolated delivered frontend passes 256 tests in 35 suites and its production build. Scoped lint has no errors and one existing unused catch-variable warning. Build font/import warnings remain as previously documented. Real browser wheel/touch gestures and rendering performance remain unverified.
- Direct-source review also identifies a delayed initializer and an incompatible tooltip-constructor call in `components/SeatMapViewer.js`; those consumer paths still require caller tracing and regression qualification. Passing utility tests do not establish complete caller lifecycle correctness. Backend source is unchanged and was not rerun for this slice.

- Refreshed AST inventory parses 502/502 files with 5,959 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending source remains included; complete semantic review remains unproven.


## Exported seat-map viewer lifecycle and simple-seat state

- `SeatMapViewer` passed an options object to a tooltip constructor that expects an element ID, making viewers share an incorrectly named tooltip. Each viewer now owns a unique ID, one delayed pan/zoom setup, and an abort controller for seat callbacks. Rendering replacement data and destruction release all three resources and clear stale details. Delayed setup receives the captured element and checks its ownership before initialization. Container lookup accepts IDs containing CSS punctuation.
- Hover-only callbacks now attach, repeated attachment replaces listeners, and callbacks read current booking status. Both full and legacy simple seat-ID attributes are supported. Update methods return render completion/failure, numeric showtime zero remains valid, and error markup uses the existing escaping helper.
- Real simple SVG generation expects uppercase seat-detail keys. Without an index map, or with normalized lowercase keys, booked seats previously rendered as available. Simple details now use the existing seat-label initializer, join indexed details by normalized ID, and overlay current booking status. The additional join takes expected O(I + S) time and O(I + S) space for I indexed details and S simple seats; it avoids a scan of all indexed details for each simple seat. It does not introduce a new section-ID mapping or infer missing prices.
- Sixteen tests pass; fifteen fail against the previous viewer source and the feature-disabled case is a control. Two checks use the real SVG generator and verify booked color, callback status and ticket price with and without an index map. The isolated delivered frontend passes 272 tests in 36 suites and its production build. Scoped lint has zero errors and one existing console warning. Existing font/import build warnings remain. Backend source is unchanged and was not rerun for this slice.
- Caller tracing finds the definition, factory and component-index export, but no active production consumer. This qualifies exported-component behavior, not a measured active-user improvement or live browser/server acceptance. All-code semantic review remains incomplete.

- Refreshed AST inventory parses 503/503 files with 5,985 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Performance utility queue transitions

- `createBatcher` retained its deadline after a size-triggered delivery. That timer could prematurely flush a later batch. It now clears the owned timer and detaches delivered items before invoking the consumer. Reentrant additions enter a fresh batch; consumer exceptions still propagate without implicitly replaying delivered items. `batchUpdates` similarly detaches its debounced items before invoking its consumer, preserving reentrant additions and avoiding accidental replay after exceptions.
- `lazyLoad` previously started initialization once per concurrent caller. It now retains one in-flight promise and the successful result, resets only after failure, and propagates the original failure to all callers sharing that attempt. Later calls can retry; synchronous failures and falsy successful values remain supported.
- Ten tests cover seven reproduced regressions and three controls for the first-item batch deadline, ordinary debounce behavior, and synchronous lazy failure/retry. All ten pass after correction. The isolated frontend passes 282 tests in 37 suites and its production build. A final test-only `const` correction passes its focused isolated rerun; scoped lint has zero errors and two existing console warnings. Build font/import warnings remain. Backend source is unchanged and was not rerun.
- Each size-batcher owns at most one pending timer; delivery swaps its array in O(1), removing the previous O(N) array copy for N delivered references. Debounced delivery still copies/removes N entries in O(N). Lazy initialization is bounded to one active loader attempt per returned wrapper. Neither batching helper adds a queue-size/retention policy; sustained debounce input can continue accumulating items. No runtime speedup or memory benchmark is claimed.
- Caller tracing found no active production consumers of these exports. Other direct-source leads in this file remain unqualified: cross-function memoization cache collisions/retention, virtual-scroller update geometry/listener ownership, and worker object-URL ownership. The legacy utility index also references names not exported by this module; broader index compatibility requires a separate ownership review. This slice does not establish all-code semantic completion or browser/server acceptance.

- Refreshed AST inventory parses 504/504 files with 6,008 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Memoized result ownership and render invalidation

- All memoized wrappers shared one argument-key/result map, so a second function could return the first function's answer without executing. Each argument-key bucket now uses a weak map keyed by a private wrapper identity. This keeps pattern/global invalidation in the existing cache owner and prevents sharing across wrappers, including wrappers around the same function. A discarded wrapper is not retained by its result bucket. Searches found no external readers of the cache values or active production callers of these helpers.
- Optimized rendering treated falsy results as uncached and compared only dependencies still present in the current array. An explicit successful-initialization flag now caches false, zero, empty string, null and undefined; dependency length changes invalidate removed entries. Exceptions still propagate and later calls retry. The existing dependency-based policy remains; arbitrary render arguments are not added to the cache key.
- Twelve tests pass, including ten failures against the previous source and controls for memoized undefined/failure retry and ordinary dependency changes/render failure retry. The isolated frontend passes 294 tests in 38 suites and its production build. Scoped lint has no errors and two existing console warnings. Build font/import warnings remain. Backend source is unchanged and was not rerun for this slice.
- Memoized lookup retains expected O(1) map work after key generation, now with a second weak-map lookup. Default JSON argument serialization still traverses the arguments and is not a collision-free encoding of every JavaScript value. Distinct argument keys remain unbounded until invalidation; no eviction limit or asynchronous rejection-cache policy is introduced. Dependency checking takes O(D) for D entries, with an O(D) snapshot on successful recomputation. No garbage-collection timing or measured runtime speedup is claimed. Complete semantic review and browser/server acceptance remain open.

- Refreshed AST inventory parses 505/505 files with 6,031 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Virtual-scroller geometry and resource ownership

- `createVirtualScroller` captured the original item count and viewport height, so replacement data retained an obsolete spacer and shrinking data could leave an empty slice at the old scroll offset. Rendering now recalculates both dimensions and clamps the offset to the current scrollable extent. Empty data gets a zero-height spacer; viewport changes are reflected on the next update/scroll render.
- The leading-only scroll throttle dropped the final event during its cooldown. One owned animation frame now reads the latest offset and coalesces intervening events. The returned controller exposes idempotent destruction that detaches only its own scroll handler, cancels the pending frame and prevents subsequent update calls from writing into replacement content. There is no new resize observer or automatic data-source subscription.
- Ten tests use real jQuery with controlled DOM dimensions/frame queues. Nine fail against the previous source; initial viewport/overscan rendering is a control. Tests cover growth, shrinkage, empty data, viewport changes, final rapid-scroll position, bounded queued frames and teardown preserving an unrelated scroll listener. The isolated delivered frontend passes 304 tests in 39 suites and its production build. Scoped lint has no errors and two existing console warnings. Existing build font/import warnings remain; real browser scroll/layout smoothness is unmeasured. No active production caller of this exported helper was found.
- Rendering remains O(V) callback/array work for V visible rows plus the existing two-row overscan, rather than O(N) for all N items. The 10,000-item control invokes five render callbacks for a three-row viewport. This excludes callback cost, HTML size, browser layout, and the externally retained item array. At most one scroll frame is queued per controller. Fixed positive item height remains the assumed input contract; malformed dimensions and arbitrary render HTML remain outside these checks.

## Booking lock-order follow-up

- Direct reads of booking creation/update, seat occupancy, performance update, venue propagation and their lock sites found performance-before-booking locking when booking updates can change status or seats. Venue propagation uses venue-before-performance ordering, and performance edits acquire the venue before the performance. No booking deadlock was reproduced in this pass; this source trace is not a complete database deadlock proof.
- The separate pending user-retirement draft reads account state before its transaction and locks the active-admin set without an explicit order. Those account-lifecycle concerns remain open alongside the unanswered deletion-policy decision. No account-retirement or reset-policy edits are included in this delivery. Backend source is unchanged and its previously recorded 234-test/38-suite qualification was not rerun.

- Refreshed AST inventory parses 506/506 files with 6,057 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included; complete semantic review remains unproven.


## Router transition ownership and page-load initialization

- The active router awaited page rendering/setup without retaining navigation ownership. A slow previous render or setup failure could replace the current page, run stale setup, or overwrite its title/scroll state. Page loading now has one dedicated owner, imported by the router, with a distinct state object per transition, including repeated navigation to the same module with different parameters. Ownership checks follow async boundaries and potentially reentrant cleanup, SEO and navigation callbacks.
- The pending working-tree cleanup behavior is incorporated and qualified in this slice: the previous module is cleaned once, partial current setup is cleaned on failure, and cleanup errors are reported while replacement navigation proceeds. A failed module is not cleaned a second time during the next transition. Stale failures cannot replace current content. Error messages are escaped using the existing HTML helper, and null rejection values retain the generic error view.
- Nine initial tests ran against a verbatim extraction of the previous working-tree loader body (including its pending cleanup block): seven failed and two ordinary-navigation/cleanup-error controls passed. After correction, those nine and three added reentrant-navigation tests pass. A test fixture quote syntax error was corrected before recording that baseline. The isolated frontend passes 316 tests in 40 suites and its production build, which resolves the router's new owner import. Scoped lint has zero errors and five console warnings, including assertions of reported errors. Existing font/import build warnings remain. Backend source is unchanged and was not rerun.
- Transition bookkeeping takes O(1) work/state per invocation and retains one current transition; outstanding render/setup promises retain their own state until completion. Superseded work is ignored at router-owned boundaries rather than cancelled. Individual page modules must still guard their own async side effects and release resources in cleanup; this change cannot prevent arbitrary DOM writes inside a page's unresolved `afterRender`. Live browser/server navigation acceptance remains unverified. Broader startup/session monitoring and legacy lazy-loading/index concerns remain under review; complete semantic coverage is not established.

- Refreshed AST inventory parses 508/508 files with 6,087 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Public performance-list request and callback ownership

- Router guards cannot prevent page-owned `afterRender` writes. The public performance list now owns a distinct initialization state and captures the exact list element before fetching performances/venues. Cleanup invalidates that state; late success/failure and replacement elements reusing the list ID cannot initialize a filter, overwrite data or render a stale error. Repeated initialization destroys the previous filter before starting its replacement.
- Filter callbacks capture their filter instance and verify both initialization and filter ownership. View-button setup replaces only its namespaced handlers, and cleanup detaches them from the retained original buttons without removing unrelated listeners. Unused imports are removed. The on-sale statistic now preserves zero instead of substituting the entire catalogue size.
- Eight initial tests reproduce seven failures against the prior source, with normal initialization as a control. Two added checks cover current request errors and an absent target causing no request. All ten pass. The isolated frontend passes 326 tests in 41 suites and its production build; scoped lint has zero errors and three console warnings, including test assertions. Existing font/import build warnings remain. Backend source is unchanged and was not rerun.
- Ownership checks add O(1) work per completion/callback and one current state/handler collection. Rendering/filtering costs remain those of their existing owners, and in-flight HTTP requests are ignored when stale rather than cancelled. Tests use a controlled filter to qualify the page boundary; they do not prove disposal of the real filter's internal listeners/timers. Direct-source leads in `PerformanceFilter` include global element/listener ownership and attribute escaping, which require their own regressions. Home-page featured loading also remains under lifecycle review. Live browser/server acceptance and full semantic review remain open.

- Refreshed AST inventory parses 509/509 files with 6,113 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Performance-filter attribute boundaries

- URL-derived search/date values and venue option IDs could break out of HTML attributes. The component's local text-node serializer did not escape quotes, also truncating ordinary quoted search text. Its public escape method now delegates to the shared HTML-escaping owner, and all dynamic input/option values use it. Autocomplete labels retain literal text behavior.
- Five tests fail against the previous source and pass after correction: URL search/dateFrom/dateTo attribute boundaries, venue option ID/name boundaries, and quoted search/autocomplete text round trips. The payload checks demonstrate controlled DOM attribute/element injection; real-browser script execution was not tested. Invalid date strings remain invalid input values rather than being silently normalized into dates.

## Performance-filter listeners and pending search ownership

- Global element lookups attached controls to another filter and wrote autocomplete/UI state into the first matching component. Control, dropdown and UI lookups now remain inside the captured component container. Existing IDs are retained for compatibility; this is not a unique-ID/accessibility redesign.
- Each render replaces one abort controller for fixed control/document listeners. Autocomplete rows use a separate controller, released on result replacement, hiding, rerender or destruction, so repeated suggestions do not retain old row handlers until page teardown. Destruction also clears the pending search and releases its URL manager. The URL manager now retains/removes its own popstate callback, including idempotent destruction and replacement setup, without removing another manager's listener.
- One cancellation method owns pending search work. Clearing filters, explicit replacement, autocomplete selection and rerender cancel the preceding typed search before changing state. Completed timers clear their reference. This prevents an old search value overwriting the user's newer action.
- Ten initial real-component tests reproduce nine failures against the previous lifecycle implementation, with normal debouncing as a control. Three added tests cover component-local autocomplete, retained-row destruction and immediate release on suggestion replacement. Scoped ID selectors initially exposed a duplicate-ID selector inconsistency in the DOM test environment; container-scoped attribute selectors were used and rerun. The final isolated frontend passes 344 tests in 43 suites and its production build. Scoped lint has zero errors and two existing console warnings. Existing font/import build warnings remain. Backend source is unchanged and was not rerun.
- Fixed listeners and the search timer are bounded per live component; suggestion listeners use O(R) state for R currently rendered results and are released on replacement. The internal search path supplies at most ten suggestions, while direct public calls can supply more. URL synchronization still uses the existing generic value parser and filter schema: numeric/boolean-looking search values and multi-showtime date semantics remain review leads. Search-index construction, fuzzy-search cost and live browser keyboard/navigation acceptance are not qualified by these DOM/timer checks. Complete semantic review remains open.

- Refreshed AST inventory parses 511/511 files with 6,138 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Declared text URL parameters and serializer ownership

- The generic URL parser converted text filter values such as `0`, `001`, `false`, `true` and `null` before the filter consumed them. This lost leading zeros, silently disabled some searches, or raised `trim is not a function`. URL reads now retain strings for fields whose existing default value declares text. Other fields keep the existing generic conversion. Caller tracing found the performance filter's explicit text defaults and the seat-management caller's nullable IDs; nullable-ID conversion is unchanged.
- History updates now call the existing query-string owner instead of duplicating default/empty-value filtering and encoding. Query/full-URL generation and history updates retain the same serializer. Both paths still traverse P current parameters in O(P) work plus URL encoding costs; this consolidates behavior without an asymptotic improvement.
- Ten tests cover eight regressions reproduced against the previous source and controls for generic conversion and serialization of defaults, empty values, punctuation, false and zero. They also exercise real filter application, input values, URL round trips and manager popstate notifications. All pass. The isolated frontend passes 354 tests in 44 suites and its production build; scoped lint has no errors and one existing console warning. Existing font/import build warnings remain. Backend source is unchanged and was not rerun.
- This uses declared text defaults, not a new general validation schema. Numeric parameter bounds, unknown keys, nullable-ID semantics and filter-page back/forward UI synchronization remain separate review concerns. Live browser/server acceptance and complete semantic coverage remain open.
- A fresh GitHub open-PR query returns an empty list. Git registers only the main checkout, and the filesystem has no `orchestra-pr-*` paths remaining. This verifies the current queue/cleanup state; it does not qualify unrelated pending source for delivery.

- Refreshed AST inventory parses 512/512 files with 6,151 functions, 95 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Home-page featured loading and bounded selection

- The home page started featured loading without returning its completion, had no cleanup, and wrote through a global selector after awaiting data. It now returns the load promise to the router, retains distinct request ownership and the exact target element, ignores superseded responses/errors, and invalidates pending writes on cleanup. Missing targets start no request. Cleanup removes only the page's namespaced click handlers from its retained card collection. Unused imports are removed.
- Featured selection previously filtered the full catalogue into a temporary array before slicing six cards. The selection operation now owns the existing six-card limit and stops after collecting six eligible entries. It preserves source order and the existing nested `ticketingInfo.status` predicate. For K inspected entries, selection costs O(K) with at most six collected references; worst-case K=N remains O(N), replacing an O(N) intermediate reference array. The fetched catalogue and network response still contain N entries. This does not qualify a broader upcoming/cancelled/sold-out eligibility policy.
- Eleven tests demonstrate eight failures against the previous source and three controls for the existing six-card/status predicate, current errors and empty data. Checks cover pending completion, cleanup, out-of-order results, replacement target identity, stale errors, retained-card handlers and missing targets. A 1,000-entry fixture with eligible entries first reduces status reads from 1,000 to six. This is a work-count check, not a measured browser speedup.
- The isolated frontend passes 365 tests in 45 suites and its production build. Scoped lint has zero errors and three console warnings, including test assertions. Existing font/import build warnings remain. Backend source is unchanged and was not rerun. In-flight requests are ignored rather than cancelled; live browser/server navigation and complete semantic review remain open.

- Refreshed AST inventory parses 513/513 files with 6,177 functions, 95 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Performance-statistics price bounds and temporary allocations

- Catalogue price bounds and each performance's ticket-type/pricing-section minimum used argument spreading into `Math.min`/`Math.max`. Large inputs raise `RangeError: Maximum call stack size exceeded`. Running numeric bounds now replace argument spreading and mapped/filtered intermediate arrays. One catalogue traversal also counts statuses through the same private predicate used by the public array-filter methods.
- Existing semantics remain: positive ticket-type minima take precedence over pricing sections, then direct price fields; numeric strings remain supported; the displayed maximum is the largest performance starting price. Both status locations retain their existing OR behavior, including contradictory statuses contributing to both counts. Nonpositive prices retain the TBA display.
- Six tests include three reproduced failures against the previous source (one million catalogue entries, ticket types, or pricing sections) and three controls for price precedence, statuses and empty/nonpositive input. An initial 200,000-entry fixture did not reproduce inside the test worker although plain Node rejected that argument count; the threshold depends on runtime stack limits. The larger fixture is a robustness regression, not a production load profile.
- Aggregation takes O(N + T + S) work over catalogue entries and the ticket/section entries actually inspected, with scalar auxiliary storage. The caller's input arrays remain allocated; public `getOnSale`/`getSoldOut` methods still return arrays by contract. This removes intermediate storage and argument limits without claiming an asymptotic time improvement or measured browser speedup.
- The isolated staged-source frontend passes 371 tests in 46 suites and its production build. Scoped lint has zero errors and six existing console warnings. Existing font/import build warnings remain. Backend source is unchanged and was not rerun. Live browser/server acceptance and complete semantic review remain open.

- Refreshed AST inventory parses 514/514 files with 6,184 functions, 95 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Performance-filter history synchronization

- `URLQueryManager` notified subscribers on browser history changes, but `PerformanceFilter` did not subscribe. Controls, filter state and results stayed on the preceding query. The filter now reads manager state, updates its own controls and notifies result consumers on history notifications. It cancels pending debounced search and hides/releases old autocomplete rows before notification, preventing stale interaction from overwriting the restored query.
- Filter-owned URL writes use the manager's existing silent option to avoid recursive/duplicate notifications. Applying history emits without writing history, preserving unrelated query values and fragments during that operation. Manager destruction clears this subscription with its other subscribers; URL-disabled filters remain independent.
- Six real-component tests reproduce four failures against the previous source, with ordinary input and teardown/disabled behavior as controls. They check bidirectional query restoration, omitted defaults, subscriber-visible filtered results, stale timer/row disposal and no history rewrite. The isolated frontend passes 377 tests in 47 suites and its production build. Scoped lint has zero errors and one existing console warning. Existing font/import build warnings remain. Backend source is unchanged and was not rerun.
- The subscription stores one callback per live filter; each history notification updates the fixed filter schema plus existing consumer filtering/rendering costs. These are DOM/history-event checks, not live-browser navigation acceptance. Both listing-page callers still initially pass the unfiltered catalogue to display despite initializing filter controls from URL state; this is a separate confirmed source lead requiring page-level regression coverage. Multi-showtime date matching and full semantic review also remain open.

- Refreshed AST inventory parses 515/515 files with 6,197 functions, 95 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Initial URL filters on public and administrative listings

- Both pages initialized real filter controls from URL values but initially displayed the entire fetched catalogue. Initial display now calls the existing filter owner before rendering, just as later filter callbacks do. Full source data remains retained for subsequent filtering and catalogue statistics.
- Six page-level checks use the real filter with controlled data/services and display/event methods: matching search and no-match search reproduce four failures against the previous page source; empty-query behavior supplies two controls. The first post-fix assertion compared full search-result objects and exposed the existing fuzzy-search `titlePinyin` enrichment; assertions now compare selected record identities while also verifying that source data is retained.
- Test initialization initially failed because Vitest lacked the production `@` source alias. Its config now declares the same alias; production module resolution is unchanged. This config change enabled the old-page regressions before either page was fixed.
- The isolated staged-source frontend passes 383 tests in 48 suites and its production build. Scoped lint reports zero errors, 49 existing source warnings (predominantly unused administrative imports/constants), and one ignored-config notice. Existing font/import build warnings remain. Backend source is unchanged and was not rerun. These checks qualify the initial filter/display boundary rather than actual card/table rendering or server acceptance.
- Filtering costs remain with `PerformanceFilter`; initialization now pays the same filtering work required by the visible URL query. Administrative initialization still lacks request-state checks after awaits, and list actions use broad document-handler removal and delayed dropdown listener setup. Existing cleanup in `performances/seatTemplates.js` destroys only the filter. Those lifecycle paths require separate regression coverage and remain open; full semantic review is incomplete.

- Refreshed AST inventory parses 516/516 files with 6,217 functions, 95 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Administrative performance-list lifecycle and event ownership

- Administrative initialization could continue after cleanup, overwrite a newer request, initialize replacement DOM IDs, or report a departed request's failure. Each initialization now captures request ownership and both exact table/filter elements, checks them after each await and before retained filter callbacks, and avoids starting requests when required targets are missing. Ticket types remain local until the whole current initialization succeeds. Existing request ordering is preserved.
- Cleanup belongs to the page lifecycle rather than the seat-template mixin. It invalidates pending writes, destroys the current filter, releases list events and removes the legacy `window.PerformancesPage` reference only when the page owns it. Source search confirms the seat-template mixin has only this composition caller. In-flight requests are ignored when stale rather than cancelled.
- List setup previously removed unrelated document/button click handlers, retained delegated actions after cleanup, and queued dropdown listener installation with a zero-delay timer. Each setup now owns a unique namespace and retained page root. Actions are delegated inside that root; setup/cleanup remove only owned listeners. Dropdown opening replaces the current dismissal handlers immediately, and closing/toggling/action/scroll/cleanup release them. The action-to-method mapping consolidates four repeated dispatch blocks while preserving selected IDs. Events can continue to unrelated document listeners; the prior document-level stop-propagation did not prevent other listeners on that same document.
- Eleven initial real-filter/list/cleanup checks reproduce nine failures against the previous source, with ordinary dropdown/action behavior and current error reporting as controls. Four added checks cover outside-root actions, all four action dispatches, dropdown toggle/scroll with unrelated listeners, and conditional legacy-reference disposal. All fifteen pass. Existing initial-filter tests retain a controlled list mixin and now provide its cleanup contract explicitly.
- The isolated staged-source frontend passes 398 tests in 49 suites and its production build. Scoped lint has zero errors and 58 warnings, including existing unused imports/constants and console assertions. Existing font/import build warnings remain. Backend source is unchanged and was not rerun. These checks do not qualify actual administrative mutation modals or live browser/server navigation.
- Request guards add constant state per page. Fixed action handlers are bounded per retained root, and at most one dismissal click/scroll pair remains per open list dropdown; the delayed-listener queue is removed. Closing scans the root's dropdown elements, so DOM work is not claimed constant. Modal/template asynchronous work, post-mutation list refreshes, unused parent imports and complete semantic review remain open.
- A fresh GitHub query returns no open PRs. Git registers only the main checkout, and no `orchestra-pr-*` filesystem paths remain. This verifies queue/worktree cleanup state without qualifying unrelated pending source.

- Refreshed AST inventory parses 517/517 files with 6,246 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Administrative post-mutation refresh owner

- Five mutation paths (legacy form submit, wizard create/update, duplicate and delete) independently reloaded the catalogue and displayed every entry. They did not update the filter's fuzzy-search index, so subsequent searches could show stale records. Each path now captures its originating list state before asynchronous work and calls one page-owned refresh method after mutation. That owner updates filter data/index and displays results through the current filter selection, retaining the full catalogue separately.
- Initial loading and refresh share one exact-element/state predicate. Refresh captures filter identity plus its own request token: responses/errors from a departed page, replaced table/filter or superseded refresh cannot update the current list. A mutation finishing after a new initialization cannot initiate a refresh for that newer visit. Current refresh failures propagate to each caller's existing error handler. Mutation requests and success notifications retain their existing semantics; this does not cancel committed writes or qualify modal lifecycle.
- Nine initial checks using real page/mutation/filter methods reproduce eight failures against the previous source, with current refresh error handling as a control. Three added checks cover stale refresh errors, replacement table identity and a filter choice changed while loading. All twelve pass. Network responses, notification/modal boundaries and actual table rendering are controlled; this is not a live server mutation acceptance test.
- The isolated frontend passes 410 tests in 50 suites and its production build. Initial scoped lint exposed six existing quote-style errors in the touched details module; these were corrected, then scoped lint, all twelve refresh tests and the production build passed again. Scoped lint retains 58 warnings, predominantly existing unused imports/constants and console statements. Existing font/import build warnings remain. Backend source is unchanged and was not rerun.
- The shared refresh removes five repeated fetch/extract/display blocks. Each accepted response now rebuilds the existing search index and runs current filtering; these costs depend on catalogue/text size and the existing Fuse configuration. Identity/request checks use constant additional state, but stale HTTP work still runs to completion. Modal/template asynchronous ownership, deletion warning/data-retention semantics, parent import cleanup and complete semantic review remain open.

- Refreshed AST inventory parses 518/518 files with 6,286 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Administrative composition dependencies and unused declarations

- The administrative composition module retained imports, destructured admin exports and constants after their consumers moved into mixins. Its baseline lint result was 47 warnings: 46 unused bindings plus one console warning. The parent now imports only its initialization dependencies and composed methods. The mixins remove unused copied constants; unused seat-detail/admin imports are also removed. The live showtime editor imports the existing `TIER_OPTIONS` owner from `tierConfig.js`; its literal exactly matches the removed local definition.
- An AST comparison before/after confirms identical function names and body hashes for all 116 functions across the five changed modules. Only imports and top-level unused declarations change. Removed parent dependencies that remain needed are imported by the relevant mixins; the two other utility owners inspected contain exported helpers rather than required registration work. No new behavior-mirroring tests were added for this mechanical cleanup.
- Scoped lint changes from 77 to 14 warnings across these five modules, with zero errors. Remaining warnings concern existing method locals/parameters and console statements. The isolated staged-source frontend passes all 410 tests in 50 suites and its production build. Existing font/import build warnings remain. Backend source is unchanged and was not rerun.
- The same isolated build reports 1,446 transformed modules instead of the preceding 1,450. Its vendor chunk is 183.41 kB / 56.28 kB gzip, versus the preceding 254.23 kB / 81.30 kB gzip. These are local build artifacts under the current configuration, not a measured startup/network/browser improvement. Function algorithms and their asymptotic complexity are unchanged.
- Default seat-layout values still recur in several legacy consumers, and modal/template asynchronous ownership plus the complete semantic review remain open. This cleanup does not establish a new global layout schema or change lifecycle/data-retention policy.

- Refreshed AST inventory parses 518/518 files with 6,286 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Constants loading, cache invalidation and initialization ownership

- Concurrent constants-service readers previously each started a 100 ms polling interval. Clearing the cache did not invalidate the active request, allowing an old response to repopulate it or forcing a replacement read to join invalidated work. The service now shares one pending promise; clear resets current ownership, and only the current request can change cached data, error or loading state. Existing callers of invalidated work still receive that request's own value/error.
- The store now shares one pending initialization and owns its completion independently of service cache state. Reload invalidates the preceding initialization before requesting fresh data. Older successes/failures cannot install data/defaults, mark the replacement initialized, or clear its loading flag. `getAll` delegates directly to the initialization owner rather than rereading mutable cache state after an await. Current failure continues to reject and retains existing synchronous default-getter behavior; retry remains available.
- Nine initial checks reproduce seven failures against the prior service/store, with ordinary cached reads and synchronous-client-failure retry as controls. Three added checks cover shared store reads, existing current-failure/default/retry behavior, and the value returned to an invalidated reader. The 50-reader fixture previously created 50 timers; the replacement creates none. All twelve pass. This checks actual service/store layers with controlled API responses, not a live constants endpoint.
- The isolated staged-source frontend passes 422 tests in 51 suites and its production build. Scoped lint has zero errors and three existing console warnings. Existing font/import build warnings remain. Backend source is unchanged and was not rerun.
- For W waiting readers and P polling ticks, the old waiting mechanism scheduled O(W) timers and O(WP) polling callbacks; it now uses one current promise plus the O(W) promise subscriptions needed to deliver W results, with no polling callbacks or imposed polling delay. Explicit clear/reload can leave invalidated HTTP work running; it cannot update current cache state. This is a timer/work-count result, not measured production latency.
- Direct source inspection finds synchronous consumers of the constants store in the showtime editor and venue templates, but no application startup initialization call in `main.js` or the inspected first-party call sites. This fix qualifies the load/reload API, not that missing startup integration or its failure policy. Those consumer paths and full semantic review remain open.

- Refreshed AST inventory parses 519/519 files with 6,310 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Constants endpoint contract and administrative consumers

- Direct route/client inspection exposed a contract mismatch missed by the preceding concurrency fixtures: `/api/constants` returns a raw constants object, and `apiClient.get` returns parsed JSON unchanged, but the service read `response.data`. A new raw-response regression reproduces `undefined` against that service. The service now caches/returns the raw response; previous concurrency fixtures are aligned with the real endpoint and rerun. A local HTTP check mounting the real Express constants router confirms status 200, 16 raw fields, five system IDs, and no `data` envelope. This corrects the previous fixture limitation; it is not acceptance of the full deployed app.
- Administrative performance initialization now includes constants loading in its existing parallel catalogue/venue request phase. It installs the editor/filter only after the current initialization has constants, and existing state/element checks prevent late initialization after cleanup. Settings ticket loading also awaits constants before rendering, and its mismatched local system-ID list is removed in favor of the store's server-provided proxy. Existing load-error paths report constants failures instead of classifying/rendering fetched types with uninitialized IDs. Cached subsequent reads reuse the store.
- Seven consumer checks use the actual store/service and showtime renderer, with controlled API/modal boundaries. They cover readiness, current failure, cleanup, server-ID classification, pending settings loads, error handling and the existing cannot-delete dialog. All seven fail against the previous consumer source after correcting an initial settings response fixture to include the standard success envelope. The service's raw-object regression separately reproduces its old mismatch. Older page-boundary tests now explicitly stub the newly required initialization contract; they remain isolated lifecycle tests.

## Nonempty pricing-section rendering

- Executing the real editor from the constants consumer test found another defect: `renderPricingSections` appends HTML with `forEach` and then calls `.join` on its undefined return value. Remove that invalid join while retaining the existing accumulation and order. This correction is a separate code commit.
- Two direct render checks reproduce crashes for one and multiple pricing sections; the empty-section prompt is a passing control. All three now pass and verify ticket controls, names and showtime/section identities. These checks do not qualify all dynamic attribute escaping in that large renderer; section-name and other attribute boundaries remain review leads.
- The final isolated staged-source frontend passes 433 tests in 53 suites and its production build. Scoped lint has zero errors and 13 existing warnings, including console assertions. Existing font/import build warnings remain. Backend source is unchanged; the prior 234-test backend suite was not rerun, while the bounded real-router HTTP contract check above passed.
- Constants loading adds a cached dependency to the two administrative consumers. Performance loading keeps it parallel with catalogue/venue reads; settings waits before ticket-type classification. Pricing rendering retains O(S x T) output work for S sections and T ticket types. No browser startup-latency or production performance claim is made. Venue-template consumption, settings listener/request lifecycle, complete renderer escaping, modal ownership and full semantic review remain open.

- Refreshed AST inventory parses 521/521 files with 6,353 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Pricing-section HTML attributes and removal confirmation

- Section names were inserted directly into input value attributes, truncating ordinary names containing quotes and allowing element/attribute injection from controlled strings. Base-price and per-ticket-price attribute values had the same serialization gap. The renderer now uses the existing shared `escapeHtml` owner for all three fields. Number-input sanitization still applies to invalid numeric strings; attribute serialization does not make them valid prices or change zero/empty-value policy.
- The removal confirmation interpolated section name, tier and base price as HTML. Those display values now use the same serializer. The existing removal/cancellation flow and underlying section data remain unchanged. This does not qualify the modal's asynchronous state ownership or other notification paths.
- Seven checks reproduce failures against the previous source: three attribute-boundary injections, three confirmation-markup injections and an ordinary punctuation/numeric-value round trip. A cancellation control is added; all eight pass. Tests establish DOM element/attribute injection and literal-text preservation, not browser script execution or production exploit reachability. Malformed price fixtures test the renderer boundary without claiming that server-side numeric validation accepts them.
- The isolated frontend passes 441 tests in 54 suites and its production build. Initial lint found three quote-style errors in the new test; after correction, the eight focused tests and scoped lint pass with zero errors and four existing source warnings. Existing font/import build warnings remain. Backend source is unchanged and was not rerun.
- Serialization adds work proportional to displayed string lengths; section/ticket rendering retains its existing O(S x T) output structure. Remaining showtime-editor templates, notifications, settings listener/request lifecycle, modal ownership and complete semantic review remain open.

- Refreshed AST inventory parses 522/522 files with 6,364 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Toast timer ownership and dismissal

- Direct tracing of section-removal notifications confirms that `Toast.create` already escapes title/message text. The existing text serializer remains unchanged; a literal-markup control passes against both sources. No notification markup-injection finding is claimed for that path.
- Appearance and auto-dismiss timers previously survived manual dismissal. Dismissing before the 10 ms appearance callback could add visible classes again during removal, and repeated dismiss/dismiss-all calls scheduled multiple removal delays. A module-private WeakMap now associates each toast with timer/dismissal state, shared by base and extended notification receivers. Manual dismissal cancels pending appearance/auto work; repeated dismissal keeps one removal delay. Explicit dismissal also releases timers when a caller already detached the element.
- The close button now attaches a native listener that dispatches the existing dismiss event rather than embedding an inline event attribute. Public dismiss-event behavior is retained. The prior-source close-button test failed the inline-free attribute requirement; this does not establish that the old button failed in a normal browser or under a deployed CSP, neither of which was tested.
- Nine initial checks have five failures against the previous source (timer ownership/idempotence and the inline-free close control), with four controls for automatic lifetime, persistence, text escaping and detached/missing elements. Three added checks cover independent toast lifetimes, public dismiss events and explicit cleanup after external detachment. All twelve pass. Initial test quote style was corrected before final verification. No new message/title escaping policy is introduced.
- The isolated staged-source frontend passes 453 tests in 55 suites and its production build. Scoped lint passes with zero errors or warnings. Existing font/import build warnings remain. Backend source is unchanged and was not rerun. Live-browser animation/CSP acceptance is not established by DOM/timer tests.
- Owned timer state is bounded per toast, including a single removal delay regardless of repeated dismissal calls. A WeakMap does not retain toast keys by itself; this is not a heap/garbage-collection measurement. Active notification count remains caller-controlled, and external DOM removal requires explicit dismissal for immediate timer cleanup. `notify.queue` retains its existing references until clear; queue policy, settings lifecycle and the full semantic review remain open.

- Refreshed AST inventory parses 523/523 files with 6,381 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.


## Settings request and listener ownership

- Settings initialization previously continued after cleanup, missing/replaced list elements, and newer visits. Ticket refreshes could overwrite newer data or report stale errors. Initialization now owns the exact main/list elements; each ticket load owns a request identity. Both are checked after constants/API awaits and before error handling. Missing pages start no requests. Current failures retain error reporting and empty rendering, with the count badge cleared consistently.
- Page actions, tabs and notification toggles now delegate from the retained main element through an owned event namespace. Repeated setup removes only its own handlers; cleanup invalidates requests and detaches listeners. Detached/replaced pages cannot dispatch actions before router cleanup. Tab updates stay inside the owned root and compare data/IDs directly rather than interpolating a selector.
- The four mutation/import completion paths capture their originating view for refresh. An old completion cannot refresh a later visit. Modal lifetime, API mutation cancellation, toast timing, notification storage parsing and the existing import-to-localStorage behavior are outside this correction; no destructive import policy is invented.
- Twelve initial lifecycle checks reproduce ten failures against the preceding source, with current failure and ordinary initialization/disabled-delete controls passing. Four added checks cover root-local tabs/preferences, detached-root actions, superseded errors and a mutation completing after a new visit. All sixteen pass. Seven existing real-store constants consumer checks now initialize settings through its actual rendered page lifecycle; all pass.
- The isolated staged-source frontend passes 469 tests in 56 suites and its production build. Scoped lint has zero errors and six existing source warnings (console statements and an unused catch binding). Existing font/import build warnings remain. Backend source is unchanged and was not rerun; live browser/server E2E and full semantic review remain unqualified.
- Request/view ownership adds constant current state. Listener work stays bounded across repeated setup instead of accumulating handlers with each visit. Root-scoped tab changes still scan the page's tabs/panels; ticket rendering retains sorting plus output costs. Stale HTTP and mutation work may finish, but cannot install list results in a later view. No production latency or heap measurement is claimed.

- Refreshed AST inventory parses 524/524 files with 6,415 functions, 96 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included; parsing is not complete semantic review.


## Ticket pricing unit preservation

- The booking calculators own the meaning of `discount`: it is the fraction payable. Opening a multiplier of 1.5 in the percentage editor previously left 1.5 visible and saved 0.015 unchanged. Numeric zero also fell through truthy defaults to full price. The editor now preserves zero with nullish defaults and converts the current input only when its unit changes, including the initial multiplier-to-percentage presentation.
- Eight checks cover numeric/string markups, zero, repeated unit changes, edited amounts, ordinary discounts, unchanged-unit events, and blank validation. Five initial checks failed against the preceding source; the ordinary-discount control passed. All eight now pass. This does not change backend schema, permitted ranges or ticket-type ID policy.
- The isolated frontend passes 477 tests in 57 suites and its production build. Pricing scoped lint has zero errors and six existing settings warnings. Backend tests were not rerun; live browser/server behavior remains unqualified.

## Shared form and stats implementation ownership

- Direct reads and normalized exported-AST comparison confirmed duplicate FormComponents implementations and duplicate StatsCard implementations. Existing direct consumers establish the root component modules as the implementation owners. The forms/data compatibility paths now explicitly re-export those owners, preserving exported names and import paths while removing 737 duplicated lines. This avoids separate copies drifting during later fixes; it does not claim a runtime complexity or latency improvement.
- The isolated staged-source frontend passes all 477 tests across 57 suites and its production build after consolidation. Scoped lint passes with no errors or warnings. Existing font-resolution and mixed static/dynamic import build warnings remain.
- Refreshed working-tree inventory parses 525/525 files with 6,410 functions, 80 duplicate-body groups and 40 complexity candidates. Every recorded source hash was verified. This includes pending working-tree source; structural parsing is not complete semantic review. Broader review, deployment acceptance and live browser/server E2E remain open.


## Shared action button state and Settings styling

- Direct source/caller inspection confirmed Settings passes `disabled` for default ticket deletion, but the shared `actionButton` discarded it. Settings also inserted a second class attribute through string replacement, which discarded the component presentation when parsed. The component now owns native disabled state and additional classes; Settings supplies its delegated action classes through that option. Existing default-type deletion guards remain in place.
- Four DOM checks cover disabled native activation, additional classes retaining component styling, default-ticket controls and an enabled custom-ticket control. Three fail against the prior source; the enabled custom-ticket control passes. All four pass after correction. An initial test-file path mistake was corrected before reproduction; a missing loop brace was fixed after lint. No inline-handler or attribute serialization policy is changed in this slice.
- The isolated staged-source frontend passes 481 tests in 58 suites and its production build. Scoped lint has zero errors and six existing Settings warnings. Existing font/import build warnings remain. The four focused checks also pass after the final test-only loop-brace correction. Backend tests and live browser/server E2E were not rerun. This is constant work per action button; no performance benchmark is claimed.

- Refreshed AST evidence parses 526/526 files with 6,418 functions, 80 duplicate-body groups and 40 complexity candidates; every source hash matches. Pending working-tree source remains included. Full semantic review remains open.


## Linear vertical aisle marking

- Direct review of the two seat-map renderer candidates found the same repeated-prefix implementation: each aisle rescanned all preceding seat segments and sliced/reduced all preceding widths. For A aisles, that geometry work was O(A squared), with repeated prefix-array allocation. A shared generator method now accumulates seat counts and prior widths once, taking O(A) geometry work and constant auxiliary state apart from the output string. Both ordinary and virtualized renderers call the same implementation.
- Four integration checks exercise both renderer paths. Two ordinary coordinate/width/index controls pass against the old source; two operation-count checks fail, recording 32,896 seat-pattern reads for 256 aisles. The corrected implementation passes a bound of 512 reads while preserving all 256 aisle markers. These deterministic checks establish the affected traversal bound, not a browser latency benchmark or a bound on JavaScript string allocation.
- The isolated staged-source frontend passes 485 tests in 59 suites and its production build. Focused final-source tests also pass after whitespace/quote corrections; scoped lint has zero errors or warnings. Existing font/import build warnings remain. Backend and live browser/server tests were not rerun.
- Per-seat coordinate lookup still scans aisle patterns and creates width prefixes; selected-seat membership, numbering and placeholder rendering have separate costs. This change does not make the whole renderer linear or prove virtualization avoids offscreen seat work. Those paths, remaining initialization and broader semantic coverage stay open.


## Per-render column geometry reuse

- Direct tracing confirmed visible seats and offscreen placeholder rows recalculate identical X coordinates for each row. The renderer now creates one column resolver per section render and shares it with placeholders. A local Map caches each column's existing coordinate calculation; no persistent layout-identity cache is introduced. Standalone placeholder generation creates its own resolver by default. Existing numbering, IDs and coordinate arithmetic stay with their existing owners.
- Two added integration regressions check every seat/placeholder X coordinate for a 12-column, unequal-aisle-width fixture and compare one versus 64 rows in both renderer modes. Both fail against the prior source: pattern reads increase from 53 to 3,266. After correction, the read count is independent of row count for this fixture and all coordinates remain unchanged. The earlier four aisle controls also pass.
- For R rows, C distinct requested columns and A aisle segments, repeated coordinate work changes from O(R*C*A) to O(C*A + R*C), with O(C) cache space per section render. The single-column calculator still scans patterns and allocates a width prefix. This does not establish a linear whole-render bound: selection membership, numbering, output construction and placeholder creation retain their own costs. Offscreen rows still emit seat placeholders.
- The isolated staged-source frontend passes 487 tests in 59 suites and its production build; scoped lint has zero errors or warnings. Existing font/import build warnings remain. Backend tests and live browser/server E2E were not rerun. No production latency or heap benchmark is claimed.
- Refreshed AST evidence parses 527/527 files with 6,428 functions, 80 duplicate-body groups and 40 complexity candidates. All recorded source hashes match. Pending working-tree source remains included; full semantic review and initialization coverage remain open.


## Session initialization ownership and pending-check reuse

- The entrypoint embedded session monitoring alongside UI/router setup. A direct extraction moves that lifecycle into `utils/core/SessionManager.js`; `main.js` imports it. Normalized AST comparison confirms all five original non-constructor method bodies are preserved, with the original validation body renamed `validateSession`. The comparison script initially printed an incorrect method count of six; the actual compared set is five. The constructor adds pending-check state and a new `validate` wrapper owns reuse/release.
- Concurrent validation calls and monitor ticks previously started overlapping session requests and could repeat clearing/notifying for the same invalid result. The wrapper shares one pending promise per manager and releases it on settlement, including rejected validation. Subsequent calls still perform fresh checks. The polling interval, initial startup order, anonymous-user behavior and invalid-session messages/redirect delay remain unchanged.
- Six initial checks reproduce three failures (concurrent callers, overlapping interval ticks, duplicate invalid-session handling), with ordinary retry, anonymous calls and interval ownership controls passing. An added failure/retry check also passes. All seven pass. The isolated frontend passes 494 tests in 60 suites and its production build; final focused checks pass after whitespace cleanup. Scoped lint has zero errors and the existing console warning moved with its source. Existing font/import build warnings remain.
- Pending session-check work is bounded to one request per manager rather than growing with unresolved polling ticks; this is not an HTTP timeout or cancellation feature. `stopMonitoring` stops future ticks but does not invalidate a pending check or own the redirect timer. The underlying dirty auth module still mutates state during checks; login/logout stale-response ownership and delayed redirects remain open. No auth race or full session-lifecycle completion is claimed, and no account/security policy was changed.
- Refreshed AST inventory parses 529/529 files with 6,447 functions, 80 duplicate-body groups and 40 complexity candidates; every source hash matches. Backend tests and live browser/server E2E were not rerun. Broader initialization and full semantic review remain open.


## Session monitor stop and redirect ownership

- `stopMonitoring` previously removed only the interval. Pending invalid/rejected checks still cleared/notified and scheduled redirects after stop; repeated invalid results created multiple redirect delays. The manager now owns a single redirect timer and a generation identity. Stopping clears the interval/timer, releases the current pending-check slot and replaces its generation. Late results from the old generation return false before manager-owned clearing, notification, logging or redirect scheduling. The existing promise-identity release guard keeps an old completion from clearing a newer request slot.
- Five added regressions fail against the preceding source and pass after correction: redirect cancellation, duplicate delay/notice suppression, invalid response after stop, rejection after stop, and a fresh request surviving an old completion. The original seven checks remain passing. The isolated frontend passes all 499 tests in 60 suites and its production build. Scoped lint has zero errors and one existing console warning; existing font/import build warnings remain.
- This bounds manager-owned active timers and prevents stale manager callbacks. The auth service still mutates state inside `checkSession`; no claim is made that this prevents its login/logout races. Stopped HTTP requests are not canceled and may overlap a newly started generation. Cleanup must be invoked by the caller; the production entrypoint currently has no shutdown hook. Redirect behavior after a later successful login or route transition remains unqualified. Backend tests and live browser/server E2E were not rerun.
- Refreshed AST inventory parses 529/529 files with 6,459 functions, 80 duplicate-body groups and 40 complexity candidates; every recorded source hash matches. Pending working-tree source remains included. Full semantic and initialization review remain open.


## Startup navigation and modal listener ownership

- Direct startup tracing found SPA link initialization appends a delegated click handler on every call, dispatching navigation multiple times. Initialization now replaces only its own namespaced handler. Modal setup and cleanup previously removed every document handler in `.modal`, including independent lifecycle observers; its control handlers now use a separate private namespace while public modal lifecycle event names remain unchanged. Both modules explicitly import jQuery instead of relying on entrypoint globals.
- Six DOM integration checks reproduce three failures against the previous source: duplicate navigation, lifecycle observer loss during modal setup, and observer loss during cleanup. Three controls retain unrelated delegated clicks, one modal close across repeated setup, and actual delegated-control removal during cleanup. All six pass. The isolated frontend passes 505 tests in 61 suites and its production build. Scoped lint has zero errors and two existing modal console warnings; existing font/import build warnings remain.
- Owned listener count is constant across repeated startup helper calls instead of growing with setup count. No claim is made about URL eligibility, modified-click semantics, dynamic-selector safety, modal content escaping, animation/focus lifetime, or full App shutdown. Backend tests and live browser/server E2E were not rerun.
- Direct source review also identified remaining health-monitor risks: interval ticks can overlap pending fetch/JSON work, stopping does not invalidate pending status/log writes, and older responses can replace newer status. These are open source-confirmed leads without reproduction or a shipped fix in this slice. Development startup currently enables that monitor; production startup does not.
- Refreshed AST inventory parses 530/530 files with 6,469 functions, 80 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches; pending source remains included. Full semantic and initialization review remain open.


## Health monitor request ownership

- Eight checks reproduce six failures against the preceding source: manual-call overlap, polling overlap during JSON parsing, stale response/body writes after stop, old completion replacing restarted status, and missing transport abort/stale-error suppression. Current failure/retry and database-result/interval-ownership controls pass against both implementations. All eight pass after correction.
- A module-owned request identity now spans fetch plus JSON parsing. Manual checks and polling ticks share its pending promise. Settlement releases only its own slot. Stop invalidates the slot before aborting transport, preventing late success, parsing completion or error from replacing cached status or calling `logHealth`. Restart always performs cleanup, including a pending manual check with no active interval. Existing cached status remains available until a current check replaces it, and stale callers still receive their own resolved status objects.
- The isolated frontend passes 513 tests in 62 suites. Final-source focused checks also pass after changing the controller reference to `window.AbortController` for the existing browser/lint environment. Scoped lint has zero errors and 37 existing console warnings. Production builds retain existing font/import warnings. Backend tests and live browser/server E2E were not rerun.
- Pending work is bounded to one current request across repeated monitor ticks; fetch receives the abort signal. A transport or parser ignoring cancellation can finish after restart, but cannot publish stale status. No new request timeout or retry policy is introduced. Explicit callers such as `checkDatabase` can still consume/log their returned old result; this correction guards monitor cache and `logHealth` publication rather than canceling caller continuations. Startup enables health monitoring only in development; full App shutdown and broader initialization review remain open.
- Refreshed AST inventory parses 531/531 files with 6,490 functions, 80 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included; full semantic review remains open.


## Scrollbar initialization and reused-instance configuration

- Direct review of the full wrapper and the installed OverlayScrollbars 2.17.1 implementation confirms that the library uses a WeakMap to reuse existing target instances; repeated initialization alone is not evidence of duplicate instances or a memory leak. Its factory returns an existing instance without applying new options. The wrapper previously passed later configurations only through that factory, silently discarding them.
- The wrapper now queries the existing instance and applies its computed configuration through `instance.options`, preserving the returned instance identity. First initialization still passes the same configuration to the factory. Existing shallow default/override merging remains unchanged; no new deep-merge or automatic destruction policy is introduced.
- Four adapter tests use a stub matching the directly inspected reuse contract. Two fail against the old wrapper (reconfiguration and a synthetic target matching both startup selectors), with default initialization and missing-target controls passing. All four pass after correction. Current source search found no rendered element with those selector classes; the overlap is a fixture, not an observed production failure. Real browser scrollbar geometry/observers are not qualified by the stub.
- The isolated frontend passes 517 tests in 63 suites and its production build; scoped lint has zero errors or warnings. Existing font/import build warnings remain. Wrapper traversal is O(N) calls for N matched targets, excluding library work; the change adds an instance lookup/update rather than a persistent registry. No runtime speed or heap improvement is claimed.
- Direct caller review found user view/edit/add modals discard returned scrollbar instances and remove modal DOM during close. Explicit resource release on those paths remains unqualified; no leak is claimed from the WeakMap alone. App startup discards the bulk helper return (which currently is undefined), and broader modal/route teardown remains open. Backend tests and live browser/server E2E were not rerun.
- Refreshed AST evidence parses 532/532 files with 6,500 functions, 80 duplicate-body groups and 40 complexity candidates; every recorded source hash matches. Pending source remains included; full semantic and initialization review remain open.


## User view modal close ownership

- Direct source review confirmed the view modal discarded its scrollbar instance, allowed repeated close animation/callback scheduling, bound content click suppression to unrelated page cards, and removed other document key handlers through a shared namespace. The view now retains its exact created root and scrollbar, scopes element handlers to that root, owns a unique document key event and guards close with a per-view flag. Animation completion destroys the scrollbar before removing the root and invoking the callback. jQuery is imported explicitly by the module.
- Five DOM checks reproduce four failures against the prior source: scrollbar release, single close scheduling, unrelated content click propagation and independent key-handler retention. The content-click-leaves-modal-open control passes against both sources. All five pass after correction. Scrollbar and animation behavior are stubbed; these checks prove adapter cleanup/order and callback ownership, not real browser animation or library observer disposal.
- The isolated frontend passes 522 tests in 64 suites and its production build; scoped lint has zero errors or warnings. Existing font/import build warnings remain. Backend tests and live browser/server E2E were not rerun.
- Each view owns one close transition, scrollbar handle and document handler. No heap or latency measurement is claimed. Edit/add user modal scrollbar cleanup, external DOM removal, route-level teardown, simultaneous fixed-ID modal policy, confirm/delete modal lifecycle and displayed user-data serialization remain open. No account-retirement policy or unrelated pending work is changed.
- Refreshed AST evidence parses 533/533 files with 6,515 functions, 80 duplicate-body groups and 40 complexity candidates. Every source hash matches. Pending source remains included; full semantic review remains open.


## Shared close transition and confirmation callback ownership

- Direct review of the remaining confirmation utility found repeated/conflicting clicks can queue multiple animations and invoke both confirmation and cancellation callbacks. It also uses global content click suppression and removes independent key handlers. A private shared close helper now owns one root, unique key handler and closing flag. The first close decision wins; its animation removes the root before dispatching one callback. The view modal uses the same helper with its existing scrollbar-release hook, keeping the close invariant in one source.
- Seven additional DOM checks reproduce five failures against the prior source: duplicate confirmation, confirm-then-cancel, cancel-then-confirm, outside click propagation and independent key-handler retention. Content clicks leaving the dialog open and backdrop cancellation-after-removal are passing controls. All seven and the five existing view-modal checks pass. Animations and scrollbar behavior remain stubbed; real browser acceptance is not claimed.
- Current first-party source search found no caller of `showConfirmModal` outside its definition. These are utility-contract corrections, not proof of a live deletion-flow defect. No delete/retirement API or account policy is changed. Callback promise handling and error behavior remain as before; callbacks are invoked after removal and are not awaited by this utility.
- The isolated frontend passes 529 tests in 64 suites and its production build; scoped lint has zero errors or warnings. Existing font/import build warnings remain. Backend tests and live browser/server E2E were not rerun. One close transition per modal bounds repeated-click animation/callback work; active modal count and route teardown remain caller responsibilities.
- Refreshed AST evidence parses 533/533 files with 6,527 functions, 80 duplicate-body groups and 40 complexity candidates. Every source hash matches. Pending source remains included. Full semantic review, edit/add modal cleanup and broader initialization remain open.


## Edit/add profile modal ownership and submission guards

- Both profile modals discarded scrollbar handles and used global selectors/handler namespaces. Repeated close requests queued animations; async validation could start a mutation after close, and an older save completion could close a newer modal. Private per-receiver/per-kind state now retains the exact root, scrollbar, unique key handler and close/submission flags. Close removes only its own handler and releases its scrollbar before removing DOM; an old animation cannot clear a newer state slot.
- A shared submission helper owns the save button and pending flag, checks the originating state before work and after validation/save awaits, and re-enables the current button in `finally`. Repeated clicks do not dispatch a second mutation. Closing during validation prevents mutation dispatch; a mutation already started can finish, but its modal continuation cannot close a later view. Public close methods resolve the current receiver's modal state; UI callbacks retain their own state. Phone/image-preview element handlers and content propagation are scoped to the retained root.
- Eight initial DOM regressions fail against the preceding source, covering resource/close idempotence, stale save completion, stale validation and duplicate submissions in both modes. Eight added checks cover invalid-validation retry, rejected-save retry, late old-animation completion and unrelated click propagation. All sixteen pass. Tests invoke the actual open/close/submission wiring with stubbed form generators, validation, mutations, image upload, scrollbar and animation APIs; real forms, backend writes and library observer disposal are not qualified.
- The isolated frontend passes 545 tests in 65 suites and its production build. Initial lint was invoked from the wrong directory and rerun correctly. Baseline lint then confirmed six existing quote errors and four console warnings. A separate formatting commit fixes only those quotes; normalized full-module AST comparison proves unchanged semantics for that formatting slice. Final focused checks pass; scoped lint has zero errors and the four existing warnings. Existing font/import build warnings remain.
- Submission work is bounded to one current save per modal; state/cache lifetime follows the receiver and close transition. No HTTP mutation cancellation or heap measurement is claimed. Existing save/create service internals may still update lists, notify, or mutate account state after close; those effects are outside the modal guard. Image-upload initialization still uses fixed IDs, and external removal, simultaneous-modal policy, real form serialization and route teardown remain open. No deletion/account-retirement policy or unrelated pending work is changed. Backend tests and live browser/server E2E were not rerun.
- Refreshed AST evidence parses 534/534 files with 6,558 functions, 80 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending source remains included; full semantic review remains open.


## Image selection and upload callback ownership

- Direct review of the root ImageUpload owner found repeated initialization accumulates change listeners and pending reads reselect previews globally after awaiting. Older selections, cleared inputs and removed/replaced modals can therefore install stale images or callbacks. Optional upload completion can still notify after invalidation. A WeakMap now owns one initialized state per input, an exact retained preview and a current selection identity. Initialization cleans up its preceding handler; clear/empty selection invalidate pending work, and cleanup detaches only its own listener. Element lookup uses literal IDs rather than interpolated CSS selectors.
- Read completion, progress, upload completion and component error handling check selection/element identity before their UI effects. Cleanup is returned to callers; edit/add profile modal state retains and invokes it at close start. Reads and uploads already dispatched are not aborted. The lower-level file handler may still emit its own notifications or complete server writes; no cancellation or server ordering guarantee is claimed.
- Eight image lifecycle checks reproduce seven failures against the prior source (duplicate setup, stale selection, replaced preview, cleanup, clear, empty selection and stale upload completion), with ordinary preview/callback behavior a passing control. All eight pass. Both profile close checks additionally verify cleanup is invoked once. Final focused tests pass 24 checks across the image/profile suites. File reads, uploads, scrollbar and animation effects remain stubbed.
- The isolated frontend passes 553 tests in 66 suites and its production build. Scoped lint has zero errors and eight existing warnings (console statements and an unused create-helper option). Existing font/import build warnings remain. Final import ordering and cleanup-wiring assertions were verified by the focused suites. Backend tests and live browser/server E2E were not rerun.
- Current handler/selection metadata is constant per initialized input, but pending reads/uploads can accumulate if providers do not cancel them; no heap or latency bound for that external work is claimed. Independent `getImageDataURL` reads, actual image content/type validation, upload URL handling, generated markup serialization, and `components/forms/ImageUpload.js` remain outside this correction. The forms copy differs in API/formatting and was not silently consolidated. Its broader owner/consumer audit remains open.
- Refreshed AST evidence parses 535/535 files with 6,579 functions, 78 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. The lower duplicate count partly reflects the modified root implementation diverging from the legacy forms copy, not removal of both copies. Pending source remains included; full semantic review remains open.


## One image-upload owner across component paths

- Direct reads confirm both component modules export the same five names; active direct consumers and the main component barrel use the root owner. The forms barrel exposes its legacy copy. Full source comparison found its creation function equivalent under normalized AST comparison except for the root's unused destructured `maxSize` option. That unused creation option is removed; upload validation still owns and uses its `maxSize` option in initialization/file handling. The creation body/remaining parameter AST is unchanged.
- The legacy forms path now explicitly re-exports the root's five functions rather than maintaining a second implementation. Both import paths therefore share the same input-state WeakMap and lifecycle corrections, preserving import/export names. The old forms lifecycle is intentionally upgraded rather than claimed behavior-identical: its duplicate listeners and stale callbacks are confirmed defects. No active direct first-party forms-path caller was found outside its barrel.
- The eight existing lifecycle cases now run through both public paths. Before consolidation, seven forms-path checks fail while all eight root checks and the forms ordinary-selection control pass. After consolidation, all sixteen pass. The isolated frontend passes 561 tests in 66 suites and its production build. Scoped lint has zero errors and three existing console warnings. Existing font/import build warnings remain; no backend or live browser/server E2E rerun is claimed.
- Consolidation removes the legacy implementation and its separate lifecycle state, preventing future fixes from drifting between paths. No asymptotic, bundle-size, heap or latency improvement is claimed. Independent image-data reads, actual upload cancellation/server effects, content/URL handling, markup serialization and route teardown remain open.
- Refreshed AST evidence parses 535/535 files with 6,573 functions, 76 duplicate-body groups and 40 complexity candidates. Every source hash matches. Pending source remains included; full semantic review remains open.


## Selection membership indexing in seat rendering

- Direct review found ordinary, virtualized and legacy rendering each calls array `includes` for every emitted seat (twice for full/short aliases in layout paths). Each renderer now builds one local Set from the selected-seat array and queries that snapshot. Existing full/short ID matching, duplicate handling, selected styling and input immutability are retained. No persistent selection cache or invalidation mechanism is introduced.
- Six integration checks cover the three paths. Three operation-count regressions fail against the preceding source: a six-seat, 1,000-missing-ID fixture reads 12,000 array entries in each layout path and 6,000 in legacy rendering. The corrected implementation passes a 2,000-read bound in each path. Three ordinary controls pass against both sources and check selected A1/B2 styling, full/short aliases, duplicates and a frozen source array.
- Selection work changes from O(S*K) repeated array comparisons to one O(K) index construction plus indexed lookups for S emitted seats, with O(U) extra space for U distinct selected IDs. Expected selection work is O(K+S) under ordinary Set lookup costs; this is not a whole-render bound or browser latency benchmark. Selection is snapshotted at render entry. No contract is claimed for custom callbacks/proxies mutating the source selection during a synchronous render.
- The isolated frontend passes 567 tests in 67 suites and its production build. Scoped lint has zero errors or warnings. Existing font/import build warnings remain. Backend tests and live browser/server E2E were not rerun. Numbering, per-column geometry, placeholder output, generated markup safety and browser interaction retain separate costs/qualification limits.
- Refreshed AST evidence parses 536/536 files with 6,582 functions, 76 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending source remains included; full semantic review remains open.

## Statistics argument overflow follow-up — 2026-12-07

- Direct review of `utils/calculations.js` found `calculateStatistics` spreading every accepted number into `Math.min` and `Math.max`. A standalone Node 24 check failed with 300,000 values; the worker-based Vitest run accepted that size, so the regression uses 1,000,000 values and fails against the previous source with `RangeError: Maximum call stack size exceeded`. Argument limits depend on the engine and execution context.
- Sum, minimum and maximum now share one iteration with two-argument extrema calls. Their reduction uses O(N) time and O(1) extra state, without dataset-sized call arguments. Filtering and median sorting remain unchanged: the overall helper still allocates O(N) arrays and uses a numeric sort for the median. This is not a claim of linear overall statistics or a measured speedup.
- Three tests cover the large frozen input, odd/even medians, empty/filtered input, signed-zero extrema, infinity behavior and source-array preservation. One regression fails against the prior implementation; the two behavioral controls pass. No current first-party caller of this helper was found, so this is shared-utility qualification rather than a demonstrated live page outage.
- The isolated staged frontend passes 570 tests in 68 suites and its production build. Every tracked frontend file in the validation export matches its staged content. Scoped lint has zero errors or warnings; existing font/import build warnings remain. Backend tests and live browser/server E2E were not rerun.
- Seat-status tooltip review remains open: its local 15-minute expiry has no confirmed booking-lifecycle owner, and numeric-string price failure has not been established against the actual API contract. No expiry policy or invalid-value fallback was introduced.
- Refreshed AST evidence parses 537/537 files with 6,585 functions, 76 duplicate-body groups and 40 complexity candidates. Every source hash matches. Pending working-tree source remains included; the full semantic review is incomplete. The live PR queue is empty and only the main worktree is registered.

## Ticket assignment serialization follow-up — 2026-12-07

- Direct review of the live `bookingStepMethods.renderTicketSelection` caller found JSON embedded in a single-quoted HTML attribute without HTML encoding. A normal `Children's` ticket name truncated `data-ticket`, producing a JSON parse failure and preventing jQuery from recovering the assignment object. The form also inserted ticket names/descriptions and section labels as raw markup.
- The assignment renderer now uses the existing `escapeHtml` owner for the JSON attribute, seat attributes/labels, section/tier labels, and assigned/available ticket text. The DOM decodes the payload back into the original data; pricing, group eligibility and assignment behavior are unchanged.
- All three DOM regressions fail against the prior source. They cover apostrophe-containing names, exact assignment payload preservation through JSON and jQuery `.data`, markup/quote-containing ticket and section fields, and assigned-ticket text/price. These are renderer/consumer checks; they do not establish complete click-to-book API acceptance or safety of every booking step.
- The isolated frontend passes 573 tests in 69 suites and its production build. All 323 tracked frontend files in the validation export match staged content. Scoped lint has zero errors and two pre-existing console warnings. Existing font/import build warnings remain. Backend tests and live browser/server E2E were not rerun.
- Pricing-contract review found a distinct unresolved conflict: settings accept a zero multiplier and the quote formula yields zero, while `ZonePricing.getTicketTypesWithPrices` replaces zero with the base price. Server-side `bookingPricing.js`, seat-ticket structure validation and the Booking model require positive ticket prices, and the booking total helper requires a positive amount. A policy question is pending on allowing free tickets versus rejecting zero multipliers. No partial frontend-only price change or schema/lifecycle policy was shipped.
- Heatmap caller tracing found only the already-broken legacy utility barrel and no active first-party heatmap consumer. Source review confirms that section averages are cached by section identity per score calculation; the heatmap control handler still uses global selectors and an implicit jQuery global. The barrel/unused control compatibility remains open. The active booking form's delayed pan/zoom initializer and lack of a page cleanup hook remain direct-source lifecycle leads requiring regression qualification.
- Refreshed AST evidence parses 538/538 files with 6,594 functions, 76 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source is included; full semantic review remains incomplete.

## Booking form initialization ownership — 2026-12-07

- Repeated `attachEventListeners` calls scheduled independent 100 ms initializers that later searched global `#seatMap`. Rerender/navigation could therefore initialize the replacement page, and multiple callbacks could overwrite `_pz` without releasing every instance. Delayed zoom clamp callbacks also read the later `_pz` instead of their original instance. The composed booking page had no cleanup hook.
- A private WeakMap now owns the current form's captured root, unique event namespace, setup/clamp timers, pan/zoom instance and tooltip-listener disposer. Reattachment first releases the previous state. Setup uses the captured map element and requires the current state, connected root/map and unchanged map identity. The composed `cleanup` hook uses the router's existing cleanup protocol, cancels timers, removes owned handlers and disposes the instance/listeners once. Cleanup errors propagate; tooltip listener cleanup still runs if pan/zoom disposal throws.
- Form actions now delegate on the captured booking-content root under their own namespace rather than binding/removing document-wide selectors. Guest validation delegates within that root, and guest/submit reads use the same form/current button. Current assignment, seat keyboard actions and zoom continue to work; unrelated handlers are preserved. The module explicitly imports jQuery.
- Ten controlled DOM/timer tests cover duplicate setup, replacement DOM, the real composed cleanup hook, disposal, handler preservation, foreign-form isolation, delayed clamp ownership, missing content, current zoom/accessibility and dynamic guest validation. The first baseline attempt lacked the application's global jQuery setup; rerunning with that setup confirms eight original lifecycle/action regressions, one intentional dynamic-input delegation change, and one passing zoom/accessibility control against the old source. All ten pass after correction. Pan/zoom and tooltip providers are mocked in these caller tests; their full browser interactions are not qualified here.
- The isolated staged frontend passes 583 tests in 70 suites and its production build. All 324 tracked frontend files in the validation export match staged content. Scoped lint has zero errors and three existing warnings. Existing font/import build warnings remain. Backend tests and live browser/server E2E were not rerun.
- Pending availability/ticket requests and asynchronous form/page rendering still need their own generation/route guards; this change does not cancel those requests or prevent every stale async render from attaching a later state. Shared-tooltip singleton behavior across simultaneous owners, error-page redirect timers, and booking submission completion after navigation remain separate review items. No free-ticket or expiry policy was changed.
- Refreshed AST evidence parses 539/539 files with 6,615 functions, 76 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included; full semantic review remains incomplete.

## Booking page and form request ordering — 2026-12-07

- Direct review and deferred-response tests confirm that older performance lookups assigned into `performanceData` after a newer page load or cleanup. Older availability responses and step rendering also wrote into global `#bookingContent`, replacing newer forms and reinstalling handlers. Stale availability failures displayed retry UI over successful forms; obsolete retry controls could restart work after cleanup.
- `booking/lifecycle.js` now owns page and form task identities in private WeakMaps. Reset/cleanup invalidate both. Performance loading checks its captured page before state assignments and failure handling. Form rendering captures the page root, performance identity, showtime and step, and checks the current render task after availability and step awaits. Only the matching connected container can receive output. These guards use constant-size state per owner and constant-time identity/context checks; this does not establish whole-form linear complexity.
- Current form replacement/error rendering releases existing interaction resources before replacing content. Retry binds once to its actual button and checks the original task, preserving current failure/retry behavior without a document-level handler. Post-await form actions check page ownership before updating progress. Delayed interaction initialization/clamp work now uses that same page guard in addition to its resource identity. The step module explicitly imports jQuery.
- Seventeen controlled tests cover out-of-order success/failure, cleanup at availability/step awaits, replacement containers, performance/showtime/step changes, performance/showtime lookup state, stale errors, retry ownership and post-cleanup action completion. Fourteen regressions fail against the previous sources; three current-request controls pass. All seventeen pass after correction. Performance lookup, availability, step content and map generation are controlled in these tests; they are not browser/server booking acceptance.
- The isolated staged frontend passes 600 tests in 71 suites and its production build. All 326 tracked frontend files in the validation export match staged content. Scoped lint has zero errors; the three existing source modules retain their baseline 36/3/2 warnings, and the new helper/test have no warnings. Existing font/import build warnings remain. Backend tests and live browser/server E2E were not rerun.
- Requests are not aborted by this change. Underlying service-level cache/toast side effects, ticket-loader logging, selection changes while a render awaits, submission completion after navigation, error-page redirect timers and simultaneous shared-tooltip ownership retain separate review limits. No ticket-price/expiry/retirement policy was changed. The broader semantic review remains open.
- Refreshed AST evidence parses 541/541 files with 6,652 functions, 76 duplicate-body groups and 40 complexity candidates. Every recorded source hash matches. Pending working-tree source remains included.

## Booking error countdown ownership — 2026-12-07

- Direct-source review and nine initial failing tests confirm that `showError` left two intervals active across cleanup/reset/new-form rendering. Repeated errors could redirect at the earlier error's deadline; callbacks wrote to global countdown/progress IDs in replacement pages. The advertised five-second countdown displayed five again after its first second and redirected after six seconds.
- `booking/errorView.js` now owns the error rendering and one scheduled timeout per owner, with a monotonic deadline. Repeated errors, page cleanup/reset and new form rendering cancel the old timer. Each callback checks the shared render/page task and captured error-content element before DOM updates or navigation. It scopes countdown/progress updates to that element and releases ownership before redirecting once. The countdown now meets the displayed deadline, including a zero-delay redirect and the tested 500 ms delay.
- The error view releases current interaction resources before replacing markup. Its message uses the existing HTML-escaping owner. The template comparison initially detected a final-indentation whitespace difference; comparison allowing only that trailing whitespace confirms identical literal content and unchanged other interpolation ASTs, with message encoding as the intended expression change. Current first-party messages are fixed source strings; this does not qualify downstream notification rendering for arbitrary messages.
- Sixteen controlled DOM/timer checks pass, covering the nine reproduced defects, a fractional deadline, negative/non-finite/overflow/string-delay rejection, and preservation of other features' timers. Delay validation throws before scheduling or notification. The countdown replaces 1-second plus 100-ms intervals with at most one pending timeout and one update per second (or the shorter final remainder); constant-size timer state is retained per owner. Browser background throttling can still delay execution; the deadline prevents adding extra countdown ticks after a delayed callback, and this is not a real-browser timing benchmark.
- The isolated staged frontend passes 616 tests in 72 suites and its production build. All 328 tracked frontend files in the validation export match staged content. Scoped lint has zero errors and five existing warnings. Existing font/import build warnings remain. Backend tests and live browser/server E2E were not rerun.
- Submission completion after navigation, selection changes during awaited form rendering, shared-tooltip ownership and underlying service/notification side effects remain separate review items. No ticket-price, reservation-expiry or account-retirement policy was changed. The full semantic review remains incomplete.
- Refreshed AST evidence parses 543/543 files with 6,673 functions, 76 duplicate-body groups and 40 complexity candidates. Every source hash matches. Pending working-tree source remains included.
