import csv
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

MODULE_PATH = Path(__file__).resolve().parents[2] / "tools" / "audit-asb-exports.py"
spec = importlib.util.spec_from_file_location("asb_export_audit", MODULE_PATH)
audit_module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit_module)


class ExportAuditTests(unittest.TestCase):
    def fixture(self, directory):
        data = {
            "horse_summary": [{"asbdavani_horse_id": "h1", "name": "Fixture", "starts": "2", "win": "1"}],
            "race_rows": [{"asbdavani_horse_id": "h1", "week_date": "2026-01-01", "cells": "raw"}],
            "doping_rows": [{"asbdavani_horse_id": "h1", "raw": "source evidence"}],
            "rating_history": [
                {"asbdavani_horse_id": "h1", "distance": "1", "jalali_date": "1404/10/11", "week_date": "2026-01-01", "rating": "50", "note": "first note"},
                {"asbdavani_horse_id": "h1", "distance": "1", "jalali_date": "1404/10/11", "week_date": "2026-01-01", "rating": "50", "note": "first note"},
                {"asbdavani_horse_id": "h1", "distance": "1", "jalali_date": "1404/10/11", "week_date": "2026-01-01", "rating": "50", "note": "different note"},
            ],
        }
        for name, rows in data.items():
            with (directory / (name + ".csv")).open("w", encoding="utf-8-sig", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
                writer.writeheader()
                writer.writerows(rows)
        return data

    def test_preserves_collisions_and_does_not_guess_distance(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            self.fixture(directory)
            before = {p.name: p.read_bytes() for p in directory.iterdir()}
            report = audit_module.audit(directory)
            self.assertEqual(report["rating_review"]["keys_with_conflicting_payloads"], 1)
            self.assertEqual(report["rating_review"]["unresolved_distance_code_rows"], 3)
            self.assertEqual(report["datasets"]["rating_history"]["duplicate_full_rows"], 1)
            self.assertEqual(before, {p.name: p.read_bytes() for p in directory.iterdir()})
            self.assertEqual(report["mode"], "offline_read_only")

    def test_reconciles_existing_keys_without_inserting_or_overwriting(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            rows = self.fixture(directory)
            state = directory / "state.json"
            state.write_text(json.dumps([rows["rating_history"][0]]))
            report = audit_module.audit(directory, state)
            self.assertEqual(report["rating_review"]["overlapping_keys"], 1)
            self.assertEqual(report["rating_review"]["export_keys_not_stored"], 0)

    def test_rejects_failed_query_receipt_instead_of_treating_as_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            self.fixture(directory)
            state = directory / "failed.json"
            state.write_text(json.dumps({"success": False, "errors": ["quota"]}))
            with self.assertRaises(ValueError):
                audit_module.audit(directory, state)

    def test_bom_does_not_change_normalized_content_fingerprint(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            self.fixture(directory)
            p = directory / "horse_summary.csv"
            _, with_bom = audit_module.read_csv(p)
            p.write_bytes(p.read_bytes().removeprefix(b"\xef\xbb\xbf"))
            _, without_bom = audit_module.read_csv(p)
            self.assertNotEqual(with_bom["sha256"], without_bom["sha256"])
            self.assertEqual(with_bom["utf8_without_bom_sha256"], without_bom["utf8_without_bom_sha256"])


if __name__ == "__main__":
    unittest.main()
