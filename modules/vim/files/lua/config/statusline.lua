local M = {}

local modes = {
  n = "NORMAL",
  no = "OP",
  nov = "OP",
  noV = "OP",
  ["no\22"] = "OP",
  niI = "NORMAL",
  niR = "NORMAL",
  niV = "NORMAL",
  nt = "NORMAL",
  v = "VISUAL",
  vs = "VISUAL",
  V = "V-LINE",
  Vs = "V-LINE",
  ["\22"] = "V-BLOCK",
  ["\22s"] = "V-BLOCK",
  s = "SELECT",
  S = "S-LINE",
  ["\19"] = "S-BLOCK",
  i = "INSERT",
  ic = "INSERT",
  ix = "INSERT",
  R = "REPLACE",
  Rc = "REPLACE",
  Rx = "REPLACE",
  Rv = "V-REPLACE",
  c = "COMMAND",
  cv = "EX",
  ce = "EX",
  r = "PROMPT",
  rm = "MORE",
  ["r?"] = "CONFIRM",
  ["!"] = "SHELL",
  t = "TERMINAL",
}

local function diagnostics()
  local counts = vim.diagnostic.count(0)
  local parts = {}
  local e = counts[vim.diagnostic.severity.ERROR] or 0
  local w = counts[vim.diagnostic.severity.WARN] or 0
  local i = counts[vim.diagnostic.severity.INFO] or 0
  local h = counts[vim.diagnostic.severity.HINT] or 0
  if e > 0 then parts[#parts + 1] = "E:" .. e end
  if w > 0 then parts[#parts + 1] = "W:" .. w end
  if i > 0 then parts[#parts + 1] = "I:" .. i end
  if h > 0 then parts[#parts + 1] = "H:" .. h end
  return table.concat(parts, " ")
end

local function escape(str)
  return (str:gsub("%%", "%%%%"))
end

function M.render()
  local mode = modes[vim.api.nvim_get_mode().mode] or vim.api.nvim_get_mode().mode
  local left = { " " .. escape(mode) }

  local branch = vim.b.gitsigns_head
  if branch and branch ~= "" then
    left[#left + 1] = escape(branch)
  end

  left[#left + 1] = "%f%m%r"

  local diag = diagnostics()
  if diag ~= "" then
    left[#left + 1] = diag
  end

  local right = {}
  if vim.bo.filetype ~= "" then
    right[#right + 1] = escape(vim.bo.filetype)
  end
  right[#right + 1] = "%l:%c"
  right[#right + 1] = "%p%% "

  return table.concat(left, " | ") .. "%=" .. table.concat(right, " | ")
end

function M.setup()
  vim.o.laststatus = 3
  vim.o.statusline = "%!v:lua.require('config.statusline').render()"
end

return M
