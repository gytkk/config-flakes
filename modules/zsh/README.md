# Zsh module

This module configures Zsh, a Starship prompt, shell aliases, and tool integrations through Home Manager. `systems/base/default.nix` enables it by default.

## What it does

- Installs Zsh and configures its startup files under `~/.config/zsh`
- Configures Starship from the generated theme selected by `modules.commonTheme`
- Enables syntax highlighting, autosuggestion, and completion
- Provides development-focused aliases and tools integration
- Integrates the fzf fuzzy finder with Zsh

## Features

### Shell enhancements

- **Syntax Highlighting**: Real-time syntax highlighting for commands
- **Autosuggestion**: Intelligent command suggestions based on history
- **Tab Completion**: Enhanced completion system
- **History Management**: 10,000 command history with deduplication and sharing

A shell launched directly by Herdr Core clears inherited Herdr TUI pane variables so Pi reports to the Core terminal. A shell inside a nested Herdr TUI keeps its pane identity.

A shell in a Rex pane asks `rex whoami` for the pane's session and exports it as `REX_SESSION`, because Rex sets only `REX_BLOCK` and pi-subagents' `machine: "local"` needs the session. `REX_SESSION_BLOCK` records the block the value was looked up for, so nested shells skip the lookup and a value inherited from another pane is replaced. The lookup runs `rex --timeout 2s`, which limits each connection and request to 2 seconds, and prints a warning to stderr when it fails. Run `zsh modules/zsh/tests/rex-environment.zsh` to check it with a stub `rex`.

### Theme and appearance

- **Starship**: `~/.config/starship.toml` links to the selected `themes/exports/starship/<theme-id>.toml` in the checkout
- **Color Support**: Colorized ls output and completion menus

### Development aliases

- **Editor**: `vim` and `vi` run `nvim`; `vimdiff` runs `nvim -d`
- **File Listing**: `ll`, `lh` with colors
- **Kubernetes**: `kl` (kubectl), `kx` (kubectx), `kn` (kubens)
- **Home Manager**: `hm`, `hmb`, and `hms` run Home Manager, build, and switch
- **Git**: Common aliases such as `gst`, `gsw`, and `gd`

`gsww <branch>` removes another worktree holding the branch, then switches the current worktree to that branch. If removal fails, it stops without switching.

The [Terraform module](../terraform/README.md) owns the optional `tf` alias and its `runEnv` variables.

### AI commit subjects

When `modules.openaiApi.enable` is enabled, type `gc -m` and pause to request a concise commit subject as gray autosuggestion text. A trailing space or opening single/double quote also works. Press the right arrow at the end of the line to accept, edit if needed, then press Enter to commit. `gc` remains the `git commit` alias; generating or accepting a suggestion does not stage files or execute the command. Other commands keep history suggestions; old `gc -m` commands are excluded from history suggestions so they cannot mask a fresh request.

The local [git-commit-suggestions plugin](plugins/git-commit-suggestions/git-commit-suggestions.plugin.zsh) is registered through `programs.zsh.plugins`. Home Manager loads it after `zsh-autosuggestions` and installs the bundled [TypeScript generator](plugins/git-commit-suggestions/git-commit-message.ts) as `git-commit-message`, executed by Bun without additional npm packages. The Nix module owns installation and authentication wiring; the plugin directory owns the suggestion strategy and generation logic. Loading the `.plugin.zsh` file directly requires `zsh-autosuggestions` to be loaded first and `git-commit-message` to be on `PATH`.

Both `gc -m` and `git-commit-message` use Gemini 4 Hydrogen by default. The helper reads the agenix key with `with-gemini` and sends the commit context to Google. It does not fall back to Luna on failure. Run `COMMIT_AI_PROVIDER=openai git-commit-message` for a Luna preview, or `COMMIT_AI_PROVIDER=openai zsh` for an interactive Luna session.

Hydrogen uses low reasoning effort and a 1,024-token limit. Luna uses no reasoning and a 256-token limit. Both requests time out after 8 seconds. The strategy uses the existing asynchronous autosuggestion plugin and waits 300ms before starting, so continued typing cancels pending work. It triggers only for the empty message forms above, not for every character of a manually written subject. No suggestion is requested when the index is empty.

Requests include the staged diff, the five most recent commit subjects, `~/.codex/AGENTS.md`, and the current repository root's `AGENTS.md` and `CLAUDE.md` when present. Only commit-message rules from these documents apply. Repository rules take precedence over global rules, and repository `AGENTS.md` takes precedence over `CLAUDE.md` on conflicts. Recent subjects guide conventions not specified by those rules. Nested directories use the same repository-root rules. Unstaged changes and other untracked file contents are not included. Patches or combined rule files above 64,000 characters are rejected rather than truncated. Surrounding whitespace is trimmed before validation. Generated subjects must be complete, printable single lines and are shell-quoted before display; embedded newlines and nonprintable characters are rejected.

