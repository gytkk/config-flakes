# Vim module

This module configures the default Neovim package from the repository's pinned nixpkgs using Neovim 0.12's built-in `vim.pack` plugin manager, `vim._core.ui2` message/cmdline UI, native global statusline, and personal Lua settings managed through Home Manager. It installs Neovim as the default editor and creates `vi` and `vim` aliases.

## Configuration

Home Manager links `nvim/lua/config`, `nvim/lua/plugins`, and `nvim/nvim-pack-lock.json` separately to the corresponding paths under `modules/vim/files/`. The generated `init.lua` supplies the shared theme and decrypted agenix key paths, then calls `require('config.pack').setup()`.

Plugin revisions are recorded in the [repository lockfile](files/nvim-pack-lock.json), which `vim.pack` reads and updates in place through the out-of-store symlink. On first launch (or headless startup), `vim.pack.add()` installs any missing plugins at their locked revisions. To align already-installed plugins with a committed lockfile, run `:lua vim.pack.update(nil, { target = "lockfile" })` and restart Neovim. To update plugins, run `:lua vim.pack.update()`, review the confirmation buffer, write to accept, and commit the resulting diff in `modules/vim/files/nvim-pack-lock.json`.

The module exposes every generated colorscheme from `themes/exports/nvim/`, loads the selected shared theme, and falls back to `one-half-light` if its export is missing. Vira Graphene follows the original editor's syntax and UI colors through a theme override, with comments brightened to `#676767` and selection set to `#545454`. Neovim cannot alpha-blend a Visual highlight background. See the [canonical theme resolution rules](../../themes/README.md#resolution-rules).

## Features

