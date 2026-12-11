import runpy
import tempfile
import unittest
from pathlib import Path


document = runpy.run_path(str(Path(__file__).parents[1] / "session-editor.py"))["document"]


class DocumentTargetTest(unittest.TestCase):
    def test_decodes_the_path_and_resolves_a_heading_or_line(self):
        with tempfile.TemporaryDirectory() as root:
            cwd = Path(root).resolve()
            path = cwd / "Pi notes.md"
            path.write_text("# Setup\n\n## Hindsight memory\n")
            self.assertEqual(document("Pi%20notes.md#hindsight-memory", cwd), (path, 3))
            self.assertEqual(document(path.as_uri() + "#L2", cwd), (path, 2))
            self.assertEqual(document("Pi%20notes.md#missing", cwd), (path, 1))

    def test_regular_files_with_and_without_extensions_and_diagnostic_suffixes(self):
        with tempfile.TemporaryDirectory() as root:
            cwd = Path(root).resolve()
            for name in ["flake.nix", "Makefile", ".envrc", "-notes #1", "image.bin"]:
                path = cwd / name
                path.write_bytes(b"\xff")
                self.assertEqual(document(name, cwd), (path, 1))
                self.assertEqual(document(path.as_uri() + "#L5", cwd), (path, 5))
            for suffix in [":7:2", ":7-12", "#L7-L12", "#L7-12"]:
                self.assertEqual(document("flake.nix" + suffix, cwd), (cwd / "flake.nix", 7))
            self.assertIsNone(document(".", cwd))
            self.assertIsNone(document("missing", cwd))

    def test_plain_paths_with_one_korean_particle(self):
        with tempfile.TemporaryDirectory() as root:
            cwd = Path(root).resolve()
            (cwd / "evals").mkdir()
            path = cwd / "evals/README.md"
            path.touch()
            (cwd / "evals/README.md으").touch()  # Removing only 로 would select the wrong file.
            korean = cwd / "설계.md"
            korean.touch()
            for suffix in ("을", "를", "은", "는", "이", "가", "와", "과", "에", "에서", "로", "으로"):
                with self.subTest(suffix=suffix):
                    self.assertEqual(document("evals/README.md" + suffix, cwd), (path, 1))
            self.assertEqual(document("설계.md를", cwd), (korean, 1))
            self.assertEqual(document("evals/README.md:42를", cwd), (path, 42))
            for raw in ("evals/README.md를를", "evals/README.md한", "missing.md를", path.as_uri() + "를"):
                self.assertIsNone(document(raw, cwd))
            literal = cwd / "evals/README.md를"
            literal.touch()
            self.assertEqual(document("evals/README.md를", cwd), (literal, 1))

    def test_does_not_follow_links_out_of_the_clicked_checkout(self):
        with tempfile.TemporaryDirectory() as root:
            cwd = Path(root).resolve() / "checkout"
            cwd.mkdir()
            outside = cwd.parent / "private.md"
            outside.write_text("# Private")
            (cwd / "link.md").symlink_to(outside)
            for target in ["../private.md", "link.md", "../private.md를", "link.md를", "file://elsewhere/private.md", "https://example.org/x.md", "%00.md"]:
                self.assertIsNone(document(target, cwd))
