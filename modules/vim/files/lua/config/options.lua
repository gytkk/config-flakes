vim.filetype.add({
  extension = {
    mdx = "markdown",
  },
})

vim.g.lazyvim_picker = "snacks"
vim.g.lazyvim_explorer = "snacks"
vim.g.lazyvim_cmp = "blink.cmp"
vim.g.ai_cmp = false

-- Rex yanks go to the client separately; keep deletes and puts on Vim registers.
if vim.env.TERM_PROGRAM == "rex" then vim.opt.clipboard = "" end

vim.opt.conceallevel = 0
vim.opt.foldlevelstart = 99
vim.opt.scrolloff = 2
vim.opt.listchars:append({ trail = " " })
