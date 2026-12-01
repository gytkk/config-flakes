"""Install managed shortcuts, personal mods, layout, and optional Windows settings."""

import argparse
import json
import os
from pathlib import Path
import shutil
import tempfile


def replace(path: Path, content: bytes) -> bool:
    if path.exists() and path.read_bytes() == content:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        shutil.copy2(path, path.with_name(path.name + ".home-manager.bak"))
    fd, name = tempfile.mkstemp(prefix=".home-manager-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as file:
            file.write(content)
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)
    return True


def install(source: Path, home: Path, *, copy_settings: bool = False) -> None:
    keys_path = home / "keys.json"
    if not keys_path.exists():
        print(f"Herdr App keys not found; launch the app once, then apply again: {keys_path}")
        return
    current = json.loads(keys_path.read_text())
    managed = json.loads((source / "keys.json").read_text())
    if not isinstance(current, dict) or any(not isinstance(section, dict) for section in current.values()):
        raise ValueError(f"Expected keybinding section objects in {keys_path}")
    layout = (source / "layouts/tui.json").read_bytes()
    settings_content = None
    if copy_settings:
        settings = json.loads((source / "settings.json").read_text())
        settings["zoom"] = 1.0
        settings_content = (json.dumps(settings, indent=2) + "\n").encode()
    for section, bindings in managed.items():
        current.setdefault(section, {}).update(bindings)
    # Install the action's mod before publishing the shortcut that opens it.
    for path in sorted((source / "mods").rglob("*")):
        if path.is_file() and (path.suffix == ".js" or path.name in {"mod.json", "LICENSE"}):
            replace(home / path.relative_to(source), path.read_bytes())
    replace(home / "layouts/tui.json", layout)
    if settings_content is not None:
        replace(home / "settings.json", settings_content)
    if replace(keys_path, (json.dumps(current, indent=2, ensure_ascii=False) + "\n").encode()):
        print(f"Updated Herdr App shortcuts: {keys_path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("home", type=Path)
    parser.add_argument("--copy-settings", action="store_true", help="Copy settings for the Windows app instead of using a Home Manager symlink")
    args = parser.parse_args()
    install(args.source, args.home, copy_settings=args.copy_settings)
