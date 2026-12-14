# Crush

Home Manager installs the [catalog package](../../packages/apps/crush/package.nix) in every profile. Set `modules.crush.enable = false;` in a profile to opt out. Pull package updates and apply Home Manager or NixOS to install the new version.

Home Manager links `~/.config/crush/crushrc` to [modules/crush/files/crushrc](files/crushrc) outside the Nix store. Restart Crush after editing it. The file disables anonymous metrics, uses automatic notifications, and selects compact chat, unified diffs, 24-hour timestamps and a compact exit banner.

Crush executes `crushrc` as shell code. Keep credentials out of this file. Run `crush` to choose a provider and model on each device. Crush manages its writable state under `~/.local/share/crush` separately from the checkout. Run `crush dirs` to check the paths in the current environment.
