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
      workspace = {
        fileOperations = {
          didRename = true,
          willRename = true,
        },
      },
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

      map("gd", function() Snacks.picker.lsp_definitions() end, "Goto Definition")
      map("gr", function() Snacks.picker.lsp_references() end, "References", { nowait = true })
      map("gI", function() Snacks.picker.lsp_implementations() end, "Goto Implementation")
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
