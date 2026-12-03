"""Pure offline publication protocol helpers for registry_public_meta_state."""
from pathlib import Path
from prepare_public_meta import POLICY, build_meta_envelope, canonical_json

ROOT = Path(__file__).resolve().parents[1]
INSTALL_SQL = (ROOT / "ops/d1/public-meta.sql").read_text()
PUBLISH_SQL = (ROOT / "ops/d1/public-meta-publish.sql").read_text()


def publication_params(stats_and_source, epoch, revision, generated_at=None):
    published = build_meta_envelope(stats_and_source, epoch, revision, generated_at=generated_at)
    raw = canonical_json(published)
    if len(raw.encode()) > 100_000:
        raise ValueError("Published public-meta envelope exceeds 100 KB budget")
    return [raw, revision, POLICY, epoch, revision]
