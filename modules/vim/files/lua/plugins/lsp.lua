local M = {}

M.servers = {
  "nixd",
  "gopls",
  "rust_analyzer",
  "ts_ls",
  "html",
  "cssls",
  "jsonls",
  "lua_ls",
  "bashls",
  "terraformls",
  "yamlls",
  "marksman",
  "taplo",
  "ty",
}

function M.file_events()
  local function handler(method)
    return function(ev)
      local params = { files = { { oldUri = vim.uri_from_fname(ev.source), newUri = vim.uri_from_fname(ev.destination) } } }
      for _, client in ipairs(vim.lsp.get_clients({ method = method })) do
        local folders = client.workspace_folders or {}
        local relevant = vim.iter(folders):any(function(folder)
          return vim.fs.relpath(vim.uri_to_fname(folder.uri), ev.source) ~= nil
        end) or (client.root_dir and vim.fs.relpath(client.root_dir, ev.source))
        if relevant then
          if method == "workspace/willRenameFiles" then
            local reply, err = client:request_sync(method, params, 2000)
            if not reply or reply.err then
              vim.notify(client.name .. ": file rename edits unavailable: " .. vim.inspect(err or (reply and reply.err)), vim.log.levels.WARN)
            elseif type(reply.result) == "table" then
              vim.lsp.util.apply_workspace_edit(reply.result, client.offset_encoding)
            end
          else
            client:notify(method, params)
          end
        end
      end
    end
  end
  local before, after = handler("workspace/willRenameFiles"), handler("workspace/didRenameFiles")
  return {
    { event = "before_file_rename", handler = before }, { event = "before_file_move", handler = before },
    { event = "file_renamed", handler = after }, { event = "file_moved", handler = after },
  }
end

function M.setup()
  local signs = { text = {}, numhl = {} }
  for name, severity in pairs(vim.diagnostic.severity) do
    if type(name) == "string" then
      signs.text[severity] = "●"
      signs.numhl[severity] = "Diagnostic" .. name:sub(1, 1) .. name:sub(2):lower()
    end
  end

  vim.diagnostic.config({
    underline = true,
    update_in_insert = false,
    severity_sort = true,
    virtual_lines = false,
    virtual_text = {
      current_line = true,
      spacing = 2,
      prefix = "●",
      virt_text_pos = "eol",
    },
    signs = signs,
  })

  vim.lsp.config("*", {
    capabilities = vim.tbl_deep_extend("force", require("blink.cmp").get_lsp_capabilities(), {
      workspace = { fileOperations = { willRename = true, didRename = true } },
    }),
  })
  vim.lsp.config("rust_analyzer", {
    settings = {
      ["rust-analyzer"] = {
        files = { watcher = "client" },
      },
    },
  })
  vim.lsp.enable(M.servers)

  vim.api.nvim_create_autocmd("LspAttach", {
    desc = "Configure buffer-local LSP keymaps and folding",
    callback = function(event)
      local buf = event.buf
      local map = function(lhs, rhs, desc, opts)
        vim.keymap.set("n", lhs, rhs, vim.tbl_extend("force", { buffer = buf, desc = desc }, opts or {}))
      end

      map("gd", function() require("telescope.builtin").lsp_definitions() end, "Goto Definition")
      map("gr", function() require("telescope.builtin").lsp_references() end, "References", { nowait = true })
      map("gI", function() require("telescope.builtin").lsp_implementations() end, "Goto Implementation")
      map("gb", "<C-o>", "Jump Back")
      map("<leader>cr", vim.lsp.buf.rename, "Rename")
      map("<leader>cl", "<cmd>checkhealth vim.lsp<cr>", "Lsp Info")
      map("K", vim.lsp.buf.hover, "Hover")

      local client = vim.lsp.get_client_by_id(event.data.client_id)
      if client and client:supports_method("textDocument/inlayHint", buf) then
        vim.lsp.inlay_hint.enable(true, { bufnr = buf })
      end
      if client and client:supports_method("textDocument/foldingRange", buf) then
        local win = vim.api.nvim_get_current_win()
        if vim.api.nvim_win_get_buf(win) == buf and vim.wo[win].foldmethod == "indent" then
          vim.wo[win].foldmethod = "expr"
          vim.wo[win].foldexpr = "v:lua.vim.lsp.foldexpr()"
        end
      end
    end,
  })
end

return M
