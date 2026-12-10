local M = {}

local function hasCurrentSession(persistence_module)
  local session = persistence_module.current()
  if vim.fn.filereadable(session) ~= 0 then return true end

  session = persistence_module.current({ branch = false })
  return vim.fn.filereadable(session) ~= 0
end

local function isEmptyNormalBuffer(buf)
  if vim.bo[buf].buftype ~= "" or vim.bo[buf].modified then return false end
  if vim.api.nvim_buf_get_name(buf) ~= "" then return false end
  if vim.api.nvim_buf_line_count(buf) ~= 1 then return false end

  return vim.api.nvim_buf_get_lines(buf, 0, 1, false)[1] == ""
end

local function closeSessionBlankWindows()
  local normal_wins = {}
  local blank_wins = {}

  for _, win in ipairs(vim.api.nvim_list_wins()) do
    if vim.api.nvim_win_is_valid(win) and vim.api.nvim_win_get_config(win).relative == "" then
      normal_wins[#normal_wins + 1] = win

      local buf = vim.api.nvim_win_get_buf(win)
      if isEmptyNormalBuffer(buf) then
        blank_wins[#blank_wins + 1] = win
      end
    end
  end

  for _, win in ipairs(blank_wins) do
    if #normal_wins <= 1 then return end
    if vim.api.nvim_win_is_valid(win) then
      pcall(vim.api.nvim_win_close, win, false)
      normal_wins = vim.tbl_filter(function(normal_win)
        return vim.api.nvim_win_is_valid(normal_win)
      end, normal_wins)
    end
  end
end

local function openStartupExplorer(cwd)
  if #Snacks.picker.get({ source = "explorer", tab = false }) > 0 then return end

  local current_win = vim.api.nvim_get_current_win()
  Snacks.explorer({ cwd = cwd })

  vim.defer_fn(function()
    if vim.api.nvim_win_is_valid(current_win) and not vim.w[current_win].snacks_layout then
      vim.api.nvim_set_current_win(current_win)
    else
      for _, win in ipairs(vim.api.nvim_list_wins()) do
        if vim.api.nvim_win_is_valid(win)
            and vim.api.nvim_win_get_config(win).relative == ""
            and not vim.w[win].snacks_layout
        then
          vim.api.nvim_set_current_win(win)
          break
        end
      end
    end
    vim.api.nvim_exec_autocmds("User", { pattern = "StartupExplorerReady", modeline = false })
  end, 50)
end

function M.setup()
  local launch_cwd = vim.fn.getcwd()

  vim.api.nvim_create_autocmd("User", {
    pattern = "PersistenceLoadPost",
    callback = function()
      closeSessionBlankWindows()
      for _, win in ipairs(vim.api.nvim_list_wins()) do
        vim.wo[win].foldlevel = 99
        -- Migrate pre-vim.pack sessions that saved LazyVim's foldexpr.
        if (vim.wo[win].foldexpr or ""):find("LazyVim", 1, true) then
          local buf = vim.api.nvim_win_get_buf(win)
          local lang = vim.treesitter.language.get_lang(vim.bo[buf].filetype) or vim.bo[buf].filetype
          if vim.wo[win].foldmethod == "expr" then
            if lang ~= "" and vim.treesitter.query.get(lang, "folds") then
              vim.wo[win].foldexpr = "v:lua.vim.treesitter.foldexpr()"
            else
              vim.wo[win].foldmethod = "indent"
              vim.wo[win].foldexpr = "0"
            end
          else
            vim.wo[win].foldexpr = "0"
          end
        end
      end
    end,
  })

  vim.keymap.set("n", "<leader>qs", function() require("persistence").load() end, { desc = "Restore Session" })
  vim.keymap.set("n", "<leader>qS", function() require("persistence").select() end, { desc = "Select Session" })
  vim.keymap.set("n", "<leader>ql", function() require("persistence").load({ last = true }) end, { desc = "Restore Last Session" })
  vim.keymap.set("n", "<leader>qd", function() require("persistence").stop() end, { desc = "Don't Save Current Session" })

  vim.api.nvim_create_autocmd("VimEnter", {
    once = true,
    -- Finish all startup setup, including autocmds and keymaps, before restoring files.
    callback = vim.schedule_wrap(function()
      if #vim.api.nvim_list_uis() == 0 or vim.fn.argc() ~= 0 then return end

      local ok, persistence_module = pcall(require, "persistence")
      if ok and hasCurrentSession(persistence_module) then
        persistence_module.load()
        openStartupExplorer(launch_cwd)
        return
      end

      Snacks.explorer({ cwd = launch_cwd })
    end),
  })
end

return M
