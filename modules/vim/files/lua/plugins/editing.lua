local M = {}

function M.conform_opts()
  return {
    default_format_opts = { timeout_ms = 1000, lsp_format = "fallback" },
    formatters = {
      lukeed_tidy = {
        command = vim.fn.stdpath("data") .. "/lukeed-tidy/tidy",
        args = function(_, ctx)
          return { "up", "--stdin=" .. ctx.filename, "--lang", vim.bo[ctx.buf].filetype }
        end,
      },
    },
    formatters_by_ft = {
      nix = { "nixfmt" },
      go = { "gofmt" },
      rust = { "rustfmt" },
      javascript = { "biome" },
      javascriptreact = { "biome" },
      typescript = { "biome" },
      typescriptreact = { "biome" },
      json = { "lukeed_tidy" },
      jsonc = { "lukeed_tidy" },
      css = { "biome" },
      yaml = { "prettier" },
      markdown = { "prettier" },
      html = { "prettier" },
      python = { "ruff_format" },
    },
  }
end

function M.setup()
  local conform = require("conform")
  conform.setup(M.conform_opts())
  vim.o.formatexpr = "v:lua.require'conform'.formatexpr()"

  vim.api.nvim_create_autocmd("BufWritePre", {
    desc = "Format on save unless disabled for the buffer",
    callback = function(args)
      if vim.g.autoformat == false or vim.b[args.buf].autoformat == false then
        return
      end
      conform.format({ bufnr = args.buf, async = false, lsp_format = "fallback" })
    end,
  })

  vim.keymap.set({ "n", "v" }, "<leader>cf", function()
    conform.format({ async = false, lsp_format = "fallback" })
  end, { desc = "Format" })

  vim.api.nvim_create_user_command("MarkdownViewer", function()
    vim.cmd("MarkdownPreview")
  end, { desc = "Open Markdown preview in the default browser" })
end

return M
