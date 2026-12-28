local M = {}

function M.tree(dir, action, toggle)
  require("neo-tree.command").execute({ source = "filesystem", position = "left", dir = dir, action = action, toggle = toggle })
end

local preview_generation = 0

local function live_grep(project, word)
  local opts = { cwd = project and require("config.root").get(0) or vim.fn.getcwd() }
  if word then
    local mode = vim.fn.mode()
    if mode == "n" then
      opts.default_text = vim.fn.expand("<cword>")
      opts.additional_args = { "--fixed-strings", "--word-regexp" }
    else
      local lines = vim.fn.getregion(vim.fn.getpos("v"), vim.fn.getpos("."), { type = mode })
      -- Telescope prompts are one line; represent selected newlines as ripgrep escapes.
      opts.default_text = table.concat(vim.tbl_map(function(line)
        return vim.fn.escape(line, [[\.^$|?*+()[]{}]])
      end, lines), [[\n]])
      opts.additional_args = { "--multiline" }
    end
  end
  if project then
    if vim.bo.buftype == "" and vim.bo.modified and vim.api.nvim_buf_get_name(0) ~= "" then vim.cmd.update() end
    vim.cmd.checktime()
  end
  require("telescope.builtin").live_grep(opts)
end

function M.setup()
  require("neo-tree").setup({
    event_handlers = require("plugins.lsp").file_events(),
    filesystem = {
      bind_to_cwd = false,
      follow_current_file = { enabled = true, leave_dirs_open = true },
      use_libuv_file_watcher = true,
    },
    window = { position = "left", width = 40, mappings = { h = "close_node", l = "open" } },
  })
  require("telescope").setup({
    defaults = {
      buffer_previewer_maker = function(path, buf, preview)
        -- Telescope caches preview buffers by path, even when live grep rereads the file.
        if vim.b[buf].grep_generation ~= preview_generation then
          preview.bufname = nil
          vim.b[buf].grep_generation = preview_generation
        end
        require("telescope.previewers").buffer_previewer_maker(path, buf, preview)
      end,
    },
  })
  local function refresh_grep()
    local state = require("telescope.state")
    for _, buf in ipairs(state.get_existing_prompt_bufnrs()) do
      local picker = state.get_status(buf).picker
      if picker and picker.prompt_title == "Live Grep" then
        preview_generation = preview_generation + 1
        picker:refresh()
      end
    end
  end
  vim.api.nvim_create_autocmd({ "BufWritePost", "FileChangedShellPost", "FocusGained" }, {
    callback = vim.schedule_wrap(refresh_grep),
  })
  vim.api.nvim_create_autocmd("User", { pattern = "TelescopeResumePost", callback = vim.schedule_wrap(refresh_grep) })
  local builtin = require("telescope.builtin")
  local root = require("config.root")
  local function map(key, action, desc, mode)
    vim.keymap.set(mode or "n", "<leader>" .. key, action, { desc = desc })
  end
  map("e", function() M.tree(root.get(0), "focus", true) end, "Explorer (Root Dir)")
  map("E", function() M.tree(vim.fn.getcwd(), "focus", true) end, "Explorer (cwd)")
  map("ff", function() builtin.find_files({ cwd = root.get(0) }) end, "Find Files (Root Dir)")
  map("fF", function() builtin.find_files({ cwd = vim.fn.getcwd() }) end, "Find Files (cwd)")
  map("/", function() live_grep(true) end, "Live Grep (Root Dir)")
  map("sg", function() live_grep(true) end, "Live Grep (Root Dir)")
  map("sG", function() live_grep(false) end, "Live Grep (cwd)")
  map("sw", function() live_grep(true, true) end, "Grep Word (Root Dir)", { "n", "x" })
  map("sW", function() live_grep(false, true) end, "Grep Word (cwd)", { "n", "x" })
  map("fb", builtin.buffers, "Buffers")
  map(",", builtin.buffers, "Buffers")
  map("fh", builtin.help_tags, "Help Pages")
  map(":", builtin.command_history, "Command History")
  map("sR", builtin.resume, "Resume")
  map("sb", builtin.current_buffer_fuzzy_find, "Buffer Lines")
  map("s/", builtin.search_history, "Search History")
  map("gb", builtin.git_branches, "Git Branches")
  map("gf", function() builtin.git_bcommits({ use_file_path = true }) end, "Git Log File")
  map("gl", builtin.git_commits, "Git Log")
  map("gS", builtin.git_stash, "Git Stash")
  map("gs", "<cmd>Git<cr>", "Git Status")
  map("gg", "<cmd>Git<cr>", "Fugitive")
  map("gd", "<cmd>Gdiffsplit<cr>", "Git Diff File")
  map("gL", "<cmd>.Gclog<cr>", "Git Log Line")
  map("n", "<cmd>messages<cr>", "Messages")
end

return M
