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

- Committed backend: 83 tests passed across 16 suites.
- Committed frontend: 51 tests passed; production build passed.
- The dirty workspace has two additional frontend rendering tests; its 53 tests also passed.
- Default frontend worker startup timed out during initial dependency installation. The explicit single-worker run completed.
- The sanitizer unit test isolates the unused HTML parser because Jest 29 cannot load the installed parser's ESM dependency through CommonJS. A separate native Node run exercised credential/search normalization with real dependencies.
- The clean-export build emitted existing mixed static/dynamic import warnings. Webfonts require the normal frontend postinstall copy step when exporting source without installing dependencies.
- Database migration, database seed, real PostgreSQL concurrency, browser E2E, and deployment were not executed in this review. Unit/DOM/HTTP-middleware tests are not production acceptance.

## PRs and worktree cleanup

- GitHub returned no open PRs. PRs #3–#7 were already merged on 2026-11-30.
- `orchestra-pr-4`, `orchestra-pr-5`, `orchestra-pr-6`, and `orchestra-pr-demo` had dirty files despite their merged branches.
- Before removal, each worktree was archived with its HEAD, status, binary diff, and files other than `.git` and dependency directories. Every regular file was SHA-256 checked against both the archive and source.
- Backups are under the sibling `orchestra-worktree-backups/20261206T165542Z/` directory. They remain local; branches were retained. All four worktrees were removed.

## Still outside the delivered slice

The workspace retains earlier MFA/security-store, deployment, database/seed,
availability, image handling, and other audit edits. They were not bulk-staged.
Their ownership, dependencies, migrations, and runtime behavior need separate
review before delivery. Full consolidation of the duplicate seed entrypoints
and a repository-wide remediation claim remain open.
