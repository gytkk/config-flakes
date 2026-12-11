from __future__ import annotations

import unittest
from pathlib import Path

from generate import load_yaml, nvim_lua, theme_context


ROOT = Path(__file__).resolve().parent


class EditorGeneratorTest(unittest.TestCase):
    def test_other_themes_keep_their_committed_editor_exports(self) -> None:
        for path in (ROOT / "core").glob("*.yaml"):
            if path.stem == "vira-graphene":
                continue
            with self.subTest(theme=path.stem):
                ctx = theme_context(load_yaml(path))
                self.assertEqual(nvim_lua(ctx, ROOT), (ROOT / "exports" / "nvim" / f"{path.stem}.lua").read_text())


if __name__ == "__main__":
    unittest.main()
