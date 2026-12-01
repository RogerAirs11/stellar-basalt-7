# Start here on every turn

1. Fetch the remote before trusting local files. Compare `git rev-parse HEAD` with `origin/main`; fast-forward only, never force-push another agent's work.
2. Read [working memory](docs/continuity/MEMORY.md), [todo](docs/continuity/TODO.md), [worklog](docs/continuity/WORKLOG.md), and the latest dated audit/release receipt.
3. Verify the real deployed provider binding before touching a database. Current measured mode on 2026-12-01 is D1; historical documents mention several different primaries.
4. Keep credentials in environment variables / managed secrets. Private recovery locations are documented in memory; never commit tokens, token encodings, connection passwords, or raw private records to this public repository.
5. Work in bounded, tested batches. Before data writes: preserve affected rows, specify identity/field rules, estimate index-inclusive quota cost, dry-run locally, keep a resumable receipt, and verify readback. Never resolve horse identity from a name alone.
6. Commit/push checkpoints, then final code, tests, progress, todo and memory. Documentation-only checkpoints use `[skip ci]`; runtime pushes trigger the tested, minified Cloudflare deploy. Verify the remote commit and deployed version before claiming completion.
7. Sandbox files and processes can roll back or vanish. A surviving process is not a durable collector; an old report is not evidence a queued migration ran.

Latest verified work: [readiness release](docs/audits/2026-12-01-readiness/REPORT.md), [deployment receipt](docs/audits/2026-12-01-readiness/deployment-receipt.json), [D1 operating/rollback rules](docs/operations/D1-SERVING-AND-EVIDENCE.md). Earlier [provider audit](docs/audits/2026-12-01/REPORT.md) is preserved history. Do not repeat its old red-CI/no-write state as current: the readiness follow-up repaired CI and made bounded additive D1 writes. No blanket database synchronization has been performed or certified. Do not bulk-REPLACE/restore horses without rebuilding and verifying the optional serving-count accelerator.
