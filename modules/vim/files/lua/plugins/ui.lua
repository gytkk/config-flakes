local M = {}

function M.setup()
  require("flash").setup({})
  local map = vim.keymap.set
  map({ "n", "x", "o" }, "s", function() require("flash").jump() end, { desc = "Flash" })
  map({ "n", "x", "o" }, "S", function() require("flash").treesitter() end, { desc = "Flash Treesitter" })
  map("o", "r", function() require("flash").remote() end, { desc = "Remote Flash" })
  map({ "o", "x" }, "R", function() require("flash").treesitter_search() end, { desc = "Treesitter Search" })

  local wk = require("which-key")
  wk.setup({
    preset = "modern",
    delay = 100,
  })
  wk.add({
    { "<leader>c", group = "code" },
    { "<leader>f", group = "file/find" },
    { "<leader>g", group = "git" },
    { "<leader>gh", group = "hunks" },
    { "<leader>q", group = "session" },
    { "<leader>s", group = "search" },
    { "<leader>u", group = "ui" },
    { "<leader>x", group = "diagnostics/quickfix" },
  })

  require("trouble").setup({})
  map("n", "<leader>xx", "<cmd>Trouble diagnostics toggle<cr>", { desc = "Diagnostics (Trouble)" })
  map("n", "<leader>xX", "<cmd>Trouble diagnostics toggle filter.buf=0<cr>", { desc = "Buffer Diagnostics (Trouble)" })
  map("n", "<leader>cS", "<cmd>Trouble lsp toggle<cr>", { desc = "LSP references/definitions/... (Trouble)" })

  require("grug-far").setup({})
  map({ "n", "x" }, "<leader>sr", function()
    local grug = require("grug-far")
    local ext = vim.bo.buftype == "" and vim.fn.expand("%:e")
    grug.open({
      transient = true,
      prefills = {
        filesFilter = ext and ext ~= "" and "*." .. ext or nil,
      },
    })
  end, { desc = "Search and Replace" })

  require("todo-comments").setup({})
end

return M
