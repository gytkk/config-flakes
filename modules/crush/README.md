# Crush

Home Manager installs the [catalog package](../../packages/apps/crush/package.nix) in every profile. Set `modules.crush.enable = false;` in a profile to opt out. Pull package updates and apply Home Manager or NixOS to install the new version.

Home Manager links `~/.config/crush/crushrc` to [modules/crush/files/crushrc](files/crushrc) outside the Nix store. Restart Crush after editing it. The file disables anonymous metrics, uses automatic notifications, and selects compact chat, unified diffs, 24-hour timestamps and a compact exit banner.

Home Manager installs the [generated theme](../../themes/README.md) selected by `modules.commonTheme` (One Half Light by default). Each activation sets `options.tui.active_theme` and disables transparency in the writable Crush data file, preserving other settings. Restart Crush after activation. The opaque background matches Ghostty even when the host terminal uses different colors. A selection made through Ctrl+P → Themes lasts until the next activation.

Crush executes `crushrc` as shell code. Keep credentials out of this file. The shared defaults are YOLO mode (skips routine permission prompts), OpenAI GPT-6.3 Astra with high reasoning for coding, and GPT-6 Luna with low reasoning for summaries. Use `crush --normal` to start with permission prompts. Sign in on each device; saved model selections and reasoning levels take precedence over the shared defaults. Crush manages its writable state under `~/.local/share/crush` separately from the checkout. Run `crush dirs` to check the paths in the current environment.
