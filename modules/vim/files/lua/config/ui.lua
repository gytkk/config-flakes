local M = {}

local enabled = false

local function enable_ui2()
  if enabled or #vim.api.nvim_list_uis() == 0 then
    return
  end
  local ok, ui2 = pcall(require, "vim._core.ui2")
  if not ok or type(ui2.enable) ~= "function" then
    return
  end
  ui2.enable({
    enable = true,
    msg = {
      targets = "cmd",
      cmd = { height = 0.5 },
      dialog = { height = 0.5 },
      msg = { height = 0.5, timeout = 4000 },
      pager = { height = 1 },
    },
  })
  enabled = true
end

function M.setup()
  if #vim.api.nvim_list_uis() > 0 then
    enable_ui2()
  else
    vim.api.nvim_create_autocmd("UIEnter", {
      once = true,
      callback = enable_ui2,
    })
  end
end

return M
