local M = {}

local function realpath(path)
  if not path or path == "" then return nil end
  return vim.uv.fs_realpath(path) or vim.fs.normalize(path)
end

local function is_subpath(child, parent)
  if child == parent then return true end
  if parent == "/" then return vim.startswith(child, "/") end
  return vim.startswith(child, parent .. "/")
end

function M.get(buf)
  buf = buf or 0
  local name = vim.api.nvim_buf_get_name(buf)
  local path = realpath(name)

  if path then
    local best_lsp
    for _, client in ipairs(vim.lsp.get_clients({ bufnr = buf })) do
      local roots = {}
      if client.config.workspace_folders then
        for _, ws in ipairs(client.config.workspace_folders) do
          if ws.uri then
            roots[#roots + 1] = realpath(vim.uri_to_fname(ws.uri))
          end
        end
      end
      if client.root_dir then
        roots[#roots + 1] = realpath(client.root_dir)
      end
      for _, r in ipairs(roots) do
        if r and is_subpath(path, r) and (not best_lsp or #r > #best_lsp) then
          best_lsp = r
        end
      end
    end
    if best_lsp then
      return best_lsp
    end

    local marker_root = vim.fs.root(path, { { ".git", "lua" } })
    if marker_root then
      return realpath(marker_root) or marker_root
    end
  end

  return realpath(vim.fn.getcwd()) or vim.fn.getcwd()
end

return M