The selected provider receives the context above and charges for API usage. Neither key is exported globally. Failed or empty suggestions leave the input unchanged without printing diagnostics or displaying ghost text. Run `git-commit-message` directly to see generation errors without making a commit; diagnostics distinguish incomplete output, the output token limit, empty subjects, excessive length, and invalid characters. After applying the Home Manager configuration, run `exec zsh -l`.

Offline checks use temporary Git repositories and mocked API responses:

```bash
bun test modules/zsh/tests/git-commit-message.test.ts
uv run --no-project -m unittest discover -s modules/zsh/tests -p test_git_commit_suggestion_shell.py
```

### Nix command timing

Interactive Zsh wraps `home-manager` and `nixos-rebuild`, including `hm`, `hmb`, and `hms`, with the [timing runner](nix-command-timing.py). The [shell functions](nix-command-timing.zsh) also recognize these commands after common `sudo` options and pass the original arguments to the real sudo executable. Other sudo commands run directly. After the command exits, a table on stderr reports each detected stage, the total, and the exit code. Durations use minutes and seconds to one decimal place, for example `2분 13.4초`. Command exit codes and stdin are preserved; stdout and stderr are streamed separately. Each output connected to a terminal uses a pseudo-terminal (PTY) to preserve progress displays, colors, and terminal dimensions, including window resizing. Redirected outputs use pipes. The PTY translates each newline to a carriage return and newline, as a terminal does when a command writes to it directly, so output stays aligned while sudo keeps the real terminal in raw mode. Redirected output bytes are forwarded unchanged; ordering between stdout and stderr depends on when each stream is read. Sudo still uses the original stdin and controlling terminal for authentication.

Home Manager's initial interval includes preparation, evaluation, downloads, and builds. `Starting Home Manager activation` and each `Activating <name>` message start separate rows, so `setupClaudeCode` and `installAgentSkills` appear individually. NixOS uses its build, service-stop, system-activation, service-application, and completion messages. NixOS Home Manager activation normally logs to the system journal, so its duration is included in service application rather than split into individual activation rows.

These are elapsed intervals between received log markers, not internal profiler measurements. Concurrent build and download work is not split, buffered messages can delay a boundary, and cleanup after the last marker is included in the final stage. Unrecognized or translated messages do not create boundaries; a command with no recognized markers reports only its total. Only the wrapped command is measured, including sudo authentication when applicable, rather than subsequent pipeline or chained commands. No extra evaluation or build is run for measurement.

After applying the module, run `exec zsh -l`. To bypass timing, use `command home-manager ...`, `command nixos-rebuild ...`, or `command sudo nixos-rebuild ...`. Scripts can opt in with `nix-command-timing --tool home-manager -- home-manager switch ...`. To measure the first switch before the runner is installed, run `uv run --no-project modules/zsh/nix-command-timing.py --tool home-manager -- home-manager switch --flake .#<environment>` from the checkout. Run isolated parser, stream, and shell tests with `uv run --no-project -m unittest discover -s modules/zsh/tests -v`; they do not switch a real configuration.

### Tool integration

- **fzf**: Fuzzy finder with Zsh integration
- **zoxide**: Directory jumping with Zsh integration
- **direnv**: The [shared Home Manager base](../../systems/base/default.nix) enables direnv, its Zsh integration, and nix-direnv. If you import the Zsh module without the base, configure `programs.direnv` separately.
- **uv**: Python package manager with shell completion

## Nix executable priority on macOS

Login shells put `~/.nix-profile/bin` first in `PATH` through the Home Manager-generated `.zprofile`, after macOS runs `path_helper`. This makes commands such as `python3` use the Nix installation. Non-login child shells inherit that order, and activating a virtual environment can still override Python for the current shell.

After applying Home Manager, start a new login shell with `exec zsh -l`. Restart applications such as Codex from that shell so they inherit the updated `PATH`.

## User-service environment

Only Linux shells initialize an unset or empty `XDG_RUNTIME_DIR` to `/run/user/<uid>` and discover `DBUS_SESSION_BUS_ADDRESS` from its existing bus socket. Existing nonempty values are preserved. macOS skips both defaults so shell tools and desktop applications use the same platform-native runtime paths.

After applying Home Manager on macOS, clear values inherited from the previous configuration with `unset XDG_RUNTIME_DIR HC_SOCKET`, then run `exec zsh -l`. Restart affected applications if they still pass the old runtime directory to new shells.

## Configuration files

- `~/.config/zsh/`: Home Manager-generated startup files
- `~/.config/starship.toml`: Link to the generated canonical theme export
- `~/.zsh_history`: Command history storage

