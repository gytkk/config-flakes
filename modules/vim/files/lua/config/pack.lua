local M = {}

local function gh(repo)
  return "https://github.com/" .. repo
end

M.plugins = {
  gh("nvim-mini/mini.icons"),
  gh("nvim-mini/mini.ai"),
  gh("nvim-mini/mini.pairs"),
  gh("folke/persistence.nvim"),
  {
    src = gh("folke/flash.nvim"),
    -- Neovim 0.13 moved the search globals used by Flash into Search (upstream #496).
    version = "7eff7f8873f87472944d78d0e655920efdc83933",
  },
  gh("folke/which-key.nvim"),
  gh("folke/trouble.nvim"),
  gh("MagicDuck/grug-far.nvim"),
  gh("folke/todo-comments.nvim"),
  gh("folke/lazydev.nvim"),
  gh("folke/ts-comments.nvim"),
  gh("nvim-lua/plenary.nvim"),
  gh("MunifTanjim/nui.nvim"),
  { src = gh("nvim-neo-tree/neo-tree.nvim"), version = "v3.x" },
  gh("tpope/vim-fugitive"),
  gh("3rd/image.nvim"),
  gh("nvim-telescope/telescope.nvim"),
  gh("rafamadriz/friendly-snippets"),
  gh("milanglacier/minuet-ai.nvim"),
  { src = gh("saghen/blink.cmp"), version = vim.version.range("1.*") },
  gh("neovim/nvim-lspconfig"),
  gh("stevearc/conform.nvim"),
  { src = gh("nvim-treesitter/nvim-treesitter"), version = "main" },
  { src = gh("nvim-treesitter/nvim-treesitter-textobjects"), version = "main" },
  gh("windwp/nvim-ts-autotag"),
  gh("lewis6991/gitsigns.nvim"),
  gh("iamcco/markdown-preview.nvim"),
}

local function register_pack_hooks()
  vim.api.nvim_create_autocmd("PackChanged", {
    callback = function(ev)
      local name, kind = ev.data.spec.name, ev.data.kind
      if name == "markdown-preview.nvim" and (kind == "install" or kind == "update") then
        local app_dir = ev.data.path .. "/app"
        local cmd = { "npx", "--yes", "yarn", "install", "--frozen-lockfile" }
        local res = vim.system(cmd, { cwd = app_dir, text = true }):wait()
        if res.code ~= 0 then
          vim.notify(
            ("markdown-preview.nvim build failed in %s (%s): %s"):format(
              app_dir,
              table.concat(cmd, " "),
              vim.trim(res.stderr or res.stdout or "")
            ),
            vim.log.levels.ERROR
          )
        end
      elseif name == "nvim-treesitter" and kind == "update" then
        if not ev.data.active then
          vim.cmd.packadd("nvim-treesitter")
        end
        vim.cmd("TSUpdate")
      end
    end,
  })
end

function M.setup()
  require("config.options")
  require("config.theme")()

  register_pack_hooks()
  vim.pack.add(M.plugins, { confirm = false })

  require("plugins.core").setup()
  require("plugins.navigation").setup()
  local function setup_images()
    require("image").setup({
      processor = "magick_cli",
      integrations = {
        markdown = { download_remote_images = false },
        asciidoc = { enabled = false }, typst = { enabled = false },
        neorg = { enabled = false }, syslang = { enabled = false },
      },
    })
  end
  if #vim.api.nvim_list_uis() > 0 then
    setup_images()
  else
    vim.api.nvim_create_autocmd("UIEnter", { once = true, callback = setup_images })
  end
  require("plugins.ui").setup()
  require("plugins.completion").setup()
  require("plugins.lsp").setup()
  require("plugins.editing").setup()
  require("plugins.git").setup()

  require("config.autocmds")
  require("config.keymaps")
  require("config.statusline").setup()
  require("config.ui").setup()
  require("config.session").setup()
end

return M
