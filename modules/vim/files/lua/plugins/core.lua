local M = {}

local parsers = {
  "bash",
  "c",
  "css",
  "diff",
  "dockerfile",
  "go",
  "gomod",
  "gosum",
  "hcl",
  "html",
  "javascript",
  "jsdoc",
  "json",
  "lua",
  "luadoc",
  "luap",
  "markdown",
  "markdown_inline",
  "nix",
  "printf",
  "python",
  "query",
  "regex",
  "rust",
  "terraform",
  "toml",
  "tsx",
  "typescript",
  "vim",
  "vimdoc",
  "xml",
  "yaml",
}

function M.setup()
  require("mini.icons").setup({})
  require("mini.icons").mock_nvim_web_devicons()
  require("mini.ai").setup({})
  require("mini.pairs").setup({})
  require("ts-comments").setup({})
  require("nvim-ts-autotag").setup({})
  require("persistence").setup({ need = 1, branch = true })
  require("lazydev").setup({
    library = {
      { path = "${3rd}/luv/library", words = { "vim%.uv" } },
      { path = "snacks.nvim", words = { "Snacks" } },
    },
  })

  local ts = require("nvim-treesitter")
  ts.setup({})
  if #vim.api.nvim_list_uis() > 0 or vim.env.NVIM_INSTALL_PARSERS == "1" then
    local installed = {}
    for _, lang in ipairs(ts.get_installed()) do
      installed[lang] = true
    end
    local ts_root = vim.uv.fs_realpath(vim.fs.joinpath(vim.fn.stdpath("data"), "site", "pack", "core", "opt", "nvim-treesitter"))
    local queries_dir = vim.fs.joinpath(vim.fn.stdpath("data"), "site", "queries")
    local stale_or_missing = vim.tbl_filter(function(lang)
      if not installed[lang] then return true end
      if ts_root then
        local qpath = vim.uv.fs_realpath(vim.fs.joinpath(queries_dir, lang))
        if qpath and not vim.startswith(qpath, ts_root .. "/") and qpath ~= ts_root then
          return true
        end
      end
      return false
    end, parsers)
    if #stale_or_missing > 0 then
      ts.install(stale_or_missing)
    end
  end

  vim.api.nvim_create_autocmd("FileType", {
    desc = "Enable Treesitter highlighting and folding when queries are available",
    callback = function(event)
      if pcall(vim.treesitter.start, event.buf) then
        local lang = vim.treesitter.language.get_lang(event.match) or event.match
        if vim.treesitter.query.get(lang, "folds") then
          vim.wo.foldmethod = "expr"
          vim.wo.foldexpr = "v:lua.vim.treesitter.foldexpr()"
        end
      end
    end,
  })

  require("nvim-treesitter-textobjects").setup({})
end

return M
