import importlib.util
import json
from pathlib import Path
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("herdr_app_install", ROOT / "install.py")
assert SPEC is not None and SPEC.loader is not None
installer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(installer)


class InstallTests(unittest.TestCase):
    def test_preserves_personal_keys_and_settings_and_keeps_original_backup(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            original = {"global": {"cmd-h": "app.hide", "cmd-[": "space.prev", "cmd-]": "space.next", "cmd-e": "app.palette"}, "terminal": {"ctrl-r": "terminal"}}
            keys = home / "keys.json"
            keys.write_text(json.dumps(original))
            settings = home / "settings.json"
            original_settings = {"zoom": 0.9, "minimum_contrast": 1.0, "sounds": {"enabled": True}}
            settings.write_text(json.dumps(original_settings))
            installer.install(ROOT / "files", home)
            self.assertEqual((home / "layouts/tui.json").read_bytes(), (ROOT / "files/layouts/tui.json").read_bytes())
            merged = json.loads(keys.read_text())
            for n in range(1, 10):
                for modifier in ("cmd", "alt"):
                    self.assertEqual(merged["layout:tui"][f"{modifier}-{n}"], f"tui-sidebar.select-{n}")
            self.assertEqual(merged["global"]["cmd-e"], "app.palette")
            for key in ("cmd-[", "cmd-shift-[", "alt-["):
                self.assertEqual(merged["global"][key], "agent.prev")
            for key in ("cmd-]", "cmd-shift-]", "alt-]"):
                self.assertEqual(merged["global"][key], "agent.next")
            for key in ("alt-up", "cmd-k"):
                self.assertEqual(merged["global"][key], "space.prev")
            for key in ("alt-down", "cmd-j"):
                self.assertEqual(merged["global"][key], "space.next")
            self.assertEqual(merged["global"]["cmd-h"], "tab.prev")
            self.assertEqual(merged["global"]["cmd-l"], "tab.next")
            self.assertEqual(merged["terminal"], original["terminal"])
            self.assertEqual(json.loads(settings.read_text()), original_settings)
            self.assertFalse((home / "settings.json.home-manager.bak").exists())
            self.assertEqual({path.name for path in (home / "mods").iterdir()},
                             {"tui-prefix", "tui-sidebar", "pi-editor", "markdown-view"})
            backup = home / "keys.json.home-manager.bak"
            self.assertEqual(json.loads(backup.read_text()), original)
            changed = keys.stat().st_mtime_ns
            settings_changed = settings.stat().st_mtime_ns
            installer.install(ROOT / "files", home)
            self.assertEqual(keys.stat().st_mtime_ns, changed)
            self.assertEqual(settings.stat().st_mtime_ns, settings_changed)
            self.assertEqual(json.loads(backup.read_text()), original)

    def test_layout_wires_worker_view_and_normal_panes(self):
        layout = json.loads((ROOT / "files/layouts/tui.json").read_bytes())
        nodes = {}
        pending = [layout]
        while pending:
            node = pending.pop()
            self.assertNotIn(node["id"], nodes)
            nodes[node["id"]] = node
            pending.extend(node.get("children", []))
        stack = nodes["workspace-view"]
        self.assertEqual((stack["type"], stack["active"]), ("stack", "work-body"))
        self.assertEqual([child["id"] for child in stack["children"]], ["work-body", "selected-worker"])
        self.assertEqual(nodes["selected-worker"]["content"], {"agent": "focused"})
        self.assertEqual(nodes["main"]["content"]["tab"], "active")
        self.assertEqual(nodes["tabs"]["content"]["mod"], "sheet-tabs")
        pane_header = nodes["main"]["content"]["pane"]["header"]
        self.assertEqual(pane_header["content"]["mod"], "sheet-pane")
        self.assertTrue(pane_header["program_background"])
        self.assertEqual([child["id"] for child in nodes["sheet"]["children"]], ["main", "panel"])
        for slot in ("agents", "spaces"):
            self.assertEqual(nodes[slot]["content"], {"mod": "tui-sidebar", "props": {"part": slot}})
        self.assertEqual(nodes["status"]["content"]["mod"], "tui-prefix")
        self.assertIn("pi-editor", layout["link_handlers"])

    def test_managed_layout_replaces_local_edits_once(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            (home / "keys.json").write_text("{}")
            layouts = home / "layouts"
            layouts.mkdir()
            main = layouts / "main.json"
            main.write_text('{"id": "original"}')
            target = layouts / "tui.json"
            target.write_text('{"id": "personal"}')
            expected = (ROOT / "files/layouts/tui.json").read_bytes()
            installer.install(ROOT / "files", home)
            self.assertEqual(target.read_bytes(), expected)
            modified = target.stat().st_mtime_ns
            installer.install(ROOT / "files", home)
            self.assertEqual(target.stat().st_mtime_ns, modified)
            self.assertEqual((layouts / "tui.json.home-manager.bak").read_text(), '{"id": "personal"}')
            self.assertEqual(main.read_text(), '{"id": "original"}')

    def test_preserves_settings_symlink_and_target(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            (home / "keys.json").write_text("{}")
            (home / "layouts").mkdir()
            (home / "layouts/main.json").write_text(json.dumps({
                "id": "status", "content": {"mod": "workspace-status"}
            }))
            target = home / "personal-settings.json"
            original = '{"colors": {"cursor": "#0891B2"}, "font_size": 15}\n'
            target.write_text(original)
            settings = home / "settings.json"
            settings.symlink_to(target)
            installer.install(ROOT / "files", home)
            self.assertTrue(settings.is_symlink())
            self.assertEqual(settings.readlink(), target)
            self.assertEqual(target.read_text(), original)
            self.assertFalse((home / "settings.json.home-manager.bak").exists())

    def test_windows_settings_copy_and_backup_are_idempotent(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            (home / "keys.json").write_text("{}")
            (home / "layouts").mkdir()
            (home / "layouts/main.json").write_text(json.dumps({
                "id": "status", "content": {"mod": "workspace-status"}
            }))
            settings = home / "settings.json"
            original = '{"zoom": 1.2}\n'
            settings.write_text(original)
            shared = json.loads((ROOT / "files/settings.json").read_text())
            self.assertEqual(shared["zoom"], 0.9)
            expected = {**shared, "zoom": 1.0}
            installer.install(ROOT / "files", home, copy_settings=True)
            self.assertEqual(json.loads(settings.read_text()), expected)
            self.assertFalse(settings.is_symlink())
            bindings = json.loads((home / "keys.json").read_text())["global"]
            for key, action in {
                "alt-h": "tab.prev",
                "alt-j": "space.next",
                "alt-k": "space.prev",
                "alt-l": "tab.next",
            }.items():
                self.assertEqual(bindings[key], action)
            self.assertEqual(json.loads(settings.read_text())["colors"]["cursor"], "#0891B2")
            backup = home / "settings.json.home-manager.bak"
            self.assertEqual(backup.read_text(), original)
            modified = settings.stat().st_mtime_ns
            installer.install(ROOT / "files", home, copy_settings=True)
            self.assertEqual(settings.stat().st_mtime_ns, modified)
            self.assertEqual(backup.read_text(), original)
            settings.unlink()
            installer.install(ROOT / "files", home, copy_settings=True)
            self.assertEqual(json.loads(settings.read_text()), expected)

    def test_invalid_keys_leave_existing_mod_and_configuration_untouched(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            keys = home / "keys.json"
            keys.write_text('{"terminal": []}')
            mod = home / "mods/tui-prefix/main.js"
            mod.parent.mkdir(parents=True)
            mod.write_text("personal copy")
            with self.assertRaises(ValueError):
                installer.install(ROOT / "files", home)
            self.assertEqual(keys.read_text(), '{"terminal": []}')
            self.assertEqual(mod.read_text(), "personal copy")
            self.assertFalse((home / "keys.json.home-manager.bak").exists())


if __name__ == "__main__":
    unittest.main()
