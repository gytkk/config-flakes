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
            layouts = home / "layouts"
            layouts.mkdir()
            layout = {"id": "root", "custom": "keep", "link_handlers": ["viewer"], "terminal_padding": [14, 12], "children": [
                {"id": "main", "content": {"tab": "active", "pane": {
                    "gap": 8, "radius": 10, "header": {"height": 30},
                    "border": {"width": 4, "color": "border"},
                    "focus": {"width": 4, "color": "#123456"}
                }}},
                {"id": "status", "content": {"mod": "workspace-status"}, "size": {"px": 28}},
                {"id": "work-body", "type": "row", "padding": 8, "gap": 8},
                {"id": "spaces", "content": {"mod": "spaces"}},
                {"id": "personal", "content": {"mod": "custom-spaces"}},
                {"id": "agents", "content": {"mod": "agents"}},
                {"id": "personal-agents", "content": {"mod": "custom-agents"}}
            ]}
            (layouts / "main.json").write_text(json.dumps(layout))
            installer.install(ROOT / "files", home)
            merged = json.loads(keys.read_text())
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
            personal = json.loads((layouts / "tui.json").read_text())
            self.assertEqual(personal["custom"], "keep")
            self.assertEqual(personal["terminal_padding"], [4, 4])
            self.assertEqual(personal["children"][0]["content"]["pane"],
                             {"gap": 4, "radius": 10, "header": {"height": 30},
                              "border": {"width": 0.5, "color": "border"},
                              "focus": {"width": 0.5, "color": "#123456"}})
            self.assertEqual(personal["children"][1]["content"]["mod"], "tui-prefix")
            self.assertEqual(personal["children"][2],
                             {"id": "work-body", "type": "row", "padding": 4, "gap": 8})
            self.assertEqual(json.loads((layouts / "main.json").read_text()), layout)
            self.assertEqual(personal["children"][3]["content"]["mod"], "tui-spaces")
            self.assertEqual(personal["children"][4]["content"]["mod"], "custom-spaces")
            self.assertEqual(personal["children"][5:], layout["children"][5:])
            self.assertEqual({path.name for path in (home / "mods").iterdir()},
                             {"tui-prefix", "tui-spaces", "pi-editor", "workspace-workers"})
            personal["custom"] = "personal change"
            personal["children"][0]["content"]["pane"].update(gap=12, radius=6)
            personal["terminal_padding"] = [8, 6]
            personal["children"][0]["content"]["pane"]["border"]["width"] = 2
            personal["children"][0]["content"]["pane"]["focus"]["width"] = 3
            personal["children"][2]["padding"] = 12
            (layouts / "tui.json").write_text(json.dumps(personal))
            backup = home / "keys.json.home-manager.bak"
            self.assertEqual(json.loads(backup.read_text()), original)
            changed = keys.stat().st_mtime_ns
            settings_changed = settings.stat().st_mtime_ns
            installer.install(ROOT / "files", home)
            self.assertEqual(keys.stat().st_mtime_ns, changed)
            self.assertEqual(settings.stat().st_mtime_ns, settings_changed)
            self.assertEqual(json.loads(backup.read_text()), original)
            reapplied = json.loads((layouts / "tui.json").read_text())
            self.assertEqual(reapplied["link_handlers"], ["pi-editor", "viewer"])
            self.assertEqual(reapplied["custom"], "personal change")
            self.assertEqual(reapplied["children"][5:], layout["children"][5:])
            self.assertEqual(reapplied["terminal_padding"], [4, 4])
            self.assertEqual(reapplied["children"][0]["content"]["pane"],
                             {"gap": 4, "radius": 6, "header": {"height": 30},
                              "border": {"width": 0.5, "color": "border"},
                              "focus": {"width": 0.5, "color": "#123456"}})
            self.assertEqual(reapplied["children"][2],
                             {"id": "work-body", "type": "row", "padding": 4, "gap": 8})

    def test_worker_view_wraps_standard_workspace_once(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            layouts = home / "layouts"
            layouts.mkdir()
            body = {"type": "row", "id": "work-body", "children": [{"id": "personal-panel"}]}
            sidebar = {"id": "agents", "content": {"mod": "custom-agents"}}
            layout = {"children": [sidebar, {"id": "work", "children": [body]},
                                   {"id": "status", "content": {"mod": "workspace-status"}}]}
            target = layouts / "tui.json"
            target.write_text(json.dumps(layout))
            self.assertEqual(installer.status_layout(home)["children"][1]["children"][0]["id"], "work-body")

            sidebar["content"]["mod"] = "agents"
            target.write_text(json.dumps(layout))
            result = installer.status_layout(home)
            self.assertEqual(result["children"][0]["content"]["mod"], "workspace-workers")
            stack, = result["children"][1]["children"]
            self.assertEqual((stack["type"], stack["active"]), ("stack", "work-body"))
            self.assertEqual(stack["children"], [dict(body, padding=4), {
                "id": "selected-worker", "type": "block", "content": {"agent": "focused"},
            }])
            target.write_text(json.dumps(result))
            self.assertEqual(installer.status_layout(home), result)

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
