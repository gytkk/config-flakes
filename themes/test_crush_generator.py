import unittest
from pathlib import Path

from generate import contrast_ratio, crush_theme_doc, load_yaml, theme_context


ROOT = Path(__file__).resolve().parent


class CrushGeneratorTest(unittest.TestCase):
    def test_one_half_light_matches_terminal(self) -> None:
        doc = crush_theme_doc(theme_context(load_yaml(ROOT / "core/one-half-light.yaml")), ROOT)
        self.assertEqual(doc["bg_base"], "#fafbfc")
        self.assertEqual(doc["fg_base"], "#383a42")
        self.assertEqual(doc["bg_base"], doc["ansi_black"])
        self.assertEqual(doc["fg_base"], doc["ansi_white"])

    def test_palette_contrast(self) -> None:
        for path in sorted((ROOT / "core").glob("*.yaml")):
            with self.subTest(theme=path.stem):
                doc = crush_theme_doc(theme_context(load_yaml(path)), ROOT)
                for color in doc.values():
                    self.assertRegex(color, r"^#[0-9a-fA-F]{6}$")
                for surface in ("bg_base", "bg_least_visible", "bg_less_visible"):
                    for token in ("fg_base", "fg_subtle", "fg_more_subtle", "fg_most_subtle", "primary", "success", "error", "warning"):
                        self.assertGreaterEqual(contrast_ratio(doc[token], doc[surface]), 4.5, token)
                self.assertGreaterEqual(contrast_ratio(doc["primary"], doc["on_primary"]), 4.5)
                for change in ("insert", "delete"):
                    for area in ("code", "gutter"):
                        self.assertGreaterEqual(contrast_ratio(doc[f"diff_{change}_fg"], doc[f"diff_{change}_{area}_bg"]), 4.5)
