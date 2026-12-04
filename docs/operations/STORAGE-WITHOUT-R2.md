# Storage Architecture Without Cloudflare R2

Cloudflare R2 requires a payment card on file to enable and is intentionally **not used** in this project.
Instead, equine media, large artifacts, and backups use a three-tier card-free architecture:

## Tier 1 — Active Serving Media (`<= 3 MB` per upload): D1 Chunked Blobs
- Implemented in `src/api/modules/media.ts` (`horse_media` + `horse_media_blobs`, 512 KB chunks).
- Works identically across Cloudflare D1, Supabase, and local SQLite with zero external buckets or credentials.
- Enforces sanitization, EXIF/location stripping, MIME signature verification, and staff verification (`pending` -> `verified`).

## Tier 2 — Private Object Scale-Out (`<= 50 MB` per file): Supabase Storage (`horse-media`)
- Project: `Horse-DB` (`dppqnhyumqelqavhmqaa`, `eu-west-1`) — private bucket `horse-media` (`public: false`, 50 MB file size limit, allowed MIME types `image/jpeg`, `image/png`, `image/webp`, `application/pdf`).
- Requires no payment card on the Supabase free tier (1 GB storage included).
- Intended for higher-resolution pedigree scans, veterinary PDFs, or archived media migrated out of `horse_media_blobs` when D1 database size approaches free-tier bounds.

## Tier 3 — Canonical Backups, Exports & Bulk Datasets: Google Drive + GitHub Vaults
- Full canonical exports, pre-reconciliation D1 backups, faceted snapshots, and recovery manifests are stored in Google Drive and GitHub vault repositories (`RogerAirs11/basalt-data-vault`, `RogerAirs11/horse-registry-vault`).
- Keeps live Cloudflare Workers / D1 lean and stays well inside free-tier storage and row-read limits.
