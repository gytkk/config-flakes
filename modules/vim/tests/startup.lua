-- Keep test buffers out of the user's saved session.
require("persistence").stop()

local function check()
  assert(package.loaded["lazy"] == nil and package.loaded["lazyvim"] == nil, "lazy.nvim and LazyVim must not be loaded")
  assert(package.loaded["noice"] == nil and package.loaded["lualine"] == nil, "noice and lualine must not be loaded")
  assert(not _G.Snacks and not package.loaded.snacks)
  assert(vim.fn.exists(":Neotree") == 2 and vim.fn.exists(":Git") == 2 and #vim.api.nvim_get_runtime_file("lua/image/init.lua", false) == 1)
  assert(vim.g.colors_name and vim.g.colors_name ~= "tokyonight")
  assert(vim.bo.filetype == "markdown", "Open a Markdown or MDX fixture directly")
  assert(vim.b.autoformat == false)
  assert(vim.o.autowrite and vim.o.number and not vim.o.relativenumber and vim.o.list and vim.o.cursorline)
  assert(vim.opt.listchars:get().trail == " ", "Trailing spaces must display as blanks")
  assert(vim.go.wrap == false and vim.wo.wrap and not vim.wo.spell)

  local markdown = vim.api.nvim_get_current_buf()
  vim.wo.wrap = false
  vim.wo.linebreak = false
  vim.cmd("enew")
  vim.api.nvim_win_set_buf(0, markdown)
  assert(vim.wo.wrap and vim.wo.linebreak, "Returning to Markdown must restore display wrapping")
  assert(vim.go.conceallevel == 0 and vim.wo.conceallevel == 0 and vim.o.laststatus == 3 and vim.o.updatetime == 200)
  assert(vim.o.foldlevel == 99 and vim.o.foldmethod ~= "manual")
  assert(vim.o.foldlevelstart == 99)
  assert(vim.bo.formatexpr == "v:lua.require'conform'.formatexpr()")
  assert(vim.g.mapleader == " " and vim.g.maplocalleader == "\\")
  assert(vim.fn.exists(":MarkdownViewer") == 2)
  assert(vim.fn["mkdp#rpc#get_server_status"]() == -1, "Markdown preview must start only on request")
  assert(vim.wait(5000, function()
    return #vim.lsp.get_clients({ bufnr = 0, name = "marksman" }) == 1
  end), "Marksman must attach to the first Markdown/MDX file")
  assert(vim.treesitter.get_parser(0, "markdown"))

  for _, server in ipairs(require("plugins.lsp").servers) do
    assert(vim.lsp.is_enabled(server), "LSP server must be enabled: " .. server)
  end
  assert(vim.lsp.config.rust_analyzer.settings["rust-analyzer"].files.watcher == "client")
  assert(not vim.lsp.is_enabled("pyright") and not vim.lsp.is_enabled("vtsls"))

  local diagnostics = vim.diagnostic.config()
  assert(diagnostics.virtual_text.current_line and diagnostics.virtual_lines == false)

  local conformOpts = require("plugins.editing").conform_opts()
  assert(vim.deep_equal(conformOpts.formatters_by_ft.typescript, { "biome" }))
  assert(conformOpts.default_format_opts.timeout_ms == 1000)

  -- Built-in global statusline without Minuet status, escaping dynamic '%' characters
  assert(vim.o.statusline == "%!v:lua.require('config.statusline').render()")
  local orig_head = vim.b.gitsigns_head
  vim.b.gitsigns_head = "release-%f"
  local evaluated = vim.api.nvim_eval_statusline(vim.o.statusline, {}).str
  vim.b.gitsigns_head = orig_head
  assert(evaluated:find("NORMAL", 1, true), "Statusline must show mode: " .. evaluated)
  assert(evaluated:find("release-%f", 1, true), "Statusline must escape '%' in branch names: " .. evaluated)
  assert(not evaluated:lower():find("minuet", 1, true), "Statusline must not display Minuet status: " .. evaluated)

  for lhs, desc in pairs({
    [" sR"] = "Resume", [" sr"] = "Search and Replace", [" s/"] = "Search History",
    [" sb"] = "Buffer Lines", [" fb"] = "Buffers", [" ,"] = "Buffers",
    [" cS"] = "LSP references/definitions/... (Trouble)",
    [" ud"] = "Toggle Diagnostics", [" uh"] = "Toggle Inlay Hints",
    [" ul"] = "Toggle Line Numbers", [" uw"] = "Toggle Wrap",
  }) do
    assert(vim.fn.maparg(lhs, "n", false, true).desc == desc, "Unexpected mapping: " .. lhs .. " -> " .. vim.inspect(vim.fn.maparg(lhs, "n", false, true)))
  end
  for _, lhs in ipairs({ "H", "L", "gi" }) do
    assert(vim.tbl_isempty(vim.fn.maparg(lhs, "n", false, true)), "Native motion must stay unmapped: " .. lhs)
  end
  for _, lhs in ipairs({ "gd", "gr", "gI", "gb", " cr", " cl" }) do
    local mapped = vim.fn.maparg(lhs, "n", false, true)
    assert(not vim.tbl_isempty(mapped), "Missing buffer-local LSP mapping: " .. lhs)
  end
  assert(vim.fn.maparg(" cl", "n", false, true).desc == "Lsp Info")
  assert(vim.wait(1000, function()
    return vim.fn.maparg(" ghs", "n", false, true).desc == "Stage Hunk"
  end), "Default Git mappings must attach to the tracked file")
  assert(vim.fn.maparg(" ghs", "x", false, true).desc == "Stage Hunk")
  assert(vim.fn.maparg(" ghp", "n", false, true).desc == "Preview Hunk Inline")

  -- Root vs cwd search scope check
  local cwd = vim.fn.getcwd()
  local root = require("config.root").get(0)
  vim.api.nvim_set_current_dir(cwd .. "/modules/vim")
  assert(require("config.root").get(0) == root and require("config.root").get(0) ~= vim.fn.getcwd())
  local picked
  local telescope = require("telescope.builtin")
  local original = {}
  for _, key in ipairs({ "find_files", "live_grep" }) do
    original[key] = telescope[key]
    telescope[key] = function(opts) picked = { key, opts.cwd } end
  end
  for _, case in ipairs({
    { " ff", "find_files", root }, { " fF", "find_files", vim.fn.getcwd() },
    { " /", "live_grep", root }, { " sg", "live_grep", root }, { " sG", "live_grep", vim.fn.getcwd() },
    { " sw", "live_grep", root }, { " sW", "live_grep", vim.fn.getcwd() },
  }) do
    vim.fn.maparg(case[1], "n", false, true).callback()
    assert(vim.deep_equal(picked, { case[2], case[3] }), "Incorrect search scope for " .. case[1] .. ": " .. vim.inspect(picked))
  end
  telescope.live_grep = function(opts) picked = opts end
  vim.fn.maparg(" sw", "n", false, true).callback()
  assert(vim.tbl_contains(picked.additional_args, "--word-regexp"))
  vim.cmd("new")
  vim.api.nvim_buf_set_lines(0, 0, -1, false, { "foo.bar", "next" })
  vim.cmd("normal! ggVj")
  vim.fn.maparg(" sW", "x", false, true).callback()
  assert(picked.default_text == [[foo\.bar\nnext]] and vim.tbl_contains(picked.additional_args, "--multiline"))
  vim.cmd([[execute "normal! \<Esc>"]])
  vim.cmd("bwipeout!")
  for key, fn in pairs(original) do telescope[key] = fn end
  vim.api.nvim_set_current_dir(cwd)

  -- Save vs manual formatting policy
  local conform = require("conform")
  local orig_format = conform.format
  local formatted = 0
  conform.format = function()
    formatted = formatted + 1
  end
  for _, ft in ipairs({ "markdown", "yaml", "lua" }) do
    local buf = vim.api.nvim_create_buf(true, false)
    vim.api.nvim_set_current_buf(buf)
    vim.bo[buf].filetype = ft
    assert(vim.wo.wrap == (ft == "markdown" or ft == "yaml"), "Unexpected default wrapping: " .. ft)
    if ft == "yaml" then
      assert(vim.wo.linebreak, "YAML must wrap at word boundaries")
      vim.wo.wrap = false
      vim.wo.linebreak = false
      vim.api.nvim_win_set_buf(0, vim.api.nvim_create_buf(true, false))
      vim.api.nvim_win_set_buf(0, buf)
      assert(vim.wo.wrap and vim.wo.linebreak, "Returning to YAML must restore display wrapping")
    end
    vim.api.nvim_exec_autocmds("BufWritePre", { buffer = buf })
    assert(formatted == (ft == "lua" and 1 or 0), "Save formatting policy failed for " .. ft)
  end
  for _, ft in ipairs({ "markdown", "yaml" }) do
    vim.bo.filetype = ft
    assert(vim.b.autoformat == false)
    vim.fn.maparg(" cf", "n", false, true).callback()
  end
  assert(formatted == 3, "Manual formatting must still work for Markdown and YAML")
  vim.bo.filetype = "lua"
  assert(vim.b.autoformat == nil, "Changing from Markdown to Lua must restore global formatting policy")
  conform.format = orig_format

  io.stdout:write("PASS: native vim.pack startup, Markdown/MDX, Marksman, theme, Nix LSP ownership, built-in statusline, options/keymaps, root/cwd search scopes, diagnostics, save/manual formatting\n")
end

vim.defer_fn(function()
  local ok, err = xpcall(check, debug.traceback)
  if not ok then
    vim.api.nvim_err_writeln(err)
    vim.cmd("cquit 1")
  else
    vim.cmd("qa!")
  end
end, 1000)