- Neovim 0.12's built-in `vim._core.ui2` handles messages and the command line when a UI is attached (`noice.nvim` and `nui.nvim` are not used). `shortmess` includes `W` to suppress `"written"` messages natively.
- The built-in global statusline (`laststatus=3`, `modules/vim/files/lua/config/statusline.lua`) displays mode, Git branch, relative file path and flags, diagnostic counts, filetype, cursor position, and scroll percentage without displaying Minuet status (`lualine.nvim` is not used).
- Snacks provides file picking, explorer, notifications, status column, inlay hint toggles, lazygit, git browse, file rename, inline images, and GitHub issues and pull requests through `gh`. Indent guides highlight the active scope without animation. Page scrolling also has animation disabled by default; `<leader>uS` toggles scroll animation for the current session.
- Persistence saves directory and branch-aware sessions and restores them on bare `nvim` startup.
- Blink combines LSP, snippets, paths, and buffers in a completion menu. Minuet displays automatic AI suggestions as dimmed inline text.
- Nix installs language servers, configured through `nvim-lspconfig` definitions with native `vim.lsp.config` and `vim.lsp.enable`. Rust uses rust-analyzer from the active rustup toolchain, with Neovim watching Rust files to avoid a macOS server watcher startup stall.
- Treesitter (`main` branch) provides syntax parsing, highlighting, and folding. Conform formats with the selected tools, including `nixfmt`, `biome`, `prettier`, `rustfmt`, `gofmt`, and `ruff_format`. Markdown and YAML skip formatting on save; manual formatting remains available.
- JSON and JSONC use [lukeed/tidy](https://github.com/lukeed/tidy) when its executable is installed at `stdpath("data") .. "/lukeed-tidy/tidy"` (tested with v2.1.0). Install the matching release binary there to opt in on another host. Conform ignores HTML Tidy on `PATH` and falls back to an attached formatting language server when the trial binary is absent.
- Native diagnostics show a color-coded circle and the current-line message directly after the code.
- Markdown and MDX use syntax highlighting without an in-buffer rendering plugin. Directly opened standalone Markdown files receive Marksman support.
- `:MarkdownViewer` (an alias for `:MarkdownPreview`) opens Markdown in the default browser through `iamcco/markdown-preview.nvim`. The localhost backend starts only when requested; `:MarkdownPreviewStop` stops it, and `:MarkdownPreviewToggle` toggles the preview. A `PackChanged` hook installs the backend dependencies with Node.js and npm through Yarn on plugin install or update; no separately installed Yarn is required.

Flash is pinned to `7eff7f8873f87472944d78d0e655920efdc83933` for the upstream Neovim 0.13 search-state fix. Older versions access removed `search_match_*` globals and can repeatedly report `Flash error during redraw` after a character motion, including when saving MDX files.

## Root and editing defaults

In a Rex terminal, ordinary yanks (`yy`, `y{motion}`, or Visual `y`) also copy to the client's clipboard through OSC 52. Deletes, puts, and explicitly named registers keep their normal Vim behavior.

Trailing spaces display as blanks in every filetype. Tabs and non-breaking spaces retain their visible markers.

`modules/vim/files/lua/config/root.lua` detects the project root from the deepest attached LSP workspace/root containing the current buffer's real path, then `.git` or `lua` markers, and finally the working directory. File search, grep, and `<leader>e` use that root. The startup explorer, `<leader>fF`, `<leader>sG`, `<leader>sW`, and `<leader>E` use the working directory instead. Grep still saves the current buffer before searching through `<leader>/`, `<leader>sg`, or `<leader>sw`, and checks for external changes before opening the picker.

Editing options include automatic writes during eligible buffer switches and commands, relative line numbers, visible whitespace, current-line highlighting, and a global statusline. Concealment is disabled by default (`conceallevel=0`), so Markdown code fences remain visible. Page motions such as `<C-f>`, `<C-b>`, `<C-d>`, and `<C-u>` scroll immediately without animation. Markdown, MDX, and YAML explicitly enable `wrap` and `linebreak` when their filetype is set or they enter a window, including during session restoration, so returning to a document restores wrapping even if it was toggled off. This wraps display lines without inserting newlines into the file. Other code buffers do not wrap. Spell checking is disabled in Markdown and MDX to avoid marking Korean text as misspelled; prose filetypes (`text`, `plaintex`, `typst`, `gitcommit`) enable wrapping and spell checking. Folding uses indentation or available Treesitter/LSP support. New buffers and restored sessions start with all folds open; manual folding remains available. `<leader>` is `<Space>` and `<localleader>` is `\`. The Markdown/YAML automatic formatting exclusions remain separate from automatic writes.

## Search refresh

For `/` and `?` searches, entering insert mode, changing buffer text, leaving a buffer, or reloading an externally changed file clears search highlights. Press `<Esc>` in normal mode to clear them manually. The pattern remains available, and `n` or `N` resumes the search with highlights.

When the current buffer is an unmodified file, idle and buffer-entry checks look for external edits to that file only. Regaining focus checks other loaded files as well. Reloads use Neovim's native syntax and Treesitter updates without forcing a full redraw.

Open Snacks grep pickers rerun the current search after a file is saved, after Neovim reloads an externally changed file, and when Neovim regains focus. Results and preview refresh while preserving the query and scope, including a picker reopened with `<leader>sR`. External edits appear when Neovim detects the change or regains focus; there is no continuous filesystem polling.

## Blink and Minuet

Minuet uses Gemini 4 Hydrogen by default. Automatic and manual suggestions send surrounding buffer text to Google using low reasoning effort. Start `MINUET_PROVIDER=openai nvim` to use Luna for one session.

Minuet displays suggestions automatically as inline text for the configured coding filetypes, including Nix. The text uses the theme's `Comment` highlight and can appear while Blink's ordinary completion menu is open. Minuet is configured during startup before the first `FileType` event so automatic suggestions also work in the first opened file. AI requests use only Minuet's inline frontend; Blink's own ghost text is disabled.

- `<Tab>` accepts a visible AI suggestion and closes the Blink menu. Without an AI suggestion, it follows Blink's `super-tab` rules: accept a menu item, advance an active snippet, or fall back to ordinary Tab behavior.
- `<C-y>` requests an inline suggestion manually when none is available, bypassing the automatic filetype restriction and throttle.
- `<Esc>` leaves insert mode and clears the inline suggestion.
- Minuet skips automatic suggestions when the current buffer exceeds 256 KiB, including unsaved edits. `<C-y>` still works above that limit. Minuet uses a 6,000-character context window, a 900ms throttle, a 180ms debounce, and a 4-second timeout.
- Requests have a 1,024-token limit. The OpenAI override uses Fast mode with no reasoning. Automatic requests can run while an LSP menu is open. Actual API quality, latency, and usage require live verification.

Store the default key in `secrets/gemini-api-key.age` and the Luna override key in `secrets/openai-api-key.age`. Neovim reads the selected key from the agenix file on first use; no shell export or editor wrapper is required. Environments without the OpenAI API module, such as `devsisters-jari`, receive an empty path: automatic suggestions stay off, and a manual `<C-y>` request reports the missing key.

```bash
EDITOR=vim agx -e gemini-api-key.age
```

## Notable keymaps

`<leader>` is `<Space>`.

- `<leader>e`, `<leader>E`: file explorer at the project root or working directory
- `<leader>ff`, `<leader>fF`: find files at the project root or working directory
- `<leader>fb`, `<leader>,`: buffer list
- `H`, `L`: Vim's native screen-top and screen-bottom motions, respecting the two-line `scrolloff` margin; `[b` and `]b` switch buffers
- `<leader>sg`, `<leader>sG`: Telescope live grep at the project root or working directory; results update as you type
- `<leader>/`: Snacks grep at the project root
- `<leader>sw`, `<leader>sW`: grep word or visual selection at the project root or working directory
- `<leader>sR`: resume the previous Snacks picker with its query and scope
- `<leader>sr`: search and replace (`grug-far.nvim`)
- `<leader>sb`: search lines in the current buffer
- `<leader>s/`: search history
- `<leader>gs`, `<leader>gb`, `<leader>gd`, `<leader>gS`: git status, branches, diff, and stash pickers
- `<leader>gf`, `<leader>gl`, `<leader>gL`: git log for current file, repository, and current line
- `<leader>gg`: lazygit
- `<leader>gB`: open current file or selection in the git remote browser
- `<leader>ghs`, `<leader>ghr`: stage or reset the current hunk or visual selection
- `<leader>ghp`: preview the current hunk inline
- `<leader>ghb`: blame current line
- `]h`, `[h`, `]H`, `[H`: next, previous, last, and first Git hunk
- `<leader>gi`, `<leader>gp`: GitHub issues and pull requests
- `<leader>qs`, `<leader>qS`, `<leader>ql`: restore directory session, select a session, and restore the last session
- `<leader>qd`: stop saving the session on exit
- `gd`: go to definition
- `gr`: references
- `gI`: go to implementation; `gi` uses Vim's native last-insert-position behavior
- `gb`: jump back in the jumplist
- `<leader>cr`: rename symbol
- `<leader>cR`: rename current file with LSP-aware updates
- `<leader>cl`: LSP information (`:checkhealth vim.lsp`)
- `<leader>cS`: LSP references and definitions in Trouble
- `<leader>ud`: toggle diagnostics
- `[d`, `]d`: previous and next diagnostic
- `<leader>xf`: toggle the diagnostic float for the current line
- `<leader>xd`: open the diagnostics location list
- `<leader>xX`, `<leader>xx`: current-buffer and workspace diagnostics in Trouble
- `<leader>uh`, `<leader>ul`, `<leader>uS`, `<leader>uw`: toggle inlay hints, line numbers, smooth scrolling, and wrap
- `<leader>cf`: format the buffer or visual selection through Conform, including Markdown and YAML with automatic formatting disabled

## Usage and rollout

Bare `nvim`, `vim`, or `vi` restores only the current working directory's session, preferring the current Git branch and falling back to that directory's unbranched session. It opens the left explorer at the launching working directory after startup setup finishes, even if a restored file or symlink belongs to another project. Without a matching session, it opens only the explorer. Opening a file with `nvim filename.txt`, `vim filename.txt`, or `vi filename.txt` skips startup session restore and explorer opening.

Before applying this setup, close Neovim. If an unmanaged `~/.config/nvim/nvim-pack-lock.json` exists, back it up or move it aside before switching so Home Manager can install the symlink. Apply Home Manager for the target environment, let `vim.pack` install locked plugins, and start Neovim:

```bash
home-manager switch --flake .#pylv-denim
nvim --headless +qa
nvim
```

Use the corresponding `nixos-rebuild switch --flake .#<host>` procedure on NixOS. The first startup downloads locked plugins into `${XDG_DATA_HOME:-$HOME/.local/share}/nvim/site/pack/core/opt`, runs the `markdown-preview.nvim` Yarn install hook, and installs missing or stale Treesitter parsers/queries using the Nix-provided `tree-sitter` CLI. Wait for parser and query updates (or run `:TSUpdate`) before deleting old Lazy plugin data under `~/.local/share/nvim/lazy`, because pre-migration `site/queries` symlinks may point into the old Lazy checkout. Applying Home Manager or rebuilding the host is a user-run step.

## Regression checks

Check folding defaults and external reload behavior without loading plugins or touching saved sessions:

```bash
nvim --headless -u NONE -i NONE -l modules/vim/tests/folds.lua
nvim --headless -u NONE -i NONE --noplugin -l modules/vim/tests/reload.lua
```

After plugins are installed under `site/pack/core/opt` (or with `NVIM_PLUGIN_ROOT` pointing at an existing checkout directory), check the preview backend, localhost HTTP response, and shutdown without opening the default browser:

```bash
nvim --headless -u NONE -i NONE -l modules/vim/tests/markdown-preview.lua
```

This check requires Node.js and curl and does not load the normal editor configuration or saved sessions. Check rendering and synchronized scrolling manually with `:MarkdownViewer` in a Markdown buffer.

The completion check loads `modules/vim/files/lua/plugins/completion.lua` directly with a substituted backend, preventing external requests and credential access. It covers automatic Nix inline suggestions, preview rendering, Tab acceptance, ordinary completion and snippet fallbacks, buffer byte limits, and filetype filtering:

```bash
nvim --headless -u NONE -l modules/vim/tests/completion.lua

nvim --headless modules/vim/README.md \
  '+lua dofile("modules/vim/tests/startup.lua")'
```

The startup check covers native `vim.pack` loading without `lazy.nvim`/`LazyVim`/`noice.nvim`/`lualine.nvim`, theme loading, the initial Markdown buffer and Marksman attachment, Nix ownership of server installation, built-in statusline without Minuet status, default options and keymaps, project-root versus working-directory search scopes, diagnostics, and automatic versus manual formatting. Wait for parser installation before running it. Its Git keymap checks require a tracked file; it can also run against a tracked MDX file.

The session check attaches an embedded UI to a child Neovim with no file arguments, using installed plugins and a temporary workspace and state directory. It checks that `vim._core.ui2` is enabled, startup setup precedes restoration, filetype hooks run, and Markdown/MDX/YAML settings apply across restored tabs and splits, including a subsequent manual restore. It also verifies that restoring a symlink into another project keeps the startup explorer at the working directory. Existing saved sessions are not used or modified.

```bash
nvim --headless -u NONE -i NONE -l modules/vim/tests/session.lua
```

Real editing checks still cover startup with and without sessions, file arguments, `vim._core.ui2` message/cmdline behavior, search refresh after saves and external edits, AI acceptance, and Rust watchers on macOS. Offline checks do not establish live API behavior or platform-specific UI behavior.

## Files

- [default.nix](default.nix): Home Manager wiring and generated initialization
- `modules/vim/files/lua/config/`: `vim.pack` bootstrap, options, autocmds, keymaps, root detection, built-in statusline, `vim._core.ui2` setup, AI credentials, theme loading, and session helpers
- `modules/vim/files/lua/plugins/`: personal plugin setup modules grouped by feature
- [nvim-pack-lock.json](files/nvim-pack-lock.json): recorded `vim.pack` plugin revisions
- `themes/exports/nvim/`: generated colorschemes
