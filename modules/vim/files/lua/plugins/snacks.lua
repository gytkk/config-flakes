local M = {}

local function sync_search_files()
  local buf = vim.api.nvim_get_current_buf()
  if vim.bo[buf].buftype == ""
      and vim.bo[buf].modified
      and vim.api.nvim_buf_get_name(buf) ~= ""
  then
    vim.cmd("update")
  end

  vim.cmd("checktime")
end

local function refresh_search_on_change(picker)
  local pending = false
  picker.list.win:on({ "BufWritePost", "FileChangedShellPost", "FocusGained" }, function()
    if pending then return end
    pending = true
    vim.schedule(function()
      if picker.closed then return end
      vim.cmd("checktime")
      pending = false
      picker:refresh()
      picker.preview:refresh(picker)
    end)
  end)
end

function M.setup()
  require("snacks").setup({
    scroll = { enabled = false },
    dashboard = { enabled = false },
    explorer = { enabled = true },
    picker = {
      enabled = true,
      sources = {
        grep = { on_show = refresh_search_on_change },
        grep_word = { on_show = refresh_search_on_change },
        grep_buffers = { on_show = refresh_search_on_change },
        explorer = {
          layout = { preset = "sidebar" },
          actions = {
            -- When the explorer is the sole window, open files in a new
            -- split instead of replacing the explorer.
            confirm_with_window = function(picker, item)
              if not item or item.dir then
                picker:action("confirm")
                return
              end
              -- Check for a non-sidebar edit window
              for _, w in ipairs(vim.api.nvim_list_wins()) do
                if vim.api.nvim_win_is_valid(w)
                    and vim.api.nvim_win_get_config(w).relative == ""
                    and not vim.w[w].snacks_layout
                then
                  picker:action("confirm")
                  return
                end
              end
              -- No edit window: open the file directly in a new split
              local file = item.file or item.text
              if not file then return end
              local explorer_win = vim.api.nvim_get_current_win()
              vim.cmd("botright vsplit " .. vim.fn.fnameescape(file))
              vim.schedule(function()
                if vim.api.nvim_win_is_valid(explorer_win) then
                  vim.api.nvim_win_set_width(explorer_win, 40)
                end
              end)
            end,
          },
          win = {
            list = {
              keys = {
                ["<CR>"] = "confirm_with_window",
                ["l"] = "confirm_with_window",
              },
            },
          },
        },
      },
    },
    notifier = { enabled = true },
    notify = { enabled = true },
    bigfile = { enabled = true },
    gh = { enabled = true },
    gitbrowse = { enabled = true },
    image = { enabled = true },
    indent = { enabled = true, animate = { enabled = false } },
    input = { enabled = true },
    lazygit = { enabled = true },
    quickfile = { enabled = true },
    rename = { enabled = true },
    scope = { enabled = true },
    statuscolumn = { enabled = true },
    toggle = { enabled = true },
    words = { enabled = true },
  })

  local root = require("config.root")
  local map = vim.keymap.set

  -- Explorer
  map("n", "<leader>e", function() Snacks.explorer({ cwd = root.get(0) }) end, { desc = "Explorer (Root Dir)" })
  map("n", "<leader>E", function() Snacks.explorer({ cwd = vim.fn.getcwd() }) end, { desc = "Explorer (cwd)" })

  -- Files & Buffers
  map("n", "<leader>ff", function() Snacks.picker.files({ cwd = root.get(0) }) end, { desc = "Find Files (Root Dir)" })
  map("n", "<leader>fF", function() Snacks.picker.files({ cwd = vim.fn.getcwd() }) end, { desc = "Find Files (cwd)" })
  map("n", "<leader>fb", function() Snacks.picker.buffers() end, { desc = "Buffers" })
  map("n", "<leader>,", function() Snacks.picker.buffers() end, { desc = "Buffers" })
  map("n", "<leader>fh", function() Snacks.picker.help() end, { desc = "Help Pages" })
  map("n", "<leader>:", function() Snacks.picker.command_history() end, { desc = "Command History" })

  -- Search
  map("n", "<leader>/", function() sync_search_files(); Snacks.picker.grep({ cwd = root.get(0) }) end, { desc = "Grep (Root Dir)" })
  map("n", "<leader>sg", function() sync_search_files(); require("telescope.builtin").live_grep({ cwd = root.get(0) }) end, { desc = "Live Grep (Root Dir)" })
  map("n", "<leader>sG", function() require("telescope.builtin").live_grep({ cwd = vim.fn.getcwd() }) end, { desc = "Live Grep (cwd)" })
  map({ "n", "x" }, "<leader>sw", function() sync_search_files(); Snacks.picker.grep_word({ cwd = root.get(0) }) end, { desc = "Visual selection or word (Root Dir)" })
  map({ "n", "x" }, "<leader>sW", function() Snacks.picker.grep_word({ cwd = vim.fn.getcwd() }) end, { desc = "Visual selection or word (cwd)" })
  map("n", "<leader>sR", function() Snacks.picker.resume() end, { desc = "Resume" })
  map("n", "<leader>sb", function() Snacks.picker.lines() end, { desc = "Buffer Lines" })
  map("n", "<leader>s/", function() Snacks.picker.search_history() end, { desc = "Search History" })

  -- Git
  map("n", "<leader>gb", function() Snacks.picker.git_branches() end, { desc = "Git Branches" })
  map("n", "<leader>gd", function() Snacks.picker.git_diff() end, { desc = "Git Diff (Hunks)" })
  map("n", "<leader>gf", function() Snacks.picker.git_log_file() end, { desc = "Git Log File" })
  map("n", "<leader>gl", function() Snacks.picker.git_log() end, { desc = "Git Log" })
  map("n", "<leader>gL", function() Snacks.picker.git_log_line() end, { desc = "Git Log Line" })
  map("n", "<leader>gs", function() Snacks.picker.git_status() end, { desc = "Git Status" })
  map("n", "<leader>gS", function() Snacks.picker.git_stash() end, { desc = "Git Stash" })
  map({ "n", "v" }, "<leader>gB", function() Snacks.gitbrowse() end, { desc = "Git Browse" })
  map("n", "<leader>gg", function() Snacks.lazygit({ cwd = Snacks.git.get_root() }) end, { desc = "Lazygit" })

  -- GitHub
  map("n", "<leader>gi", function() Snacks.picker.gh_issue() end, { desc = "GitHub Issues (Open)" })
  map("n", "<leader>gI", function() Snacks.picker.gh_issue({ state = "all" }) end, { desc = "GitHub Issues (All)" })
  map("n", "<leader>gp", function() Snacks.picker.gh_pr() end, { desc = "GitHub Pull Requests (Open)" })
  map("n", "<leader>gP", function() Snacks.picker.gh_pr({ state = "all" }) end, { desc = "GitHub Pull Requests (All)" })

  -- Misc & Toggles
  map("n", "<leader>cR", function() Snacks.rename.rename_file() end, { desc = "Rename File" })
  map("n", "<leader>n", function() Snacks.notifier.show_history() end, { desc = "Notification History" })
  Snacks.toggle.scroll():map("<leader>uS")
end

return M
