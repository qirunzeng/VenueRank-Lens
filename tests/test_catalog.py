import json
import unittest
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class CatalogTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog = json.loads((ROOT / "WebExtension/catalog.json").read_text(encoding="utf-8"))
        cls.entries = cls.catalog["entries"]

    def test_official_document_shape(self):
        self.assertEqual(self.catalog["metadata"]["year"], 2026)
        self.assertEqual(self.catalog["metadata"]["source_pages"], 72)
        self.assertEqual(len(self.entries), 681)
        self.assertEqual(len({entry["domain"] for entry in self.entries}), 10)

    def test_kinds_and_ranks(self):
        kinds = Counter(entry["kind"] for entry in self.entries)
        self.assertEqual(kinds, {"journal": 295, "conference": 386})
        self.assertEqual({entry["rank"] for entry in self.entries}, {"A", "B", "C"})

    def test_ccf_cvpr_name_is_clean(self):
        [entry] = [entry for entry in self.entries if entry["abbreviation"] == "CVPR"]
        self.assertEqual(entry["name"], "IEEE/CVF Computer Vision and Pattern Recognition Conference")

    def test_ccf_table_cells_do_not_include_neighboring_rows(self):
        entries = {(entry["page"], entry["abbreviation"]): entry for entry in self.entries}
        self.assertEqual(entries[5, "SC"]["publisher"], "IEEE")
        self.assertEqual(entries[6, "CLUSTER"]["name"], "IEEE International Conference on Cluster Computing")
        self.assertEqual(entries[24, "TSE"]["name"], "IEEE Transactions on Software Engineering")
        self.assertEqual(entries[36, "ISWC"]["url"], "http://dblp.uni-trier.de/db/conf/semweb/")
        self.assertEqual(entries[57, "ICCV"]["name"], "International Conference on Computer Vision")
        self.assertEqual(entries[64, "CHI"]["name"], "ACM Conference on Human Factors in Computing Systems")

    def test_browser_catalog_matches_verified_json(self):
        script = (ROOT / "WebExtension/catalog.js").read_text(encoding="utf-8")
        _, marker, payload = script.partition("globalThis.CCFLensCatalog = ")
        self.assertTrue(marker)
        self.assertEqual(json.loads(payload.strip().removesuffix(";")), self.catalog)

    def test_required_fields(self):
        for entry in self.entries:
            self.assertTrue(entry["name"])
            self.assertTrue(entry["domain"])
            self.assertIn(entry["kind"], {"journal", "conference"})
            self.assertIn(entry["rank"], {"A", "B", "C"})
            self.assertGreaterEqual(entry["page"], 2)
            self.assertLessEqual(entry["page"], 72)


if __name__ == "__main__":
    unittest.main()
